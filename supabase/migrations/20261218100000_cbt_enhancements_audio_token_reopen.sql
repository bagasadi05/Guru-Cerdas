-- =============================================================================
-- Migration: 20261218100000_cbt_enhancements_audio_token_reopen.sql
-- Date     : 2026-12-18
-- Project  : Guru-Cerdas (CBT Enhancements Batch 3 — Audio, Token Rotation)
-- Changes  :
--   1. Add idempotent `audio_url` and `audio_max_plays` (0 = unlimited, 0..20)
--      columns to `public.cbt_questions` and `public.cbt_exam_questions`.
--   2. Expand `storage.buckets` (`cbt_media`) to allow audio MIME types in
--      addition to image MIME types and raise `file_size_limit` to 10 MB, plus
--      allow teacher uploads into `<uid>/audio/` while preserving hardened RLS.
--   3. Update `public.cbt_student_start_exam` (preserving ALL Batch 1 & Batch 2
--      hardening) to include `audio_url` and `audio_max_plays` in each item of
--      `v_questions` JSONB.
--   4. Add `public.cbt_teacher_rotate_exam_token(p_exam_id UUID, p_new_token TEXT DEFAULT NULL)`
--      RPC (`SECURITY DEFINER`) to rotate `public.cbt_exams.token` without
--      disrupting active `cbt_participants` or `cbt_student_sessions`.
-- Nature   : IDEMPOTENT (safe to re-run).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Add Audio Columns Idempotently
-- -----------------------------------------------------------------------------
ALTER TABLE public.cbt_questions
    ADD COLUMN IF NOT EXISTS audio_url TEXT;

ALTER TABLE public.cbt_questions
    ADD COLUMN IF NOT EXISTS audio_max_plays INTEGER NOT NULL DEFAULT 2
    CHECK (audio_max_plays >= 0 AND audio_max_plays <= 20);

ALTER TABLE public.cbt_exam_questions
    ADD COLUMN IF NOT EXISTS audio_url TEXT;

ALTER TABLE public.cbt_exam_questions
    ADD COLUMN IF NOT EXISTS audio_max_plays INTEGER NOT NULL DEFAULT 2
    CHECK (audio_max_plays >= 0 AND audio_max_plays <= 20);

-- -----------------------------------------------------------------------------
-- 2. Update `storage.buckets` (`cbt_media`) for Audio MIME Types & 10 MB Limit
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'cbt_media',
    'cbt_media',
    TRUE,
    10485760, -- 10 MB max per uploaded image/audio file
    ARRAY[
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif',
        'audio/mpeg',
        'audio/mp3',
        'audio/wav',
        'audio/ogg',
        'audio/mp4',
        'audio/webm',
        'audio/aac',
        'audio/x-m4a'
    ]
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Allow authenticated teachers to upload into `<uid>/question/`, `<uid>/option/`, or `<uid>/audio/`
-- while preserving hardened path-traversal & non-enumerable bucket RLS from 20261208173000.
DROP POLICY IF EXISTS "cbt_media_auth_insert" ON storage.objects;
CREATE POLICY "cbt_media_auth_insert" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'cbt_media'
        AND public.is_approved_staff((SELECT auth.uid()))
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
        AND (storage.foldername(name))[2] IN ('question', 'option', 'audio')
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
        AND (storage.foldername(name))[2] IN ('question', 'option', 'audio')
        AND name !~ '(^|/)\.\.(/|$)'
    );

-- -----------------------------------------------------------------------------
-- 3. Update `public.cbt_student_start_exam` (Include `audio_url` & `audio_max_plays`)
--    Preserves ALL Batch 1 & Batch 2 hardening from 20261215130000_cbt_batch2_hardening.sql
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
            'audio_url', COALESCE(
                NULLIF(btrim(eq.audio_url), ''),
                NULLIF(btrim(eq.question_snapshot->>'audio_url'), ''),
                NULLIF(btrim(q.audio_url), '')
            ),
            'audio_max_plays', COALESCE(
                CASE
                    WHEN NULLIF(btrim(eq.audio_url), '') IS NOT NULL THEN eq.audio_max_plays
                    ELSE NULL
                END,
                CASE
                    WHEN btrim(coalesce(eq.question_snapshot->>'audio_max_plays', '')) ~ '^[0-9]+$'
                    THEN (eq.question_snapshot->>'audio_max_plays')::integer
                    ELSE NULL
                END,
                q.audio_max_plays,
                eq.audio_max_plays,
                2
            ),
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
    LEFT JOIN public.cbt_questions q ON q.id = eq.question_id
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
-- 4. Add `public.cbt_teacher_rotate_exam_token` RPC
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cbt_teacher_rotate_exam_token(
    p_exam_id UUID,
    p_new_token TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_exam public.cbt_exams%ROWTYPE;
    v_token TEXT;
    v_candidate TEXT;
    v_alphabet CONSTANT TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    v_attempt INT;
    v_i INT;
BEGIN
    IF v_uid IS NULL OR NOT public.is_approved_staff(v_uid) THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'message', 'Akses ditolak: hanya staf terverifikasi.'
        );
    END IF;

    SELECT * INTO v_exam
    FROM public.cbt_exams
    WHERE id = p_exam_id
      AND deleted_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'message', 'Data ujian tidak ditemukan.'
        );
    END IF;

    IF v_exam.user_id <> v_uid AND NOT public.cbt_internal_is_admin(v_uid) THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'message', 'Akses ditolak untuk ujian ini.'
        );
    END IF;

    IF p_new_token IS NOT NULL AND btrim(p_new_token) <> '' THEN
        v_token := UPPER(regexp_replace(btrim(p_new_token), '[^A-Za-z0-9]', '', 'g'));

        IF length(v_token) < 4 OR length(v_token) > 12 THEN
            RETURN jsonb_build_object(
                'success', FALSE,
                'message', 'Token ujian harus terdiri dari 4 hingga 12 karakter alfanumerik.'
            );
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.cbt_exams e
            WHERE e.id <> p_exam_id
              AND e.deleted_at IS NULL
              AND upper(btrim(e.token)) = v_token
        ) THEN
            RETURN jsonb_build_object(
                'success', FALSE,
                'message', 'Token ujian sudah digunakan oleh ujian lain. Gunakan token yang berbeda.'
            );
        END IF;
    ELSE
        v_token := NULL;

        FOR v_attempt IN 1..20 LOOP
            v_candidate := '';
            FOR v_i IN 1..6 LOOP
                v_candidate := v_candidate || substr(
                    v_alphabet,
                    1 + floor(random() * length(v_alphabet))::int,
                    1
                );
            END LOOP;

            IF v_candidate <> upper(btrim(coalesce(v_exam.token, '')))
               AND NOT EXISTS (
                   SELECT 1
                   FROM public.cbt_exams e
                   WHERE e.id <> p_exam_id
                     AND e.deleted_at IS NULL
                     AND upper(btrim(e.token)) = v_candidate
               ) THEN
                v_token := v_candidate;
                EXIT;
            END IF;
        END LOOP;

        IF v_token IS NULL THEN
            RETURN jsonb_build_object(
                'success', FALSE,
                'message', 'Gagal menghasilkan token unik. Silakan coba lagi.'
            );
        END IF;
    END IF;

    -- Update only the exam token & timestamp; active participants/sessions remain untouched.
    UPDATE public.cbt_exams
    SET token = v_token,
        updated_at = NOW()
    WHERE id = p_exam_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'exam_id', p_exam_id,
        'exam_token', v_token,
        'token', v_token
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Privilege Lockdown
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.cbt_student_start_exam(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cbt_student_start_exam(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_teacher_rotate_exam_token(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_rotate_exam_token(UUID, TEXT) TO authenticated;
