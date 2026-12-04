-- =============================================================================
-- Migration: 20261203140500_optimize_core_rls_initplan_and_fk_indexes.sql
-- Date     : 2026-12-03
-- Standard : Supabase Postgres Best Practices (query-missing-indexes, security-rls-performance)
-- Scope    :
--   1. Drop duplicate UNIQUE constraint on public.attendance (~54k rows):
--      keep canonical `attendance_student_id_date_key`, drop `attendance_student_date_unique`.
--   2. Add 10 missing covering indexes for foreign keys flagged by Performance Advisor.
--   3. Consolidate overlapping legacy/modern permissive RLS policies on the 4 core tables
--      (`attendance`, `academic_records`, `students`, `classes`) into 1 `TO authenticated`
--      policy per command (SELECT/INSERT/UPDATE/DELETE) using `(SELECT auth.uid())` InitPlan,
--      preserving 100% of existing access semantics (including owner `user_id` access).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Drop Duplicate Unique Constraint on public.attendance
-- -----------------------------------------------------------------------------
ALTER TABLE public.attendance
    DROP CONSTRAINT IF EXISTS attendance_student_date_unique;

-- -----------------------------------------------------------------------------
-- 2. Add Missing Foreign Key Covering Indexes (10 FKs)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_grade_promotion_batches_executed_by
    ON public.grade_promotion_batches (executed_by)
    WHERE executed_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_grade_promotion_batches_from_academic_year_id
    ON public.grade_promotion_batches (from_academic_year_id)
    WHERE from_academic_year_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_grade_promotion_batches_from_semester_id
    ON public.grade_promotion_batches (from_semester_id)
    WHERE from_semester_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_grade_promotion_batches_to_semester_id
    ON public.grade_promotion_batches (to_semester_id)
    WHERE to_semester_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_grade_promotion_batches_updated_by
    ON public.grade_promotion_batches (updated_by)
    WHERE updated_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_student_class_histories_academic_year_id
    ON public.student_class_histories (academic_year_id)
    WHERE academic_year_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_student_class_histories_from_class_id
    ON public.student_class_histories (from_class_id)
    WHERE from_class_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_student_class_histories_to_class_id
    ON public.student_class_histories (to_class_id)
    WHERE to_class_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_teacher_reminder_deliveries_subscription_id
    ON public.teacher_reminder_deliveries (subscription_id);

CREATE INDEX IF NOT EXISTS idx_wa_delivery_reconciliation_audit_delivery_id
    ON public.wa_delivery_reconciliation_audit (delivery_id);

-- -----------------------------------------------------------------------------
-- 3. Consolidate & InitPlan-Optimize RLS on public.attendance
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Pengguna dapat mengelola absensinya sendiri." ON public.attendance;
DROP POLICY IF EXISTS "Users can read their own attendance" ON public.attendance;
DROP POLICY IF EXISTS "Teachers can read accessible attendance" ON public.attendance;
DROP POLICY IF EXISTS "leadership_read_attendance" ON public.attendance;
DROP POLICY IF EXISTS "Teachers can insert accessible attendance" ON public.attendance;
DROP POLICY IF EXISTS "Teachers can update accessible attendance" ON public.attendance;
DROP POLICY IF EXISTS "Homeroom can set official status" ON public.attendance;
DROP POLICY IF EXISTS "Teachers can delete accessible attendance" ON public.attendance;
DROP POLICY IF EXISTS "attendance_select_authenticated" ON public.attendance;
DROP POLICY IF EXISTS "attendance_insert_authenticated" ON public.attendance;
DROP POLICY IF EXISTS "attendance_update_authenticated" ON public.attendance;
DROP POLICY IF EXISTS "attendance_delete_authenticated" ON public.attendance;

CREATE POLICY "attendance_select_authenticated"
    ON public.attendance
    FOR SELECT
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.can_access_student_behavior_record((SELECT auth.uid()), student_id, semester_id)
        OR public.is_leadership((SELECT auth.uid()))
    );

CREATE POLICY "attendance_insert_authenticated"
    ON public.attendance
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = (SELECT auth.uid())
    );

CREATE POLICY "attendance_update_authenticated"
    ON public.attendance
    FOR UPDATE
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.can_access_student_behavior_record((SELECT auth.uid()), student_id, semester_id)
        OR public.is_admin_user((SELECT auth.uid()))
        OR public.has_teacher_class_assignment(
            (SELECT auth.uid()),
            (SELECT s.class_id FROM public.students s WHERE s.id = attendance.student_id),
            semester_id,
            ARRAY['homeroom'::text],
            NULL::text
        )
    )
    WITH CHECK (
        user_id = (SELECT auth.uid())
        OR public.can_access_student_behavior_record((SELECT auth.uid()), student_id, semester_id)
        OR public.is_admin_user((SELECT auth.uid()))
        OR public.has_teacher_class_assignment(
            (SELECT auth.uid()),
            (SELECT s.class_id FROM public.students s WHERE s.id = attendance.student_id),
            semester_id,
            ARRAY['homeroom'::text],
            NULL::text
        )
    );

CREATE POLICY "attendance_delete_authenticated"
    ON public.attendance
    FOR DELETE
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.can_access_student_behavior_record((SELECT auth.uid()), student_id, semester_id)
    );

-- -----------------------------------------------------------------------------
-- 4. Consolidate & InitPlan-Optimize RLS on public.academic_records
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Pengguna dapat mengelola catatan akademiknya sendiri." ON public.academic_records;
DROP POLICY IF EXISTS "Teachers can read accessible academic records" ON public.academic_records;
DROP POLICY IF EXISTS "leadership_read_academic_records" ON public.academic_records;
DROP POLICY IF EXISTS "Teachers can insert assigned academic records" ON public.academic_records;
DROP POLICY IF EXISTS "Teachers can update assigned academic records" ON public.academic_records;
DROP POLICY IF EXISTS "Teachers can delete assigned academic records" ON public.academic_records;
DROP POLICY IF EXISTS "academic_records_select_authenticated" ON public.academic_records;
DROP POLICY IF EXISTS "academic_records_insert_authenticated" ON public.academic_records;
DROP POLICY IF EXISTS "academic_records_update_authenticated" ON public.academic_records;
DROP POLICY IF EXISTS "academic_records_delete_authenticated" ON public.academic_records;

CREATE POLICY "academic_records_select_authenticated"
    ON public.academic_records
    FOR SELECT
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.can_access_student_grade_record((SELECT auth.uid()), student_id, semester_id, subject)
        OR public.is_leadership((SELECT auth.uid()))
    );

CREATE POLICY "academic_records_insert_authenticated"
    ON public.academic_records
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = (SELECT auth.uid())
    );

CREATE POLICY "academic_records_update_authenticated"
    ON public.academic_records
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

CREATE POLICY "academic_records_delete_authenticated"
    ON public.academic_records
    FOR DELETE
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.can_access_student_grade_record((SELECT auth.uid()), student_id, semester_id, subject)
    );

-- -----------------------------------------------------------------------------
-- 5. Consolidate & InitPlan-Optimize RLS on public.classes
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Pengguna dapat mengelola kelasnya sendiri." ON public.classes;
DROP POLICY IF EXISTS "Users can read their own classes" ON public.classes;
DROP POLICY IF EXISTS "Teachers can view assigned classes" ON public.classes;
DROP POLICY IF EXISTS "leadership_read_classes" ON public.classes;
DROP POLICY IF EXISTS "Wali kelas can update class" ON public.classes;
DROP POLICY IF EXISTS "Wali kelas can delete class" ON public.classes;
DROP POLICY IF EXISTS "classes_select_authenticated" ON public.classes;
DROP POLICY IF EXISTS "classes_insert_authenticated" ON public.classes;
DROP POLICY IF EXISTS "classes_update_authenticated" ON public.classes;
DROP POLICY IF EXISTS "classes_delete_authenticated" ON public.classes;

CREATE POLICY "classes_select_authenticated"
    ON public.classes
    FOR SELECT
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.can_access_student_roster((SELECT auth.uid()), id)
        OR public.is_leadership((SELECT auth.uid()))
    );

CREATE POLICY "classes_insert_authenticated"
    ON public.classes
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = (SELECT auth.uid())
        OR public.is_admin_user((SELECT auth.uid()))
    );

CREATE POLICY "classes_update_authenticated"
    ON public.classes
    FOR UPDATE
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR wali_kelas_id = (SELECT auth.uid())
        OR public.is_admin_user((SELECT auth.uid()))
    )
    WITH CHECK (
        user_id = (SELECT auth.uid())
        OR wali_kelas_id = (SELECT auth.uid())
        OR public.is_admin_user((SELECT auth.uid()))
    );

CREATE POLICY "classes_delete_authenticated"
    ON public.classes
    FOR DELETE
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR wali_kelas_id = (SELECT auth.uid())
        OR public.is_admin_user((SELECT auth.uid()))
    );

-- -----------------------------------------------------------------------------
-- 6. Consolidate & InitPlan-Optimize RLS on public.students
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Pengguna dapat mengelola siswanya sendiri." ON public.students;
DROP POLICY IF EXISTS "Users can read their own students" ON public.students;
DROP POLICY IF EXISTS "Teachers can view assigned students" ON public.students;
DROP POLICY IF EXISTS "leadership_read_students" ON public.students;
DROP POLICY IF EXISTS "Homeroom teachers can insert assigned students" ON public.students;
DROP POLICY IF EXISTS "Homeroom teachers can update assigned students" ON public.students;
DROP POLICY IF EXISTS "Wali kelas can update students" ON public.students;
DROP POLICY IF EXISTS "Homeroom teachers can delete assigned students" ON public.students;
DROP POLICY IF EXISTS "students_select_authenticated" ON public.students;
DROP POLICY IF EXISTS "students_insert_authenticated" ON public.students;
DROP POLICY IF EXISTS "students_update_authenticated" ON public.students;
DROP POLICY IF EXISTS "students_delete_authenticated" ON public.students;

CREATE POLICY "students_select_authenticated"
    ON public.students
    FOR SELECT
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.can_access_student_roster((SELECT auth.uid()), class_id)
        OR public.is_leadership((SELECT auth.uid()))
    );

CREATE POLICY "students_insert_authenticated"
    ON public.students
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = (SELECT auth.uid())
        OR public.is_admin_user((SELECT auth.uid()))
        OR EXISTS (
            SELECT 1 FROM public.classes c
            WHERE c.id = students.class_id
              AND c.wali_kelas_id = (SELECT auth.uid())
        )
    );

CREATE POLICY "students_update_authenticated"
    ON public.students
    FOR UPDATE
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.is_admin_user((SELECT auth.uid()))
        OR public.has_teacher_class_assignment((SELECT auth.uid()), class_id, NULL::uuid, ARRAY['homeroom'::text], NULL::text)
        OR EXISTS (
            SELECT 1 FROM public.classes c
            WHERE c.id = students.class_id
              AND c.wali_kelas_id = (SELECT auth.uid())
        )
    )
    WITH CHECK (
        user_id = (SELECT auth.uid())
        OR public.is_admin_user((SELECT auth.uid()))
        OR public.has_teacher_class_assignment((SELECT auth.uid()), class_id, NULL::uuid, ARRAY['homeroom'::text], NULL::text)
        OR EXISTS (
            SELECT 1 FROM public.classes c
            WHERE c.id = students.class_id
              AND c.wali_kelas_id = (SELECT auth.uid())
        )
    );

CREATE POLICY "students_delete_authenticated"
    ON public.students
    FOR DELETE
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.is_admin_user((SELECT auth.uid()))
        OR EXISTS (
            SELECT 1 FROM public.classes c
            WHERE c.id = students.class_id
              AND c.wali_kelas_id = (SELECT auth.uid())
        )
    );
