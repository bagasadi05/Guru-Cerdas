-- Migration: Harden Admin Panel RLS, Self/Last-Admin Protections, Announcements & Promotion Locks
-- Date: 2026-12-21
-- Description:
--   1. (#1 & #13) Require is_approved = true AND deleted_at IS NULL in is_admin_user and
--      can_collaborate_grade_promotion, and prevent arbitrary p_user_id probing across
--      is_admin_user, can_collaborate_grade_promotion, has_teacher_class_assignment, and
--      can_access_student_* helper functions. Enforce SET search_path = public, pg_temp.
--   2. (#2) Add BEFORE UPDATE OR DELETE trigger on public.user_roles blocking self-demotion,
--      self-unapproval, self-soft-delete, self-hard-delete, and removing the last active
--      approved admin.
--   3. (#3) Add explicit FOR DELETE RLS policy on public.user_roles allowing approved active
--      admins to hard-delete only already soft-deleted non-self rows.
--   4. (#11) Harden announcements SELECT RLS policy to exclude soft-deleted rows.
--   5. (#20) Harden execute_grade_promotion and rollback_grade_promotion RPCs to reject
--      execution or rollback when source or target semester is locked (is_locked = true).

-- ============================================================================
-- 1. Helper Functions: Approval + Active + Anti-Probing Guards (#1, #13)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_admin_user(p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT CASE
        WHEN p_user_id IS NULL THEN false
        WHEN (SELECT auth.uid()) IS NOT NULL
             AND p_user_id IS DISTINCT FROM (SELECT auth.uid())
             AND NOT EXISTS (
                 SELECT 1
                 FROM public.user_roles caller
                 WHERE caller.user_id = (SELECT auth.uid())
                   AND caller.role = 'admin'
                   AND COALESCE(caller.is_approved, false) = true
                   AND caller.deleted_at IS NULL
             )
        THEN false
        ELSE EXISTS (
            SELECT 1
            FROM public.user_roles ur
            WHERE ur.user_id = p_user_id
              AND ur.role = 'admin'
              AND COALESCE(ur.is_approved, false) = true
              AND ur.deleted_at IS NULL
        )
    END;
$$;

CREATE OR REPLACE FUNCTION public.can_collaborate_grade_promotion(p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT CASE
        WHEN p_user_id IS NULL THEN false
        WHEN (SELECT auth.uid()) IS NOT NULL
             AND p_user_id IS DISTINCT FROM (SELECT auth.uid())
             AND NOT public.is_admin_user((SELECT auth.uid()))
        THEN false
        ELSE (
            public.is_admin_user(p_user_id)
            OR EXISTS (
                SELECT 1
                FROM public.user_roles ur
                WHERE ur.user_id = p_user_id
                  AND ur.role IN ('admin', 'waka_kurikulum', 'kepala_madrasah', 'waka_kesiswaan')
                  AND COALESCE(ur.is_approved, false) = true
                  AND ur.deleted_at IS NULL
            )
            OR EXISTS (
                SELECT 1
                FROM public.classes c
                WHERE (c.wali_kelas_id = p_user_id OR c.user_id = p_user_id)
                  AND c.deleted_at IS NULL
                  AND c.is_archived = false
            )
            OR EXISTS (
                SELECT 1
                FROM public.teacher_class_assignments tca
                WHERE tca.teacher_user_id = p_user_id
                  AND tca.assignment_role = 'homeroom'
                  AND tca.deleted_at IS NULL
            )
        )
    END;
$$;

CREATE OR REPLACE FUNCTION public.has_teacher_class_assignment(
    p_user_id uuid,
    p_class_id uuid,
    p_semester_id uuid DEFAULT NULL,
    p_roles text[] DEFAULT ARRAY['homeroom', 'subject_teacher'],
    p_subject text DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT CASE
        WHEN p_user_id IS NULL THEN false
        WHEN (SELECT auth.uid()) IS NOT NULL
             AND p_user_id IS DISTINCT FROM (SELECT auth.uid())
             AND NOT public.is_admin_user((SELECT auth.uid()))
        THEN false
        ELSE EXISTS (
            SELECT 1
            FROM public.teacher_class_assignments assignment
            WHERE assignment.teacher_user_id = p_user_id
              AND assignment.class_id = p_class_id
              AND assignment.deleted_at IS NULL
              AND assignment.assignment_role = ANY(p_roles)
              AND (p_semester_id IS NULL OR assignment.semester_id = p_semester_id)
              AND (
                  p_subject IS NULL
                  OR assignment.assignment_role = 'homeroom'
                  OR lower(assignment.subject_name) = lower(p_subject)
              )
        )
    END;
$$;

CREATE OR REPLACE FUNCTION public.can_access_student_roster(
    p_user_id uuid,
    p_class_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT CASE
        WHEN p_user_id IS NULL THEN false
        WHEN (SELECT auth.uid()) IS NOT NULL
             AND p_user_id IS DISTINCT FROM (SELECT auth.uid())
             AND NOT public.is_admin_user((SELECT auth.uid()))
        THEN false
        ELSE (
            public.is_admin_user(p_user_id)
            OR EXISTS (
                SELECT 1
                FROM public.classes c
                WHERE c.id = p_class_id
                  AND c.user_id = p_user_id
                  AND c.deleted_at IS NULL
            )
            OR public.has_teacher_class_assignment(
                p_user_id,
                p_class_id,
                NULL,
                ARRAY['homeroom', 'subject_teacher'],
                NULL
            )
        )
    END;
$$;

CREATE OR REPLACE FUNCTION public.can_access_student_grade_record(
    p_user_id uuid,
    p_student_id uuid,
    p_semester_id uuid,
    p_subject text DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT CASE
        WHEN p_user_id IS NULL THEN false
        WHEN (SELECT auth.uid()) IS NOT NULL
             AND p_user_id IS DISTINCT FROM (SELECT auth.uid())
             AND NOT public.is_admin_user((SELECT auth.uid()))
        THEN false
        ELSE EXISTS (
            SELECT 1
            FROM public.students s
            WHERE s.id = p_student_id
              AND s.deleted_at IS NULL
              AND (
                  public.is_admin_user(p_user_id)
                  OR s.user_id = p_user_id
                  OR public.has_teacher_class_assignment(
                      p_user_id,
                      s.class_id,
                      p_semester_id,
                      ARRAY['homeroom', 'subject_teacher'],
                      p_subject
                  )
              )
        )
    END;
$$;

CREATE OR REPLACE FUNCTION public.can_access_student_behavior_record(
    p_user_id uuid,
    p_student_id uuid,
    p_semester_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT CASE
        WHEN p_user_id IS NULL THEN false
        WHEN (SELECT auth.uid()) IS NOT NULL
             AND p_user_id IS DISTINCT FROM (SELECT auth.uid())
             AND NOT public.is_admin_user((SELECT auth.uid()))
        THEN false
        ELSE EXISTS (
            SELECT 1
            FROM public.students s
            WHERE s.id = p_student_id
              AND s.deleted_at IS NULL
              AND (
                  public.is_admin_user(p_user_id)
                  OR s.user_id = p_user_id
                  OR public.has_teacher_class_assignment(
                      p_user_id,
                      s.class_id,
                      p_semester_id,
                      ARRAY['homeroom'],
                      NULL
                  )
              )
        )
    END;
$$;

GRANT EXECUTE ON FUNCTION public.is_admin_user(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_collaborate_grade_promotion(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_teacher_class_assignment(uuid, uuid, uuid, text[], text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_student_roster(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_student_grade_record(uuid, uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_student_behavior_record(uuid, uuid, uuid) TO authenticated;

-- ============================================================================
-- 2. DB-Level Self-Action & Last-Admin Protection Trigger on user_roles (#2)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.guard_user_roles_admin_safety()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor_id uuid := (SELECT auth.uid());
    v_remaining_admins int;
    v_old_is_active_admin boolean;
    v_new_is_active_admin boolean;
BEGIN
    -- Block self-destructive mutations when invoked by an authenticated user
    IF v_actor_id IS NOT NULL AND OLD.user_id = v_actor_id THEN
        IF TG_OP = 'DELETE' THEN
            RAISE EXCEPTION 'Tidak dapat menghapus akun sendiri secara permanen.';
        END IF;

        IF TG_OP = 'UPDATE' THEN
            IF OLD.role = 'admin' AND NEW.role IS DISTINCT FROM 'admin' THEN
                RAISE EXCEPTION 'Tidak dapat menurunkan role akun admin sendiri.';
            END IF;

            IF COALESCE(OLD.is_approved, false) = true AND COALESCE(NEW.is_approved, false) = false THEN
                RAISE EXCEPTION 'Tidak dapat mencabut persetujuan akun sendiri.';
            END IF;

            IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
                RAISE EXCEPTION 'Tidak dapat menghapus akun sendiri.';
            END IF;
        END IF;
    END IF;

    -- Last-admin guard: never allow removing/demoting/unapproving/soft-deleting the last active approved admin
    v_old_is_active_admin := (
        OLD.role = 'admin'
        AND COALESCE(OLD.is_approved, false) = true
        AND OLD.deleted_at IS NULL
    );

    IF v_old_is_active_admin THEN
        IF TG_OP = 'DELETE' THEN
            v_new_is_active_admin := false;
        ELSE
            v_new_is_active_admin := (
                NEW.role = 'admin'
                AND COALESCE(NEW.is_approved, false) = true
                AND NEW.deleted_at IS NULL
            );
        END IF;

        IF NOT v_new_is_active_admin THEN
            SELECT COUNT(*) INTO v_remaining_admins
            FROM public.user_roles
            WHERE role = 'admin'
              AND COALESCE(is_approved, false) = true
              AND deleted_at IS NULL
              AND user_id <> OLD.user_id;

            IF v_remaining_admins = 0 THEN
                RAISE EXCEPTION 'Tidak dapat menonaktifkan, menurunkan, atau menghapus admin aktif terakhir.';
            END IF;
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_user_roles_admin_safety ON public.user_roles;
CREATE TRIGGER trg_guard_user_roles_admin_safety
    BEFORE UPDATE OR DELETE ON public.user_roles
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_user_roles_admin_safety();

-- ============================================================================
-- 3. Explicit FOR DELETE RLS Policy on user_roles (#3)
-- ============================================================================

DROP POLICY IF EXISTS "Admins can hard delete soft-deleted user roles" ON public.user_roles;
CREATE POLICY "Admins can hard delete soft-deleted user roles"
    ON public.user_roles
    FOR DELETE
    TO authenticated
    USING (
        public.is_admin_user((SELECT auth.uid()))
        AND deleted_at IS NOT NULL
        AND user_id <> (SELECT auth.uid())
    );

-- ============================================================================
-- 4. Harden announcements SELECT RLS Policy (#11)
-- ============================================================================

DROP POLICY IF EXISTS "Allow public read announcements" ON public.announcements;
CREATE POLICY "Allow public read announcements"
    ON public.announcements
    FOR SELECT
    TO anon, authenticated
    USING (deleted_at IS NULL);

-- ============================================================================
-- 5. Harden Grade Promotion RPCs Against Locked Semesters (#20)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.execute_grade_promotion(
    p_from_academic_year_id uuid,
    p_to_academic_year_id uuid,
    p_from_semester_id uuid,
    p_to_semester_id uuid,
    p_graduation_year text,
    p_moves jsonb,
    p_copy_teacher_assignments boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user_id uuid := (SELECT auth.uid());
    v_batch_id uuid;
    v_from_year_start date;
    v_to_year_start date;
    v_from_sem_year_id uuid;
    v_from_sem_locked boolean := false;
    v_to_sem_year_id uuid;
    v_to_sem_locked boolean := false;
    v_dup_count int := 0;
    v_stale_count int := 0;
    v_invalid_student_count int := 0;
    v_invalid_target_count int := 0;
    v_invalid_action_count int := 0;
    v_unmapped_active_count int := 0;
    v_move jsonb;
    v_student_id uuid;
    v_from_class_id uuid;
    v_from_class_name text;
    v_to_class_id uuid;
    v_to_class_name text;
    v_action_type text;
    v_old_user_id uuid;
    v_old_status text;
    v_old_last_class_name text;
    v_old_graduation_year text;
    v_new_owner_id uuid;
    v_graduated_count int := 0;
    v_promoted_count int := 0;
    v_rolled_count int := 0;
    v_retained_count int := 0;
    v_source_assignments int := 0;
    v_copied_assignments int := 0;
    v_skipped_assignments int := 0;
    v_effective_grad_year text;
    v_summary jsonb;
BEGIN
    IF v_user_id IS NULL OR NOT public.is_admin_user(v_user_id) THEN
        RAISE EXCEPTION 'Hanya Admin yang dapat mengeksekusi penerapan kenaikan kelas final.';
    END IF;

    -- Period validation: source and target academic years must be explicit, distinct, and target must be newer
    IF p_from_academic_year_id IS NULL OR p_to_academic_year_id IS NULL THEN
        RAISE EXCEPTION 'Tahun ajaran sumber dan tahun ajaran tujuan wajib dipilih.';
    END IF;

    IF p_from_academic_year_id = p_to_academic_year_id THEN
        RAISE EXCEPTION 'Tahun ajaran tujuan harus berbeda dari tahun ajaran sumber.';
    END IF;

    SELECT start_date INTO v_from_year_start
    FROM public.academic_years
    WHERE id = p_from_academic_year_id
      AND deleted_at IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tahun ajaran sumber tidak ditemukan.';
    END IF;

    SELECT start_date INTO v_to_year_start
    FROM public.academic_years
    WHERE id = p_to_academic_year_id
      AND deleted_at IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tahun ajaran tujuan tidak ditemukan.';
    END IF;

    IF v_to_year_start <= v_from_year_start THEN
        RAISE EXCEPTION 'Tahun ajaran tujuan harus lebih baru daripada tahun ajaran sumber.';
    END IF;

    -- Semester validation including lock guard (#20)
    IF p_from_semester_id IS NOT NULL THEN
        SELECT academic_year_id, COALESCE(is_locked, false)
        INTO v_from_sem_year_id, v_from_sem_locked
        FROM public.semesters
        WHERE id = p_from_semester_id
          AND deleted_at IS NULL;

        IF NOT FOUND OR v_from_sem_year_id <> p_from_academic_year_id THEN
            RAISE EXCEPTION 'Semester sumber tidak valid untuk tahun ajaran sumber yang dipilih.';
        END IF;

        IF v_from_sem_locked THEN
            RAISE EXCEPTION 'Semester sumber sedang terkunci. Buka kunci semester sebelum mengeksekusi kenaikan kelas.';
        END IF;
    END IF;

    IF p_to_semester_id IS NOT NULL THEN
        SELECT academic_year_id, COALESCE(is_locked, false)
        INTO v_to_sem_year_id, v_to_sem_locked
        FROM public.semesters
        WHERE id = p_to_semester_id
          AND deleted_at IS NULL;

        IF NOT FOUND OR v_to_sem_year_id <> p_to_academic_year_id THEN
            RAISE EXCEPTION 'Semester tujuan tidak valid untuk tahun ajaran tujuan yang dipilih.';
        END IF;

        IF v_to_sem_locked THEN
            RAISE EXCEPTION 'Semester tujuan sedang terkunci. Buka kunci semester sebelum mengeksekusi kenaikan kelas.';
        END IF;
    END IF;

    IF p_from_semester_id IS NOT NULL AND p_to_semester_id IS NOT NULL AND p_from_semester_id = p_to_semester_id THEN
        RAISE EXCEPTION 'Semester tujuan harus berbeda dari semester sumber.';
    END IF;

    IF COALESCE(p_copy_teacher_assignments, true)
       AND (p_from_semester_id IS NULL OR p_to_semester_id IS NULL)
    THEN
        RAISE EXCEPTION 'Semester sumber dan semester tujuan wajib dipilih jika penyalinan penugasan guru diaktifkan.';
    END IF;

    -- Moves array non-empty validation
    IF p_moves IS NULL OR jsonb_typeof(p_moves) <> 'array' OR jsonb_array_length(p_moves) = 0 THEN
        RAISE EXCEPTION 'Daftar pemindahan siswa kosong.';
    END IF;

    -- Idempotency Guard: Only 1 applied batch per target academic year
    IF EXISTS (
        SELECT 1
        FROM public.grade_promotion_batches
        WHERE to_academic_year_id = p_to_academic_year_id
          AND status = 'applied'
    ) THEN
        RAISE EXCEPTION 'Kenaikan kelas untuk tahun ajaran tujuan ini sudah pernah diterapkan. Batalkan (Rollback) batch sebelumnya jika ingin mengulang.';
    END IF;

    -- Pre-flight validation on p_moves (before any row mutations)
    WITH parsed_moves AS (
        SELECT
            NULLIF(elem->>'student_id', '')::uuid AS student_id,
            NULLIF(elem->>'from_class_id', '')::uuid AS from_class_id,
            NULLIF(elem->>'to_class_id', '')::uuid AS to_class_id,
            COALESCE(elem->>'action_type', '') AS action_type
        FROM jsonb_array_elements(p_moves) AS elem
    )
    SELECT
        (SELECT COUNT(*) FROM (
            SELECT student_id FROM parsed_moves WHERE student_id IS NOT NULL GROUP BY student_id HAVING COUNT(*) > 1
        ) dups),
        (SELECT COUNT(*) FROM parsed_moves
         WHERE student_id IS NULL
            OR action_type NOT IN ('promoted', 'rolled', 'retained', 'graduated')),
        (SELECT COUNT(*) FROM parsed_moves pm
         LEFT JOIN public.students s ON s.id = pm.student_id
         WHERE pm.student_id IS NOT NULL
           AND (s.id IS NULL OR s.deleted_at IS NOT NULL OR COALESCE(s.status, 'active') <> 'active')),
        (SELECT COUNT(*) FROM parsed_moves pm
         JOIN public.students s ON s.id = pm.student_id
         WHERE s.deleted_at IS NULL
           AND COALESCE(s.status, 'active') = 'active'
           AND s.class_id IS DISTINCT FROM pm.from_class_id),
        (SELECT COUNT(*) FROM parsed_moves pm
         LEFT JOIN public.classes tc ON tc.id = pm.to_class_id
         WHERE pm.action_type IN ('promoted', 'rolled', 'retained')
           AND (pm.to_class_id IS NULL OR tc.id IS NULL OR tc.deleted_at IS NOT NULL OR tc.is_archived = true)),
        (SELECT COUNT(*) FROM public.students s
         JOIN public.classes c ON c.id = s.class_id
         WHERE s.deleted_at IS NULL
           AND COALESCE(s.status, 'active') = 'active'
           AND c.deleted_at IS NULL
           AND c.is_archived = false
           AND NOT EXISTS (
               SELECT 1 FROM parsed_moves pm WHERE pm.student_id = s.id
           ))
    INTO
        v_dup_count,
        v_invalid_action_count,
        v_invalid_student_count,
        v_stale_count,
        v_invalid_target_count,
        v_unmapped_active_count;

    IF v_invalid_action_count > 0 THEN
        RAISE EXCEPTION 'Terdapat % entri pemindahan siswa yang tidak valid.', v_invalid_action_count;
    END IF;

    IF v_dup_count > 0 THEN
        RAISE EXCEPTION 'Terdapat duplikasi data siswa dalam rencana kenaikan kelas (% siswa ganda).', v_dup_count;
    END IF;

    IF v_invalid_student_count > 0 THEN
        RAISE EXCEPTION 'Terdapat % siswa yang tidak ditemukan, sudah dihapus, atau tidak berstatus aktif.', v_invalid_student_count;
    END IF;

    IF v_stale_count > 0 THEN
        RAISE EXCEPTION 'Rencana kenaikan kelas sudah usang: % siswa telah berpindah kelas sejak data dimuat. Muat ulang data lalu coba lagi.', v_stale_count;
    END IF;

    IF v_invalid_target_count > 0 THEN
        RAISE EXCEPTION 'Terdapat % siswa dengan kelas tujuan kosong, tidak ditemukan, atau sudah diarsipkan.', v_invalid_target_count;
    END IF;

    IF v_unmapped_active_count > 0 THEN
        RAISE EXCEPTION 'Masih ada % siswa aktif yang belum tercakup dalam rencana kenaikan kelas.', v_unmapped_active_count;
    END IF;

    v_effective_grad_year := COALESCE(NULLIF(btrim(p_graduation_year), ''), to_char(now(), 'YYYY'));

    SELECT id INTO v_batch_id
    FROM public.grade_promotion_batches
    WHERE status = 'draft'
      AND to_academic_year_id = p_to_academic_year_id
    ORDER BY updated_at DESC
    LIMIT 1;

    IF v_batch_id IS NULL THEN
        INSERT INTO public.grade_promotion_batches (
            from_academic_year_id,
            to_academic_year_id,
            from_semester_id,
            to_semester_id,
            copy_teacher_assignments,
            status,
            updated_by,
            executed_by,
            executed_at
        ) VALUES (
            p_from_academic_year_id,
            p_to_academic_year_id,
            p_from_semester_id,
            p_to_semester_id,
            COALESCE(p_copy_teacher_assignments, true),
            'applied',
            v_user_id,
            v_user_id,
            now()
        )
        RETURNING id INTO v_batch_id;
    END IF;

    FOR v_move IN SELECT * FROM jsonb_array_elements(p_moves)
    LOOP
        v_student_id := (v_move->>'student_id')::uuid;
        v_from_class_id := NULLIF(v_move->>'from_class_id', '')::uuid;
        v_from_class_name := COALESCE(NULLIF(btrim(v_move->>'from_class_name'), ''), '-');
        v_to_class_id := NULLIF(v_move->>'to_class_id', '')::uuid;
        v_to_class_name := NULLIF(v_move->>'to_class_name', '');
        v_action_type := v_move->>'action_type';

        SELECT s.user_id, COALESCE(s.status, 'active'), s.last_class_name, s.graduation_year
        INTO v_old_user_id, v_old_status, v_old_last_class_name, v_old_graduation_year
        FROM public.students s
        WHERE s.id = v_student_id;

        INSERT INTO public.student_class_histories (
            batch_id,
            student_id,
            from_class_id,
            from_class_name,
            from_user_id,
            from_status,
            from_last_class_name,
            from_graduation_year,
            to_class_id,
            to_class_name,
            academic_year_id,
            action_type
        ) VALUES (
            v_batch_id,
            v_student_id,
            v_from_class_id,
            v_from_class_name,
            v_old_user_id,
            v_old_status,
            v_old_last_class_name,
            v_old_graduation_year,
            CASE WHEN v_action_type = 'graduated' THEN NULL ELSE v_to_class_id END,
            v_to_class_name,
            p_from_academic_year_id,
            v_action_type
        );

        IF v_action_type = 'graduated' THEN
            UPDATE public.students
            SET class_id = NULL,
                status = 'graduated',
                graduation_year = v_effective_grad_year,
                last_class_name = v_from_class_name
            WHERE id = v_student_id;

            v_graduated_count := v_graduated_count + 1;
        ELSE
            v_new_owner_id := v_old_user_id;
            IF v_to_class_id IS NOT NULL THEN
                SELECT COALESCE(c.wali_kelas_id, c.user_id, v_old_user_id)
                INTO v_new_owner_id
                FROM public.classes c
                WHERE c.id = v_to_class_id;
            END IF;

            UPDATE public.students
            SET class_id = v_to_class_id,
                user_id = COALESCE(v_new_owner_id, user_id),
                status = 'active',
                last_class_name = v_from_class_name
            WHERE id = v_student_id;

            IF v_action_type = 'rolled' THEN
                v_rolled_count := v_rolled_count + 1;
            ELSIF v_action_type = 'retained' THEN
                v_retained_count := v_retained_count + 1;
            ELSE
                v_promoted_count := v_promoted_count + 1;
            END IF;
        END IF;
    END LOOP;

    IF COALESCE(p_copy_teacher_assignments, true)
       AND p_from_semester_id IS NOT NULL
       AND p_to_semester_id IS NOT NULL
       AND p_from_semester_id <> p_to_semester_id
    THEN
        SELECT COUNT(*) INTO v_source_assignments
        FROM public.teacher_class_assignments tca
        WHERE tca.semester_id = p_from_semester_id
          AND tca.deleted_at IS NULL;

        INSERT INTO public.teacher_class_assignments (
            teacher_user_id,
            class_id,
            semester_id,
            assignment_role,
            subject_name,
            notes,
            created_by,
            promotion_batch_id
        )
        SELECT
            tca.teacher_user_id,
            tca.class_id,
            p_to_semester_id,
            tca.assignment_role,
            tca.subject_name,
            tca.notes,
            v_user_id,
            v_batch_id
        FROM public.teacher_class_assignments tca
        WHERE tca.semester_id = p_from_semester_id
          AND tca.deleted_at IS NULL
          AND NOT EXISTS (
              SELECT 1
              FROM public.teacher_class_assignments existing
              WHERE existing.teacher_user_id = tca.teacher_user_id
                AND existing.class_id = tca.class_id
                AND existing.semester_id = p_to_semester_id
                AND existing.assignment_role = tca.assignment_role
                AND COALESCE(lower(existing.subject_name), '') = COALESCE(lower(tca.subject_name), '')
                AND existing.deleted_at IS NULL
          )
        ON CONFLICT DO NOTHING;

        GET DIAGNOSTICS v_copied_assignments = ROW_COUNT;
        v_skipped_assignments := GREATEST(v_source_assignments - v_copied_assignments, 0);
    END IF;

    v_summary := jsonb_build_object(
        'batch_id', v_batch_id,
        'graduated_count', v_graduated_count,
        'promoted_count', v_promoted_count,
        'rolled_count', v_rolled_count,
        'retained_count', v_retained_count,
        'copied_assignments_count', v_copied_assignments,
        'skipped_assignments_count', v_skipped_assignments,
        'executed_at', now()
    );

    UPDATE public.grade_promotion_batches
    SET from_academic_year_id = p_from_academic_year_id,
        to_academic_year_id = p_to_academic_year_id,
        from_semester_id = p_from_semester_id,
        to_semester_id = p_to_semester_id,
        status = 'applied',
        execution_summary = v_summary,
        copy_teacher_assignments = COALESCE(p_copy_teacher_assignments, true),
        executed_by = v_user_id,
        executed_at = now(),
        updated_by = v_user_id,
        updated_at = now()
    WHERE id = v_batch_id;

    RETURN v_summary;
END;
$$;

CREATE OR REPLACE FUNCTION public.rollback_grade_promotion(p_batch_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user_id uuid := (SELECT auth.uid());
    v_batch record;
    v_hist record;
    v_from_locked boolean := false;
    v_to_locked boolean := false;
    v_restored_count int := 0;
    v_deleted_assignments int := 0;
BEGIN
    IF v_user_id IS NULL OR NOT public.is_admin_user(v_user_id) THEN
        RAISE EXCEPTION 'Hanya Admin yang dapat membatalkan (rollback) kenaikan kelas.';
    END IF;

    SELECT * INTO v_batch
    FROM public.grade_promotion_batches
    WHERE id = p_batch_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Batch kenaikan kelas tidak ditemukan.';
    END IF;

    IF v_batch.status <> 'applied' THEN
        RAISE EXCEPTION 'Batch ini tidak berstatus aktif/applied sehingga tidak dapat di-rollback.';
    END IF;

    -- Semester lock guard (#20)
    IF v_batch.from_semester_id IS NOT NULL THEN
        SELECT COALESCE(is_locked, false) INTO v_from_locked
        FROM public.semesters
        WHERE id = v_batch.from_semester_id
          AND deleted_at IS NULL;

        IF v_from_locked THEN
            RAISE EXCEPTION 'Semester sumber sedang terkunci. Buka kunci semester sebelum membatalkan (rollback) kenaikan kelas.';
        END IF;
    END IF;

    IF v_batch.to_semester_id IS NOT NULL THEN
        SELECT COALESCE(is_locked, false) INTO v_to_locked
        FROM public.semesters
        WHERE id = v_batch.to_semester_id
          AND deleted_at IS NULL;

        IF v_to_locked THEN
            RAISE EXCEPTION 'Semester tujuan sedang terkunci. Buka kunci semester sebelum membatalkan (rollback) kenaikan kelas.';
        END IF;
    END IF;

    -- Guard: Do not allow rolling back an older batch while a newer batch is still applied
    IF EXISTS (
        SELECT 1
        FROM public.grade_promotion_batches newer
        WHERE newer.status = 'applied'
          AND newer.id <> v_batch.id
          AND newer.executed_at > v_batch.executed_at
    ) THEN
        RAISE EXCEPTION 'Tidak dapat membatalkan kenaikan kelas ini karena sudah ada batch kenaikan kelas yang lebih baru. Batalkan batch terbaru terlebih dahulu.';
    END IF;

    FOR v_hist IN
        SELECT *
        FROM public.student_class_histories
        WHERE batch_id = p_batch_id
    LOOP
        UPDATE public.students
        SET class_id = v_hist.from_class_id,
            user_id = COALESCE(v_hist.from_user_id, user_id),
            status = COALESCE(v_hist.from_status, 'active'),
            graduation_year = v_hist.from_graduation_year,
            last_class_name = v_hist.from_last_class_name
        WHERE id = v_hist.student_id;

        v_restored_count := v_restored_count + 1;
    END LOOP;

    DELETE FROM public.teacher_class_assignments
    WHERE promotion_batch_id = p_batch_id;

    GET DIAGNOSTICS v_deleted_assignments = ROW_COUNT;

    UPDATE public.grade_promotion_batches
    SET status = 'rolled_back',
        updated_by = v_user_id,
        updated_at = now()
    WHERE id = p_batch_id;

    RETURN jsonb_build_object(
        'batch_id', p_batch_id,
        'restored_count', v_restored_count,
        'deleted_assignments_count', v_deleted_assignments,
        'rolled_back_at', now()
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.execute_grade_promotion(uuid, uuid, uuid, uuid, text, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.execute_grade_promotion(uuid, uuid, uuid, uuid, text, jsonb, boolean) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.rollback_grade_promotion(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rollback_grade_promotion(uuid) TO authenticated;
