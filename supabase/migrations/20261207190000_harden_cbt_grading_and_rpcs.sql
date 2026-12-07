-- =============================================================================
-- Migration: 20261207190000_harden_cbt_grading_and_rpcs.sql
-- Date     : 2026-12-07
-- Description:
--   1. Include ESSAY max_score in total_max_score inside cbt_internal_finalize_submission.
--   2. Add cbt_teacher_grade_essay(answer_id, score) RPC so manual essay grading
--      atomically updates cbt_answers AND recalculates cbt_results (final_grade, is_passed).
--   3. Honor v_exam.randomize_options for PG/PGK in cbt_student_start_exam.
--   4. Validate question_id belongs to exam in cbt_student_save_answers_batch.
-- =============================================================================

-- 1. Update cbt_internal_finalize_submission to include ESSAY max weight in v_tot_max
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

    IF v_part.status IN ('SUBMITTED', 'FORCE_SUBMITTED') THEN
        SELECT * INTO v_existing FROM public.cbt_results WHERE participant_id = p_participant_id LIMIT 1;
        RETURN jsonb_build_object(
            'success', TRUE,
            'already_submitted', TRUE,
            'result', to_jsonb(v_existing)
        );
    END IF;

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = v_part.exam_id LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Data ujian tidak ditemukan.');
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

-- 2. Add cbt_teacher_grade_essay RPC to atomically score an essay and recalculate cbt_results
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
        is_passed = v_passed
    WHERE participant_id = v_ans.participant_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'score_obtained', round(v_clamped, 2),
        'final_grade', v_final,
        'is_passed', v_passed
    );
END;
$$;

REVOKE ALL ON FUNCTION public.cbt_teacher_grade_essay(UUID, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_grade_essay(UUID, NUMERIC) TO authenticated, service_role;

-- 3. Update cbt_student_start_exam to honor randomize_options for PG/PGK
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
BEGIN
    DELETE FROM public.cbt_student_sessions WHERE expires_at <= NOW();

    SELECT * INTO v_student
    FROM public.students
    WHERE lower(trim(coalesce(nis, ''))) = lower(trim(coalesce(p_nis, '')))
      AND trim(coalesce(access_code, '')) <> ''
      AND trim(access_code) = trim(coalesce(p_access_code, ''))
      AND deleted_at IS NULL
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'NIS atau Kode Akses siswa salah.');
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
                        'pair_text', coalesce(o.val->>'pair_text', '')
                    )
                    ORDER BY CASE
                        WHEN v_exam.randomize_options
                             AND (eq.question_snapshot->>'question_type') IN ('PG', 'PGK')
                        THEN md5(v_part.id::text || eq.question_id::text || coalesce(o.val->>'option_label', ''))
                        ELSE lpad(o.ord::text, 6, '0')
                    END
                )
                FROM jsonb_array_elements(coalesce(eq.question_snapshot->'options', '[]'::jsonb)) WITH ORDINALITY AS o(val, ord)
            ), '[]'::jsonb)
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
        'student', jsonb_build_object('id', v_student.id, 'name', v_student.name, 'nis', v_student.nis),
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

-- 4. Validate question_id belongs to exam in cbt_student_save_answers_batch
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
    v_item JSONB;
    v_qid UUID;
    v_saved_cnt INT := 0;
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
    LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Data peserta tidak ditemukan.');
    END IF;

    IF v_part.status <> 'IN_PROGRESS' THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'EXAM_CLOSED', 'message', 'Ujian sudah dikumpulkan.');
    END IF;

    IF NOW() > v_part.server_deadline + INTERVAL '30 seconds' THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'TIME_EXPIRED', 'message', 'Waktu pengerjaan telah habis.');
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) LOOP
        BEGIN
            v_qid := (v_item->>'question_id')::uuid;
        EXCEPTION WHEN invalid_text_representation THEN
            CONTINUE;
        END;

        IF v_qid IS NULL OR NOT EXISTS (
            SELECT 1 FROM public.cbt_exam_questions
            WHERE exam_id = v_part.exam_id AND question_id = v_qid
        ) THEN
            CONTINUE;
        END IF;

        INSERT INTO public.cbt_answers (
            participant_id, exam_id, student_id, question_id,
            student_answer, is_doubt, updated_at
        )
        VALUES (
            v_part.id, v_part.exam_id, v_part.student_id, v_qid,
            v_item->'answer', coalesce((v_item->>'is_doubt')::boolean, FALSE), NOW()
        )
        ON CONFLICT (participant_id, question_id) DO UPDATE
        SET student_answer = EXCLUDED.student_answer,
            is_doubt = EXCLUDED.is_doubt,
            updated_at = NOW();
        v_saved_cnt := v_saved_cnt + 1;
    END LOOP;

    RETURN jsonb_build_object(
        'success', TRUE,
        'saved_count', v_saved_cnt,
        'remaining_seconds', GREATEST(0, floor(extract(epoch FROM (v_part.server_deadline - NOW())))::int)
    );
END;
$$;
