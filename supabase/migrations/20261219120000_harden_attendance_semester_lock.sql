-- =============================================================================
-- Migration: harden_attendance_semester_lock
-- Tanggal  : 2026-12-19
--
-- 1. Trigger BEFORE INSERT OR UPDATE OR DELETE pada public.attendance untuk
--    menolak setiap perubahan absensi pada semester yang terkunci (is_locked = true).
-- 2. Perbarui auto_fill_weekly_missing_attendance agar melewati hari yang
--    semesternya terkunci (dan menolak target_date eksplisit pada semester terkunci).
-- =============================================================================

-- 1. Trigger function to enforce semester lock on public.attendance
CREATE OR REPLACE FUNCTION public.prevent_locked_semester_attendance_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_old_semester_id UUID;
    v_new_semester_id UUID;
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        v_old_semester_id := COALESCE(OLD.semester_id, public.get_semester_id_for_date(OLD.date));
        IF v_old_semester_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.semesters s
            WHERE s.id = v_old_semester_id
              AND COALESCE(s.is_locked, false) = true
        ) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan absensi tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        v_new_semester_id := COALESCE(NEW.semester_id, public.get_semester_id_for_date(NEW.date));
        IF v_new_semester_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.semesters s
            WHERE s.id = v_new_semester_id
              AND COALESCE(s.is_locked, false) = true
        ) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan absensi tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_prevent_locked_semester_attendance_mutation ON public.attendance;

CREATE TRIGGER trg_prevent_locked_semester_attendance_mutation
    BEFORE INSERT OR UPDATE OR DELETE ON public.attendance
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_locked_semester_attendance_mutation();

-- 2. Harden auto_fill_weekly_missing_attendance to skip/reject locked semesters
CREATE OR REPLACE FUNCTION public.auto_fill_weekly_missing_attendance(
    p_class_id uuid DEFAULT NULL::uuid,
    p_target_date date DEFAULT NULL::date,
    p_notes text DEFAULT '[Auto-fill Sistem: Hadir]'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_calling_user UUID;
    v_is_lead BOOLEAN := FALSE;
    v_target_date DATE;
    v_target_semester_id UUID;
    v_monday DATE;
    v_friday DATE;
    v_cur_day DATE;
    v_fallback_admin UUID;
    v_class RECORD;
    v_walas_id UUID;
    v_semester_id UUID;
    v_total_inserted INT := 0;
    v_affected_classes INT := 0;
    v_inserted_for_day INT;
    v_class_had_insert BOOLEAN;
BEGIN
    v_calling_user := auth.uid();
    IF v_calling_user IS NOT NULL THEN
        v_is_lead := public.is_leadership(v_calling_user);
        IF p_class_id IS NOT NULL THEN
            IF NOT v_is_lead AND NOT EXISTS (
                SELECT 1
                FROM public.teacher_class_assignments tca
                WHERE tca.class_id = p_class_id
                  AND tca.teacher_user_id = v_calling_user
                  AND tca.assignment_role = 'homeroom'
                  AND tca.deleted_at IS NULL
            ) THEN
                RAISE EXCEPTION 'Akses ditolak: Hanya wali kelas atau pimpinan yang dapat mengisi absensi otomatis kelas ini.';
            END IF;
        ELSE
            IF NOT v_is_lead THEN
                RAISE EXCEPTION 'Akses ditolak: Hanya pimpinan/admin yang dapat menjalankan auto-fill untuk seluruh kelas.';
            END IF;
        END IF;
    END IF;

    v_target_date := COALESCE(p_target_date, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE);
    v_target_semester_id := public.get_semester_id_for_date(v_target_date);

    IF p_target_date IS NOT NULL AND v_target_semester_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.semesters s
        WHERE s.id = v_target_semester_id
          AND COALESCE(s.is_locked, false) = true
    ) THEN
        RAISE EXCEPTION 'Semester sedang terkunci dan absensi tidak dapat diubah.';
    END IF;

    v_monday := DATE_TRUNC('week', v_target_date)::DATE;
    v_friday := LEAST((v_monday + INTERVAL '4 days')::DATE, v_target_date);

    SELECT ur.user_id INTO v_fallback_admin
    FROM public.user_roles ur
    WHERE ur.role = 'admin' AND ur.deleted_at IS NULL
    ORDER BY ur.created_at ASC
    LIMIT 1;

    IF v_fallback_admin IS NULL THEN
        v_fallback_admin := v_calling_user;
    END IF;

    FOR v_class IN
        SELECT c.id, c.name
        FROM public.classes c
        WHERE c.deleted_at IS NULL
          AND c.is_archived = false
          AND (p_class_id IS NULL OR c.id = p_class_id)
        ORDER BY c.name
    LOOP
        SELECT tca.teacher_user_id INTO v_walas_id
        FROM public.teacher_class_assignments tca
        WHERE tca.class_id = v_class.id
          AND tca.assignment_role = 'homeroom'
          AND tca.deleted_at IS NULL
        LIMIT 1;

        v_class_had_insert := FALSE;

        FOR v_cur_day IN
            SELECT generate_series(v_monday, v_friday, INTERVAL '1 day')::DATE
        LOOP
            v_semester_id := public.get_semester_id_for_date(v_cur_day);
            IF v_semester_id IS NULL THEN
                CONTINUE;
            END IF;

            -- Skip any day that falls inside a locked semester
            IF EXISTS (
                SELECT 1
                FROM public.semesters s
                WHERE s.id = v_semester_id
                  AND COALESCE(s.is_locked, false) = true
            ) THEN
                CONTINUE;
            END IF;

            -- No central holiday calendar yet: a day that most recorded rows
            -- school-wide already mark "Libur" is a school holiday, not a day to fill.
            IF EXISTS (
                SELECT 1
                FROM public.attendance a
                WHERE a.date = v_cur_day
                  AND a.deleted_at IS NULL
                HAVING count(*) > 0
                   AND count(*) FILTER (WHERE a.status = 'Libur') * 2 >= count(*)
            ) THEN
                CONTINUE;
            END IF;

            IF NOT EXISTS (
                SELECT 1
                FROM public.attendance a
                JOIN public.students s ON s.id = a.student_id
                WHERE s.class_id = v_class.id
                  AND a.date = v_cur_day
                  AND a.deleted_at IS NULL
            ) THEN
                INSERT INTO public.attendance (
                    student_id, date, status, user_id, teacher_id, semester_id, notes
                )
                SELECT
                    s.id, v_cur_day, 'Hadir'::attendance_status,
                    COALESCE(v_walas_id, v_fallback_admin), v_walas_id, v_semester_id, p_notes
                FROM public.students s
                WHERE s.class_id = v_class.id
                  AND s.deleted_at IS NULL
                ON CONFLICT (student_id, date) DO NOTHING;

                GET DIAGNOSTICS v_inserted_for_day = ROW_COUNT;
                IF v_inserted_for_day > 0 THEN
                    v_total_inserted := v_total_inserted + v_inserted_for_day;
                    v_class_had_insert := TRUE;
                END IF;
            END IF;
        END LOOP;

        IF v_class_had_insert THEN
            v_affected_classes := v_affected_classes + 1;
        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'target_date', v_target_date,
        'week_start', v_monday,
        'week_end', v_friday,
        'total_inserted', v_total_inserted,
        'affected_classes', v_affected_classes
    );
END;
$function$;
