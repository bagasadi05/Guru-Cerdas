-- =============================================================================
-- Migration: 20261215120000_cbt_production_readiness_fixes.sql
-- Date     : 2026-12-15
-- Project  : Guru-Cerdas (CBT Production Readiness Batch 1 — DB/RPC/RLS Fixes)
-- Fixes    :
--   1. [#1 CRITICAL] Gate `p_final_answers` upsert in `cbt_student_submit_exam`
--      on `v_exam.status = 'Aktif' AND NOW() <= (v_part.server_deadline + interval '60 seconds')`.
--      If expired or exam is no longer Aktif, ignore `p_final_answers` (with warning
--      in return payload) and finalize using answers already persisted server-side.
--   2. [#3 CRITICAL + #5 HIGH + #19 MEDIUM] In `cbt_teacher_sync_results_to_academic_records`:
--      - Fallback `p_semester_id` -> `v_exam.semester_id` -> active semester
--        (`WHERE is_active = true AND deleted_at IS NULL LIMIT 1`); raise exception if still NULL.
--      - Reject sync when `semesters.is_locked = true`.
--      - Match `uq_academic_records_live_assessment` exactly:
--        `(student_id, lower(btrim(subject)), lower(btrim(assessment_name)), semester_id) WHERE deleted_at IS NULL`
--        without filtering `user_id` (plus ON CONFLICT safeguard against 23505 races).
--   3. [#4 HIGH] Enforce `public.is_approved_staff((SELECT auth.uid()))` across all
--      10 CBT table RLS policies, all 6 teacher CBT RPCs, and `cbt_media` Storage
--      bucket policies while preserving anonymous student access via SECURITY DEFINER RPCs.
--   4. [#6 HIGH] In `cbt_student_start_exam`, check for an active `IN_PROGRESS`
--      attempt with `server_deadline > NOW()` BEFORE rejecting `v_now_local > v_end_ts`
--      so students granted +15m extensions can reload/resume cleanly.
--   5. [#17 & #18 MEDIUM] Guard `jsonb_typeof(v_key) = 'array'` for PGK in
--      `cbt_internal_grade_question`, lock `cbt_participants FOR UPDATE` in
--      `cbt_teacher_grade_essay`, and lock `cbt_participants FOR SHARE` in
--      `cbt_student_save_answers_batch`.
-- Nature   : IDEMPOTENT (safe to re-run).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Harden `cbt_internal_grade_question` (#17 MEDIUM: PGK answer_key_json guard)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cbt_internal_grade_question(p_snap JSONB, p_stu_ans JSONB)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
    v_w NUMERIC := coalesce((p_snap->>'weight')::numeric, 1);
    v_t TEXT := coalesce(p_snap->>'question_type', 'PG');
    v_mode TEXT := coalesce(p_snap->>'scoring_mode', 'PARTIAL');
    v_key JSONB := p_snap->'answer_key_json';
    v_k_arr TEXT[];
    v_s_arr TEXT[];
    v_corr INT := 0;
    v_wrong INT := 0;
    v_tot INT := 0;
    v_sc NUMERIC := 0;
    v_lbl TEXT;
    v_kv TEXT;
    v_sv TEXT;
BEGIN
    IF v_t = 'ESSAY' THEN
        RETURN jsonb_build_object(
            'score', 0,
            'max', v_w,
            'full', FALSE,
            'empty', (p_stu_ans IS NULL OR jsonb_typeof(p_stu_ans) = 'null' OR trim(coalesce(p_stu_ans #>> '{}', '')) = ''),
            'manual', TRUE
        );
    END IF;

    IF p_stu_ans IS NULL OR jsonb_typeof(p_stu_ans) = 'null' THEN
        RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', TRUE, 'manual', FALSE);
    END IF;

    IF v_t = 'PG' THEN
        v_sv := upper(trim(coalesce(p_stu_ans #>> '{}', '')));
        v_kv := upper(trim(coalesce(v_key #>> '{}', '')));
        IF v_sv = '' THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', TRUE, 'manual', FALSE);
        END IF;
        IF v_sv = v_kv THEN
            RETURN jsonb_build_object('score', v_w, 'max', v_w, 'full', TRUE, 'empty', FALSE, 'manual', FALSE);
        END IF;
        RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);

    ELSIF v_t = 'PGK' THEN
        IF jsonb_typeof(p_stu_ans) <> 'array' OR jsonb_array_length(p_stu_ans) = 0 THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', TRUE, 'manual', FALSE);
        END IF;
        IF v_key IS NULL OR jsonb_typeof(v_key) <> 'array' THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        END IF;
        SELECT coalesce(array_agg(DISTINCT upper(trim(val))), ARRAY[]::text[]) INTO v_k_arr
        FROM jsonb_array_elements_text(v_key) val;
        SELECT coalesce(array_agg(DISTINCT upper(trim(val))), ARRAY[]::text[]) INTO v_s_arr
        FROM jsonb_array_elements_text(p_stu_ans) val;

        v_tot := coalesce(array_length(v_k_arr, 1), 0);
        IF v_tot = 0 THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        END IF;

        SELECT count(*) INTO v_corr FROM unnest(v_s_arr) x WHERE x = ANY(v_k_arr);
        SELECT count(*) INTO v_wrong FROM unnest(v_s_arr) x WHERE NOT (x = ANY(v_k_arr));

        IF v_corr = v_tot AND v_wrong = 0 THEN
            RETURN jsonb_build_object('score', v_w, 'max', v_w, 'full', TRUE, 'empty', FALSE, 'manual', FALSE);
        ELSIF v_mode = 'ALL_OR_NOTHING' THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        ELSE
            v_sc := GREATEST(0, ((v_corr - v_wrong)::numeric / v_tot::numeric) * v_w);
            RETURN jsonb_build_object('score', round(v_sc, 2), 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        END IF;

    ELSIF v_t IN ('MENJODOHKAN', 'BENAR_SALAH') THEN
        IF jsonb_typeof(p_stu_ans) <> 'object' OR jsonb_typeof(v_key) <> 'object' THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', TRUE, 'manual', FALSE);
        END IF;
        FOR v_lbl, v_kv IN SELECT key, value FROM jsonb_each_text(v_key) LOOP
            v_tot := v_tot + 1;
            v_sv := trim(coalesce(p_stu_ans->>v_lbl, ''));
            IF upper(v_sv) = upper(trim(v_kv)) THEN
                v_corr := v_corr + 1;
            END IF;
        END LOOP;
        IF v_tot = 0 THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        END IF;
        IF v_corr = v_tot THEN
            RETURN jsonb_build_object('score', v_w, 'max', v_w, 'full', TRUE, 'empty', FALSE, 'manual', FALSE);
        ELSIF v_mode = 'ALL_OR_NOTHING' THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        ELSE
            v_sc := round((v_corr::numeric / v_tot::numeric) * v_w, 2);
            RETURN jsonb_build_object('score', v_sc, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        END IF;
    END IF;

    RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Harden `cbt_student_submit_exam` (#1 CRITICAL: deadline + Aktif guard on p_final_answers)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cbt_student_submit_exam(
    p_session_token TEXT,
    p_participant_id UUID,
    p_final_answers JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_sess public.cbt_student_sessions%ROWTYPE;
    v_part public.cbt_participants%ROWTYPE;
    v_exam public.cbt_exams%ROWTYPE;
    v_elapsed_sec INT;
    v_final_answers_ignored BOOLEAN := FALSE;
    v_final_result JSONB;
BEGIN
    SELECT * INTO v_sess
    FROM public.cbt_student_sessions
    WHERE token = p_session_token AND expires_at > NOW()
    LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'SESSION_EXPIRED', 'message', 'Sesi berakhir. Silakan login ulang.');
    END IF;

    SELECT * INTO v_part
    FROM public.cbt_participants
    WHERE id = p_participant_id AND student_id = v_sess.student_id AND exam_id = v_sess.exam_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Peserta tidak ditemukan.');
    END IF;

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = v_part.exam_id LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Data ujian tidak ditemukan.');
    END IF;

    IF v_exam.status = 'Aktif' AND v_exam.min_submit_minutes > 0 AND NOW() < v_part.server_deadline THEN
        v_elapsed_sec := GREATEST(0, floor(extract(epoch FROM (NOW() - v_part.started_at)))::int);
        IF v_elapsed_sec < (v_exam.min_submit_minutes * 60) THEN
            RETURN jsonb_build_object(
                'success', FALSE,
                'message', 'Belum dapat mengumpulkan ujian. Minimal waktu pengerjaan adalah ' || v_exam.min_submit_minutes || ' menit.'
            );
        END IF;
    END IF;

    -- Atomically upsert unsynced final answers ONLY when exam is Aktif & within 60s grace after server_deadline
    IF v_part.status = 'IN_PROGRESS'
       AND p_final_answers IS NOT NULL
       AND jsonb_typeof(p_final_answers) = 'array'
       AND jsonb_array_length(p_final_answers) > 0
       AND jsonb_array_length(p_final_answers) <= 200 THEN
        IF v_exam.status = 'Aktif'
           AND v_exam.deleted_at IS NULL
           AND NOW() <= (v_part.server_deadline + INTERVAL '60 seconds') THEN
            WITH parsed AS (
                SELECT DISTINCT ON (eq.question_id)
                    eq.question_id AS qid,
                    elem.val->'answer' AS ans,
                    coalesce((elem.val->>'is_doubt')::boolean, FALSE) AS is_doubt
                FROM jsonb_array_elements(p_final_answers) WITH ORDINALITY AS elem(val, ord)
                JOIN public.cbt_exam_questions eq
                  ON eq.exam_id = v_part.exam_id
                 AND (elem.val->>'question_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                 AND eq.question_id = (elem.val->>'question_id')::uuid
                WHERE octet_length(coalesce((elem.val->'answer')::text, '')) <= 16384
                ORDER BY eq.question_id, elem.ord DESC
            )
            INSERT INTO public.cbt_answers (
                participant_id, exam_id, student_id, question_id,
                student_answer, is_doubt, updated_at
            )
            SELECT v_part.id, v_part.exam_id, v_part.student_id, parsed.qid, parsed.ans, parsed.is_doubt, NOW()
            FROM parsed
            ON CONFLICT (participant_id, question_id) DO UPDATE
            SET student_answer = EXCLUDED.student_answer,
                is_doubt = EXCLUDED.is_doubt,
                updated_at = NOW();
        ELSE
            v_final_answers_ignored := TRUE;
        END IF;
    END IF;

    v_final_result := public.cbt_internal_finalize_submission(v_part.id, 'SUBMITTED');

    IF v_final_answers_ignored THEN
        v_final_result := v_final_result || jsonb_build_object(
            'final_answers_ignored', TRUE,
            'warning', 'Jawaban akhir melewati batas waktu atau ujian tidak aktif; penilaian menggunakan jawaban terakhir yang tersimpan di server.'
        );
    END IF;

    RETURN v_final_result;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Harden `cbt_student_start_exam` (#6 HIGH: allow resume when extended past v_end_ts)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cbt_student_start_exam(
    p_nis TEXT,
    p_access_code TEXT,
    p_exam_token TEXT,
    p_device_fp TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp, extensions
AS $$
DECLARE
    v_student public.students%ROWTYPE;
    v_exam public.cbt_exams%ROWTYPE;
    v_part public.cbt_participants%ROWTYPE;
    v_session_token TEXT;
    v_now_local TIMESTAMP;
    v_start_ts TIMESTAMP;
    v_end_ts TIMESTAMP;
    v_attempt_cnt INT;
    v_cheat_cnt INT := 0;
    v_questions JSONB;
    v_saved JSONB;
    v_ident TEXT := lower(trim(coalesce(p_nis, '')));
    v_code TEXT := upper(trim(coalesce(p_access_code, '')));
    v_fp TEXT := trim(coalesce(p_device_fp, ''));
BEGIN
    IF v_code = '' OR length(v_ident) < 2 THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'message', 'Nama/NIS (minimal 2 karakter) dan Kode Akses siswa wajib diisi.'
        );
    END IF;

    IF length(v_fp) < 8 THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'message', 'Identitas perangkat tidak valid. Muat ulang halaman ujian.'
        );
    END IF;

    SELECT * INTO v_student
    FROM public.students
    WHERE deleted_at IS NULL
      AND lower(coalesce(status, 'aktif')) IN ('aktif', 'active')
      AND trim(coalesce(access_code, '')) <> ''
      AND upper(trim(access_code)) = v_code
      AND (
          (trim(coalesce(nis, '')) <> '' AND lower(trim(nis)) = v_ident)
          OR lower(trim(coalesce(name, ''))) = v_ident
          OR position(v_ident IN lower(trim(coalesce(name, '')))) > 0
      )
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Nama/NIS, Kode Akses, atau Token ujian tidak valid.');
    END IF;

    SELECT * INTO v_exam
    FROM public.cbt_exams
    WHERE upper(trim(token)) = upper(trim(coalesce(p_exam_token, '')))
      AND status = 'Aktif'
      AND deleted_at IS NULL
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Nama/NIS, Kode Akses, atau Token ujian tidak valid.');
    END IF;

    IF array_length(v_exam.target_class_ids, 1) IS NOT NULL
       AND (v_student.class_id IS NULL OR NOT (v_student.class_id = ANY(v_exam.target_class_ids))) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Kelas Anda tidak terdaftar pada ujian ini.');
    END IF;

    v_now_local := NOW() AT TIME ZONE coalesce(NULLIF(v_exam.timezone, ''), 'Asia/Jakarta');
    v_start_ts := v_exam.exam_date + v_exam.start_time;
    v_end_ts := v_exam.exam_date + v_exam.end_time;
    IF v_now_local < v_start_ts THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Ujian belum dimulai sesuai jadwal.');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext(v_exam.id::text || ':' || v_student.id::text));

    IF EXISTS (
        SELECT 1 FROM public.cbt_student_sessions
        WHERE student_id = v_student.id
          AND exam_id = v_exam.id
          AND expires_at > NOW()
          AND device_fingerprint IS DISTINCT FROM v_fp
    ) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akun ujian Anda masih aktif di perangkat lain. Minta Guru/Pengawas untuk Reset Login.');
    END IF;

    -- Check for an existing IN_PROGRESS attempt BEFORE enforcing v_now_local > v_end_ts
    -- so students with teacher-granted +15m deadline extensions can reload/resume cleanly.
    SELECT * INTO v_part
    FROM public.cbt_participants
    WHERE exam_id = v_exam.id AND student_id = v_student.id AND status = 'IN_PROGRESS'
    ORDER BY attempt_number DESC
    LIMIT 1;

    -- Auto-finalize expired IN_PROGRESS attempt instead of returning questions with remaining_seconds=0
    IF FOUND AND NOW() > v_part.server_deadline + INTERVAL '30 seconds' THEN
        PERFORM public.cbt_internal_finalize_submission(v_part.id, 'SUBMITTED');
        v_part.id := NULL;
    END IF;

    -- Reject if schedule window has ended AND student has no active IN_PROGRESS attempt with server_deadline > NOW()
    IF NOT (v_part.id IS NOT NULL AND v_part.server_deadline > NOW())
       AND v_now_local > v_end_ts THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Batas waktu jadwal ujian telah berakhir.');
    END IF;

    IF v_part.id IS NULL THEN
        SELECT count(*) INTO v_attempt_cnt
        FROM public.cbt_participants
        WHERE exam_id = v_exam.id AND student_id = v_student.id;

        IF v_attempt_cnt >= v_exam.max_attempts THEN
            RETURN jsonb_build_object('success', FALSE, 'message', 'Waktu percobaan sebelumnya telah habis dan seluruh kesempatan ujian sudah selesai.');
        END IF;

        INSERT INTO public.cbt_participants (
            exam_id, student_id, class_id, attempt_number,
            status, started_at, server_deadline
        )
        VALUES (
            v_exam.id, v_student.id, v_student.class_id, v_attempt_cnt + 1,
            'IN_PROGRESS', NOW(),
            LEAST(
                NOW() + make_interval(mins => v_exam.duration_minutes),
                (v_end_ts AT TIME ZONE coalesce(NULLIF(v_exam.timezone, ''), 'Asia/Jakarta'))
            )
        )
        RETURNING * INTO v_part;
    END IF;

    DELETE FROM public.cbt_student_sessions WHERE student_id = v_student.id AND exam_id = v_exam.id;
    v_session_token := encode(gen_random_bytes(24), 'hex');
    INSERT INTO public.cbt_student_sessions (token, student_id, exam_id, device_fingerprint, expires_at)
    VALUES (v_session_token, v_student.id, v_exam.id, v_fp, NOW() + INTERVAL '6 hours');

    SELECT coalesce(jsonb_agg(
        jsonb_build_object(
            'question_id', eq.question_id,
            'order_number', eq.order_number,
            'question_type', eq.question_snapshot->>'question_type',
            'question_text', eq.question_snapshot->>'question_text',
            'question_image_url', coalesce(eq.question_snapshot->>'question_image_url', ''),
            'weight', coalesce((eq.question_snapshot->>'weight')::numeric, 1),
            'options', coalesce((
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'option_label', o.val->>'option_label',
                        'option_text', coalesce(o.val->>'option_text', ''),
                        'option_image_url', coalesce(o.val->>'option_image_url', ''),
                        'pair_text', ''
                    )
                    ORDER BY CASE
                        WHEN v_exam.randomize_options
                             AND (eq.question_snapshot->>'question_type') IN ('PG', 'PGK')
                        THEN md5(v_part.id::text || eq.question_id::text || coalesce(o.val->>'option_label', ''))
                        ELSE lpad(o.ord::text, 6, '0')
                    END
                )
                FROM jsonb_array_elements(coalesce(eq.question_snapshot->'options', '[]'::jsonb)) WITH ORDINALITY AS o(val, ord)
            ), '[]'::jsonb),
            'pair_choices', CASE
                WHEN (eq.question_snapshot->>'question_type') = 'MENJODOHKAN' THEN coalesce((
                    SELECT jsonb_agg(p.pair_val ORDER BY md5(v_part.id::text || eq.question_id::text || p.pair_val))
                    FROM (
                        SELECT DISTINCT trim(coalesce(o->>'pair_text', '')) AS pair_val
                        FROM jsonb_array_elements(coalesce(eq.question_snapshot->'options', '[]'::jsonb)) o
                        WHERE trim(coalesce(o->>'pair_text', '')) <> ''
                    ) p
                ), '[]'::jsonb)
                ELSE '[]'::jsonb
            END
        ) ORDER BY CASE WHEN v_exam.randomize_questions THEN md5(v_part.id::text || eq.question_id::text) ELSE lpad(eq.order_number::text, 6, '0') END
    ), '[]'::jsonb)
    INTO v_questions
    FROM public.cbt_exam_questions eq
    WHERE eq.exam_id = v_exam.id;

    SELECT coalesce(jsonb_object_agg(
        a.question_id::text,
        jsonb_build_object('answer', a.student_answer, 'is_doubt', a.is_doubt)
    ), '{}'::jsonb)
    INTO v_saved
    FROM public.cbt_answers a
    WHERE a.participant_id = v_part.id;

    SELECT count(*) INTO v_cheat_cnt FROM public.cbt_cheat_logs WHERE participant_id = v_part.id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'session_token', v_session_token,
        'participant_id', v_part.id,
        'student', jsonb_build_object('id', v_student.id, 'name', v_student.name, 'nis', coalesce(v_student.nis, '')),
        'exam', jsonb_build_object(
            'id', v_exam.id,
            'title', v_exam.title,
            'subject', v_exam.subject,
            'duration_minutes', v_exam.duration_minutes,
            'max_cheat_violations', v_exam.max_cheat_violations,
            'min_submit_minutes', v_exam.min_submit_minutes
        ),
        'remaining_seconds', GREATEST(0, floor(extract(epoch FROM (v_part.server_deadline - NOW())))::int),
        'cheat_count', v_cheat_cnt,
        'questions', v_questions,
        'saved_answers', v_saved
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Harden `cbt_student_save_answers_batch` (#18 MEDIUM: FOR SHARE on cbt_participants)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cbt_student_save_answers_batch(
    p_session_token TEXT,
    p_participant_id UUID,
    p_answers JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_sess public.cbt_student_sessions%ROWTYPE;
    v_part public.cbt_participants%ROWTYPE;
    v_exam_active BOOLEAN := FALSE;
    v_saved_cnt INT := 0;
BEGIN
    IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'array' THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Format payload jawaban tidak valid.');
    END IF;

    IF jsonb_array_length(p_answers) > 200 THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Terlalu banyak jawaban dalam satu batch (maksimal 200).');
    END IF;

    SELECT * INTO v_sess
    FROM public.cbt_student_sessions
    WHERE token = p_session_token AND expires_at > NOW()
    LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'SESSION_EXPIRED', 'message', 'Sesi berakhir. Silakan login ulang.');
    END IF;

    -- FOR SHARE allows concurrent autosaves while coordinating cleanly with FOR UPDATE finalization
    SELECT * INTO v_part
    FROM public.cbt_participants
    WHERE id = p_participant_id AND student_id = v_sess.student_id AND exam_id = v_sess.exam_id
    FOR SHARE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Data peserta tidak ditemukan.');
    END IF;

    IF v_part.status <> 'IN_PROGRESS' THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'EXAM_CLOSED', 'message', 'Ujian sudah dikumpulkan.');
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.cbt_exams
        WHERE id = v_part.exam_id AND status = 'Aktif' AND deleted_at IS NULL
    ) INTO v_exam_active;
    IF NOT v_exam_active THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'EXAM_CLOSED', 'message', 'Ujian telah ditutup oleh guru.');
    END IF;

    IF NOW() > v_part.server_deadline + INTERVAL '30 seconds' THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'TIME_EXPIRED', 'message', 'Waktu pengerjaan telah habis.');
    END IF;

    WITH parsed AS (
        SELECT DISTINCT ON (eq.question_id)
            eq.question_id AS qid,
            elem.val->'answer' AS ans,
            coalesce((elem.val->>'is_doubt')::boolean, FALSE) AS is_doubt
        FROM jsonb_array_elements(p_answers) WITH ORDINALITY AS elem(val, ord)
        JOIN public.cbt_exam_questions eq
          ON eq.exam_id = v_part.exam_id
         AND (elem.val->>'question_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         AND eq.question_id = (elem.val->>'question_id')::uuid
        WHERE octet_length(coalesce((elem.val->'answer')::text, '')) <= 16384
        ORDER BY eq.question_id, elem.ord DESC
    ),
    upserted AS (
        INSERT INTO public.cbt_answers (
            participant_id, exam_id, student_id, question_id,
            student_answer, is_doubt, updated_at
        )
        SELECT v_part.id, v_part.exam_id, v_part.student_id, parsed.qid, parsed.ans, parsed.is_doubt, NOW()
        FROM parsed
        ON CONFLICT (participant_id, question_id) DO UPDATE
        SET student_answer = EXCLUDED.student_answer,
            is_doubt = EXCLUDED.is_doubt,
            updated_at = NOW()
        RETURNING 1
    )
    SELECT count(*) INTO v_saved_cnt FROM upserted;

    RETURN jsonb_build_object(
        'success', TRUE,
        'saved_count', v_saved_cnt,
        'remaining_seconds', GREATEST(0, floor(extract(epoch FROM (v_part.server_deadline - NOW())))::int)
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Harden All 6 Teacher CBT RPCs (#3, #4, #5, #18, #19)
-- -----------------------------------------------------------------------------

-- 5a. `cbt_teacher_sync_results_to_academic_records`
CREATE OR REPLACE FUNCTION public.cbt_teacher_sync_results_to_academic_records(
    p_exam_id UUID,
    p_assessment_name TEXT DEFAULT NULL,
    p_semester_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_exam public.cbt_exams%ROWTYPE;
    v_semester public.semesters%ROWTYPE;
    v_rec RECORD;
    v_synced INT := 0;
    v_assess TEXT;
    v_subject TEXT;
    v_sem UUID;
    v_existing_id UUID;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Autentikasi guru diperlukan.');
    END IF;

    IF NOT public.is_approved_staff(v_uid) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akun Anda belum disetujui sebagai staf/guru aktif.');
    END IF;

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = p_exam_id AND deleted_at IS NULL LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Data ujian tidak ditemukan.');
    END IF;

    IF v_exam.user_id <> v_uid AND NOT public.cbt_internal_is_admin(v_uid) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akses ditolak untuk ujian ini.');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('cbt_sync:' || p_exam_id::text));

    v_subject := btrim(v_exam.subject);
    v_assess := btrim(coalesce(NULLIF(btrim(p_assessment_name), ''), v_exam.title));
    v_sem := coalesce(p_semester_id, v_exam.semester_id);

    -- Fallback to active semester when neither argument nor exam provides one
    IF v_sem IS NULL THEN
        SELECT id INTO v_sem
        FROM public.semesters
        WHERE is_active = TRUE
          AND deleted_at IS NULL
        ORDER BY start_date DESC
        LIMIT 1;
    END IF;

    IF v_sem IS NULL THEN
        RAISE EXCEPTION 'Semester aktif tidak ditemukan. Pilih semester terlebih dahulu sebelum sinkronisasi nilai CBT.'
            USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_semester
    FROM public.semesters
    WHERE id = v_sem
      AND deleted_at IS NULL
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Semester yang dipilih tidak ditemukan atau sudah dihapus.'
            USING ERRCODE = 'P0001';
    END IF;

    IF coalesce(v_semester.is_locked, FALSE) THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'message', 'Semester "' || v_semester.name || '" sedang dikunci. Sinkronisasi nilai CBT ditolak.'
        );
    END IF;

    -- Pick highest score across ALL attempts for any student who has at least one unsynced result
    FOR v_rec IN
        SELECT DISTINCT ON (r.student_id) r.*
        FROM public.cbt_results r
        WHERE r.exam_id = p_exam_id
          AND EXISTS (
              SELECT 1 FROM public.cbt_results u
              WHERE u.exam_id = p_exam_id
                AND u.student_id = r.student_id
                AND u.synced_to_academic_records = FALSE
          )
        ORDER BY r.student_id, r.final_grade DESC, r.submitted_at DESC
    LOOP
        -- Match uq_academic_records_live_assessment exactly (no user_id filter) to prevent 23505 collisions
        SELECT id INTO v_existing_id
        FROM public.academic_records
        WHERE student_id = v_rec.student_id
          AND lower(btrim(subject)) = lower(v_subject)
          AND lower(btrim(assessment_name)) = lower(v_assess)
          AND semester_id IS NOT DISTINCT FROM v_sem
          AND deleted_at IS NULL
        FOR UPDATE
        LIMIT 1;

        IF v_existing_id IS NOT NULL THEN
            UPDATE public.academic_records
            SET score = round(v_rec.final_grade)::int,
                notes = 'Diperbarui otomatis dari CBT (' || v_exam.title || ')'
            WHERE id = v_existing_id;
        ELSE
            INSERT INTO public.academic_records (
                student_id, subject, assessment_name, score, semester_id, user_id, notes
            )
            VALUES (
                v_rec.student_id, v_subject, v_assess,
                round(v_rec.final_grade)::int, v_sem, v_exam.user_id,
                'Disinkronkan otomatis dari CBT (' || v_exam.title || ')'
            )
            ON CONFLICT (student_id, lower(btrim(subject)), lower(btrim(assessment_name)), semester_id)
            WHERE deleted_at IS NULL
            DO UPDATE SET
                score = EXCLUDED.score,
                notes = 'Diperbarui otomatis dari CBT (' || v_exam.title || ')';
        END IF;

        UPDATE public.cbt_results
        SET synced_to_academic_records = TRUE
        WHERE exam_id = p_exam_id AND student_id = v_rec.student_id;

        v_synced := v_synced + 1;
    END LOOP;

    RETURN jsonb_build_object('success', TRUE, 'synced_count', v_synced, 'semester_id', v_sem);
END;
$$;

-- 5b. `cbt_teacher_grade_essay` (#4 HIGH + #18 MEDIUM: is_approved_staff + FOR UPDATE on cbt_participants)
CREATE OR REPLACE FUNCTION public.cbt_teacher_grade_essay(
    p_answer_id UUID,
    p_score NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_participant_id UUID;
    v_ans public.cbt_answers%ROWTYPE;
    v_exam public.cbt_exams%ROWTYPE;
    v_clamped NUMERIC;
    v_tot_obt NUMERIC := 0;
    v_tot_max NUMERIC := 0;
    v_final NUMERIC := 0;
    v_passed BOOLEAN := FALSE;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Autentikasi guru diperlukan.');
    END IF;

    IF NOT public.is_approved_staff(v_uid) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akun Anda belum disetujui sebagai staf/guru aktif.');
    END IF;

    SELECT participant_id INTO v_participant_id
    FROM public.cbt_answers
    WHERE id = p_answer_id
    LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Jawaban essay tidak ditemukan.');
    END IF;

    -- Lock parent participant row first to serialize concurrent essay grading and match finalization lock order
    PERFORM 1
    FROM public.cbt_participants
    WHERE id = v_participant_id
    FOR UPDATE;

    SELECT * INTO v_ans FROM public.cbt_answers WHERE id = p_answer_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Jawaban essay tidak ditemukan.');
    END IF;

    IF v_ans.is_correct <> 'MANUAL' THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Hanya soal bertipe Essay (MANUAL) yang dapat dinilai manual.');
    END IF;

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = v_ans.exam_id LIMIT 1;
    IF NOT FOUND OR (v_exam.user_id <> v_uid AND NOT public.cbt_internal_is_admin(v_uid)) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akses ditolak untuk menilai jawaban ini.');
    END IF;

    v_clamped := LEAST(GREATEST(coalesce(p_score, 0), 0), GREATEST(coalesce(v_ans.max_score, 0), 0));

    UPDATE public.cbt_answers
    SET score_obtained = round(v_clamped, 2),
        updated_at = NOW()
    WHERE id = p_answer_id;

    SELECT coalesce(sum(score_obtained), 0), coalesce(sum(max_score), 0)
    INTO v_tot_obt, v_tot_max
    FROM public.cbt_answers
    WHERE participant_id = v_ans.participant_id;

    IF v_tot_max > 0 THEN
        v_final := round((v_tot_obt / v_tot_max) * 100, 2);
    END IF;
    v_passed := (v_final >= coalesce(v_exam.kkm, 75));

    UPDATE public.cbt_results
    SET total_score_obtained = round(v_tot_obt, 2),
        total_max_score = round(v_tot_max, 2),
        final_grade = v_final,
        is_passed = v_passed,
        synced_to_academic_records = FALSE
    WHERE participant_id = v_ans.participant_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'score_obtained', round(v_clamped, 2),
        'final_grade', v_final,
        'is_passed', v_passed
    );
END;
$$;

-- 5c. `cbt_teacher_force_submit_participant` (#4 HIGH: is_approved_staff)
CREATE OR REPLACE FUNCTION public.cbt_teacher_force_submit_participant(
    p_participant_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_part public.cbt_participants%ROWTYPE;
    v_exam public.cbt_exams%ROWTYPE;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Autentikasi guru diperlukan.');
    END IF;

    IF NOT public.is_approved_staff(v_uid) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akun Anda belum disetujui sebagai staf/guru aktif.');
    END IF;

    SELECT * INTO v_part FROM public.cbt_participants WHERE id = p_participant_id LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Data peserta tidak ditemukan.');
    END IF;

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = v_part.exam_id LIMIT 1;
    IF NOT FOUND OR (v_exam.user_id <> v_uid AND NOT public.cbt_internal_is_admin(v_uid)) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akses ditolak untuk peserta ini.');
    END IF;

    DELETE FROM public.cbt_student_sessions
    WHERE student_id = v_part.student_id AND exam_id = v_part.exam_id;

    RETURN public.cbt_internal_finalize_submission(p_participant_id, 'FORCE_SUBMITTED');
END;
$$;

-- 5d. `cbt_teacher_get_item_analysis` (#4 HIGH: is_approved_staff)
CREATE OR REPLACE FUNCTION public.cbt_teacher_get_item_analysis(p_exam_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_exam public.cbt_exams%ROWTYPE;
    v_total INT;
    v_group INT;
    v_rows JSONB;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Autentikasi guru diperlukan.');
    END IF;

    IF NOT public.is_approved_staff(v_uid) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akun Anda belum disetujui sebagai staf/guru aktif.');
    END IF;

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = p_exam_id AND deleted_at IS NULL LIMIT 1;
    IF NOT FOUND OR (v_exam.user_id <> v_uid AND NOT public.cbt_internal_is_admin(v_uid)) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akses ditolak untuk ujian ini.');
    END IF;

    WITH best_res AS (
        SELECT DISTINCT ON (student_id) participant_id, final_grade
        FROM public.cbt_results
        WHERE exam_id = p_exam_id
        ORDER BY student_id, final_grade DESC, submitted_at DESC
    )
    SELECT count(*) INTO v_total FROM best_res;

    IF v_total = 0 THEN
        RETURN jsonb_build_object('success', TRUE, 'rows', '[]'::jsonb);
    END IF;

    v_group := GREATEST(1, round(v_total * 0.27)::int);

    WITH best_res AS (
        SELECT DISTINCT ON (student_id) participant_id, final_grade
        FROM public.cbt_results
        WHERE exam_id = p_exam_id
        ORDER BY student_id, final_grade DESC, submitted_at DESC
    ),
    ranked AS (
        SELECT
            participant_id,
            row_number() OVER (ORDER BY final_grade DESC) AS rn_desc,
            row_number() OVER (ORDER BY final_grade ASC) AS rn_asc
        FROM best_res
    ),
    stats AS (
        SELECT
            eq.order_number,
            eq.question_id,
            coalesce(eq.question_snapshot->>'question_type', 'PG') AS question_type,
            coalesce(eq.question_snapshot->>'question_text', '-') AS question_text,
            count(*) FILTER (
                WHERE a.is_correct = 'TRUE'
                   OR (a.is_correct = 'MANUAL' AND a.max_score > 0 AND a.score_obtained >= a.max_score * 0.75)
            ) AS correct_all,
            count(*) FILTER (
                WHERE r.rn_desc <= v_group
                  AND (a.is_correct = 'TRUE' OR (a.is_correct = 'MANUAL' AND a.max_score > 0 AND a.score_obtained >= a.max_score * 0.75))
            ) AS upper_correct,
            count(*) FILTER (
                WHERE r.rn_asc <= v_group
                  AND (a.is_correct = 'TRUE' OR (a.is_correct = 'MANUAL' AND a.max_score > 0 AND a.score_obtained >= a.max_score * 0.75))
            ) AS lower_correct
        FROM public.cbt_exam_questions eq
        LEFT JOIN ranked r ON TRUE
        LEFT JOIN public.cbt_answers a
               ON a.participant_id = r.participant_id AND a.question_id = eq.question_id
        WHERE eq.exam_id = p_exam_id
        GROUP BY eq.order_number, eq.question_id, eq.question_snapshot
        ORDER BY eq.order_number ASC
    )
    SELECT coalesce(jsonb_agg(
        jsonb_build_object(
            'order_number', s.order_number,
            'question_id', s.question_id,
            'question_type', s.question_type,
            'question_text', s.question_text,
            'total_participants', v_total,
            'correct_count', s.correct_all,
            'difficulty_p', round(s.correct_all::numeric / v_total, 2),
            'difficulty_label', CASE
                WHEN (s.correct_all::numeric / v_total) > 0.7 THEN 'Mudah'
                WHEN (s.correct_all::numeric / v_total) >= 0.3 THEN 'Sedang'
                ELSE 'Sukar'
            END,
            'discrimination_d', round((s.upper_correct - s.lower_correct)::numeric / v_group, 2),
            'discrimination_label', CASE
                WHEN ((s.upper_correct - s.lower_correct)::numeric / v_group) >= 0.4 THEN 'Sangat Baik'
                WHEN ((s.upper_correct - s.lower_correct)::numeric / v_group) >= 0.3 THEN 'Baik'
                WHEN ((s.upper_correct - s.lower_correct)::numeric / v_group) >= 0.2 THEN 'Cukup'
                WHEN ((s.upper_correct - s.lower_correct)::numeric / v_group) >= 0 THEN 'Revisi'
                ELSE 'Buang'
            END
        ) ORDER BY s.order_number
    ), '[]'::jsonb)
    INTO v_rows
    FROM stats s;

    RETURN jsonb_build_object('success', TRUE, 'rows', v_rows);
END;
$$;

-- 5e. `cbt_teacher_finalize_expired_participants` (#4 HIGH: is_approved_staff)
CREATE OR REPLACE FUNCTION public.cbt_teacher_finalize_expired_participants(p_exam_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_exam public.cbt_exams%ROWTYPE;
    v_pid UUID;
    v_cnt INT := 0;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Autentikasi guru diperlukan.');
    END IF;

    IF NOT public.is_approved_staff(v_uid) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akun Anda belum disetujui sebagai staf/guru aktif.');
    END IF;

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = p_exam_id AND deleted_at IS NULL LIMIT 1;
    IF NOT FOUND OR (v_exam.user_id <> v_uid AND NOT public.cbt_internal_is_admin(v_uid)) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akses ditolak.');
    END IF;

    FOR v_pid IN
        SELECT id FROM public.cbt_participants
        WHERE exam_id = p_exam_id
          AND status = 'IN_PROGRESS'
          AND server_deadline <= NOW()
    LOOP
        PERFORM public.cbt_internal_finalize_submission(v_pid, 'FORCE_SUBMITTED');
        v_cnt := v_cnt + 1;
    END LOOP;

    RETURN jsonb_build_object('success', TRUE, 'finalized_count', v_cnt);
END;
$$;

-- 5f. `cbt_teacher_extend_participant_deadline` (#4 HIGH: is_approved_staff)
CREATE OR REPLACE FUNCTION public.cbt_teacher_extend_participant_deadline(
    p_participant_id UUID,
    p_extra_minutes INT DEFAULT 15
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_part public.cbt_participants%ROWTYPE;
    v_exam public.cbt_exams%ROWTYPE;
    v_mins INT := LEAST(GREATEST(coalesce(p_extra_minutes, 15), 1), 120);
    v_new_deadline TIMESTAMPTZ;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Autentikasi guru diperlukan.');
    END IF;

    IF NOT public.is_approved_staff(v_uid) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akun Anda belum disetujui sebagai staf/guru aktif.');
    END IF;

    SELECT * INTO v_part FROM public.cbt_participants WHERE id = p_participant_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Peserta tidak ditemukan.');
    END IF;
    IF v_part.status <> 'IN_PROGRESS' THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Peserta sudah selesai ujian.');
    END IF;

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = v_part.exam_id LIMIT 1;
    IF NOT FOUND OR (v_exam.user_id <> v_uid AND NOT public.cbt_internal_is_admin(v_uid)) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akses ditolak.');
    END IF;

    v_new_deadline := GREATEST(v_part.server_deadline, NOW()) + make_interval(mins => v_mins);
    UPDATE public.cbt_participants SET server_deadline = v_new_deadline WHERE id = p_participant_id;

    RETURN jsonb_build_object('success', TRUE, 'server_deadline', v_new_deadline, 'extra_minutes', v_mins);
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Enforce `public.is_approved_staff((SELECT auth.uid()))` on All 10 CBT Tables (#4 HIGH)
--    (Student exam flow uses SECURITY DEFINER RPCs and remains fully intact.)
-- -----------------------------------------------------------------------------

-- 6.1 public.cbt_question_banks
DROP POLICY IF EXISTS "cbt_banks_teacher_all" ON public.cbt_question_banks;
CREATE POLICY "cbt_banks_teacher_all" ON public.cbt_question_banks
    FOR ALL TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
    );

-- 6.2 public.cbt_questions
DROP POLICY IF EXISTS "cbt_questions_teacher_all" ON public.cbt_questions;
CREATE POLICY "cbt_questions_teacher_all" ON public.cbt_questions
    FOR ALL TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
    );

-- 6.3 public.cbt_question_options
DROP POLICY IF EXISTS "cbt_options_teacher_all" ON public.cbt_question_options;
CREATE POLICY "cbt_options_teacher_all" ON public.cbt_question_options
    FOR ALL TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.cbt_questions q
            WHERE q.id = cbt_question_options.question_id
              AND (q.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.cbt_questions q
            WHERE q.id = cbt_question_options.question_id
              AND (q.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

-- 6.4 public.cbt_exams
DROP POLICY IF EXISTS "cbt_exams_teacher_all" ON public.cbt_exams;
CREATE POLICY "cbt_exams_teacher_all" ON public.cbt_exams
    FOR ALL TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
    );

-- 6.5 public.cbt_exam_questions
DROP POLICY IF EXISTS "cbt_exam_questions_teacher_all" ON public.cbt_exam_questions;
CREATE POLICY "cbt_exam_questions_teacher_all" ON public.cbt_exam_questions
    FOR ALL TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_exam_questions.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_exam_questions.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

-- 6.6 public.cbt_student_sessions
DROP POLICY IF EXISTS "cbt_sessions_teacher_manage" ON public.cbt_student_sessions;
CREATE POLICY "cbt_sessions_teacher_manage" ON public.cbt_student_sessions
    FOR ALL TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_student_sessions.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_student_sessions.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

-- 6.7 public.cbt_participants
DROP POLICY IF EXISTS "cbt_participants_teacher_all" ON public.cbt_participants;
CREATE POLICY "cbt_participants_teacher_all" ON public.cbt_participants
    FOR ALL TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_participants.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_participants.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

-- 6.8 public.cbt_answers
DROP POLICY IF EXISTS "cbt_answers_teacher_all" ON public.cbt_answers;
CREATE POLICY "cbt_answers_teacher_all" ON public.cbt_answers
    FOR ALL TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_answers.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_answers.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

-- 6.9 public.cbt_results
DROP POLICY IF EXISTS "cbt_results_teacher_all" ON public.cbt_results;
CREATE POLICY "cbt_results_teacher_all" ON public.cbt_results
    FOR ALL TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_results.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_results.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

-- 6.10 public.cbt_cheat_logs
DROP POLICY IF EXISTS "cbt_cheat_logs_teacher_select" ON public.cbt_cheat_logs;
CREATE POLICY "cbt_cheat_logs_teacher_select" ON public.cbt_cheat_logs
    FOR SELECT TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_cheat_logs.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

-- -----------------------------------------------------------------------------
-- 7. Enforce `public.is_approved_staff((SELECT auth.uid()))` on `cbt_media` Storage (#4 HIGH)
--    (Bucket stays `public = TRUE` so direct CDN image URLs work for students.)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "cbt_media_public_read" ON storage.objects;

DROP POLICY IF EXISTS "cbt_media_auth_select_own" ON storage.objects;
CREATE POLICY "cbt_media_auth_select_own" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'cbt_media'
        AND public.is_approved_staff((SELECT auth.uid()))
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS "cbt_media_auth_insert" ON storage.objects;
CREATE POLICY "cbt_media_auth_insert" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'cbt_media'
        AND public.is_approved_staff((SELECT auth.uid()))
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
        AND (storage.foldername(name))[2] IN ('question', 'option')
        AND name !~ '(^|/)\.\.(/|$)'
    );

DROP POLICY IF EXISTS "cbt_media_auth_update" ON storage.objects;
CREATE POLICY "cbt_media_auth_update" ON storage.objects
    FOR UPDATE TO authenticated
    USING (
        bucket_id = 'cbt_media'
        AND public.is_approved_staff((SELECT auth.uid()))
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    )
    WITH CHECK (
        bucket_id = 'cbt_media'
        AND public.is_approved_staff((SELECT auth.uid()))
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
        AND (storage.foldername(name))[2] IN ('question', 'option')
        AND name !~ '(^|/)\.\.(/|$)'
    );

DROP POLICY IF EXISTS "cbt_media_auth_delete" ON storage.objects;
CREATE POLICY "cbt_media_auth_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'cbt_media'
        AND public.is_approved_staff((SELECT auth.uid()))
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

-- -----------------------------------------------------------------------------
-- 8. Privilege Lockdown (Preserve Anon Student RPCs & Restrict Teacher/Internal RPCs)
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.cbt_internal_grade_question(JSONB, JSONB) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_student_start_exam(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cbt_student_start_exam(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_student_save_answers_batch(TEXT, UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cbt_student_save_answers_batch(TEXT, UUID, JSONB) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_student_submit_exam(TEXT, UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cbt_student_submit_exam(TEXT, UUID, JSONB) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_teacher_sync_results_to_academic_records(UUID, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_sync_results_to_academic_records(UUID, TEXT, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cbt_teacher_grade_essay(UUID, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_grade_essay(UUID, NUMERIC) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cbt_teacher_force_submit_participant(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_force_submit_participant(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cbt_teacher_get_item_analysis(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_get_item_analysis(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cbt_teacher_finalize_expired_participants(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_finalize_expired_participants(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cbt_teacher_extend_participant_deadline(UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_extend_participant_deadline(UUID, INT) TO authenticated, service_role;
