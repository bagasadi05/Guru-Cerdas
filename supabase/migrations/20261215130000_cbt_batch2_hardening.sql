-- =============================================================================
-- Migration: 20261215130000_cbt_batch2_hardening.sql
-- Date     : 2026-12-15
-- Project  : Guru-Cerdas (CBT Production Readiness Batch 2 — SQL Hardening)
-- Fixes    :
--   1. [#20 MEDIUM] Harden `cbt_student_start_exam` for student login disambiguation:
--      - Normalize student name/NIS input with `regexp_replace(btrim(...), '\s+', ' ', 'g')`.
--      - Look up active exam first and filter student lookup by `v_exam.target_class_ids`
--        when `array_length(v_exam.target_class_ids, 1) > 0`.
--      - Deterministic `ORDER BY` + `LIMIT 2` ambiguity check; if >1 distinct student
--        matches, return a clear disambiguation error asking the student to use NIS.
--   2. [#34 LOW] Operational DB hardening:
--      - Add 60-second grace period (`NOW() > server_deadline + INTERVAL '60 seconds'`)
--        to `cbt_teacher_finalize_expired_participants`.
--      - Harden `cbt_internal_grade_question` to safely handle empty, null, or
--        malformed `MENJODOHKAN` / `BENAR_SALAH` payloads (and weight) without throwing.
--      - Add idempotent `cbt_teacher_reopen_participant(p_participant_id UUID, p_extra_minutes INTEGER DEFAULT 15)`
--        RPC guarded with `public.is_approved_staff(auth.uid())`, `FOR UPDATE`,
--        reopening status to `IN_PROGRESS`, extending `server_deadline`, and
--        cleaning up stale `cbt_results` / `cbt_student_sessions` rows.
--   3. [#35 LOW] KKM rounding consistency in `cbt_teacher_sync_results_to_academic_records`:
--      - Consistent `ROUND(..., 0)::INTEGER` score and passing threshold comparison
--        when syncing `cbt_results` into `academic_records` (preserving Batch 1's
--        semester fallback, `is_locked` check, and `uq_academic_records_live_assessment`).
-- Nature   : IDEMPOTENT (safe to re-run).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Harden `cbt_student_start_exam` (#20 MEDIUM: Disambiguation & Class Filter)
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
    v_ident TEXT := lower(regexp_replace(btrim(coalesce(p_nis, '')), '\s+', ' ', 'g'));
    v_code TEXT := upper(btrim(coalesce(p_access_code, '')));
    v_fp TEXT := btrim(coalesce(p_device_fp, ''));
    v_matched_ids UUID[];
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

    SELECT * INTO v_exam
    FROM public.cbt_exams
    WHERE upper(btrim(token)) = upper(btrim(coalesce(p_exam_token, '')))
      AND status = 'Aktif'
      AND deleted_at IS NULL
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Nama/NIS, Kode Akses, atau Token ujian tidak valid.');
    END IF;

    -- Filter by target_class_ids (UUID[]) when configured, with deterministic ordering + LIMIT 2 check
    SELECT coalesce(array_agg(m.id), ARRAY[]::uuid[])
    INTO v_matched_ids
    FROM (
        SELECT s.id
        FROM public.students s
        WHERE s.deleted_at IS NULL
          AND lower(coalesce(s.status, 'aktif')) IN ('aktif', 'active')
          AND btrim(coalesce(s.access_code, '')) <> ''
          AND upper(btrim(s.access_code)) = v_code
          AND (
              coalesce(array_length(v_exam.target_class_ids, 1), 0) = 0
              OR s.class_id = ANY(v_exam.target_class_ids)
          )
          AND (
              (btrim(coalesce(s.nis, '')) <> '' AND lower(btrim(s.nis)) = v_ident)
              OR lower(regexp_replace(btrim(coalesce(s.name, '')), '\s+', ' ', 'g')) = v_ident
              OR position(v_ident IN lower(regexp_replace(btrim(coalesce(s.name, '')), '\s+', ' ', 'g'))) > 0
          )
        ORDER BY
            CASE
                WHEN btrim(coalesce(s.nis, '')) <> '' AND lower(btrim(s.nis)) = v_ident THEN 0
                WHEN lower(regexp_replace(btrim(coalesce(s.name, '')), '\s+', ' ', 'g')) = v_ident THEN 1
                ELSE 2
            END ASC,
            s.created_at ASC NULLS LAST,
            s.id ASC
        LIMIT 2
    ) m;

    IF coalesce(array_length(v_matched_ids, 1), 0) = 0 THEN
        IF coalesce(array_length(v_exam.target_class_ids, 1), 0) > 0 AND EXISTS (
            SELECT 1
            FROM public.students s
            WHERE s.deleted_at IS NULL
              AND lower(coalesce(s.status, 'aktif')) IN ('aktif', 'active')
              AND btrim(coalesce(s.access_code, '')) <> ''
              AND upper(btrim(s.access_code)) = v_code
              AND (
                  (btrim(coalesce(s.nis, '')) <> '' AND lower(btrim(s.nis)) = v_ident)
                  OR lower(regexp_replace(btrim(coalesce(s.name, '')), '\s+', ' ', 'g')) = v_ident
                  OR position(v_ident IN lower(regexp_replace(btrim(coalesce(s.name, '')), '\s+', ' ', 'g'))) > 0
              )
        ) THEN
            RETURN jsonb_build_object('success', FALSE, 'message', 'Kelas Anda tidak terdaftar pada ujian ini.');
        END IF;

        RETURN jsonb_build_object('success', FALSE, 'message', 'Nama/NIS, Kode Akses, atau Token ujian tidak valid.');
    END IF;

    IF array_length(v_matched_ids, 1) > 1 THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'code', 'AMBIGUOUS_STUDENT',
            'message', 'Ditemukan lebih dari satu siswa yang cocok dengan nama tersebut. Silakan login menggunakan NIS Anda.'
        );
    END IF;

    SELECT * INTO v_student
    FROM public.students
    WHERE id = v_matched_ids[1]
    LIMIT 1;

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
            'min_submit_minutes', v_exam.min_submit_minutes,
            'randomize_options', COALESCE(v_exam.randomize_options, FALSE)
        ),
        'remaining_seconds', GREATEST(0, floor(extract(epoch FROM (v_part.server_deadline - NOW())))::int),
        'cheat_count', v_cheat_cnt,
        'questions', v_questions,
        'saved_answers', v_saved
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Harden `cbt_internal_grade_question` (#34 LOW: safe MENJODOHKAN/BENAR_SALAH)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cbt_internal_grade_question(p_snap JSONB, p_stu_ans JSONB)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
    v_w NUMERIC := CASE
        WHEN btrim(coalesce(p_snap->>'weight', '')) ~ '^[0-9]+(\.[0-9]+)?$'
        THEN btrim(p_snap->>'weight')::numeric
        ELSE 1
    END;
    v_t TEXT := coalesce(p_snap->>'question_type', 'PG');
    v_mode TEXT := coalesce(p_snap->>'scoring_mode', 'PARTIAL');
    v_key JSONB := CASE WHEN p_snap IS NOT NULL AND jsonb_typeof(p_snap) = 'object' THEN p_snap->'answer_key_json' ELSE NULL END;
    v_k_arr TEXT[];
    v_s_arr TEXT[];
    v_corr INT := 0;
    v_wrong INT := 0;
    v_tot INT := 0;
    v_sc NUMERIC := 0;
    v_lbl TEXT;
    v_kv TEXT;
    v_sv TEXT;
    v_stu_is_empty BOOLEAN;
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
        v_stu_is_empty := (
            p_stu_ans IS NULL
            OR jsonb_typeof(p_stu_ans) <> 'object'
            OR p_stu_ans = '{}'::jsonb
        );

        IF NOT v_stu_is_empty THEN
            SELECT NOT EXISTS (
                SELECT 1
                FROM jsonb_each_text(p_stu_ans) e
                WHERE btrim(coalesce(e.value, '')) <> ''
            ) INTO v_stu_is_empty;
        END IF;

        IF v_stu_is_empty THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', TRUE, 'manual', FALSE);
        END IF;

        IF v_key IS NULL OR jsonb_typeof(v_key) <> 'object' OR v_key = '{}'::jsonb THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        END IF;

        FOR v_lbl, v_kv IN SELECT key, value FROM jsonb_each_text(v_key) LOOP
            v_tot := v_tot + 1;
            v_kv := btrim(coalesce(v_kv, ''));
            v_sv := btrim(coalesce(p_stu_ans->>v_lbl, ''));
            IF v_kv <> '' AND upper(v_sv) = upper(v_kv) THEN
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
-- 3. Harden `cbt_teacher_finalize_expired_participants` (#34 LOW: 60s grace)
-- -----------------------------------------------------------------------------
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

    -- 60-second grace period (consistent with cbt_student_submit_exam) prevents cutting off in-flight submissions
    FOR v_pid IN
        SELECT id FROM public.cbt_participants
        WHERE exam_id = p_exam_id
          AND status = 'IN_PROGRESS'
          AND NOW() > server_deadline + INTERVAL '60 seconds'
    LOOP
        PERFORM public.cbt_internal_finalize_submission(v_pid, 'FORCE_SUBMITTED');
        v_cnt := v_cnt + 1;
    END LOOP;

    RETURN jsonb_build_object('success', TRUE, 'finalized_count', v_cnt);
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Add Idempotent `cbt_teacher_reopen_participant` RPC (#34 LOW)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cbt_teacher_reopen_participant(
    p_participant_id UUID,
    p_extra_minutes INTEGER DEFAULT 15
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

    SELECT * INTO v_part
    FROM public.cbt_participants
    WHERE id = p_participant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Peserta tidak ditemukan.');
    END IF;

    SELECT * INTO v_exam
    FROM public.cbt_exams
    WHERE id = v_part.exam_id AND deleted_at IS NULL
    LIMIT 1;

    IF NOT FOUND OR (v_exam.user_id <> v_uid AND NOT public.cbt_internal_is_admin(v_uid)) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akses ditolak.');
    END IF;

    -- Clean up any stale results/sessions so re-login and re-submit work cleanly
    DELETE FROM public.cbt_results WHERE participant_id = p_participant_id;
    DELETE FROM public.cbt_student_sessions
    WHERE student_id = v_part.student_id AND exam_id = v_part.exam_id;

    IF v_part.status = 'IN_PROGRESS' THEN
        -- Idempotent when already reopened: ensure at least p_extra_minutes remaining without compounding
        v_new_deadline := GREATEST(v_part.server_deadline, NOW() + make_interval(mins => v_mins));
    ELSE
        v_new_deadline := GREATEST(v_part.server_deadline, NOW()) + make_interval(mins => v_mins);
    END IF;

    UPDATE public.cbt_participants
    SET status = 'IN_PROGRESS',
        submitted_at = NULL,
        server_deadline = v_new_deadline
    WHERE id = p_participant_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'participant_id', p_participant_id,
        'status', 'IN_PROGRESS',
        'server_deadline', v_new_deadline,
        'extra_minutes', v_mins
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. KKM Rounding Consistency in `cbt_teacher_sync_results_to_academic_records` (#35 LOW)
-- -----------------------------------------------------------------------------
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
    v_rounded_score INTEGER;
    v_kkm_int INTEGER;
    v_is_passed BOOLEAN;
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
    v_kkm_int := ROUND(coalesce(v_exam.kkm, 75), 0)::INTEGER;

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
        v_rounded_score := ROUND(coalesce(v_rec.final_grade, 0), 0)::INTEGER;
        v_is_passed := (v_rounded_score >= v_kkm_int);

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
            SET score = v_rounded_score,
                notes = 'Diperbarui otomatis dari CBT (' || v_exam.title || ')'
            WHERE id = v_existing_id;
        ELSE
            INSERT INTO public.academic_records (
                student_id, subject, assessment_name, score, semester_id, user_id, notes
            )
            VALUES (
                v_rec.student_id, v_subject, v_assess,
                v_rounded_score, v_sem, v_exam.user_id,
                'Disinkronkan otomatis dari CBT (' || v_exam.title || ')'
            )
            ON CONFLICT (student_id, lower(btrim(subject)), lower(btrim(assessment_name)), semester_id)
            WHERE deleted_at IS NULL
            DO UPDATE SET
                score = EXCLUDED.score,
                notes = 'Diperbarui otomatis dari CBT (' || v_exam.title || ')';
        END IF;

        UPDATE public.cbt_results
        SET synced_to_academic_records = TRUE,
            is_passed = (ROUND(coalesce(final_grade, 0), 0)::INTEGER >= v_kkm_int)
        WHERE exam_id = p_exam_id AND student_id = v_rec.student_id;

        v_synced := v_synced + 1;
    END LOOP;

    RETURN jsonb_build_object(
        'success', TRUE,
        'synced_count', v_synced,
        'semester_id', v_sem,
        'kkm', v_kkm_int
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Privilege Lockdown
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.cbt_internal_grade_question(JSONB, JSONB) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_student_start_exam(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cbt_student_start_exam(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_teacher_finalize_expired_participants(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_finalize_expired_participants(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cbt_teacher_reopen_participant(UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_reopen_participant(UUID, INTEGER) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cbt_teacher_sync_results_to_academic_records(UUID, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_sync_results_to_academic_records(UUID, TEXT, UUID) TO authenticated, service_role;
