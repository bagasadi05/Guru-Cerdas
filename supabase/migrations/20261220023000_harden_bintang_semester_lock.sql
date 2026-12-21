-- =============================================================================
-- Migration: harden_bintang_semester_lock
-- Tanggal  : 2026-12-20
--
-- Trigger BEFORE INSERT OR UPDATE OR DELETE pada tabel Program Bintang &
-- sumber poin terkait untuk menolak perubahan saat semester terkunci
-- (semesters.is_locked = true):
--   1. public.bintang_monthly_evaluations (kolom: month YYYY-MM)
--   2. public.bintang_mentoring_logs      (kolom: date)
--   3. public.bintang_daily_observations  (kolom: date)
--   4. public.violations                  (kolom: semester_id, date)
--   5. public.quiz_points                 (kolom: semester_id, quiz_date)
-- =============================================================================

-- Helper: cek apakah suatu semester_id berstatus terkunci
CREATE OR REPLACE FUNCTION public.is_bintang_semester_locked(p_semester_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT p_semester_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.semesters s
        WHERE s.id = p_semester_id
          AND s.deleted_at IS NULL
          AND COALESCE(s.is_locked, false) = true
    );
$function$;

-- Helper: cek apakah suatu tanggal berada dalam semester yang terkunci
CREATE OR REPLACE FUNCTION public.is_bintang_date_in_locked_semester(p_date DATE)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT p_date IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.semesters s
        WHERE s.deleted_at IS NULL
          AND COALESCE(s.is_locked, false) = true
          AND s.start_date <= p_date
          AND s.end_date >= p_date
    );
$function$;

-- Helper: cek apakah bulan YYYY-MM bersinggungan dengan semester yang terkunci
CREATE OR REPLACE FUNCTION public.is_bintang_month_in_locked_semester(p_month TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_month_start DATE;
    v_month_end   DATE;
BEGIN
    IF p_month IS NULL OR p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
        RETURN FALSE;
    END IF;

    v_month_start := to_date(p_month || '-01', 'YYYY-MM-DD');
    v_month_end   := (v_month_start + INTERVAL '1 month')::DATE;

    RETURN EXISTS (
        SELECT 1
        FROM public.semesters s
        WHERE s.deleted_at IS NULL
          AND COALESCE(s.is_locked, false) = true
          AND s.start_date < v_month_end
          AND s.end_date >= v_month_start
    );
END;
$function$;

-- 1. Trigger function: bintang_monthly_evaluations (uses month YYYY-MM)
CREATE OR REPLACE FUNCTION public.prevent_locked_semester_bintang_eval_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        IF public.is_bintang_month_in_locked_semester(OLD.month) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan data Program Bintang tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        IF public.is_bintang_month_in_locked_semester(NEW.month) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan data Program Bintang tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_prevent_locked_semester_bintang_eval_mutation ON public.bintang_monthly_evaluations;
CREATE TRIGGER trg_prevent_locked_semester_bintang_eval_mutation
    BEFORE INSERT OR UPDATE OR DELETE ON public.bintang_monthly_evaluations
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_locked_semester_bintang_eval_mutation();

-- 2. Trigger function: bintang_mentoring_logs & bintang_daily_observations (use date)
CREATE OR REPLACE FUNCTION public.prevent_locked_semester_bintang_date_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        IF public.is_bintang_date_in_locked_semester(OLD.date) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan data Program Bintang tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        IF public.is_bintang_date_in_locked_semester(NEW.date) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan data Program Bintang tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_prevent_locked_semester_bintang_mentoring_mutation ON public.bintang_mentoring_logs;
CREATE TRIGGER trg_prevent_locked_semester_bintang_mentoring_mutation
    BEFORE INSERT OR UPDATE OR DELETE ON public.bintang_mentoring_logs
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_locked_semester_bintang_date_mutation();

DROP TRIGGER IF EXISTS trg_prevent_locked_semester_bintang_obs_mutation ON public.bintang_daily_observations;
CREATE TRIGGER trg_prevent_locked_semester_bintang_obs_mutation
    BEFORE INSERT OR UPDATE OR DELETE ON public.bintang_daily_observations
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_locked_semester_bintang_date_mutation();

-- 3. Trigger function: violations (uses semester_id, date)
CREATE OR REPLACE FUNCTION public.prevent_locked_semester_violations_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        IF public.is_bintang_semester_locked(OLD.semester_id)
           OR (OLD.semester_id IS NULL AND public.is_bintang_date_in_locked_semester(OLD.date)) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan data Program Bintang tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        IF public.is_bintang_semester_locked(NEW.semester_id)
           OR (NEW.semester_id IS NULL AND public.is_bintang_date_in_locked_semester(NEW.date)) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan data Program Bintang tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_prevent_locked_semester_violations_mutation ON public.violations;
CREATE TRIGGER trg_prevent_locked_semester_violations_mutation
    BEFORE INSERT OR UPDATE OR DELETE ON public.violations
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_locked_semester_violations_mutation();

-- 4. Trigger function: quiz_points (uses semester_id, quiz_date)
CREATE OR REPLACE FUNCTION public.prevent_locked_semester_quiz_points_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        IF public.is_bintang_semester_locked(OLD.semester_id)
           OR (OLD.semester_id IS NULL AND public.is_bintang_date_in_locked_semester(OLD.quiz_date)) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan data Program Bintang tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        IF public.is_bintang_semester_locked(NEW.semester_id)
           OR (NEW.semester_id IS NULL AND public.is_bintang_date_in_locked_semester(NEW.quiz_date)) THEN
            RAISE EXCEPTION 'Semester sedang terkunci dan data Program Bintang tidak dapat diubah.';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_prevent_locked_semester_quiz_points_mutation ON public.quiz_points;
CREATE TRIGGER trg_prevent_locked_semester_quiz_points_mutation
    BEFORE INSERT OR UPDATE OR DELETE ON public.quiz_points
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_locked_semester_quiz_points_mutation();
