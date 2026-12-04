-- =============================================================================
-- Migration: 20261203141500_optimize_behavior_rls_initplan.sql
-- Date     : 2026-12-03
-- Standard : Supabase Postgres Best Practices (security-rls-performance)
-- Scope    :
--   Consolidate overlapping legacy/modern permissive RLS policies on the 3
--   behavior & assessment tables (`violations`, `quiz_points`, `attitude_records`)
--   into 1 clean `TO authenticated` policy per command (SELECT/INSERT/UPDATE/DELETE)
--   using `(SELECT auth.uid())` InitPlan, preserving 100% of existing access
--   semantics (including owner `user_id`, leadership, homeroom, and helper functions).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Consolidate & InitPlan-Optimize RLS on public.violations
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Homeroom teachers can delete any accessible violations" ON public.violations;
DROP POLICY IF EXISTS "Users can delete violations for their own students" ON public.violations;
DROP POLICY IF EXISTS "Violations: creator, admin, or homeroom can delete" ON public.violations;
DROP POLICY IF EXISTS "Violations: leadership can delete" ON public.violations;
DROP POLICY IF EXISTS "Homeroom teachers can insert accessible violations" ON public.violations;
DROP POLICY IF EXISTS "Users can insert violations for their own students" ON public.violations;
DROP POLICY IF EXISTS "Violations: all teachers can insert" ON public.violations;
DROP POLICY IF EXISTS "Homeroom teachers can read accessible violations" ON public.violations;
DROP POLICY IF EXISTS "Users can view violations for their own students" ON public.violations;
DROP POLICY IF EXISTS "leadership_read_violations" ON public.violations;
DROP POLICY IF EXISTS "Homeroom teachers can update any accessible violations" ON public.violations;
DROP POLICY IF EXISTS "Users can update violations for their own students" ON public.violations;
DROP POLICY IF EXISTS "Violations: creator, admin, or homeroom can update" ON public.violations;
DROP POLICY IF EXISTS "Violations: leadership can update" ON public.violations;
DROP POLICY IF EXISTS "violations_select_authenticated" ON public.violations;
DROP POLICY IF EXISTS "violations_insert_authenticated" ON public.violations;
DROP POLICY IF EXISTS "violations_update_authenticated" ON public.violations;
DROP POLICY IF EXISTS "violations_delete_authenticated" ON public.violations;

CREATE POLICY "violations_select_authenticated"
    ON public.violations
    FOR SELECT
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.can_access_student_behavior_record((SELECT auth.uid()), student_id, semester_id)
        OR public.is_leadership((SELECT auth.uid()))
    );

CREATE POLICY "violations_insert_authenticated"
    ON public.violations
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = (SELECT auth.uid())
    );

CREATE POLICY "violations_update_authenticated"
    ON public.violations
    FOR UPDATE
    TO authenticated
    USING (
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
    WITH CHECK (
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
    );

CREATE POLICY "violations_delete_authenticated"
    ON public.violations
    FOR DELETE
    TO authenticated
    USING (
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
    );

-- -----------------------------------------------------------------------------
-- 2. Consolidate & InitPlan-Optimize RLS on public.quiz_points
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Pengguna dapat menghapus poin kuis mereka sendiri" ON public.quiz_points;
DROP POLICY IF EXISTS "Teachers can delete assigned quiz points" ON public.quiz_points;
DROP POLICY IF EXISTS "Pengguna dapat menyisipkan poin kuis mereka sendiri" ON public.quiz_points;
DROP POLICY IF EXISTS "Teachers can insert assigned quiz points" ON public.quiz_points;
DROP POLICY IF EXISTS "Pengguna dapat melihat poin kuis mereka sendiri" ON public.quiz_points;
DROP POLICY IF EXISTS "Teachers can read accessible quiz points" ON public.quiz_points;
DROP POLICY IF EXISTS "leadership_read_quiz_points" ON public.quiz_points;
DROP POLICY IF EXISTS "Pengguna dapat memperbarui poin kuis mereka sendiri" ON public.quiz_points;
DROP POLICY IF EXISTS "Teachers can update assigned quiz points" ON public.quiz_points;
DROP POLICY IF EXISTS "quiz_points_select_authenticated" ON public.quiz_points;
DROP POLICY IF EXISTS "quiz_points_insert_authenticated" ON public.quiz_points;
DROP POLICY IF EXISTS "quiz_points_update_authenticated" ON public.quiz_points;
DROP POLICY IF EXISTS "quiz_points_delete_authenticated" ON public.quiz_points;

CREATE POLICY "quiz_points_select_authenticated"
    ON public.quiz_points
    FOR SELECT
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.can_access_student_grade_record((SELECT auth.uid()), student_id, semester_id, subject)
        OR public.is_leadership((SELECT auth.uid()))
    );

CREATE POLICY "quiz_points_insert_authenticated"
    ON public.quiz_points
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = (SELECT auth.uid())
    );

CREATE POLICY "quiz_points_update_authenticated"
    ON public.quiz_points
    FOR UPDATE
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.can_access_student_grade_record((SELECT auth.uid()), student_id, semester_id, subject)
    )
    WITH CHECK (
        user_id = (SELECT auth.uid())
        OR public.can_access_student_grade_record((SELECT auth.uid()), student_id, semester_id, subject)
    );

CREATE POLICY "quiz_points_delete_authenticated"
    ON public.quiz_points
    FOR DELETE
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.can_access_student_grade_record((SELECT auth.uid()), student_id, semester_id, subject)
    );

-- -----------------------------------------------------------------------------
-- 3. Consolidate & InitPlan-Optimize RLS on public.attitude_records
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Leadership can manage all attitude records" ON public.attitude_records;
DROP POLICY IF EXISTS "Teachers can insert their own attitude records" ON public.attitude_records;
DROP POLICY IF EXISTS "Teachers can read their own attitude records" ON public.attitude_records;
DROP POLICY IF EXISTS "Teachers can update their own attitude records" ON public.attitude_records;
DROP POLICY IF EXISTS "attitude_records_select_authenticated" ON public.attitude_records;
DROP POLICY IF EXISTS "attitude_records_insert_authenticated" ON public.attitude_records;
DROP POLICY IF EXISTS "attitude_records_update_authenticated" ON public.attitude_records;
DROP POLICY IF EXISTS "attitude_records_delete_authenticated" ON public.attitude_records;

CREATE POLICY "attitude_records_select_authenticated"
    ON public.attitude_records
    FOR SELECT
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR EXISTS (
            SELECT 1
            FROM public.user_roles
            WHERE user_roles.user_id = (SELECT auth.uid())
              AND user_roles.role = ANY (ARRAY['kepala_madrasah'::text, 'waka_kurikulum'::text, 'waka_kesiswaan'::text, 'admin'::text])
        )
    );

CREATE POLICY "attitude_records_insert_authenticated"
    ON public.attitude_records
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = (SELECT auth.uid())
        OR EXISTS (
            SELECT 1
            FROM public.user_roles
            WHERE user_roles.user_id = (SELECT auth.uid())
              AND user_roles.role = ANY (ARRAY['kepala_madrasah'::text, 'waka_kurikulum'::text, 'admin'::text])
        )
    );

CREATE POLICY "attitude_records_update_authenticated"
    ON public.attitude_records
    FOR UPDATE
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR EXISTS (
            SELECT 1
            FROM public.user_roles
            WHERE user_roles.user_id = (SELECT auth.uid())
              AND user_roles.role = ANY (ARRAY['kepala_madrasah'::text, 'waka_kurikulum'::text, 'admin'::text])
        )
    )
    WITH CHECK (
        user_id = (SELECT auth.uid())
        OR EXISTS (
            SELECT 1
            FROM public.user_roles
            WHERE user_roles.user_id = (SELECT auth.uid())
              AND user_roles.role = ANY (ARRAY['kepala_madrasah'::text, 'waka_kurikulum'::text, 'admin'::text])
        )
    );

CREATE POLICY "attitude_records_delete_authenticated"
    ON public.attitude_records
    FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.user_roles
            WHERE user_roles.user_id = (SELECT auth.uid())
              AND user_roles.role = ANY (ARRAY['kepala_madrasah'::text, 'waka_kurikulum'::text, 'admin'::text])
        )
    );
