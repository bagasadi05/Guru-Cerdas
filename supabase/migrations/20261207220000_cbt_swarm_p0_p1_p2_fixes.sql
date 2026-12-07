-- =============================================================================
-- Migration: 20261207220000_cbt_swarm_p0_p1_p2_fixes.sql
-- Date     : 2026-12-07
-- Project  : Guru-Cerdas (Swarm Audit P0 + P1 + P2 Production Hardening)
-- Fixes    :
--   [P0 #2] Mask `already_submitted` result by `show_score` + revoke student
--           session inside `cbt_internal_finalize_submission`.
--   [P0 #3] Require non-empty `p_device_fp` (>= 8 chars) to close single-device
--           session lock bypass.
--   [P0 #4] Fix `23505 unique_violation` crash in `cbt_teacher_sync_results_to_academic_records`
--           by updating existing matching academic_records row instead of blind INSERT.
--   [P1 #6] Check active exam status + enforce payload bounds (<=200 items, <=16KB/ans)
--           and convert `cbt_student_save_answers_batch` to set-based bulk upsert.
--   [P1 #7] Add `FOR UPDATE` row lock + violation_type length cap in `cbt_student_record_cheat`.
--   [P2 #8] Remove global `DELETE` on `cbt_student_sessions` during login and add
--           functional index on `public.students (upper(trim(access_code)))`.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Functional Index for Fast 100-Student Login Lookups
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_students_access_code_upper
    ON public.students (upper(trim(access_code)))
    WHERE deleted_at IS NULL AND access_code IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2. Harden `cbt_internal_finalize_submission` (Mask already_submitted + Revoke Session)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cbt_internal_finalize_submission(
    p_participant_id UUID,
    p_force_status TEXT DEFAULT 'SUBMITTED'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_part public.cbt_participants%ROWTYPE;
    v_exam public.cbt_exams%ROWTYPE;
    v_eq RECORD;
    v_ans_val JSONB;
    v_grade JSONB;
    v_tot_obt NUMERIC := 0;
    v_tot_max NUMERIC := 0;
    v_corr INT := 0;
    v_wrong INT := 0;
    v_unans INT := 0;
    v_final NUMERIC := 0;
    v_passed BOOLEAN := FALSE;
    v_existing public.cbt_results%ROWTYPE;
    v_result public.cbt_results%ROWTYPE;
BEGIN
    SELECT * INTO v_part
    FROM public.cbt_participants
    WHERE id = p_participant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Data peserta ujian tidak ditemukan.');
    END IF;

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = v_part.exam_id LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Data ujian tidak ditemukan.');
    END IF;

    -- Always revoke active student session for this exam upon finalization
    DELETE FROM public.cbt_student_sessions
    WHERE student_id = v_part.student_id AND exam_id = v_part.exam_id;

    -- Masked early return if already submitted (prevents show_score=FALSE leak)
    IF v_part.status IN ('SUBMITTED', 'FORCE_SUBMITTED') THEN
        SELECT * INTO v_existing FROM public.cbt_results WHERE participant_id = p_participant_id LIMIT 1;
        RETURN jsonb_build_object(
            'success', TRUE,
            'already_submitted', TRUE,
            'show_score', v_exam.show_score,
            'show_discussion', v_exam.show_discussion,
            'result', CASE
                WHEN v_exam.show_score THEN to_jsonb(v_existing)
                ELSE jsonb_build_object(
                    'exam_title', v_exam.title,
                    'submitted_at', coalesce(v_existing.submitted_at, v_part.submitted_at),
                    'final_grade', NULL
                )
            END
        );
    END IF;

    FOR v_eq IN
        SELECT eq.question_id, eq.question_snapshot, a.student_answer
        FROM public.cbt_exam_questions eq
        LEFT JOIN public.cbt_answers a
               ON a.participant_id = p_participant_id AND a.question_id = eq.question_id
        WHERE eq.exam_id = v_part.exam_id
        ORDER BY eq.order_number ASC
    LOOP
        v_ans_val := v_eq.student_answer;
        v_grade := public.cbt_internal_grade_question(v_eq.question_snapshot, v_ans_val);

        IF (v_grade->>'manual')::boolean THEN
            v_tot_max := v_tot_max + (v_grade->>'max')::numeric;
            IF (v_grade->>'empty')::boolean THEN
                v_unans := v_unans + 1;
            END IF;
            INSERT INTO public.cbt_answers (
                participant_id, exam_id, student_id, question_id,
                student_answer, is_doubt, score_obtained, max_score, is_correct, updated_at
            )
            VALUES (
                p_participant_id, v_part.exam_id, v_part.student_id, v_eq.question_id,
                v_ans_val, FALSE, 0, (v_grade->>'max')::numeric, 'MANUAL', NOW()
            )
            ON CONFLICT (participant_id, question_id) DO UPDATE
            SET score_obtained = EXCLUDED.score_obtained,
                max_score = EXCLUDED.max_score,
                is_correct = EXCLUDED.is_correct,
                updated_at = NOW();
        ELSE
            v_tot_obt := v_tot_obt + (v_grade->>'score')::numeric;
            v_tot_max := v_tot_max + (v_grade->>'max')::numeric;
            IF (v_grade->>'empty')::boolean THEN
                v_unans := v_unans + 1;
            ELSIF (v_grade->>'full')::boolean THEN
                v_corr := v_corr + 1;
            ELSE
                v_wrong := v_wrong + 1;
            END IF;

            INSERT INTO public.cbt_answers (
                participant_id, exam_id, student_id, question_id,
                student_answer, is_doubt, score_obtained, max_score, is_correct, updated_at
            )
            VALUES (
                p_participant_id, v_part.exam_id, v_part.student_id, v_eq.question_id,
                v_ans_val, FALSE, (v_grade->>'score')::numeric, (v_grade->>'max')::numeric,
                CASE WHEN (v_grade->>'full')::boolean THEN 'TRUE' ELSE 'FALSE' END, NOW()
            )
            ON CONFLICT (participant_id, question_id) DO UPDATE
            SET score_obtained = EXCLUDED.score_obtained,
                max_score = EXCLUDED.max_score,
                is_correct = EXCLUDED.is_correct,
                updated_at = NOW();
        END IF;
    END LOOP;

    IF v_tot_max > 0 THEN
        v_final := round((v_tot_obt / v_tot_max) * 100, 2);
    END IF;
    v_passed := (v_final >= coalesce(v_exam.kkm, 75));

    UPDATE public.cbt_participants
    SET status = CASE WHEN p_force_status = 'FORCE_SUBMITTED' THEN 'FORCE_SUBMITTED' ELSE 'SUBMITTED' END,
        submitted_at = NOW()
    WHERE id = p_participant_id;

    INSERT INTO public.cbt_results (
        participant_id, exam_id, student_id, class_id,
        total_score_obtained, total_max_score, final_grade,
        correct_count, wrong_count, unanswered_count, is_passed, submitted_at
    )
    VALUES (
        p_participant_id, v_part.exam_id, v_part.student_id, v_part.class_id,
        round(v_tot_obt, 2), round(v_tot_max, 2), v_final,
        v_corr, v_wrong, v_unans, v_passed, NOW()
    )
    ON CONFLICT (participant_id) DO NOTHING
    RETURNING * INTO v_result;

    IF v_result.id IS NULL THEN
        SELECT * INTO v_result FROM public.cbt_results WHERE participant_id = p_participant_id LIMIT 1;
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'show_score', v_exam.show_score,
        'show_discussion', v_exam.show_discussion,
        'result', CASE
            WHEN v_exam.show_score THEN to_jsonb(v_result)
            ELSE jsonb_build_object('exam_title', v_exam.title, 'submitted_at', v_result.submitted_at, 'final_grade', NULL)
        END
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Harden `cbt_student_start_exam` (Mandatory Device FP + No Global DELETE)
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
    IF v_now_local > v_end_ts THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Batas waktu jadwal ujian telah berakhir.');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext(v_exam.id::text || ':' || v_student.id::text));

    -- Strict single-device lock without empty-string escape hatch
    IF EXISTS (
        SELECT 1 FROM public.cbt_student_sessions
        WHERE student_id = v_student.id
          AND exam_id = v_exam.id
          AND expires_at > NOW()
          AND device_fingerprint IS DISTINCT FROM v_fp
    ) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akun ujian Anda masih aktif di perangkat lain. Minta Guru/Pengawas untuk Reset Login.');
    END IF;

    SELECT * INTO v_part
    FROM public.cbt_participants
    WHERE exam_id = v_exam.id AND student_id = v_student.id AND status = 'IN_PROGRESS'
    ORDER BY attempt_number DESC
    LIMIT 1;

    IF NOT FOUND THEN
        SELECT count(*) INTO v_attempt_cnt
        FROM public.cbt_participants
        WHERE exam_id = v_exam.id AND student_id = v_student.id;

        IF v_attempt_cnt >= v_exam.max_attempts THEN
            RETURN jsonb_build_object('success', FALSE, 'message', 'Anda sudah menyelesaikan seluruh kesempatan ujian ini.');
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
-- 4. Set-Based Bulk Upsert + Active Exam Guard + Payload Cap in `cbt_student_save_answers_batch`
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

    SELECT * INTO v_part
    FROM public.cbt_participants
    WHERE id = p_participant_id AND student_id = v_sess.student_id AND exam_id = v_sess.exam_id
    LIMIT 1;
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

    -- Single set-based bulk upsert (fast for 100 concurrent students)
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
-- 5. Lock `cbt_participants FOR UPDATE` in `cbt_student_record_cheat`
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cbt_student_record_cheat(
    p_session_token TEXT,
    p_participant_id UUID,
    p_violation_type TEXT DEFAULT 'PINDAH_TAB'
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
    v_cnt INT;
    v_res JSONB;
    v_vtype TEXT := left(coalesce(NULLIF(trim(p_violation_type), ''), 'PINDAH_TAB'), 64);
BEGIN
    SELECT * INTO v_sess FROM public.cbt_student_sessions WHERE token = p_session_token AND expires_at > NOW() LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Sesi tidak valid.');
    END IF;

    SELECT * INTO v_part
    FROM public.cbt_participants
    WHERE id = p_participant_id AND student_id = v_sess.student_id AND exam_id = v_sess.exam_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Peserta tidak ditemukan.');
    END IF;

    IF v_part.status <> 'IN_PROGRESS' THEN
        RETURN jsonb_build_object('success', TRUE, 'force_submitted', TRUE);
    END IF;

    SELECT count(*) + 1 INTO v_cnt FROM public.cbt_cheat_logs WHERE participant_id = v_part.id;
    INSERT INTO public.cbt_cheat_logs (exam_id, participant_id, student_id, violation_type, violation_count)
    VALUES (v_part.exam_id, v_part.id, v_part.student_id, v_vtype, v_cnt);

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = v_part.exam_id LIMIT 1;
    IF FOUND AND v_exam.max_cheat_violations > 0 AND v_cnt >= v_exam.max_cheat_violations THEN
        v_res := public.cbt_internal_finalize_submission(v_part.id, 'FORCE_SUBMITTED');
        RETURN jsonb_build_object(
            'success', TRUE,
            'cheat_count', v_cnt,
            'max_cheat_violations', v_exam.max_cheat_violations,
            'force_submitted', TRUE,
            'submit_result', v_res
        );
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'cheat_count', v_cnt,
        'max_cheat_violations', coalesce(v_exam.max_cheat_violations, 0),
        'force_submitted', FALSE
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Fix `23505` Crash on Re-Sync in `cbt_teacher_sync_results_to_academic_records`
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
    v_rec RECORD;
    v_synced INT := 0;
    v_assess TEXT;
    v_sem UUID;
    v_existing_id UUID;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Autentikasi guru diperlukan.');
    END IF;

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = p_exam_id AND deleted_at IS NULL LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Data ujian tidak ditemukan.');
    END IF;

    IF v_exam.user_id <> v_uid AND NOT public.cbt_internal_is_admin(v_uid) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akses ditolak untuk ujian ini.');
    END IF;

    v_assess := coalesce(NULLIF(trim(p_assessment_name), ''), v_exam.title);
    v_sem := coalesce(p_semester_id, v_exam.semester_id);

    -- Pick highest/latest unsynced result per student to avoid multi-attempt collisions
    FOR v_rec IN
        SELECT DISTINCT ON (r.student_id) r.*
        FROM public.cbt_results r
        WHERE r.exam_id = p_exam_id AND r.synced_to_academic_records = FALSE
        ORDER BY r.student_id, r.final_grade DESC, r.submitted_at DESC
    LOOP
        SELECT id INTO v_existing_id
        FROM public.academic_records
        WHERE student_id = v_rec.student_id
          AND subject = v_exam.subject
          AND assessment_name = v_assess
          AND semester_id IS NOT DISTINCT FROM v_sem
        LIMIT 1;

        IF v_existing_id IS NOT NULL THEN
            UPDATE public.academic_records
            SET score = round(v_rec.final_grade)::int,
                notes = 'Diperbarui otomatis dari CBT (' || v_exam.title || ')',
                deleted_at = NULL
            WHERE id = v_existing_id;
        ELSE
            INSERT INTO public.academic_records (
                student_id, subject, assessment_name, score, semester_id, user_id, notes
            )
            VALUES (
                v_rec.student_id, v_exam.subject, v_assess,
                round(v_rec.final_grade)::int, v_sem, v_exam.user_id,
                'Disinkronkan otomatis dari CBT (' || v_exam.title || ')'
            );
        END IF;

        UPDATE public.cbt_results
        SET synced_to_academic_records = TRUE
        WHERE exam_id = p_exam_id AND student_id = v_rec.student_id;

        v_synced := v_synced + 1;
    END LOOP;

    RETURN jsonb_build_object('success', TRUE, 'synced_count', v_synced);
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Privilege Lockdown
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.cbt_internal_finalize_submission(UUID, TEXT) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_student_start_exam(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cbt_student_start_exam(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_student_save_answers_batch(TEXT, UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cbt_student_save_answers_batch(TEXT, UUID, JSONB) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_student_record_cheat(TEXT, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cbt_student_record_cheat(TEXT, UUID, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_teacher_sync_results_to_academic_records(UUID, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_sync_results_to_academic_records(UUID, TEXT, UUID) TO authenticated, service_role;
