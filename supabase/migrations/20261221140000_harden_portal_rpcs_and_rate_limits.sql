-- =============================================================================
-- Migration: 20261221140000_harden_portal_rpcs_and_rate_limits.sql
-- Date     : 2026-12-21
-- Scope    : Menu #15 (Portal Orang Tua & Auth) SQL & RPC Hardening
--            Findings: V-01, V-02, V-03, V-04, V-33, V-44
--   1. Dedicated server-side rate-limit table & helper for portal RPCs.
--   2. Harden get_student_portal_data (soft-delete on all 11 tables + classes,
--      optional p_semester_id, omit raw access_code, rate limit, search_path).
--   3. Harden get_student_portal_bintang (rate limit, deleted_at, is_published).
--   4. Harden update_parent_info (reject blank code, rate limit, deleted_at,
--      length & phone charset validation).
--   5. Harden verify_access_code, send_parent_message, update_parent_message,
--      delete_parent_message (SECURITY DEFINER, search_path, deleted_at,
--      rate limit, message trim/length <= 2000, sender='parent' checks).
--   6. Add mark_portal_messages_read(p_student_id, p_access_code).
--   7. Safely revoke verify_parent_portal_setup() from PUBLIC, anon.
-- Nature   : IDEMPOTENT (safe to re-run).
-- =============================================================================

-- =============================================================================
-- 1. Server-side rate limiting table & helper (V-02)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.portal_rpc_rate_limits (
    action text NOT NULL,
    subject text NOT NULL,
    window_start timestamptz NOT NULL,
    request_count integer NOT NULL DEFAULT 1,
    PRIMARY KEY (action, subject, window_start)
);

ALTER TABLE public.portal_rpc_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.portal_rpc_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_portal_rpc_rate_limit(
    p_action text,
    p_subject text,
    p_max_attempts integer DEFAULT 20,
    p_window_seconds integer DEFAULT 60
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_window_start timestamptz;
    v_count integer;
    v_subject text := COALESCE(NULLIF(btrim(p_subject), ''), 'unknown');
BEGIN
    IF p_action IS NULL OR btrim(p_action) = '' OR p_max_attempts <= 0 OR p_window_seconds <= 0 THEN
        RAISE EXCEPTION 'Terlalu banyak percobaan. Silakan coba lagi beberapa saat.'
            USING ERRCODE = 'P0001';
    END IF;

    v_window_start := to_timestamp(
        floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds
    );

    INSERT INTO public.portal_rpc_rate_limits (
        action,
        subject,
        window_start,
        request_count
    ) VALUES (
        p_action,
        v_subject,
        v_window_start,
        1
    )
    ON CONFLICT (action, subject, window_start)
    DO UPDATE SET request_count = public.portal_rpc_rate_limits.request_count + 1
    RETURNING request_count INTO v_count;

    -- Best-effort cleanup of stale buckets (> 1 day old)
    DELETE FROM public.portal_rpc_rate_limits
    WHERE window_start < now() - interval '1 day';

    IF v_count > p_max_attempts THEN
        RAISE EXCEPTION 'Terlalu banyak percobaan. Silakan coba lagi beberapa saat.'
            USING ERRCODE = 'P0001';
    END IF;

    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.check_portal_rpc_rate_limit(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_portal_rpc_rate_limit(text, text, integer, integer) TO service_role;

-- =============================================================================
-- 2. Harden public.get_student_portal_data (V-01, V-44)
--    Adds optional p_semester_id uuid DEFAULT NULL so existing 2-arg calls work.
--    Omits raw access_code from returned student JSON.
--    Filters deleted_at IS NULL on students, classes, and all 11 child tables.
-- =============================================================================
DROP FUNCTION IF EXISTS public.get_student_portal_data(uuid, text);
DROP FUNCTION IF EXISTS public.get_student_portal_data(uuid, text, uuid);

CREATE OR REPLACE FUNCTION public.get_student_portal_data(
    student_id_param uuid,
    access_code_param text,
    p_semester_id uuid DEFAULT NULL
)
RETURNS TABLE(
    student json,
    reports json,
    "attendanceRecords" json,
    "academicRecords" json,
    violations json,
    "quizPoints" json,
    communications json,
    teacher json,
    schedules json,
    tasks json,
    announcements json,
    achievements json,
    "phSchedules" json
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
    v_student_record RECORD;
    v_user_id UUID;
    v_class_id UUID;
    v_class_name TEXT;
BEGIN
    IF student_id_param IS NULL OR access_code_param IS NULL OR btrim(access_code_param) = '' THEN
        RETURN;
    END IF;

    PERFORM public.check_portal_rpc_rate_limit('portal_data', student_id_param::text, 60, 60);

    -- 1) Verify student access using student_id + access_code (active rows only)
    SELECT s.*, c.name AS class_name, s.user_id AS teacher_user_id
    INTO v_student_record
    FROM public.students s
    LEFT JOIN public.classes c
        ON s.class_id = c.id
       AND c.deleted_at IS NULL
    WHERE s.id = student_id_param
      AND s.access_code = access_code_param
      AND s.deleted_at IS NULL;

    IF v_student_record IS NULL THEN
        RETURN;
    END IF;

    v_user_id := v_student_record.teacher_user_id;
    v_class_id := v_student_record.class_id;
    v_class_name := v_student_record.class_name;

    -- 2) Return all validated portal data in a single round-trip (raw access_code omitted)
    RETURN QUERY
    SELECT
        json_build_object(
            'id', v_student_record.id,
            'name', v_student_record.name,
            'gender', v_student_record.gender,
            'class_id', v_student_record.class_id,
            'avatar_url', v_student_record.avatar_url,
            'parent_name', v_student_record.parent_name,
            'parent_phone', v_student_record.parent_phone,
            'classes', json_build_object('name', v_student_record.class_name)
        )::json AS student,
        COALESCE((
            SELECT json_agg(row_to_json(r))
            FROM public.reports r
            WHERE r.student_id = student_id_param
              AND r.deleted_at IS NULL
        ), '[]'::json) AS reports,
        COALESCE((
            SELECT json_agg(row_to_json(a))
            FROM public.attendance a
            WHERE a.student_id = student_id_param
              AND a.deleted_at IS NULL
              AND (p_semester_id IS NULL OR a.semester_id = p_semester_id)
        ), '[]'::json) AS "attendanceRecords",
        COALESCE((
            SELECT json_agg(row_to_json(ar))
            FROM public.academic_records ar
            WHERE ar.student_id = student_id_param
              AND ar.deleted_at IS NULL
              AND (p_semester_id IS NULL OR ar.semester_id = p_semester_id)
        ), '[]'::json) AS "academicRecords",
        COALESCE((
            SELECT json_agg(row_to_json(v))
            FROM public.violations v
            WHERE v.student_id = student_id_param
              AND v.deleted_at IS NULL
              AND (p_semester_id IS NULL OR v.semester_id = p_semester_id)
        ), '[]'::json) AS violations,
        COALESCE((
            SELECT json_agg(row_to_json(q))
            FROM public.quiz_points q
            WHERE q.student_id = student_id_param
              AND q.deleted_at IS NULL
              AND (p_semester_id IS NULL OR q.semester_id = p_semester_id)
        ), '[]'::json) AS "quizPoints",
        COALESCE((
            SELECT json_agg(row_to_json(c) ORDER BY c.created_at)
            FROM public.communications c
            WHERE c.student_id = student_id_param
              AND c.deleted_at IS NULL
        ), '[]'::json) AS communications,
        json_build_object(
            'user_id', v_user_id,
            'full_name', 'Wali Kelas',
            'avatar_url', 'https://i.pravatar.cc/150?u=' || COALESCE(v_user_id::text, 'guru')
        )::json AS teacher,
        COALESCE((
            SELECT json_agg(row_to_json(sch) ORDER BY
                CASE
                    WHEN sch.day = 'Senin' THEN 1
                    WHEN sch.day = 'Selasa' THEN 2
                    WHEN sch.day = 'Rabu' THEN 3
                    WHEN sch.day = 'Kamis' THEN 4
                    WHEN sch.day = 'Jumat' THEN 5
                    WHEN sch.day = 'Sabtu' THEN 6
                    ELSE 7
                END, sch.start_time)
            FROM public.schedules sch
            WHERE sch.class_id = v_class_name
              AND sch.deleted_at IS NULL
        ), '[]'::json) AS schedules,
        COALESCE((
            SELECT json_agg(row_to_json(t) ORDER BY t.due_date DESC)
            FROM public.tasks t
            WHERE t.class_id = v_class_id
              AND t.deleted_at IS NULL
        ), '[]'::json) AS tasks,
        COALESCE((
            SELECT json_agg(row_to_json(ann) ORDER BY ann.date DESC, ann.created_at DESC)
            FROM (
                SELECT *
                FROM public.announcements a
                WHERE a.audience_type IN ('all', 'parent')
                  AND a.deleted_at IS NULL
                ORDER BY a.date DESC, a.created_at DESC
                LIMIT 5
            ) ann
        ), '[]'::json) AS announcements,
        COALESCE((
            SELECT json_agg(row_to_json(ach) ORDER BY ach.date DESC)
            FROM public.student_achievements ach
            WHERE ach.student_id = student_id_param
              AND ach.deleted_at IS NULL
              AND (p_semester_id IS NULL OR ach.semester_id = p_semester_id)
        ), '[]'::json) AS achievements,
        COALESCE((
            SELECT json_agg(
                json_build_object(
                    'id', ph.id,
                    'subject', ph.subject,
                    'date', ph.date,
                    'period_label', ph.period_label,
                    'semester_id', ph.semester_id
                )
                ORDER BY ph.date ASC
            )
            FROM public.ph_schedules ph
            WHERE ph.class_id = v_class_id
              AND ph.deleted_at IS NULL
              AND (p_semester_id IS NULL OR ph.semester_id = p_semester_id)
        ), '[]'::json) AS "phSchedules";
END;
$function$;

REVOKE ALL ON FUNCTION public.get_student_portal_data(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_portal_data(uuid, text, uuid) TO anon, authenticated, service_role;

-- =============================================================================
-- 3. Harden public.get_student_portal_bintang (V-02)
--    VOLATILE (default) because rate-limit helper records attempts.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.get_student_portal_bintang(
    student_id_param uuid,
    access_code_param text
)
RETURNS TABLE (
    id uuid,
    student_id uuid,
    month character varying,
    adab_score character varying,
    adab_notes text,
    kedisiplinan_score character varying,
    kedisiplinan_notes text,
    kerapian_score character varying,
    kerapian_notes text,
    catatan_wali text,
    is_published boolean,
    created_at timestamptz,
    updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF student_id_param IS NULL OR access_code_param IS NULL OR btrim(access_code_param) = '' THEN
        RETURN;
    END IF;

    PERFORM public.check_portal_rpc_rate_limit('portal_bintang', student_id_param::text, 30, 60);

    IF NOT EXISTS (
        SELECT 1
        FROM public.students s
        WHERE s.id = student_id_param
          AND s.access_code = access_code_param
          AND s.deleted_at IS NULL
    ) THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        e.id,
        e.student_id,
        e.month,
        e.adab_score,
        e.adab_notes,
        e.kedisiplinan_score,
        e.kedisiplinan_notes,
        e.kerapian_score,
        e.kerapian_notes,
        e.catatan_wali,
        e.is_published,
        e.created_at,
        e.updated_at
    FROM public.bintang_monthly_evaluations e
    WHERE e.student_id = student_id_param
      AND e.is_published = true
    ORDER BY e.month DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_student_portal_bintang(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_portal_bintang(uuid, text) TO anon, authenticated, service_role;

-- =============================================================================
-- 4. Harden public.update_parent_info (V-03)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.update_parent_info(
    student_id_param uuid,
    access_code_param text,
    new_parent_name text,
    new_parent_phone text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_found boolean;
    v_name text := btrim(COALESCE(new_parent_name, ''));
    v_phone text := btrim(COALESCE(new_parent_phone, ''));
BEGIN
    IF student_id_param IS NULL OR access_code_param IS NULL OR btrim(access_code_param) = '' THEN
        RETURN false;
    END IF;

    PERFORM public.check_portal_rpc_rate_limit('update_parent_info', student_id_param::text, 15, 60);

    IF char_length(v_name) > 120 THEN
        RAISE EXCEPTION 'Nama orang tua maksimal 120 karakter.' USING ERRCODE = '22023';
    END IF;

    IF char_length(v_phone) > 25 OR v_phone !~ '^[0-9+\-\s()]*$' THEN
        RAISE EXCEPTION 'Format nomor telepon orang tua tidak valid.' USING ERRCODE = '22023';
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.students s
        WHERE s.id = student_id_param
          AND s.access_code = access_code_param
          AND s.deleted_at IS NULL
    ) INTO v_found;

    IF NOT v_found THEN
        RETURN false;
    END IF;

    UPDATE public.students
    SET
        parent_name = v_name,
        parent_phone = v_phone
    WHERE id = student_id_param
      AND access_code = access_code_param
      AND deleted_at IS NULL;

    RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.update_parent_info(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_parent_info(uuid, text, text, text) TO anon, authenticated, service_role;

-- =============================================================================
-- 5. Tracked & hardened portal RPCs (V-04, V-33)
-- =============================================================================

-- 5a. verify_access_code(access_code_param text)
CREATE OR REPLACE FUNCTION public.verify_access_code(
    access_code_param text
)
RETURNS TABLE (
    id uuid,
    access_code text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_code text := btrim(COALESCE(access_code_param, ''));
BEGIN
    IF v_code = '' THEN
        RETURN;
    END IF;

    PERFORM public.check_portal_rpc_rate_limit('verify_access_code_global', 'all', 300, 60);
    PERFORM public.check_portal_rpc_rate_limit('verify_access_code', upper(v_code), 10, 60);

    RETURN QUERY
    SELECT s.id, s.access_code
    FROM public.students s
    WHERE s.access_code = v_code
      AND s.deleted_at IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_access_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_access_code(text) TO anon, authenticated, service_role;

-- 5b. send_parent_message(student_id_param, access_code_param, message_param, teacher_user_id_param)
CREATE OR REPLACE FUNCTION public.send_parent_message(
    student_id_param uuid,
    access_code_param text,
    message_param text,
    teacher_user_id_param uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_teacher_id uuid;
    v_message text := btrim(COALESCE(message_param, ''));
BEGIN
    IF student_id_param IS NULL OR access_code_param IS NULL OR btrim(access_code_param) = '' THEN
        RAISE EXCEPTION 'Kode akses atau ID siswa tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    PERFORM public.check_portal_rpc_rate_limit('send_parent_message', student_id_param::text, 20, 60);

    IF v_message = '' THEN
        RAISE EXCEPTION 'Pesan tidak boleh kosong.' USING ERRCODE = '22023';
    END IF;

    IF char_length(v_message) > 2000 THEN
        RAISE EXCEPTION 'Pesan maksimal 2000 karakter.' USING ERRCODE = '22023';
    END IF;

    SELECT s.user_id
    INTO v_teacher_id
    FROM public.students s
    WHERE s.id = student_id_param
      AND s.access_code = access_code_param
      AND s.deleted_at IS NULL;

    IF v_teacher_id IS NULL THEN
        RAISE EXCEPTION 'Kode akses atau ID siswa tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.communications (
        student_id,
        user_id,
        sender,
        message,
        is_read
    ) VALUES (
        student_id_param,
        v_teacher_id,
        'parent',
        v_message,
        false
    );
END;
$$;

REVOKE ALL ON FUNCTION public.send_parent_message(uuid, text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_parent_message(uuid, text, text, uuid) TO anon, authenticated, service_role;

-- 5c. update_parent_message(student_id_param, access_code_param, message_id_param, new_message_param)
CREATE OR REPLACE FUNCTION public.update_parent_message(
    student_id_param uuid,
    access_code_param text,
    message_id_param uuid,
    new_message_param text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_message text := btrim(COALESCE(new_message_param, ''));
BEGIN
    IF student_id_param IS NULL OR message_id_param IS NULL OR access_code_param IS NULL OR btrim(access_code_param) = '' THEN
        RAISE EXCEPTION 'Parameter tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    PERFORM public.check_portal_rpc_rate_limit('update_parent_message', student_id_param::text, 20, 60);

    IF v_message = '' THEN
        RAISE EXCEPTION 'Pesan tidak boleh kosong.' USING ERRCODE = '22023';
    END IF;

    IF char_length(v_message) > 2000 THEN
        RAISE EXCEPTION 'Pesan maksimal 2000 karakter.' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.students s
        WHERE s.id = student_id_param
          AND s.access_code = access_code_param
          AND s.deleted_at IS NULL
    ) THEN
        RAISE EXCEPTION 'Kode akses atau ID siswa tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.communications c
    SET message = v_message
    WHERE c.id = message_id_param
      AND c.student_id = student_id_param
      AND c.sender = 'parent'
      AND c.deleted_at IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pesan tidak ditemukan atau tidak dapat diubah.' USING ERRCODE = 'P0002';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.update_parent_message(uuid, text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_parent_message(uuid, text, uuid, text) TO anon, authenticated, service_role;

-- 5d. delete_parent_message(student_id_param, access_code_param, message_id_param)
CREATE OR REPLACE FUNCTION public.delete_parent_message(
    student_id_param uuid,
    access_code_param text,
    message_id_param uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF student_id_param IS NULL OR message_id_param IS NULL OR access_code_param IS NULL OR btrim(access_code_param) = '' THEN
        RAISE EXCEPTION 'Parameter tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    PERFORM public.check_portal_rpc_rate_limit('delete_parent_message', student_id_param::text, 20, 60);

    IF NOT EXISTS (
        SELECT 1
        FROM public.students s
        WHERE s.id = student_id_param
          AND s.access_code = access_code_param
          AND s.deleted_at IS NULL
    ) THEN
        RAISE EXCEPTION 'Kode akses atau ID siswa tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.communications c
    SET deleted_at = now()
    WHERE c.id = message_id_param
      AND c.student_id = student_id_param
      AND c.sender = 'parent'
      AND c.deleted_at IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pesan tidak ditemukan atau tidak dapat dihapus.' USING ERRCODE = 'P0002';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_parent_message(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_parent_message(uuid, text, uuid) TO anon, authenticated, service_role;

-- =============================================================================
-- 6. Mark teacher messages as read from Parent Portal (V-33)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.mark_portal_messages_read(
    p_student_id uuid,
    p_access_code text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_updated integer := 0;
BEGIN
    IF p_student_id IS NULL OR p_access_code IS NULL OR btrim(p_access_code) = '' THEN
        RAISE EXCEPTION 'Kode akses atau ID siswa tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    PERFORM public.check_portal_rpc_rate_limit('mark_portal_messages_read', p_student_id::text, 30, 60);

    IF NOT EXISTS (
        SELECT 1
        FROM public.students s
        WHERE s.id = p_student_id
          AND s.access_code = p_access_code
          AND s.deleted_at IS NULL
    ) THEN
        RAISE EXCEPTION 'Kode akses atau ID siswa tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.communications c
    SET is_read = true
    WHERE c.student_id = p_student_id
      AND c.sender = 'teacher'
      AND c.is_read = false
      AND c.deleted_at IS NULL;

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_portal_messages_read(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_portal_messages_read(uuid, text) TO anon, authenticated, service_role;

-- =============================================================================
-- 7. Safely revoke diagnostic setup RPC from PUBLIC, anon
-- =============================================================================
DO $$
BEGIN
    IF to_regprocedure('public.verify_parent_portal_setup()') IS NOT NULL THEN
        EXECUTE 'REVOKE ALL ON FUNCTION public.verify_parent_portal_setup() FROM PUBLIC, anon';
    END IF;
END $$;
