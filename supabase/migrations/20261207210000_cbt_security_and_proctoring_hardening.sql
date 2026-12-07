-- =============================================================================
-- Migration: 20261207210000_cbt_security_and_proctoring_hardening.sql
-- Date     : 2026-12-07
-- Project  : Guru-Cerdas (CBT Security, Anti-Cheat & Concurrency Hardening)
-- Fixes    :
--   1. CRITICAL: Strip `pair_text` from MENJODOHKAN options and return a
--      deterministically shuffled `pair_choices` array at question level.
--   2. HIGH: Harden student login (require >= 2 chars, wildcard-free position()
--      matching, active student status filter).
--   3. HIGH: Add `pg_advisory_xact_lock` in `cbt_student_start_exam` to prevent
--      double-click duplicate participant errors, and enforce UNIQUE active token.
--   4. MEDIUM: Guard `cbt_teacher_grade_essay` to only grade MANUAL answers and
--      reset `synced_to_academic_records` so updated grades can be re-synced.
--   5. FEATURE: Add `cbt_teacher_force_submit_participant` RPC for Monitoring tab.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Enforce UNIQUE token across Active non-deleted exams
-- -----------------------------------------------------------------------------
DROP INDEX IF EXISTS public.idx_cbt_exams_token;
CREATE UNIQUE INDEX IF NOT EXISTS idx_cbt_exams_token_unique
    ON public.cbt_exams (upper(token))
    WHERE deleted_at IS NULL AND status = 'Aktif' AND trim(token) <> '';

-- -----------------------------------------------------------------------------
-- 2. Harden `cbt_student_start_exam` (Login, Concurrency Lock, MENJODOHKAN fix)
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
BEGIN
    DELETE FROM public.cbt_student_sessions WHERE expires_at <= NOW();

    IF v_code = '' OR length(v_ident) < 2 THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'message', 'Nama/NIS (minimal 2 karakter) dan Kode Akses siswa wajib diisi.'
        );
    END IF;

    -- Match active student by unique access_code + exact NIS or wildcard-free name substring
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
        RETURN jsonb_build_object('success', FALSE, 'message', 'Nama/NIS atau Kode Akses siswa tidak cocok.');
    END IF;

    SELECT * INTO v_exam
    FROM public.cbt_exams
    WHERE upper(trim(token)) = upper(trim(coalesce(p_exam_token, '')))
      AND status = 'Aktif'
      AND deleted_at IS NULL
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Token ujian tidak valid atau ujian belum diaktifkan.');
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

    -- Serialize concurrent start/resume requests for the same (exam, student)
    PERFORM pg_advisory_xact_lock(hashtext(v_exam.id::text || ':' || v_student.id::text));

    IF EXISTS (
        SELECT 1 FROM public.cbt_student_sessions
        WHERE student_id = v_student.id
          AND exam_id = v_exam.id
          AND expires_at > NOW()
          AND coalesce(device_fingerprint, '') <> ''
          AND coalesce(p_device_fp, '') <> ''
          AND device_fingerprint <> p_device_fp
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
    VALUES (v_session_token, v_student.id, v_exam.id, coalesce(p_device_fp, ''), NOW() + INTERVAL '6 hours');

    -- Build sanitized question payload:
    -- - NO answer_key_json, NO is_correct
    -- - For MENJODOHKAN: strip pair_text from options and expose shuffled `pair_choices`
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
-- 3. Harden `cbt_teacher_grade_essay` (MANUAL guard + reset sync flag)
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 4. Teacher Force-Submit Participant RPC (Monitoring Tab)
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 5. Privilege Lockdown
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.cbt_student_start_exam(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cbt_student_start_exam(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_teacher_grade_essay(UUID, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_grade_essay(UUID, NUMERIC) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cbt_teacher_force_submit_participant(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_force_submit_participant(UUID) TO authenticated, service_role;
