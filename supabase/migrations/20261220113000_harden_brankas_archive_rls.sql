-- =============================================================================
-- Migration: 20261220113000_harden_brankas_archive_rls.sql
-- Date     : 2026-12-20
-- Scope    : Menu #9 (Arsip Kelas / Brankas) RLS Hardening & InitPlan Optimization
--   1. public.attendance_archive:
--      - Wrap auth.uid() in (SELECT auth.uid()) InitPlan
--      - Require public.is_approved_staff((SELECT auth.uid()))
--      - Allow owner (user_id), behavior-record access, or public.is_leadership((SELECT auth.uid()))
--   2. public.storage_usage_snapshots:
--      - Scope to authenticated and wrap auth.uid() in (SELECT auth.uid()) InitPlan
--   3. public.classes & public.students (exact policy names from 20261203140500):
--      - Gate all 4 commands (SELECT/INSERT/UPDATE/DELETE) with
--        public.is_approved_staff((SELECT auth.uid())) while preserving existing
--        ownership/admin/leadership/teacher-assignment semantics.
-- Nature   : IDEMPOTENT (safe to re-run).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. public.attendance_archive
-- -----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.attendance_archive ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Teachers can read accessible archived attendance" ON public.attendance_archive;
CREATE POLICY "Teachers can read accessible archived attendance"
    ON public.attendance_archive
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

-- -----------------------------------------------------------------------------
-- 2. public.storage_usage_snapshots
-- -----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.storage_usage_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view storage usage snapshots" ON public.storage_usage_snapshots;
CREATE POLICY "Admins can view storage usage snapshots"
    ON public.storage_usage_snapshots
    FOR SELECT
    TO authenticated
    USING (
        public.is_admin_user((SELECT auth.uid()))
    );

-- -----------------------------------------------------------------------------
-- 3. public.classes (matching exact policy names from 20261203140500)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "classes_select_authenticated" ON public.classes;
DROP POLICY IF EXISTS "classes_insert_authenticated" ON public.classes;
DROP POLICY IF EXISTS "classes_update_authenticated" ON public.classes;
DROP POLICY IF EXISTS "classes_delete_authenticated" ON public.classes;

CREATE POLICY "classes_select_authenticated"
    ON public.classes
    FOR SELECT
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR public.can_access_student_roster((SELECT auth.uid()), id)
            OR public.is_leadership((SELECT auth.uid()))
        )
    );

CREATE POLICY "classes_insert_authenticated"
    ON public.classes
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
        )
    );

CREATE POLICY "classes_update_authenticated"
    ON public.classes
    FOR UPDATE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR wali_kelas_id = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
        )
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR wali_kelas_id = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
        )
    );

CREATE POLICY "classes_delete_authenticated"
    ON public.classes
    FOR DELETE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR wali_kelas_id = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
        )
    );

-- -----------------------------------------------------------------------------
-- 4. public.students (matching exact policy names from 20261203140500)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "students_select_authenticated" ON public.students;
DROP POLICY IF EXISTS "students_insert_authenticated" ON public.students;
DROP POLICY IF EXISTS "students_update_authenticated" ON public.students;
DROP POLICY IF EXISTS "students_delete_authenticated" ON public.students;

CREATE POLICY "students_select_authenticated"
    ON public.students
    FOR SELECT
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR public.can_access_student_roster((SELECT auth.uid()), class_id)
            OR public.is_leadership((SELECT auth.uid()))
        )
    );

CREATE POLICY "students_insert_authenticated"
    ON public.students
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
            OR EXISTS (
                SELECT 1 FROM public.classes c
                WHERE c.id = students.class_id
                  AND c.wali_kelas_id = (SELECT auth.uid())
            )
        )
    );

CREATE POLICY "students_update_authenticated"
    ON public.students
    FOR UPDATE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
            OR public.has_teacher_class_assignment((SELECT auth.uid()), class_id, NULL::uuid, ARRAY['homeroom'::text], NULL::text)
            OR EXISTS (
                SELECT 1 FROM public.classes c
                WHERE c.id = students.class_id
                  AND c.wali_kelas_id = (SELECT auth.uid())
            )
        )
    )
    WITH CHECK (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
            OR public.has_teacher_class_assignment((SELECT auth.uid()), class_id, NULL::uuid, ARRAY['homeroom'::text], NULL::text)
            OR EXISTS (
                SELECT 1 FROM public.classes c
                WHERE c.id = students.class_id
                  AND c.wali_kelas_id = (SELECT auth.uid())
            )
        )
    );

CREATE POLICY "students_delete_authenticated"
    ON public.students
    FOR DELETE
    TO authenticated
    USING (
        public.is_approved_staff((SELECT auth.uid()))
        AND (
            user_id = (SELECT auth.uid())
            OR public.is_admin_user((SELECT auth.uid()))
            OR EXISTS (
                SELECT 1 FROM public.classes c
                WHERE c.id = students.class_id
                  AND c.wali_kelas_id = (SELECT auth.uid())
            )
        )
    );
