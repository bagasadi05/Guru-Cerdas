-- =============================================================================
-- Migration: 20261212120000_security_hardening_rls_rpc_storage.sql
-- Date     : 2026-12-12
-- Scope    : Security Hardening Batch 1 (#3 DB-side, #5, #6, #7, #8, #32)
--   1. Helper `public.is_approved_staff(uuid DEFAULT auth.uid())`
--   2. Gate cross-teacher RLS (`violations`, `bintang_*`, `user_roles`) and
--      `public.get_active_classes()` with `is_approved_staff` (while preserving
--      self-read on `user_roles` so pending users can view approval status).
--   3. Lock down `public.rate_limits` (RLS + REVOKE) and harden
--      `public.check_rate_limit` (search_path + caller ownership check).
--   4. Lock down `public.set_dispatch_push_config(text, text)` (REVOKE +
--      search_path).
--   5. Lock down `public.deletion_audit` (drop permissive insert policy +
--      REVOKE direct writes; SECURITY DEFINER trigger continues working).
--   6. Harden storage buckets (`student_assets`, `communication_attachments`)
--      with 10 MB size limit, strict safe MIME allowlists (no SVG/HTML/JS),
--      and owner/admin + staff + path-traversal RLS on `student_assets`.
--   7. Pin `SET search_path = public, pg_temp` on `public.log_audit_event()`.
-- Nature   : IDEMPOTENT (safe to re-run).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Helper: public.is_approved_staff(p_user_id uuid DEFAULT auth.uid())
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_approved_staff(p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT p_user_id IS NOT NULL
       AND EXISTS (
           SELECT 1
           FROM public.user_roles ur
           WHERE ur.user_id = p_user_id
             AND ur.is_approved = true
             AND ur.deleted_at IS NULL
             AND COALESCE(ur.role, '') NOT IN ('student', 'parent')
       );
$$;

REVOKE ALL ON FUNCTION public.is_approved_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_approved_staff(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.is_approved_staff(uuid) IS
    'Verifies that the given user exists in public.user_roles with is_approved = true, deleted_at IS NULL, and a non-student/non-parent staff role.';

-- -----------------------------------------------------------------------------
-- 2. Harden Cross-Teacher RLS & get_active_classes() with is_approved_staff
-- -----------------------------------------------------------------------------

-- 2.1 public.violations
-- Remove legacy permissive policy left over from 20260625150000
DROP POLICY IF EXISTS "Violations: all teachers can select" ON public.violations;
DROP POLICY IF EXISTS "violations_select_authenticated" ON public.violations;
DROP POLICY IF EXISTS "violations_insert_authenticated" ON public.violations;
DROP POLICY IF EXISTS "violations_update_authenticated" ON public.violations;
DROP POLICY IF EXISTS "violations_delete_authenticated" ON public.violations;

CREATE POLICY "violations_select_authenticated"
    ON public.violations
    FOR SELECT
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR public.can_access_student_behavior_record((SELECT auth.uid()), student_id, semester_id)
            OR public.is_leadership((SELECT auth.uid()))
        )
    );

CREATE POLICY "violations_insert_authenticated"
    ON public.violations
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND user_id = (SELECT auth.uid())
    );

CREATE POLICY "violations_update_authenticated"
    ON public.violations
    FOR UPDATE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR public.can_access_student_behavior_record((SELECT auth.uid()), student_id, semester_id)
            OR public.is_admin_user((SELECT auth.uid()))
            OR public.is_leadership((SELECT auth.uid()))
            OR EXISTS (
                SELECT 1
                FROM public.teacher_class_assignments tca
                JOIN public.students s ON s.class_id = tca.class_id
                WHERE s.id = violations.student_id
                  AND tca.teacher_user_id = (SELECT auth.uid())
                  AND tca.assignment_role = 'homeroom'::text
                  AND tca.deleted_at IS NULL
            )
        )
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR public.can_access_student_behavior_record((SELECT auth.uid()), student_id, semester_id)
            OR public.is_admin_user((SELECT auth.uid()))
            OR public.is_leadership((SELECT auth.uid()))
            OR EXISTS (
                SELECT 1
                FROM public.teacher_class_assignments tca
                JOIN public.students s ON s.class_id = tca.class_id
                WHERE s.id = violations.student_id
                  AND tca.teacher_user_id = (SELECT auth.uid())
                  AND tca.assignment_role = 'homeroom'::text
                  AND tca.deleted_at IS NULL
            )
        )
    );

CREATE POLICY "violations_delete_authenticated"
    ON public.violations
    FOR DELETE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR public.can_access_student_behavior_record((SELECT auth.uid()), student_id, semester_id)
            OR public.is_admin_user((SELECT auth.uid()))
            OR public.is_leadership((SELECT auth.uid()))
            OR EXISTS (
                SELECT 1
                FROM public.teacher_class_assignments tca
                JOIN public.students s ON s.class_id = tca.class_id
                WHERE s.id = violations.student_id
                  AND tca.teacher_user_id = (SELECT auth.uid())
                  AND tca.assignment_role = 'homeroom'::text
                  AND tca.deleted_at IS NULL
            )
        )
    );

-- 2.2 public.bintang_mentoring_logs
DROP POLICY IF EXISTS "Mentors can view mentoring logs" ON public.bintang_mentoring_logs;
DROP POLICY IF EXISTS "Mentors can insert mentoring logs" ON public.bintang_mentoring_logs;
DROP POLICY IF EXISTS "Mentors can update own mentoring logs" ON public.bintang_mentoring_logs;
DROP POLICY IF EXISTS "Mentors can delete own mentoring logs" ON public.bintang_mentoring_logs;

CREATE POLICY "Mentors can view mentoring logs"
    ON public.bintang_mentoring_logs
    FOR SELECT
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
    );

CREATE POLICY "Mentors can insert mentoring logs"
    ON public.bintang_mentoring_logs
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (SELECT auth.uid()) = mentor_id
    );

CREATE POLICY "Mentors can update own mentoring logs"
    ON public.bintang_mentoring_logs
    FOR UPDATE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (SELECT auth.uid()) = mentor_id
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (SELECT auth.uid()) = mentor_id
    );

CREATE POLICY "Mentors can delete own mentoring logs"
    ON public.bintang_mentoring_logs
    FOR DELETE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (SELECT auth.uid()) = mentor_id
    );

-- 2.3 public.bintang_daily_observations
DROP POLICY IF EXISTS "Teachers can view daily observations" ON public.bintang_daily_observations;
DROP POLICY IF EXISTS "Teachers can insert daily observations" ON public.bintang_daily_observations;
DROP POLICY IF EXISTS "Teachers can update own daily observations" ON public.bintang_daily_observations;
DROP POLICY IF EXISTS "Teachers can delete own daily observations" ON public.bintang_daily_observations;

CREATE POLICY "Teachers can view daily observations"
    ON public.bintang_daily_observations
    FOR SELECT
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
    );

CREATE POLICY "Teachers can insert daily observations"
    ON public.bintang_daily_observations
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (SELECT auth.uid()) = teacher_id
    );

CREATE POLICY "Teachers can update own daily observations"
    ON public.bintang_daily_observations
    FOR UPDATE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (SELECT auth.uid()) = teacher_id
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (SELECT auth.uid()) = teacher_id
    );

CREATE POLICY "Teachers can delete own daily observations"
    ON public.bintang_daily_observations
    FOR DELETE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (SELECT auth.uid()) = teacher_id
    );

-- 2.4 public.bintang_monthly_evaluations
DROP POLICY IF EXISTS "Evaluations: evaluator, admin, leadership, or homeroom select" ON public.bintang_monthly_evaluations;
CREATE POLICY "Evaluations: evaluator, admin, leadership, or homeroom select"
    ON public.bintang_monthly_evaluations
    FOR SELECT
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            (SELECT auth.uid()) = evaluator_id
            OR public.is_leadership((SELECT auth.uid()))
            OR EXISTS (
                SELECT 1
                FROM public.teacher_class_assignments tca
                JOIN public.students s ON s.class_id = tca.class_id
                WHERE s.id = bintang_monthly_evaluations.student_id
                  AND tca.teacher_user_id = (SELECT auth.uid())
                  AND tca.assignment_role = 'homeroom'
                  AND tca.deleted_at IS NULL
            )
            OR (
                is_published = true
                AND EXISTS (
                    SELECT 1
                    FROM public.students s
                    WHERE s.id = bintang_monthly_evaluations.student_id
                      AND (
                          s.user_id = (SELECT auth.uid())
                          OR EXISTS (
                              SELECT 1
                              FROM public.teacher_class_assignments tca
                              WHERE tca.class_id = s.class_id
                                AND tca.teacher_user_id = (SELECT auth.uid())
                                AND tca.deleted_at IS NULL
                          )
                      )
                )
            )
        )
    );

DROP POLICY IF EXISTS "Evaluations: evaluator can insert own" ON public.bintang_monthly_evaluations;
CREATE POLICY "Evaluations: evaluator can insert own"
    ON public.bintang_monthly_evaluations
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (SELECT auth.uid()) = evaluator_id
        AND (
            public.is_leadership((SELECT auth.uid()))
            OR EXISTS (
                SELECT 1
                FROM public.teacher_class_assignments tca
                JOIN public.students s ON s.class_id = tca.class_id
                WHERE s.id = bintang_monthly_evaluations.student_id
                  AND tca.teacher_user_id = (SELECT auth.uid())
                  AND tca.assignment_role = 'homeroom'
                  AND tca.deleted_at IS NULL
            )
        )
    );

DROP POLICY IF EXISTS "Evaluations: authorized update" ON public.bintang_monthly_evaluations;
CREATE POLICY "Evaluations: authorized update"
    ON public.bintang_monthly_evaluations
    FOR UPDATE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            ((SELECT auth.uid()) = evaluator_id)
            OR public.is_leadership((SELECT auth.uid()))
            OR EXISTS (
                SELECT 1
                FROM public.teacher_class_assignments tca
                JOIN public.students s ON s.class_id = tca.class_id
                WHERE s.id = bintang_monthly_evaluations.student_id
                  AND tca.teacher_user_id = (SELECT auth.uid())
                  AND tca.assignment_role = 'homeroom'
                  AND tca.deleted_at IS NULL
            )
        )
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            ((SELECT auth.uid()) = evaluator_id)
            OR public.is_leadership((SELECT auth.uid()))
            OR EXISTS (
                SELECT 1
                FROM public.teacher_class_assignments tca
                JOIN public.students s ON s.class_id = tca.class_id
                WHERE s.id = bintang_monthly_evaluations.student_id
                  AND tca.teacher_user_id = (SELECT auth.uid())
                  AND tca.assignment_role = 'homeroom'
                  AND tca.deleted_at IS NULL
            )
        )
    );

DROP POLICY IF EXISTS "Evaluations: evaluator, admin, or homeroom can delete" ON public.bintang_monthly_evaluations;
CREATE POLICY "Evaluations: evaluator, admin, or homeroom can delete"
    ON public.bintang_monthly_evaluations
    FOR DELETE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND is_published = false
        AND (
            (SELECT auth.uid()) = evaluator_id
            OR public.is_leadership((SELECT auth.uid()))
            OR EXISTS (
                SELECT 1
                FROM public.teacher_class_assignments tca
                JOIN public.students s ON s.class_id = tca.class_id
                WHERE s.id = bintang_monthly_evaluations.student_id
                  AND tca.teacher_user_id = (SELECT auth.uid())
                  AND tca.assignment_role = 'homeroom'
                  AND tca.deleted_at IS NULL
            )
        )
    );

-- 2.5 public.user_roles (SELECT)
-- Pending users can still read their own row so useAuth can display pending status,
-- but cannot enumerate other staff accounts until approved.
DROP POLICY IF EXISTS "Admins can read all roles" ON public.user_roles;
DROP POLICY IF EXISTS "Authenticated users can read user roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users can read own role" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_select" ON public.user_roles;

CREATE POLICY "user_roles_select"
    ON public.user_roles
    FOR SELECT
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR (
            public.is_approved_staff((SELECT auth.uid()))
            AND deleted_at IS NULL
        )
        OR public.is_admin_user((SELECT auth.uid()))
    );

-- 2.6 public.get_active_classes()
CREATE OR REPLACE FUNCTION public.get_active_classes()
RETURNS TABLE (
    id uuid,
    name text,
    user_id uuid
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
STABLE
AS $$
    SELECT c.id, c.name, c.user_id
    FROM public.classes c
    WHERE (
            COALESCE(auth.role(), '') = 'service_role'
            OR public.is_approved_staff(auth.uid())
          )
      AND c.deleted_at IS NULL
      AND c.is_archived = false
    ORDER BY c.name;
$$;

REVOKE ALL ON FUNCTION public.get_active_classes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_classes() TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Harden public.rate_limits & public.check_rate_limit
-- -----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_rate_limit(
    p_user_id UUID,
    p_action_type TEXT,
    p_max_requests INTEGER DEFAULT 100,
    p_window_minutes INTEGER DEFAULT 60
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_count INTEGER;
    v_window_start TIMESTAMPTZ;
BEGIN
    IF COALESCE(auth.role(), '') <> 'service_role'
       AND (auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid()) THEN
        RAISE EXCEPTION 'Unauthorized: cannot check rate limit for another user'
            USING ERRCODE = '42501';
    END IF;

    IF p_window_minutes IS NULL OR p_window_minutes <= 0 THEN
        RAISE EXCEPTION 'Invalid p_window_minutes: must be positive'
            USING ERRCODE = '22023';
    END IF;

    v_window_start := date_trunc('hour', NOW()) +
        (floor(EXTRACT(MINUTE FROM NOW()) / p_window_minutes) * p_window_minutes || ' minutes')::INTERVAL;

    INSERT INTO public.rate_limits (user_id, action_type, window_start, request_count)
    VALUES (p_user_id, p_action_type, v_window_start, 1)
    ON CONFLICT (user_id, action_type, window_start)
    DO UPDATE SET request_count = public.rate_limits.request_count + 1
    RETURNING request_count INTO v_count;

    RETURN v_count <= p_max_requests;
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit(uuid, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(uuid, text, integer, integer) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Lock down public.set_dispatch_push_config(text, text)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF to_regprocedure('public.set_dispatch_push_config(text, text)') IS NOT NULL THEN
        EXECUTE 'REVOKE ALL ON FUNCTION public.set_dispatch_push_config(text, text) FROM PUBLIC, anon, authenticated';
        EXECUTE 'ALTER FUNCTION public.set_dispatch_push_config(text, text) SET search_path = public, pg_temp';
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 5. Lock down public.deletion_audit direct writes
--    (capture_soft_delete() runs as SECURITY DEFINER owner and continues to work)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow trigger inserts" ON public.deletion_audit;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.deletion_audit FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. Harden Storage Buckets (student_assets & communication_attachments)
--    and student_assets object policies (owner/admin + approved staff + no ..)
-- -----------------------------------------------------------------------------
UPDATE storage.buckets
SET file_size_limit = 10485760,
    allowed_mime_types = ARRAY[
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf'
    ]
WHERE id = 'student_assets';

UPDATE storage.buckets
SET file_size_limit = 10485760,
    allowed_mime_types = ARRAY[
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]
WHERE id = 'communication_attachments';

-- 6.1 achievement_certificates folder in student_assets
DROP POLICY IF EXISTS "achievement_certificates_insert" ON storage.objects;
CREATE POLICY "achievement_certificates_insert"
    ON storage.objects
    FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'student_assets'
        AND (storage.foldername(name))[1] = 'achievement_certificates'
        AND name !~ '(^|/)\.\.(/|$)'
        AND public.is_approved_staff((SELECT auth.uid()))
    );

DROP POLICY IF EXISTS "achievement_certificates_select" ON storage.objects;
CREATE POLICY "achievement_certificates_select"
    ON storage.objects
    FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'student_assets'
        AND (storage.foldername(name))[1] = 'achievement_certificates'
        AND name !~ '(^|/)\.\.(/|$)'
        AND public.is_approved_staff((SELECT auth.uid()))
    );

DROP POLICY IF EXISTS "achievement_certificates_update" ON storage.objects;
CREATE POLICY "achievement_certificates_update"
    ON storage.objects
    FOR UPDATE
    TO authenticated
    USING (
        bucket_id = 'student_assets'
        AND (storage.foldername(name))[1] = 'achievement_certificates'
        AND name !~ '(^|/)\.\.(/|$)'
        AND public.is_approved_staff((SELECT auth.uid()))
        AND (
            owner = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
        )
    )
    WITH CHECK (
        bucket_id = 'student_assets'
        AND (storage.foldername(name))[1] = 'achievement_certificates'
        AND name !~ '(^|/)\.\.(/|$)'
        AND public.is_approved_staff((SELECT auth.uid()))
        AND (
            owner = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
        )
    );

DROP POLICY IF EXISTS "achievement_certificates_delete" ON storage.objects;
CREATE POLICY "achievement_certificates_delete"
    ON storage.objects
    FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'student_assets'
        AND (storage.foldername(name))[1] = 'achievement_certificates'
        AND name !~ '(^|/)\.\.(/|$)'
        AND public.is_approved_staff((SELECT auth.uid()))
        AND (
            owner = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
        )
    );

-- 6.2 teaching_journals folder in student_assets
DROP POLICY IF EXISTS "teaching_journals_insert" ON storage.objects;
CREATE POLICY "teaching_journals_insert"
    ON storage.objects
    FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'student_assets'
        AND (storage.foldername(name))[1] = 'teaching_journals'
        AND name !~ '(^|/)\.\.(/|$)'
        AND public.is_approved_staff((SELECT auth.uid()))
    );

DROP POLICY IF EXISTS "teaching_journals_select" ON storage.objects;
CREATE POLICY "teaching_journals_select"
    ON storage.objects
    FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'student_assets'
        AND (storage.foldername(name))[1] = 'teaching_journals'
        AND name !~ '(^|/)\.\.(/|$)'
        AND public.is_approved_staff((SELECT auth.uid()))
    );

DROP POLICY IF EXISTS "teaching_journals_update" ON storage.objects;
CREATE POLICY "teaching_journals_update"
    ON storage.objects
    FOR UPDATE
    TO authenticated
    USING (
        bucket_id = 'student_assets'
        AND (storage.foldername(name))[1] = 'teaching_journals'
        AND name !~ '(^|/)\.\.(/|$)'
        AND public.is_approved_staff((SELECT auth.uid()))
        AND (
            owner = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
        )
    )
    WITH CHECK (
        bucket_id = 'student_assets'
        AND (storage.foldername(name))[1] = 'teaching_journals'
        AND name !~ '(^|/)\.\.(/|$)'
        AND public.is_approved_staff((SELECT auth.uid()))
        AND (
            owner = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
        )
    );

DROP POLICY IF EXISTS "teaching_journals_delete" ON storage.objects;
CREATE POLICY "teaching_journals_delete"
    ON storage.objects
    FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'student_assets'
        AND (storage.foldername(name))[1] = 'teaching_journals'
        AND name !~ '(^|/)\.\.(/|$)'
        AND public.is_approved_staff((SELECT auth.uid()))
        AND (
            owner = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
        )
    );

-- -----------------------------------------------------------------------------
-- 7. Pin search_path on public.log_audit_event()
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF to_regprocedure('public.log_audit_event()') IS NOT NULL THEN
        EXECUTE 'ALTER FUNCTION public.log_audit_event() SET search_path = public, pg_temp';
        EXECUTE 'REVOKE ALL ON FUNCTION public.log_audit_event() FROM PUBLIC, anon, authenticated';
    END IF;
END $$;
