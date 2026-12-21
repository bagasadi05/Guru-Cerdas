-- =============================================================================
-- Migration: 20261221121000_harden_settings_school_semester_push.sql
-- Date     : 2026-12-21
-- Scope    : Menu #13 (Pengaturan Sistem /pengaturan) SQL & RLS Hardening
--            Findings: #2, #3, #4, #5, #23, #24
--   1. Enable RLS on public.school_info with role-scoped SELECT (approved staff)
--      and INSERT/UPDATE/DELETE (approved admin or approved owner).
--   2. Harden public.activate_semester(p_semester_id uuid, p_year_id uuid)
--      (preserving exact 2-arg signature from 20260117000000_fix_settings_issues.sql)
--      with approved admin/leadership check, active row validation, global atomic
--      switch, search_path pinning, and locked EXECUTE grants.
--   3. Harden parent push RPCs (subscribe_parent, unsubscribe_parent,
--      get_parent_subscription_status) with per-student rate-limit guards,
--      search_path pinning, and anti-hijack protection on ON CONFLICT (endpoint)
--      when user_id IS NOT NULL; tighten push_subscriptions teacher INSERT/UPDATE
--      policies to require student_id IS NULL.
--   4. Tighten semesters & academic_years SELECT policies (dropping USING (true)
--      policies from 20260714000300_read_all_semesters.sql) to require
--      deleted_at IS NULL AND public.is_approved_staff((SELECT auth.uid())).
--   5. Tighten public.get_user_role(uuid) to allow only self-read, approved
--      admin/leadership callers, or service_role.
-- Nature   : IDEMPOTENT (safe to re-run).
-- =============================================================================

-- =============================================================================
-- 1. public.school_info RLS (#2)
-- =============================================================================
ALTER TABLE public.school_info ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Approved staff can view school_info" ON public.school_info;
DROP POLICY IF EXISTS "Admin or owner can insert school_info" ON public.school_info;
DROP POLICY IF EXISTS "Admin or owner can update school_info" ON public.school_info;
DROP POLICY IF EXISTS "Admin or owner can delete school_info" ON public.school_info;

CREATE POLICY "Approved staff can view school_info"
    ON public.school_info
    FOR SELECT
    TO authenticated
    USING (
        deleted_at IS NULL
        AND public.is_approved_staff((SELECT auth.uid()))
    );

CREATE POLICY "Admin or owner can insert school_info"
    ON public.school_info
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            (SELECT auth.uid()) = user_id
            OR EXISTS (
                SELECT 1
                FROM public.user_roles ur
                WHERE ur.user_id = (SELECT auth.uid())
                  AND ur.role = 'admin'
                  AND ur.is_approved = true
                  AND ur.deleted_at IS NULL
            )
        )
    );

CREATE POLICY "Admin or owner can update school_info"
    ON public.school_info
    FOR UPDATE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            (SELECT auth.uid()) = user_id
            OR EXISTS (
                SELECT 1
                FROM public.user_roles ur
                WHERE ur.user_id = (SELECT auth.uid())
                  AND ur.role = 'admin'
                  AND ur.is_approved = true
                  AND ur.deleted_at IS NULL
            )
        )
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            (SELECT auth.uid()) = user_id
            OR EXISTS (
                SELECT 1
                FROM public.user_roles ur
                WHERE ur.user_id = (SELECT auth.uid())
                  AND ur.role = 'admin'
                  AND ur.is_approved = true
                  AND ur.deleted_at IS NULL
            )
        )
    );

CREATE POLICY "Admin or owner can delete school_info"
    ON public.school_info
    FOR DELETE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            (SELECT auth.uid()) = user_id
            OR EXISTS (
                SELECT 1
                FROM public.user_roles ur
                WHERE ur.user_id = (SELECT auth.uid())
                  AND ur.role = 'admin'
                  AND ur.is_approved = true
                  AND ur.deleted_at IS NULL
            )
        )
    );

-- =============================================================================
-- 2. Harden public.activate_semester(p_semester_id uuid, p_year_id uuid) (#3)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.activate_semester(
    p_semester_id uuid,
    p_year_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_is_authorized boolean := false;
    v_target_year_id uuid;
BEGIN
    IF auth.role() = 'service_role' THEN
        v_is_authorized := true;
    ELSIF v_uid IS NOT NULL THEN
        SELECT EXISTS (
            SELECT 1
            FROM public.user_roles ur
            WHERE ur.user_id = v_uid
              AND ur.is_approved = true
              AND ur.deleted_at IS NULL
              AND ur.role IN ('admin', 'kepala_madrasah', 'waka_kurikulum', 'waka_kesiswaan')
        ) INTO v_is_authorized;
    END IF;

    IF NOT v_is_authorized THEN
        RAISE EXCEPTION 'Unauthorized: hanya admin atau pimpinan terverifikasi yang dapat mengaktifkan semester.'
            USING ERRCODE = '42501';
    END IF;

    IF p_semester_id IS NULL OR p_year_id IS NULL THEN
        RAISE EXCEPTION 'Parameter p_semester_id dan p_year_id wajib diisi.'
            USING ERRCODE = '22023';
    END IF;

    -- Verify academic year exists and is not soft-deleted
    IF NOT EXISTS (
        SELECT 1
        FROM public.academic_years ay
        WHERE ay.id = p_year_id
          AND ay.deleted_at IS NULL
    ) THEN
        RAISE EXCEPTION 'Tahun ajaran tidak ditemukan atau sudah dihapus.'
            USING ERRCODE = 'P0002';
    END IF;

    -- Verify semester exists, is not soft-deleted, and belongs to p_year_id
    SELECT s.academic_year_id
    INTO v_target_year_id
    FROM public.semesters s
    WHERE s.id = p_semester_id
      AND s.deleted_at IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Semester tidak ditemukan atau sudah dihapus.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_target_year_id IS DISTINCT FROM p_year_id THEN
        RAISE EXCEPTION 'Semester tidak sesuai dengan tahun ajaran yang dipilih.'
            USING ERRCODE = '22023';
    END IF;

    -- Deactivate all active semesters globally and activate target semester
    UPDATE public.semesters
    SET is_active = false
    WHERE is_active = true
      AND id <> p_semester_id;

    UPDATE public.semesters
    SET is_active = true
    WHERE id = p_semester_id
      AND deleted_at IS NULL;

    -- Deactivate all active academic years globally and activate target year
    UPDATE public.academic_years
    SET is_active = false
    WHERE is_active = true
      AND id <> p_year_id;

    UPDATE public.academic_years
    SET is_active = true
    WHERE id = p_year_id
      AND deleted_at IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.activate_semester(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_semester(uuid, uuid) TO authenticated, service_role;

-- =============================================================================
-- 3. Harden push_subscriptions policies & parent push RPCs (#4, #5)
-- =============================================================================

-- Teacher INSERT/UPDATE policies must ensure student_id IS NULL
DROP POLICY IF EXISTS "Users can insert their own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can update their own push subscriptions" ON public.push_subscriptions;

CREATE POLICY "Users can insert their own push subscriptions"
    ON public.push_subscriptions
    FOR INSERT
    TO authenticated
    WITH CHECK (
        (SELECT auth.uid()) = user_id
        AND student_id IS NULL
    );

CREATE POLICY "Users can update their own push subscriptions"
    ON public.push_subscriptions
    FOR UPDATE
    TO authenticated
    USING (
        (SELECT auth.uid()) = user_id
        AND student_id IS NULL
    )
    WITH CHECK (
        (SELECT auth.uid()) = user_id
        AND student_id IS NULL
    );

-- Rate-limit backing table for unauthenticated parent portal push RPCs
CREATE TABLE IF NOT EXISTS public.parent_push_rate_limits (
    student_id uuid NOT NULL,
    action_type text NOT NULL,
    window_start timestamptz NOT NULL,
    request_count integer NOT NULL DEFAULT 1,
    PRIMARY KEY (student_id, action_type, window_start)
);

ALTER TABLE public.parent_push_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.parent_push_rate_limits FROM PUBLIC, anon, authenticated;

-- Internal helper for parent push RPC attempt throttling (SECURITY DEFINER only)
CREATE OR REPLACE FUNCTION public.check_parent_push_rate_limit(
    p_student_id uuid,
    p_action_type text,
    p_max_requests integer DEFAULT 20,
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
BEGIN
    IF p_student_id IS NULL OR p_window_seconds <= 0 THEN
        RETURN false;
    END IF;

    v_window_start := to_timestamp(
        floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds
    );

    INSERT INTO public.parent_push_rate_limits (
        student_id,
        action_type,
        window_start,
        request_count
    ) VALUES (
        p_student_id,
        p_action_type,
        v_window_start,
        1
    )
    ON CONFLICT (student_id, action_type, window_start)
    DO UPDATE SET request_count = public.parent_push_rate_limits.request_count + 1
    RETURNING request_count INTO v_count;

    -- Best-effort cleanup of stale buckets (> 1 day old)
    DELETE FROM public.parent_push_rate_limits
    WHERE window_start < now() - interval '1 day';

    RETURN v_count <= p_max_requests;
END;
$$;

REVOKE ALL ON FUNCTION public.check_parent_push_rate_limit(uuid, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_parent_push_rate_limit(uuid, text, integer, integer) TO service_role;

-- Harden subscribe_parent: rate limit + reject hijacking teacher subscription rows
CREATE OR REPLACE FUNCTION public.subscribe_parent(
    p_student_id uuid,
    p_access_code text,
    p_endpoint text,
    p_p256dh text,
    p_auth text,
    p_user_agent text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_student_exists boolean;
    v_existing_user_id uuid;
    v_sub_id uuid;
BEGIN
    IF p_student_id IS NULL OR p_access_code IS NULL OR btrim(p_access_code) = '' THEN
        RAISE EXCEPTION 'Kode akses atau ID siswa tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    IF NOT public.check_parent_push_rate_limit(p_student_id, 'subscribe_parent', 20, 60) THEN
        RAISE EXCEPTION 'Terlalu banyak percobaan. Silakan coba lagi beberapa saat.' USING ERRCODE = 'P0001';
    END IF;

    -- Validate access code
    SELECT EXISTS (
        SELECT 1
        FROM public.students
        WHERE id = p_student_id
          AND access_code = p_access_code
          AND deleted_at IS NULL
    ) INTO v_student_exists;

    IF NOT v_student_exists THEN
        RAISE EXCEPTION 'Kode akses atau ID siswa tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    -- Prevent parent portal from overwriting/hijacking an existing teacher/staff subscription
    SELECT user_id
    INTO v_existing_user_id
    FROM public.push_subscriptions
    WHERE endpoint = p_endpoint
    LIMIT 1;

    IF v_existing_user_id IS NOT NULL THEN
        RAISE EXCEPTION 'Endpoint langganan sudah terdaftar untuk akun staf.' USING ERRCODE = '42501';
    END IF;

    -- Upsert subscription (guarded so user_id IS NULL rows only)
    INSERT INTO public.push_subscriptions (
        student_id,
        user_id,
        endpoint,
        p256dh,
        auth,
        user_agent,
        is_active,
        last_seen_at
    ) VALUES (
        p_student_id,
        NULL,
        p_endpoint,
        p_p256dh,
        p_auth,
        p_user_agent,
        true,
        now()
    )
    ON CONFLICT (endpoint) DO UPDATE SET
        student_id = EXCLUDED.student_id,
        p256dh = EXCLUDED.p256dh,
        auth = EXCLUDED.auth,
        user_agent = EXCLUDED.user_agent,
        is_active = true,
        last_seen_at = now()
    WHERE public.push_subscriptions.user_id IS NULL
    RETURNING id INTO v_sub_id;

    IF v_sub_id IS NULL THEN
        RAISE EXCEPTION 'Endpoint langganan sudah terdaftar untuk akun staf.' USING ERRCODE = '42501';
    END IF;

    RETURN jsonb_build_object('ok', true, 'id', v_sub_id);
END;
$$;

-- Harden unsubscribe_parent with rate limit + pinned search_path
CREATE OR REPLACE FUNCTION public.unsubscribe_parent(
    p_student_id uuid,
    p_access_code text,
    p_endpoint text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_student_exists boolean;
BEGIN
    IF p_student_id IS NULL OR p_access_code IS NULL OR btrim(p_access_code) = '' THEN
        RAISE EXCEPTION 'Kode akses atau ID siswa tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    IF NOT public.check_parent_push_rate_limit(p_student_id, 'unsubscribe_parent', 20, 60) THEN
        RAISE EXCEPTION 'Terlalu banyak percobaan. Silakan coba lagi beberapa saat.' USING ERRCODE = 'P0001';
    END IF;

    -- Validate access code
    SELECT EXISTS (
        SELECT 1
        FROM public.students
        WHERE id = p_student_id
          AND access_code = p_access_code
          AND deleted_at IS NULL
    ) INTO v_student_exists;

    IF NOT v_student_exists THEN
        RAISE EXCEPTION 'Kode akses atau ID siswa tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    -- Deactivate only parent subscription rows matching this student
    UPDATE public.push_subscriptions
    SET is_active = false
    WHERE endpoint = p_endpoint
      AND student_id = p_student_id
      AND user_id IS NULL;

    RETURN jsonb_build_object('ok', true);
END;
$$;

-- Harden get_parent_subscription_status with rate limit + pinned search_path
CREATE OR REPLACE FUNCTION public.get_parent_subscription_status(
    p_student_id uuid,
    p_access_code text,
    p_endpoint text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_student_exists boolean;
    v_is_active boolean;
BEGIN
    IF p_student_id IS NULL OR p_access_code IS NULL OR btrim(p_access_code) = '' THEN
        RAISE EXCEPTION 'Kode akses atau ID siswa tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    IF NOT public.check_parent_push_rate_limit(p_student_id, 'get_parent_subscription_status', 30, 60) THEN
        RAISE EXCEPTION 'Terlalu banyak percobaan. Silakan coba lagi beberapa saat.' USING ERRCODE = 'P0001';
    END IF;

    -- Validate access code
    SELECT EXISTS (
        SELECT 1
        FROM public.students
        WHERE id = p_student_id
          AND access_code = p_access_code
          AND deleted_at IS NULL
    ) INTO v_student_exists;

    IF NOT v_student_exists THEN
        RAISE EXCEPTION 'Kode akses atau ID siswa tidak valid.' USING ERRCODE = 'P0001';
    END IF;

    -- Check if active subscription exists
    SELECT is_active
    INTO v_is_active
    FROM public.push_subscriptions
    WHERE endpoint = p_endpoint
      AND student_id = p_student_id
      AND user_id IS NULL
    LIMIT 1;

    RETURN jsonb_build_object(
        'registered', v_is_active IS NOT NULL,
        'is_active', COALESCE(v_is_active, false)
    );
END;
$$;

-- Keep parent portal RPCs executable by anon/authenticated (they authenticate via access_code)
GRANT EXECUTE ON FUNCTION public.subscribe_parent(uuid, text, text, text, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.unsubscribe_parent(uuid, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_parent_subscription_status(uuid, text, text) TO anon, authenticated, service_role;

-- =============================================================================
-- 4. Tighten semesters & academic_years SELECT policies (#23)
-- =============================================================================
DROP POLICY IF EXISTS "Authenticated users can view semesters" ON public.semesters;
DROP POLICY IF EXISTS "Approved staff can view semesters" ON public.semesters;

CREATE POLICY "Approved staff can view semesters"
    ON public.semesters
    FOR SELECT
    TO authenticated
    USING (
        deleted_at IS NULL
        AND public.is_approved_staff((SELECT auth.uid()))
    );

DROP POLICY IF EXISTS "Authenticated users can view academic years" ON public.academic_years;
DROP POLICY IF EXISTS "Approved staff can view academic years" ON public.academic_years;

CREATE POLICY "Approved staff can view academic years"
    ON public.academic_years
    FOR SELECT
    TO authenticated
    USING (
        deleted_at IS NULL
        AND public.is_approved_staff((SELECT auth.uid()))
    );

-- =============================================================================
-- 5. Tighten public.get_user_role(uuid) (#24)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.get_user_role(p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_can_read boolean := false;
BEGIN
    IF auth.role() = 'service_role' THEN
        v_can_read := true;
    ELSIF v_uid IS NOT NULL THEN
        IF p_user_id = v_uid THEN
            v_can_read := true;
        ELSE
            SELECT EXISTS (
                SELECT 1
                FROM public.user_roles ur
                WHERE ur.user_id = v_uid
                  AND ur.is_approved = true
                  AND ur.deleted_at IS NULL
                  AND ur.role IN ('admin', 'kepala_madrasah', 'waka_kurikulum', 'waka_kesiswaan')
            ) INTO v_can_read;
        END IF;
    END IF;

    IF NOT v_can_read THEN
        RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
    END IF;

    RETURN (
        SELECT ur.role
        FROM public.user_roles ur
        WHERE ur.user_id = p_user_id
          AND ur.deleted_at IS NULL
        LIMIT 1
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_user_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_role(uuid) TO authenticated, service_role;
