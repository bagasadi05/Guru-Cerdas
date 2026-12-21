-- =============================================================================
-- Migration: harden_extracurricular_rls_rpc_lock
-- Tanggal  : 2026-12-20
--
-- 1. Ganti unique index non-partial dari 20260115000000 menjadi partial unique
--    index (WHERE deleted_at IS NULL) agar soft-delete & re-insert/restore aman.
-- 2. Tambahkan trigger BEFORE INSERT OR UPDATE OR DELETE untuk menolak mutasi
--    pada semester yang terkunci (semesters.is_locked = true) pada:
--      - public.extracurricular_attendance
--      - public.extracurricular_grades
-- 3. Perketat RPC SECURITY DEFINER public.upsert_extracurricular_attendance:
--      - Validasi auth.uid() IS NOT NULL (abaikan p_user_id demi keamanan)
--      - Validasi kepemilikan extracurricular_id, student_id / extracurricular_student_id
--      - Tolak mutasi jika semester terkunci
--      - Pulihkan baris soft-deleted (deleted_at = NULL) & izinkan clear notes (NULL)
--      - search_path = public, pg_temp; REVOKE PUBLIC/anon; GRANT authenticated
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Partial unique indexes (WHERE deleted_at IS NULL)
-- -----------------------------------------------------------------------------
DROP INDEX IF EXISTS public.idx_student_extracurriculars_student_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_student_extracurriculars_student_unique
  ON public.student_extracurriculars (student_id, extracurricular_id, semester_id)
  WHERE student_id IS NOT NULL AND deleted_at IS NULL;

DROP INDEX IF EXISTS public.idx_student_extracurriculars_extracurricular_student_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_student_extracurriculars_extracurricular_student_unique
  ON public.student_extracurriculars (extracurricular_student_id, extracurricular_id, semester_id)
  WHERE extracurricular_student_id IS NOT NULL AND deleted_at IS NULL;

DROP INDEX IF EXISTS public.idx_extracurricular_attendance_student_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_extracurricular_attendance_student_unique
  ON public.extracurricular_attendance (student_id, extracurricular_id, date)
  WHERE student_id IS NOT NULL AND deleted_at IS NULL;

DROP INDEX IF EXISTS public.idx_extracurricular_attendance_extracurricular_student_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_extracurricular_attendance_extracurricular_student_unique
  ON public.extracurricular_attendance (extracurricular_student_id, extracurricular_id, date)
  WHERE extracurricular_student_id IS NOT NULL AND deleted_at IS NULL;

DROP INDEX IF EXISTS public.idx_extracurricular_grades_student_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_extracurricular_grades_student_unique
  ON public.extracurricular_grades (student_id, extracurricular_id, semester_id)
  WHERE student_id IS NOT NULL AND deleted_at IS NULL;

DROP INDEX IF EXISTS public.idx_extracurricular_grades_extracurricular_student_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_extracurricular_grades_extracurricular_student_unique
  ON public.extracurricular_grades (extracurricular_student_id, extracurricular_id, semester_id)
  WHERE extracurricular_student_id IS NOT NULL AND deleted_at IS NULL;

-- -----------------------------------------------------------------------------
-- 2. Semester-lock triggers on extracurricular_attendance & extracurricular_grades
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_locked_semester_extracurricular_attendance_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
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
              AND s.deleted_at IS NULL
              AND COALESCE(s.is_locked, false) = true
        ) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan presensi ekstrakurikuler tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        v_new_semester_id := COALESCE(NEW.semester_id, public.get_semester_id_for_date(NEW.date));
        IF v_new_semester_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.semesters s
            WHERE s.id = v_new_semester_id
              AND s.deleted_at IS NULL
              AND COALESCE(s.is_locked, false) = true
        ) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan presensi ekstrakurikuler tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_prevent_locked_semester_extracurricular_attendance_mutation
  ON public.extracurricular_attendance;

CREATE TRIGGER trg_prevent_locked_semester_extracurricular_attendance_mutation
  BEFORE INSERT OR UPDATE OR DELETE ON public.extracurricular_attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_locked_semester_extracurricular_attendance_mutation();

CREATE OR REPLACE FUNCTION public.prevent_locked_semester_extracurricular_grades_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        IF OLD.semester_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.semesters s
            WHERE s.id = OLD.semester_id
              AND s.deleted_at IS NULL
              AND COALESCE(s.is_locked, false) = true
        ) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan nilai ekstrakurikuler tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        IF NEW.semester_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.semesters s
            WHERE s.id = NEW.semester_id
              AND s.deleted_at IS NULL
              AND COALESCE(s.is_locked, false) = true
        ) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan nilai ekstrakurikuler tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_prevent_locked_semester_extracurricular_grades_mutation
  ON public.extracurricular_grades;

CREATE TRIGGER trg_prevent_locked_semester_extracurricular_grades_mutation
  BEFORE INSERT OR UPDATE OR DELETE ON public.extracurricular_grades
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_locked_semester_extracurricular_grades_mutation();

-- -----------------------------------------------------------------------------
-- 3. Harden upsert_extracurricular_attendance RPC
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_extracurricular_attendance(
  p_items jsonb,
  p_user_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_caller_id uuid;
  item jsonb;
  v_student_id uuid;
  v_extra_student_id uuid;
  v_extracurricular_id uuid;
  v_semester_id uuid;
  v_effective_semester_id uuid;
  v_date date;
  v_status varchar;
  v_notes text;
  v_existing_id uuid;
BEGIN
  -- Never trust p_user_id from client; always bind to auth.uid()
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'Payload presensi harus berupa array JSON yang valid.';
  END IF;

  FOR item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_student_id := NULLIF(item->>'student_id', '')::uuid;
    v_extra_student_id := NULLIF(item->>'extracurricular_student_id', '')::uuid;
    v_extracurricular_id := NULLIF(item->>'extracurricular_id', '')::uuid;
    v_semester_id := NULLIF(item->>'semester_id', '')::uuid;
    v_date := NULLIF(item->>'date', '')::date;
    v_status := NULLIF(item->>'status', '')::varchar;
    v_notes := item->>'notes';

    IF v_extracurricular_id IS NULL OR v_date IS NULL OR v_status IS NULL THEN
      RAISE EXCEPTION 'Data presensi tidak lengkap (extracurricular_id, date, dan status wajib diisi).';
    END IF;

    IF (v_student_id IS NOT NULL AND v_extra_student_id IS NOT NULL)
       OR (v_student_id IS NULL AND v_extra_student_id IS NULL) THEN
      RAISE EXCEPTION 'Setiap item presensi harus memiliki tepat satu dari student_id atau extracurricular_student_id.';
    END IF;

    -- Verify caller owns the extracurricular (reject non-owners including leadership)
    IF NOT EXISTS (
      SELECT 1
      FROM public.extracurriculars e
      WHERE e.id = v_extracurricular_id
        AND e.user_id = v_caller_id
        AND e.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Akses ditolak: Anda tidak memiliki izin mengelola ekstrakurikuler ini.';
    END IF;

    -- Check semester lock (explicit p_semester_id or inferred from date)
    v_effective_semester_id := COALESCE(v_semester_id, public.get_semester_id_for_date(v_date));
    IF v_effective_semester_id IS NOT NULL AND EXISTS (
      SELECT 1
      FROM public.semesters s
      WHERE s.id = v_effective_semester_id
        AND s.deleted_at IS NULL
        AND COALESCE(s.is_locked, false) = true
    ) THEN
      RAISE EXCEPTION 'Semester sedang terkunci dan presensi ekstrakurikuler tidak dapat diubah.';
    END IF;

    IF v_student_id IS NOT NULL THEN
      -- Verify caller owns the student
      IF NOT EXISTS (
        SELECT 1
        FROM public.students s
        WHERE s.id = v_student_id
          AND s.user_id = v_caller_id
          AND s.deleted_at IS NULL
      ) THEN
        RAISE EXCEPTION 'Akses ditolak: Siswa tidak ditemukan atau bukan milik Anda.';
      END IF;

      -- Check for an existing soft-deleted or active row to restore cleanly
      SELECT ea.id INTO v_existing_id
      FROM public.extracurricular_attendance ea
      WHERE ea.student_id = v_student_id
        AND ea.extracurricular_id = v_extracurricular_id
        AND ea.date = v_date
      ORDER BY (ea.deleted_at IS NULL) DESC, ea.created_at DESC
      LIMIT 1;

      IF v_existing_id IS NOT NULL THEN
        UPDATE public.extracurricular_attendance
        SET
          semester_id = COALESCE(v_effective_semester_id, semester_id),
          status = v_status,
          notes = v_notes,
          user_id = v_caller_id,
          deleted_at = NULL
        WHERE id = v_existing_id;
      ELSE
        INSERT INTO public.extracurricular_attendance (
          student_id, extracurricular_id, semester_id, date, status, notes, user_id, deleted_at
        ) VALUES (
          v_student_id,
          v_extracurricular_id,
          v_effective_semester_id,
          v_date,
          v_status,
          v_notes,
          v_caller_id,
          NULL
        )
        ON CONFLICT (student_id, extracurricular_id, date)
          WHERE student_id IS NOT NULL AND deleted_at IS NULL
        DO UPDATE SET
          semester_id = COALESCE(EXCLUDED.semester_id, extracurricular_attendance.semester_id),
          status = EXCLUDED.status,
          notes = EXCLUDED.notes,
          deleted_at = NULL;
      END IF;

    ELSE
      -- Verify caller owns the external extracurricular student
      IF NOT EXISTS (
        SELECT 1
        FROM public.extracurricular_students es
        WHERE es.id = v_extra_student_id
          AND es.user_id = v_caller_id
          AND es.deleted_at IS NULL
      ) THEN
        RAISE EXCEPTION 'Akses ditolak: Siswa ekstrakurikuler tidak ditemukan atau bukan milik Anda.';
      END IF;

      SELECT ea.id INTO v_existing_id
      FROM public.extracurricular_attendance ea
      WHERE ea.extracurricular_student_id = v_extra_student_id
        AND ea.extracurricular_id = v_extracurricular_id
        AND ea.date = v_date
      ORDER BY (ea.deleted_at IS NULL) DESC, ea.created_at DESC
      LIMIT 1;

      IF v_existing_id IS NOT NULL THEN
        UPDATE public.extracurricular_attendance
        SET
          semester_id = COALESCE(v_effective_semester_id, semester_id),
          status = v_status,
          notes = v_notes,
          user_id = v_caller_id,
          deleted_at = NULL
        WHERE id = v_existing_id;
      ELSE
        INSERT INTO public.extracurricular_attendance (
          extracurricular_student_id, extracurricular_id, semester_id, date, status, notes, user_id, deleted_at
        ) VALUES (
          v_extra_student_id,
          v_extracurricular_id,
          v_effective_semester_id,
          v_date,
          v_status,
          v_notes,
          v_caller_id,
          NULL
        )
        ON CONFLICT (extracurricular_student_id, extracurricular_id, date)
          WHERE extracurricular_student_id IS NOT NULL AND deleted_at IS NULL
        DO UPDATE SET
          semester_id = COALESCE(EXCLUDED.semester_id, extracurricular_attendance.semester_id),
          status = EXCLUDED.status,
          notes = EXCLUDED.notes,
          deleted_at = NULL;
      END IF;
    END IF;
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_extracurricular_attendance(jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_extracurricular_attendance(jsonb, uuid) TO authenticated;
