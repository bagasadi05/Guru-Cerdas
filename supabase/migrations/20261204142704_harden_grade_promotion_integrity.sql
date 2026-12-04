-- Migration: Harden Grade Promotion Data Integrity, Period Guards, and Complete Rollback
-- Date: 2026-12-04
-- Description:
--   1. Backfills missing grade_level = 3 on active 'Kelas 3C'.
--   2. Makes public.students.class_id nullable for graduated/transferred alumni while
--      enforcing class_id IS NOT NULL for active students.
--   3. Adds promotion_batch_id to public.teacher_class_assignments to track cloned rows.
--   4. Adds from_last_class_name and from_graduation_year to public.student_class_histories
--      for lossless rollback.
--   5. Hardens execute_grade_promotion with period validation (from != to, target newer),
--      duplicate/stale/archived/inactive/unmapped pre-flight validation, batch metadata sync,
--      and ON CONFLICT DO NOTHING teacher assignment cloning with skip counts.
--   6. Completes rollback_grade_promotion to block rollback behind newer applied batches,
--      restore last_class_name & graduation_year, and delete cloned teacher assignments.
--   7. Reaffirms SECURITY DEFINER + search_path and revokes anon/PUBLIC EXECUTE grants.

-- 1. Backfill Kelas 3C grade_level on active classes
UPDATE public.classes
SET grade_level = 3
WHERE name = 'Kelas 3C'
  AND grade_level IS NULL
  AND deleted_at IS NULL
  AND is_archived = false;

-- 2. Allow NULL class_id for graduated/transferred students while requiring class_id for active students
ALTER TABLE public.students
    ALTER COLUMN class_id DROP NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'students_active_requires_class_id'
    ) THEN
        ALTER TABLE public.students
            ADD CONSTRAINT students_active_requires_class_id
            CHECK (status <> 'active' OR class_id IS NOT NULL);
    END IF;
END $$;

-- 3. Track teacher_class_assignments created by a grade promotion batch (Decision D2)
ALTER TABLE public.teacher_class_assignments
    ADD COLUMN IF NOT EXISTS promotion_batch_id uuid REFERENCES public.grade_promotion_batches(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_teacher_class_assignments_promotion_batch
    ON public.teacher_class_assignments (promotion_batch_id)
    WHERE promotion_batch_id IS NOT NULL;

-- 4. Store prior last_class_name and graduation_year snapshots for lossless rollback
ALTER TABLE public.student_class_histories
    ADD COLUMN IF NOT EXISTS from_last_class_name text,
    ADD COLUMN IF NOT EXISTS from_graduation_year text;

-- 5. Hardened RPC: Execute Atomic Grade Promotion (Admin Only)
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
    v_to_sem_year_id uuid;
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

    -- Semester validation
    IF p_from_semester_id IS NOT NULL THEN
        SELECT academic_year_id INTO v_from_sem_year_id
        FROM public.semesters
        WHERE id = p_from_semester_id
          AND deleted_at IS NULL;

        IF NOT FOUND OR v_from_sem_year_id <> p_from_academic_year_id THEN
            RAISE EXCEPTION 'Semester sumber tidak valid untuk tahun ajaran sumber yang dipilih.';
        END IF;
    END IF;

    IF p_to_semester_id IS NOT NULL THEN
        SELECT academic_year_id INTO v_to_sem_year_id
        FROM public.semesters
        WHERE id = p_to_semester_id
          AND deleted_at IS NULL;

        IF NOT FOUND OR v_to_sem_year_id <> p_to_academic_year_id THEN
            RAISE EXCEPTION 'Semester tujuan tidak valid untuk tahun ajaran tujuan yang dipilih.';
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
        -- Duplicate student_id count
        (SELECT COUNT(*) FROM (
            SELECT student_id FROM parsed_moves WHERE student_id IS NOT NULL GROUP BY student_id HAVING COUNT(*) > 1
        ) dups),
        -- Invalid action_type or null student_id
        (SELECT COUNT(*) FROM parsed_moves
         WHERE student_id IS NULL
            OR action_type NOT IN ('promoted', 'rolled', 'retained', 'graduated')),
        -- Missing, deleted, or non-active students
        (SELECT COUNT(*) FROM parsed_moves pm
         LEFT JOIN public.students s ON s.id = pm.student_id
         WHERE pm.student_id IS NOT NULL
           AND (s.id IS NULL OR s.deleted_at IS NOT NULL OR COALESCE(s.status, 'active') <> 'active')),
        -- Stale from_class_id (student moved since client loaded workspace)
        (SELECT COUNT(*) FROM parsed_moves pm
         JOIN public.students s ON s.id = pm.student_id
         WHERE s.deleted_at IS NULL
           AND COALESCE(s.status, 'active') = 'active'
           AND s.class_id IS DISTINCT FROM pm.from_class_id),
        -- Invalid/archived/missing target class for non-graduated moves
        (SELECT COUNT(*) FROM parsed_moves pm
         LEFT JOIN public.classes tc ON tc.id = pm.to_class_id
         WHERE pm.action_type IN ('promoted', 'rolled', 'retained')
           AND (pm.to_class_id IS NULL OR tc.id IS NULL OR tc.deleted_at IS NOT NULL OR tc.is_archived = true)),
        -- Active students in active classes omitted from p_moves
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

    -- Reuse existing draft batch if present, otherwise create a new batch record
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

    -- Process each student move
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

        -- 1. Record lossless history snapshot under source academic year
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

        -- 2. Apply transition to student row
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

    -- 3. Copy teacher_class_assignments to target semester (Decision D2 & D3: track batch_id, skip duplicates)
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

-- 6. Complete RPC: Rollback / Undo Grade Promotion (Admin Only)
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

    -- 1. Restore every student row to its exact pre-promotion state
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

    -- 2. Remove teacher_class_assignments cloned by this promotion batch
    DELETE FROM public.teacher_class_assignments
    WHERE promotion_batch_id = p_batch_id;

    GET DIAGNOSTICS v_deleted_assignments = ROW_COUNT;

    -- 3. Mark batch as rolled_back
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

-- 7. Explicitly restrict EXECUTE grants to authenticated only
REVOKE EXECUTE ON FUNCTION public.execute_grade_promotion(uuid, uuid, uuid, uuid, text, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.execute_grade_promotion(uuid, uuid, uuid, uuid, text, jsonb, boolean) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.rollback_grade_promotion(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rollback_grade_promotion(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.save_grade_promotion_draft(uuid, uuid, uuid, uuid, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_grade_promotion_draft(uuid, uuid, uuid, uuid, jsonb, boolean) TO authenticated;
