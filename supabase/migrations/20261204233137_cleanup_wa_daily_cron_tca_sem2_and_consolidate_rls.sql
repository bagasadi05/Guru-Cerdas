-- Migration: Remove WA daily report cron/backlog, backfill Sem 2 2026/2027 teacher assignments,
--            revoke trigger RPC grants, and consolidate all 20 multiple_permissive_policies
-- Date: 2026-12-04

-- =============================================================================
-- 1. Remove WA daily report cron jobs & clear pending wa_outbox backlog
-- =============================================================================
DO $$
BEGIN
    IF to_regclass('cron.job') IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'wa-daily-class-report') THEN
            PERFORM cron.unschedule('wa-daily-class-report');
        END IF;
        IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'wa-fonnte-sender') THEN
            PERFORM cron.unschedule('wa-fonnte-sender');
        END IF;
    END IF;
END $$;

DELETE FROM public.wa_outbox
WHERE status = 'pending';

-- =============================================================================
-- 2. Backfill missing teacher_class_assignments for 2026/2027 Semester 2
--    from Semester 1 (homeroom + missing subject teachers, never overwriting existing)
-- =============================================================================
DO $$
DECLARE
    v_sem1_id uuid;
    v_sem2_id uuid;
BEGIN
    SELECT s1.id, s2.id
    INTO v_sem1_id, v_sem2_id
    FROM public.academic_years ay
    JOIN public.semesters s1
      ON s1.academic_year_id = ay.id
     AND s1.semester_number = 1
     AND s1.deleted_at IS NULL
    JOIN public.semesters s2
      ON s2.academic_year_id = ay.id
     AND s2.semester_number = 2
     AND s2.deleted_at IS NULL
    WHERE ay.name = '2026/2027'
      AND ay.deleted_at IS NULL
    LIMIT 1;

    IF v_sem1_id IS NOT NULL AND v_sem2_id IS NOT NULL THEN
        INSERT INTO public.teacher_class_assignments (
            teacher_user_id,
            class_id,
            semester_id,
            assignment_role,
            subject_name,
            notes,
            created_by
        )
        SELECT
            s1.teacher_user_id,
            s1.class_id,
            v_sem2_id,
            s1.assignment_role,
            s1.subject_name,
            s1.notes,
            s1.created_by
        FROM public.teacher_class_assignments s1
        WHERE s1.semester_id = v_sem1_id
          AND s1.deleted_at IS NULL
          AND NOT EXISTS (
              SELECT 1
              FROM public.teacher_class_assignments s2
              WHERE s2.semester_id = v_sem2_id
                AND s2.deleted_at IS NULL
                AND s2.teacher_user_id = s1.teacher_user_id
                AND s2.class_id = s1.class_id
                AND s2.assignment_role = s1.assignment_role
                AND COALESCE(lower(s2.subject_name), '') = COALESCE(lower(s1.subject_name), '')
          )
        ON CONFLICT DO NOTHING;
    END IF;
END $$;

-- =============================================================================
-- 3. Revoke direct RPC EXECUTE on SECURITY DEFINER trigger functions
--    (trigger functions execute internally and never need authenticated RPC access)
-- =============================================================================
REVOKE EXECUTE ON FUNCTION public.capture_soft_delete() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.log_audit_event() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_homeroom_on_violation() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.on_academic_record_inserted() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.on_announcement_inserted() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.on_attendance_inserted_or_updated() FROM PUBLIC, anon, authenticated;

-- =============================================================================
-- 4. Consolidate all 20 multiple_permissive_policies (Performance Advisor)
-- =============================================================================

-- 4.1 ai_generation_attempts (SELECT)
DROP POLICY IF EXISTS "Admins view all attempts" ON public.ai_generation_attempts;
DROP POLICY IF EXISTS "Users view own job attempts" ON public.ai_generation_attempts;
CREATE POLICY "ai_generation_attempts_select"
    ON public.ai_generation_attempts
    FOR SELECT
    TO authenticated
    USING (
        public.is_admin_user((SELECT auth.uid()))
        OR EXISTS (
            SELECT 1
            FROM public.ai_content_jobs j
            WHERE j.id = ai_generation_attempts.job_id
              AND j.requested_by = (SELECT auth.uid())
        )
    );

-- 4.2 app_config (remove redundant SELECT policy already covered by ALL admin policy)
DROP POLICY IF EXISTS "app_config read" ON public.app_config;

-- 4.3 audit_logs (SELECT)
DROP POLICY IF EXISTS "Admins can view all audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Users can view own audit logs" ON public.audit_logs;
CREATE POLICY "audit_logs_select"
    ON public.audit_logs
    FOR SELECT
    TO authenticated
    USING (
        public.is_admin_user((SELECT auth.uid()))
        OR ((SELECT auth.uid()) = user_id)
    );

-- 4.4 bintang_monthly_evaluations (UPDATE — trigger trg_lock_published_bintang_eval enforces published lock)
DROP POLICY IF EXISTS "Evaluations: edit draft only" ON public.bintang_monthly_evaluations;
DROP POLICY IF EXISTS "Evaluations: publish draft" ON public.bintang_monthly_evaluations;
DROP POLICY IF EXISTS "Evaluations: unpublish to draft" ON public.bintang_monthly_evaluations;
CREATE POLICY "Evaluations: authorized update"
    ON public.bintang_monthly_evaluations
    FOR UPDATE
    TO authenticated
    USING (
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
    WITH CHECK (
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
    );

-- 4.5 daily_input_log (SELECT)
DROP POLICY IF EXISTS "daily_input_log_admin_read" ON public.daily_input_log;
DROP POLICY IF EXISTS "daily_input_log_teacher_read" ON public.daily_input_log;
CREATE POLICY "daily_input_log_select"
    ON public.daily_input_log
    FOR SELECT
    TO authenticated
    USING (
        public.is_admin_user((SELECT auth.uid()))
        OR (teacher_id = (SELECT auth.uid()))
    );

-- 4.6 extracurricular_attendance (SELECT)
DROP POLICY IF EXISTS "Users can view their own extracurricular_attendance" ON public.extracurricular_attendance;
DROP POLICY IF EXISTS "leadership_read_extracurricular_attendance" ON public.extracurricular_attendance;
CREATE POLICY "extracurricular_attendance_select"
    ON public.extracurricular_attendance
    FOR SELECT
    TO authenticated
    USING (
        ((SELECT auth.uid()) = user_id)
        OR public.is_leadership((SELECT auth.uid()))
    );

-- 4.7 extracurricular_grades (SELECT)
DROP POLICY IF EXISTS "Users can view their own extracurricular_grades" ON public.extracurricular_grades;
DROP POLICY IF EXISTS "leadership_read_extracurricular_grades" ON public.extracurricular_grades;
CREATE POLICY "extracurricular_grades_select"
    ON public.extracurricular_grades
    FOR SELECT
    TO authenticated
    USING (
        ((SELECT auth.uid()) = user_id)
        OR public.is_leadership((SELECT auth.uid()))
    );

-- 4.8 extracurricular_students (SELECT)
DROP POLICY IF EXISTS "Users can view their own extracurricular_students" ON public.extracurricular_students;
DROP POLICY IF EXISTS "leadership_read_extracurricular_students" ON public.extracurricular_students;
CREATE POLICY "extracurricular_students_select"
    ON public.extracurricular_students
    FOR SELECT
    TO authenticated
    USING (
        ((SELECT auth.uid()) = user_id)
        OR public.is_leadership((SELECT auth.uid()))
    );

-- 4.9 extracurriculars (SELECT)
DROP POLICY IF EXISTS "Users can view their own extracurriculars" ON public.extracurriculars;
DROP POLICY IF EXISTS "leadership_read_extracurriculars" ON public.extracurriculars;
CREATE POLICY "extracurriculars_select"
    ON public.extracurriculars
    FOR SELECT
    TO authenticated
    USING (
        ((SELECT auth.uid()) = user_id)
        OR public.is_leadership((SELECT auth.uid()))
    );

-- 4.10 student_extracurriculars (SELECT)
DROP POLICY IF EXISTS "Users can view their own student_extracurriculars" ON public.student_extracurriculars;
DROP POLICY IF EXISTS "leadership_read_student_extracurriculars" ON public.student_extracurriculars;
CREATE POLICY "student_extracurriculars_select"
    ON public.student_extracurriculars
    FOR SELECT
    TO authenticated
    USING (
        ((SELECT auth.uid()) = user_id)
        OR public.is_leadership((SELECT auth.uid()))
    );

-- 4.11 homework (split ALL into INSERT/UPDATE/DELETE to eliminate overlap with SELECT)
DROP POLICY IF EXISTS "Teachers manage homework" ON public.homework;
DROP POLICY IF EXISTS "Authenticated read homework" ON public.homework;
CREATE POLICY "homework_select"
    ON public.homework
    FOR SELECT
    TO authenticated
    USING (true);
CREATE POLICY "homework_insert"
    ON public.homework
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT auth.uid()) = teacher_id);
CREATE POLICY "homework_update"
    ON public.homework
    FOR UPDATE
    TO authenticated
    USING ((SELECT auth.uid()) = teacher_id)
    WITH CHECK ((SELECT auth.uid()) = teacher_id);
CREATE POLICY "homework_delete"
    ON public.homework
    FOR DELETE
    TO authenticated
    USING ((SELECT auth.uid()) = teacher_id);

-- 4.12 ref_bank_tp_iktp
DROP POLICY IF EXISTS "Admins manage ref_bank_tp_iktp" ON public.ref_bank_tp_iktp;
DROP POLICY IF EXISTS "Authenticated read ref_bank_tp_iktp" ON public.ref_bank_tp_iktp;
CREATE POLICY "ref_bank_tp_iktp_select"
    ON public.ref_bank_tp_iktp
    FOR SELECT
    TO authenticated
    USING ((SELECT auth.role()) = 'authenticated'::text);
CREATE POLICY "ref_bank_tp_iktp_insert"
    ON public.ref_bank_tp_iktp
    FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin_user((SELECT auth.uid())));
CREATE POLICY "ref_bank_tp_iktp_update"
    ON public.ref_bank_tp_iktp
    FOR UPDATE
    TO authenticated
    USING (public.is_admin_user((SELECT auth.uid())))
    WITH CHECK (public.is_admin_user((SELECT auth.uid())));
CREATE POLICY "ref_bank_tp_iktp_delete"
    ON public.ref_bank_tp_iktp
    FOR DELETE
    TO authenticated
    USING (public.is_admin_user((SELECT auth.uid())));

-- 4.13 ref_rubrik_template
DROP POLICY IF EXISTS "Admins manage ref_rubrik_template" ON public.ref_rubrik_template;
DROP POLICY IF EXISTS "Authenticated read ref_rubrik_template" ON public.ref_rubrik_template;
CREATE POLICY "ref_rubrik_template_select"
    ON public.ref_rubrik_template
    FOR SELECT
    TO authenticated
    USING ((SELECT auth.role()) = 'authenticated'::text);
CREATE POLICY "ref_rubrik_template_insert"
    ON public.ref_rubrik_template
    FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin_user((SELECT auth.uid())));
CREATE POLICY "ref_rubrik_template_update"
    ON public.ref_rubrik_template
    FOR UPDATE
    TO authenticated
    USING (public.is_admin_user((SELECT auth.uid())))
    WITH CHECK (public.is_admin_user((SELECT auth.uid())));
CREATE POLICY "ref_rubrik_template_delete"
    ON public.ref_rubrik_template
    FOR DELETE
    TO authenticated
    USING (public.is_admin_user((SELECT auth.uid())));

-- 4.14 ref_subject_alias
DROP POLICY IF EXISTS "Admins manage ref_subject_alias" ON public.ref_subject_alias;
DROP POLICY IF EXISTS "Authenticated read ref_subject_alias" ON public.ref_subject_alias;
CREATE POLICY "ref_subject_alias_select"
    ON public.ref_subject_alias
    FOR SELECT
    TO authenticated
    USING ((SELECT auth.role()) = 'authenticated'::text);
CREATE POLICY "ref_subject_alias_insert"
    ON public.ref_subject_alias
    FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin_user((SELECT auth.uid())));
CREATE POLICY "ref_subject_alias_update"
    ON public.ref_subject_alias
    FOR UPDATE
    TO authenticated
    USING (public.is_admin_user((SELECT auth.uid())))
    WITH CHECK (public.is_admin_user((SELECT auth.uid())));
CREATE POLICY "ref_subject_alias_delete"
    ON public.ref_subject_alias
    FOR DELETE
    TO authenticated
    USING (public.is_admin_user((SELECT auth.uid())));

-- 4.15 schedules
DROP POLICY IF EXISTS "Pengguna dapat mengelola jadwalnya sendiri." ON public.schedules;
DROP POLICY IF EXISTS "leadership_read_schedules" ON public.schedules;
CREATE POLICY "schedules_select"
    ON public.schedules
    FOR SELECT
    TO authenticated
    USING (
        ((SELECT auth.uid()) = user_id)
        OR public.is_leadership((SELECT auth.uid()))
    );
CREATE POLICY "schedules_insert"
    ON public.schedules
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "schedules_update"
    ON public.schedules
    FOR UPDATE
    TO authenticated
    USING ((SELECT auth.uid()) = user_id)
    WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "schedules_delete"
    ON public.schedules
    FOR DELETE
    TO authenticated
    USING ((SELECT auth.uid()) = user_id);

-- 4.16 student_achievements
DROP POLICY IF EXISTS "Users can manage their own student achievements" ON public.student_achievements;
DROP POLICY IF EXISTS "leadership_read_student_achievements" ON public.student_achievements;
CREATE POLICY "student_achievements_select"
    ON public.student_achievements
    FOR SELECT
    TO authenticated
    USING (
        ((SELECT auth.uid()) = user_id)
        OR public.is_leadership((SELECT auth.uid()))
    );
CREATE POLICY "student_achievements_insert"
    ON public.student_achievements
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "student_achievements_update"
    ON public.student_achievements
    FOR UPDATE
    TO authenticated
    USING ((SELECT auth.uid()) = user_id)
    WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "student_achievements_delete"
    ON public.student_achievements
    FOR DELETE
    TO authenticated
    USING ((SELECT auth.uid()) = user_id);

-- 4.17 student_development_analyses
DROP POLICY IF EXISTS "Users can manage their own student development analyses" ON public.student_development_analyses;
DROP POLICY IF EXISTS "leadership_read_student_development_analyses" ON public.student_development_analyses;
CREATE POLICY "student_development_analyses_select"
    ON public.student_development_analyses
    FOR SELECT
    TO authenticated
    USING (
        ((SELECT auth.uid()) = user_id)
        OR public.is_leadership((SELECT auth.uid()))
    );
CREATE POLICY "student_development_analyses_insert"
    ON public.student_development_analyses
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "student_development_analyses_update"
    ON public.student_development_analyses
    FOR UPDATE
    TO authenticated
    USING ((SELECT auth.uid()) = user_id)
    WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "student_development_analyses_delete"
    ON public.student_development_analyses
    FOR DELETE
    TO authenticated
    USING ((SELECT auth.uid()) = user_id);

-- 4.18 teacher_class_assignments
DROP POLICY IF EXISTS "Admins can manage teacher class assignments" ON public.teacher_class_assignments;
DROP POLICY IF EXISTS "Teachers can read own class assignments" ON public.teacher_class_assignments;
CREATE POLICY "teacher_class_assignments_select"
    ON public.teacher_class_assignments
    FOR SELECT
    TO authenticated
    USING (
        public.is_admin_user((SELECT auth.uid()))
        OR (teacher_user_id = (SELECT auth.uid()))
    );
CREATE POLICY "teacher_class_assignments_insert"
    ON public.teacher_class_assignments
    FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin_user((SELECT auth.uid())));
CREATE POLICY "teacher_class_assignments_update"
    ON public.teacher_class_assignments
    FOR UPDATE
    TO authenticated
    USING (public.is_admin_user((SELECT auth.uid())))
    WITH CHECK (public.is_admin_user((SELECT auth.uid())));
CREATE POLICY "teacher_class_assignments_delete"
    ON public.teacher_class_assignments
    FOR DELETE
    TO authenticated
    USING (public.is_admin_user((SELECT auth.uid())));

-- 4.19 teaching_journals
DROP POLICY IF EXISTS "Users can manage their own teaching journals" ON public.teaching_journals;
DROP POLICY IF EXISTS "leadership_read_teaching_journals" ON public.teaching_journals;
CREATE POLICY "teaching_journals_select"
    ON public.teaching_journals
    FOR SELECT
    TO authenticated
    USING (
        ((SELECT auth.uid()) = user_id)
        OR public.is_leadership((SELECT auth.uid()))
    );
CREATE POLICY "teaching_journals_insert"
    ON public.teaching_journals
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "teaching_journals_update"
    ON public.teaching_journals
    FOR UPDATE
    TO authenticated
    USING ((SELECT auth.uid()) = user_id)
    WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "teaching_journals_delete"
    ON public.teaching_journals
    FOR DELETE
    TO authenticated
    USING ((SELECT auth.uid()) = user_id);

-- 4.20 user_roles (SELECT)
DROP POLICY IF EXISTS "Admins can read all roles" ON public.user_roles;
DROP POLICY IF EXISTS "Authenticated users can read user roles" ON public.user_roles;
CREATE POLICY "user_roles_select"
    ON public.user_roles
    FOR SELECT
    TO authenticated
    USING (
        (deleted_at IS NULL)
        OR (public.get_user_role((SELECT auth.uid())) = 'admin'::text)
    );
