-- =============================================================================
-- Migration: 20261220031500_harden_jadwal_ph_jurnal.sql
-- Date     : 2026-12-20
-- Scope    : Hardening Menu #6 (Jadwal Mengajar, Jadwal ASH/PH, Jurnal Mengajar)
--   - (H3) public.schedules: HH:MM(:SS)? CHECK constraint (NOT VALID + safe validate)
--   - (H8, M11, M10, L9) public.ph_schedules:
--       * Explicit teacher/admin role allowlist helper & tightened SELECT/write RLS
--       * validate_ph_schedule_write(): enforce semesters.is_locked = true (even for
--         service_role) and MAX_ASH_PER_DAY = 2 under existing pg_advisory_xact_lock
--       * notify_homeroom_on_ph_update(): also fire when class_id or semester_id changes
--   - (H9) public.teaching_journals: BEFORE INSERT OR UPDATE OR DELETE trigger
--       blocking writes when the target semester is locked
-- Nature   : IDEMPOTENT (safe to re-run)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. (H3) public.schedules time format CHECK constraint
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'schedules_time_format_check'
          AND conrelid = 'public.schedules'::regclass
    ) THEN
        ALTER TABLE public.schedules
            ADD CONSTRAINT schedules_time_format_check
            CHECK (
                start_time::text ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9])?$'
                AND end_time::text ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9])?$'
            ) NOT VALID;
    END IF;
END $$;

DO $$
DECLARE
    v_invalid_count bigint;
BEGIN
    SELECT count(*)
      INTO v_invalid_count
      FROM public.schedules
     WHERE start_time::text !~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9])?$'
        OR end_time::text !~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9])?$';

    IF v_invalid_count = 0 THEN
        ALTER TABLE public.schedules VALIDATE CONSTRAINT schedules_time_format_check;
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. (M10) Explicit teacher/admin allowlist & tightened RLS on public.ph_schedules
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_allowed_ph_staff(p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p_user_id IS NOT NULL
       AND EXISTS (
           SELECT 1
           FROM public.user_roles ur
           WHERE ur.user_id = p_user_id
             AND ur.deleted_at IS NULL
             AND ur.is_approved = true
             AND ur.role IN ('admin', 'teacher', 'kepala_madrasah', 'waka_kurikulum', 'waka_kesiswaan')
       );
$$;

REVOKE ALL ON FUNCTION public.is_allowed_ph_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_allowed_ph_staff(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_add_ph_schedule(p_class_id uuid, p_semester_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT auth.uid() IS NOT NULL
       AND public.is_allowed_ph_staff(auth.uid())
       AND EXISTS (
           SELECT 1
           FROM public.classes c
           JOIN public.semesters s ON s.id = p_semester_id
           WHERE c.id = p_class_id
             AND c.deleted_at IS NULL
             AND NOT COALESCE(c.is_archived, false)
             AND s.deleted_at IS NULL
             AND NOT COALESCE(s.is_locked, false)
       );
$$;

REVOKE ALL ON FUNCTION public.can_add_ph_schedule(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_add_ph_schedule(uuid, uuid) TO authenticated, service_role;

ALTER TABLE public.ph_schedules ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    p record;
BEGIN
    FOR p IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'ph_schedules'
          AND cmd IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'ALL')
    LOOP
        EXECUTE format('DROP POLICY %I ON public.ph_schedules', p.policyname);
    END LOOP;
END $$;

CREATE POLICY "Approved staff can read PH schedules"
    ON public.ph_schedules
    FOR SELECT
    TO authenticated
    USING (public.is_allowed_ph_staff((SELECT auth.uid())));

CREATE POLICY "Teachers can add PH"
    ON public.ph_schedules
    FOR INSERT
    TO authenticated
    WITH CHECK (
        created_by = (SELECT auth.uid())
        AND public.can_add_ph_schedule(class_id, semester_id)
    );

CREATE POLICY "PH creator or homeroom can update"
    ON public.ph_schedules
    FOR UPDATE
    TO authenticated
    USING (
        public.can_manage_ph_schedule(class_id, semester_id)
        OR (created_by = (SELECT auth.uid()) AND public.can_add_ph_schedule(class_id, semester_id))
    )
    WITH CHECK (
        public.can_manage_ph_schedule(class_id, semester_id)
        OR (created_by = (SELECT auth.uid()) AND public.can_add_ph_schedule(class_id, semester_id))
    );

CREATE POLICY "PH creator or homeroom can delete"
    ON public.ph_schedules
    FOR DELETE
    TO authenticated
    USING (
        public.can_manage_ph_schedule(class_id, semester_id)
        OR (created_by = (SELECT auth.uid()) AND public.can_add_ph_schedule(class_id, semester_id))
    );

-- -----------------------------------------------------------------------------
-- 3. (H8, M11) Enforce MAX_ASH_PER_DAY = 2 & semester lock in validate_ph_schedule_write()
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_ph_schedule_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_range int4range;
    v_start date;
    v_end date;
    v_is_locked boolean;
    v_old_is_locked boolean;
    v_day_count integer;
    v_exclude_id uuid;
BEGIN
    -- Always enforce semester lock (including for service_role writes & soft deletes).
    SELECT s.start_date, s.end_date, COALESCE(s.is_locked, false)
      INTO v_start, v_end, v_is_locked
      FROM public.semesters s
     WHERE s.id = NEW.semester_id
       AND s.deleted_at IS NULL;

    IF v_start IS NULL THEN
        RAISE EXCEPTION 'Semester tidak ditemukan atau sudah dihapus.';
    END IF;

    IF v_is_locked THEN
        RAISE EXCEPTION 'Semester sedang terkunci dan jadwal ASH tidak dapat diubah.';
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD.semester_id IS DISTINCT FROM NEW.semester_id THEN
            SELECT COALESCE(s.is_locked, false)
              INTO v_old_is_locked
              FROM public.semesters s
             WHERE s.id = OLD.semester_id
               AND s.deleted_at IS NULL;

            IF COALESCE(v_old_is_locked, false) THEN
                RAISE EXCEPTION 'Semester asal sedang terkunci dan jadwal ASH tidak dapat dipindahkan.';
            END IF;
        END IF;

        IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
            RAISE EXCEPTION 'Pembuat jadwal tidak boleh diubah.';
        END IF;

        IF NEW.deleted_at IS NOT NULL THEN
            RETURN NEW;
        END IF;
    END IF;

    IF btrim(NEW.subject) = '' OR btrim(NEW.subject) LIKE '(%' THEN
        RAISE EXCEPTION 'Mata pelajaran wajib diisi sebelum materi.';
    END IF;

    IF NEW.date NOT BETWEEN v_start AND v_end THEN
        RAISE EXCEPTION 'Tanggal PH harus berada dalam periode semester yang dipilih.';
    END IF;

    v_range := public.ph_period_range(NEW.period_label);
    IF v_range IS NULL THEN
        RAISE EXCEPTION 'Isi jam pelajaran 1–20, misalnya 1 atau 1-2.';
    END IF;

    -- Serialize concurrent writes for the same class + semester.
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.class_id::text || ':' || NEW.semester_id::text, 0));

    v_exclude_id := CASE WHEN TG_OP = 'UPDATE' THEN OLD.id ELSE NEW.id END;

    -- (H8) Enforce MAX_ASH_PER_DAY = 2 per class + date (excluding current row on UPDATE).
    SELECT count(*)
      INTO v_day_count
      FROM public.ph_schedules p
     WHERE p.id IS DISTINCT FROM v_exclude_id
       AND p.class_id = NEW.class_id
       AND p.date = NEW.date
       AND p.deleted_at IS NULL;

    IF v_day_count >= 2 THEN
        RAISE EXCEPTION 'Maksimal 2 jadwal ASH dalam satu hari untuk kelas yang sama.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.ph_schedules p
        WHERE p.id IS DISTINCT FROM v_exclude_id
          AND p.class_id = NEW.class_id
          AND p.semester_id = NEW.semester_id
          AND p.date = NEW.date
          AND p.deleted_at IS NULL
          AND public.ph_period_range(p.period_label) && v_range
    ) THEN
        RAISE EXCEPTION 'Jam pelajaran bertumpang tindih dengan jadwal PH lain pada tanggal tersebut.';
    END IF;

    NEW.subject := btrim(NEW.subject);
    NEW.period_label := lower(v_range)::text
        || CASE
               WHEN upper(v_range) - 1 <> lower(v_range)
               THEN '-' || (upper(v_range) - 1)::text
               ELSE ''
           END;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_ph_schedule_write() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS validate_ph_schedule_write ON public.ph_schedules;
CREATE TRIGGER validate_ph_schedule_write
    BEFORE INSERT OR UPDATE ON public.ph_schedules
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_ph_schedule_write();

-- -----------------------------------------------------------------------------
-- 4. (L9) Notify homeroom teachers when class_id or semester_id changes on PH update
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notify_homeroom_on_ph_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := COALESCE(auth.uid(), NEW.created_by);
    v_title text;
    v_message text;
    v_class text;
    v_old_class text;
BEGIN
    SELECT c.name INTO v_class FROM public.classes c WHERE c.id = NEW.class_id;

    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
        v_title := 'Jadwal PH dibatalkan';
        v_message := public.ph_actor_name(v_actor)
            || ' membatalkan PH ' || NEW.subject
            || ' di ' || COALESCE(v_class, 'kelas')
            || ' (' || public.format_ph_slot(NEW.date, NEW.period_label) || ').';
    ELSIF NEW.deleted_at IS NULL
      AND (NEW.subject, NEW.date, NEW.period_label, NEW.class_id, NEW.semester_id)
          IS DISTINCT FROM (OLD.subject, OLD.date, OLD.period_label, OLD.class_id, OLD.semester_id) THEN
        v_title := 'Jadwal PH diubah';
        IF NEW.class_id IS DISTINCT FROM OLD.class_id THEN
            SELECT c.name INTO v_old_class FROM public.classes c WHERE c.id = OLD.class_id;
            v_message := public.ph_actor_name(v_actor)
                || ' memindahkan PH ' || OLD.subject
                || ' dari ' || COALESCE(v_old_class, 'kelas sebelumnya')
                || ' ke ' || COALESCE(v_class, 'kelas')
                || ' sebagai ' || NEW.subject
                || ' (' || public.format_ph_slot(NEW.date, NEW.period_label) || ').';
        ELSE
            v_message := public.ph_actor_name(v_actor)
                || ' mengubah PH ' || OLD.subject
                || ' di ' || COALESCE(v_class, 'kelas')
                || ' menjadi ' || NEW.subject
                || ' (' || public.format_ph_slot(NEW.date, NEW.period_label) || ')'
                || CASE
                       WHEN (NEW.date, NEW.period_label) IS DISTINCT FROM (OLD.date, OLD.period_label)
                       THEN ', sebelumnya ' || public.format_ph_slot(OLD.date, OLD.period_label)
                       ELSE ''
                   END
                || '.';
        END IF;
    ELSE
        RETURN NEW;
    END IF;

    INSERT INTO public.internal_notifications (user_id, title, message, type, action_url)
    SELECT r, v_title, v_message, 'warning', '/jadwal?tab=ph&kelas=' || NEW.class_id
      FROM public.ph_homeroom_recipients(NEW.class_id, NEW.semester_id, v_actor) r;

    IF NEW.deleted_at IS NULL
       AND (NEW.class_id IS DISTINCT FROM OLD.class_id OR NEW.semester_id IS DISTINCT FROM OLD.semester_id) THEN
        INSERT INTO public.internal_notifications (user_id, title, message, type, action_url)
        SELECT r, v_title, v_message, 'warning', '/jadwal?tab=ph&kelas=' || OLD.class_id
          FROM public.ph_homeroom_recipients(OLD.class_id, OLD.semester_id, v_actor) r
         WHERE r NOT IN (
             SELECT nr FROM public.ph_homeroom_recipients(NEW.class_id, NEW.semester_id, v_actor) nr
         );
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_homeroom_on_ph_update() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_homeroom_on_ph_update ON public.ph_schedules;
CREATE TRIGGER notify_homeroom_on_ph_update
    AFTER UPDATE ON public.ph_schedules
    FOR EACH ROW
    EXECUTE FUNCTION public.notify_homeroom_on_ph_update();

-- -----------------------------------------------------------------------------
-- 5. (H9) public.teaching_journals semester lock guard trigger
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_teaching_journal_semester_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_row jsonb;
    v_semester_id_text text;
    v_date date;
    v_locked boolean;
BEGIN
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        v_row := to_jsonb(NEW);
        v_semester_id_text := NULLIF(btrim(COALESCE(v_row->>'semester_id', '')), '');
        v_date := NEW.date;

        IF v_semester_id_text IS NOT NULL THEN
            SELECT EXISTS (
                SELECT 1
                FROM public.semesters s
                WHERE s.id = v_semester_id_text::uuid
                  AND s.deleted_at IS NULL
                  AND COALESCE(s.is_locked, false) = true
            ) INTO v_locked;
        ELSE
            SELECT EXISTS (
                SELECT 1
                FROM public.semesters s
                WHERE s.deleted_at IS NULL
                  AND COALESCE(s.is_locked, false) = true
                  AND v_date BETWEEN s.start_date AND s.end_date
            ) INTO v_locked;
        END IF;

        IF COALESCE(v_locked, false) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan Jurnal Mengajar tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        v_row := to_jsonb(OLD);
        v_semester_id_text := NULLIF(btrim(COALESCE(v_row->>'semester_id', '')), '');
        v_date := OLD.date;

        IF v_semester_id_text IS NOT NULL THEN
            SELECT EXISTS (
                SELECT 1
                FROM public.semesters s
                WHERE s.id = v_semester_id_text::uuid
                  AND s.deleted_at IS NULL
                  AND COALESCE(s.is_locked, false) = true
            ) INTO v_locked;
        ELSE
            SELECT EXISTS (
                SELECT 1
                FROM public.semesters s
                WHERE s.deleted_at IS NULL
                  AND COALESCE(s.is_locked, false) = true
                  AND v_date BETWEEN s.start_date AND s.end_date
            ) INTO v_locked;
        END IF;

        IF COALESCE(v_locked, false) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan Jurnal Mengajar tidak dapat diubah.';
        END IF;
    END IF;

    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_teaching_journal_semester_lock() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_teaching_journal_semester_lock ON public.teaching_journals;
CREATE TRIGGER guard_teaching_journal_semester_lock
    BEFORE INSERT OR UPDATE OR DELETE ON public.teaching_journals
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_teaching_journal_semester_lock();
