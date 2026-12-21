-- =============================================================================
-- Migration: harden_pemulihan_audit_and_semester_locks
-- Tanggal  : 2026-12-20
-- Deskripsi:
--   1. Pasang trigger capture_soft_delete() pada attitude_records & ph_schedules.
--   2. Pasang trigger kunci semester (BEFORE INSERT OR UPDATE OR DELETE) pada
--      academic_records, violations, quiz_points, dan attitude_records
--      (menyamakan pola 20261219120000_harden_attendance_semester_lock.sql).
--   3. Perketat RLS SELECT backup_runs dan seluruh RLS action_history agar
--      mensyaratkan user_roles.is_approved = true AND user_roles.deleted_at IS NULL.
--   4. Perketat invoke_scheduled_backup(): gagal keras (RAISE EXCEPTION) jika
--      app.settings.supabase_url atau app.settings.service_role_key kosong,
--      tanpa fallback URL hardcoded / string kosong.
-- =============================================================================

-- =============================================================================
-- 1. Soft-delete audit triggers untuk attitude_records & ph_schedules
-- =============================================================================
DROP TRIGGER IF EXISTS trg_soft_delete_attitude_records ON public.attitude_records;
CREATE TRIGGER trg_soft_delete_attitude_records
    BEFORE UPDATE OF deleted_at ON public.attitude_records
    FOR EACH ROW
    WHEN (OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
    EXECUTE FUNCTION public.capture_soft_delete();

DROP TRIGGER IF EXISTS trg_soft_delete_ph_schedules ON public.ph_schedules;
CREATE TRIGGER trg_soft_delete_ph_schedules
    BEFORE UPDATE OF deleted_at ON public.ph_schedules
    FOR EACH ROW
    WHEN (OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
    EXECUTE FUNCTION public.capture_soft_delete();

-- =============================================================================
-- 2. Semester-lock trigger function & triggers untuk:
--    academic_records (semester_id only)
--    violations (semester_id, date)
--    quiz_points (semester_id, quiz_date)
--    attitude_records (semester_id, date)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.prevent_locked_semester_data_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
    v_old_json JSONB;
    v_new_json JSONB;
    v_old_semester_id UUID;
    v_new_semester_id UUID;
    v_old_date DATE;
    v_new_date DATE;
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        v_old_json := to_jsonb(OLD);
        v_old_semester_id := NULLIF(v_old_json->>'semester_id', '')::UUID;

        IF v_old_semester_id IS NULL THEN
            IF TG_TABLE_NAME = 'quiz_points' THEN
                v_old_date := NULLIF(v_old_json->>'quiz_date', '')::DATE;
            ELSIF TG_TABLE_NAME IN ('violations', 'attitude_records') THEN
                v_old_date := NULLIF(v_old_json->>'date', '')::DATE;
            END IF;

            IF v_old_date IS NOT NULL THEN
                v_old_semester_id := public.get_semester_id_for_date(v_old_date);
            END IF;
        END IF;

        IF v_old_semester_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.semesters s
            WHERE s.id = v_old_semester_id
              AND COALESCE(s.is_locked, false) = true
        ) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan data pada % tidak dapat diubah.', TG_TABLE_NAME;
        END IF;
    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        v_new_json := to_jsonb(NEW);
        v_new_semester_id := NULLIF(v_new_json->>'semester_id', '')::UUID;

        IF v_new_semester_id IS NULL THEN
            IF TG_TABLE_NAME = 'quiz_points' THEN
                v_new_date := NULLIF(v_new_json->>'quiz_date', '')::DATE;
            ELSIF TG_TABLE_NAME IN ('violations', 'attitude_records') THEN
                v_new_date := NULLIF(v_new_json->>'date', '')::DATE;
            END IF;

            IF v_new_date IS NOT NULL THEN
                v_new_semester_id := public.get_semester_id_for_date(v_new_date);
            END IF;
        END IF;

        IF v_new_semester_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.semesters s
            WHERE s.id = v_new_semester_id
              AND COALESCE(s.is_locked, false) = true
        ) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan data pada % tidak dapat diubah.', TG_TABLE_NAME;
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.prevent_locked_semester_data_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_prevent_locked_semester_academic_records_mutation ON public.academic_records;
CREATE TRIGGER trg_prevent_locked_semester_academic_records_mutation
    BEFORE INSERT OR UPDATE OR DELETE ON public.academic_records
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_locked_semester_data_mutation();

DROP TRIGGER IF EXISTS trg_prevent_locked_semester_violations_mutation ON public.violations;
CREATE TRIGGER trg_prevent_locked_semester_violations_mutation
    BEFORE INSERT OR UPDATE OR DELETE ON public.violations
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_locked_semester_data_mutation();

DROP TRIGGER IF EXISTS trg_prevent_locked_semester_quiz_points_mutation ON public.quiz_points;
CREATE TRIGGER trg_prevent_locked_semester_quiz_points_mutation
    BEFORE INSERT OR UPDATE OR DELETE ON public.quiz_points
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_locked_semester_data_mutation();

DROP TRIGGER IF EXISTS trg_prevent_locked_semester_attitude_records_mutation ON public.attitude_records;
CREATE TRIGGER trg_prevent_locked_semester_attitude_records_mutation
    BEFORE INSERT OR UPDATE OR DELETE ON public.attitude_records
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_locked_semester_data_mutation();

-- =============================================================================
-- 3. Harden RLS policies on backup_runs and action_history
--    Require active, approved user_roles entry (is_approved = true AND deleted_at IS NULL)
-- =============================================================================

-- 3.1 backup_runs SELECT policy
ALTER TABLE IF EXISTS public.backup_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin can view backup runs" ON public.backup_runs;
CREATE POLICY "Admin can view backup runs"
    ON public.backup_runs
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.user_roles ur
            WHERE ur.user_id = (SELECT auth.uid())
              AND ur.role = 'admin'
              AND ur.is_approved = true
              AND ur.deleted_at IS NULL
        )
    );

-- 3.2 action_history RLS policies
ALTER TABLE IF EXISTS public.action_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view own rows" ON public.action_history;
DROP POLICY IF EXISTS "Authenticated users can insert own rows" ON public.action_history;
DROP POLICY IF EXISTS "Authenticated users can update own rows" ON public.action_history;
DROP POLICY IF EXISTS "Authenticated users can delete own rows" ON public.action_history;

CREATE POLICY "Authenticated users can view own rows"
    ON public.action_history
    FOR SELECT
    TO authenticated
    USING (
        (SELECT auth.uid()) = user_id
        AND EXISTS (
            SELECT 1
            FROM public.user_roles ur
            WHERE ur.user_id = (SELECT auth.uid())
              AND ur.is_approved = true
              AND ur.deleted_at IS NULL
        )
    );

CREATE POLICY "Authenticated users can insert own rows"
    ON public.action_history
    FOR INSERT
    TO authenticated
    WITH CHECK (
        (SELECT auth.uid()) = user_id
        AND EXISTS (
            SELECT 1
            FROM public.user_roles ur
            WHERE ur.user_id = (SELECT auth.uid())
              AND ur.is_approved = true
              AND ur.deleted_at IS NULL
        )
    );

CREATE POLICY "Authenticated users can update own rows"
    ON public.action_history
    FOR UPDATE
    TO authenticated
    USING (
        (SELECT auth.uid()) = user_id
        AND EXISTS (
            SELECT 1
            FROM public.user_roles ur
            WHERE ur.user_id = (SELECT auth.uid())
              AND ur.is_approved = true
              AND ur.deleted_at IS NULL
        )
    )
    WITH CHECK (
        (SELECT auth.uid()) = user_id
        AND EXISTS (
            SELECT 1
            FROM public.user_roles ur
            WHERE ur.user_id = (SELECT auth.uid())
              AND ur.is_approved = true
              AND ur.deleted_at IS NULL
        )
    );

CREATE POLICY "Authenticated users can delete own rows"
    ON public.action_history
    FOR DELETE
    TO authenticated
    USING (
        (SELECT auth.uid()) = user_id
        AND EXISTS (
            SELECT 1
            FROM public.user_roles ur
            WHERE ur.user_id = (SELECT auth.uid())
              AND ur.is_approved = true
              AND ur.deleted_at IS NULL
        )
    );

-- =============================================================================
-- 4. Harden invoke_scheduled_backup() — fail closed when secrets/URL missing
-- =============================================================================
CREATE OR REPLACE FUNCTION public.invoke_scheduled_backup()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
    supabase_url TEXT;
    service_role_key TEXT;
    backup_secret TEXT;
    request_headers JSONB;
    response_id BIGINT;
BEGIN
    supabase_url := NULLIF(btrim(current_setting('app.settings.supabase_url', true)), '');
    IF supabase_url IS NULL THEN
        RAISE EXCEPTION 'Missing required setting: app.settings.supabase_url';
    END IF;

    service_role_key := NULLIF(btrim(current_setting('app.settings.service_role_key', true)), '');
    IF service_role_key IS NULL THEN
        RAISE EXCEPTION 'Missing required setting: app.settings.service_role_key';
    END IF;

    backup_secret := NULLIF(btrim(current_setting('app.settings.scheduled_backup_secret', true)), '');

    request_headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || service_role_key
    );

    IF backup_secret IS NOT NULL THEN
        request_headers := request_headers || jsonb_build_object('X-Internal-Secret', backup_secret);
    END IF;

    -- Log the backup attempt
    INSERT INTO public.backup_runs (status, metadata)
    VALUES ('running', jsonb_build_object('trigger', 'pg_cron'));

    -- Call the Edge Function via pg_net
    response_id := net.http_post(
        url := rtrim(supabase_url, '/') || '/functions/v1/scheduled-backup',
        headers := request_headers,
        body := '{}'::jsonb
    );

    RAISE NOTICE 'Scheduled backup invoked, pg_net response ID: %', response_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.invoke_scheduled_backup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invoke_scheduled_backup() TO service_role;
