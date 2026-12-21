-- =============================================================================
-- Migration: 20261220103000_harden_perangkat_ajar_and_modul_ajar.sql
-- Date     : 2026-12-20
-- Scope    : Hardening Menu #7 (Perangkat Ajar: Kaldik/Prota/Promes & Modul Ajar)
--   - (H1) Tighten RLS on promes_headers & promes_week_allocations with
--          TO authenticated, (SELECT auth.uid()), and EXISTS ownership checks
--          verifying prota_id and prota_item_id belong to the same Prota owned
--          by auth.uid().
--   - (H4, M6) Harden enqueue_modul_ajar_ai_job(): strip requested_by/input_json
--              when returning a reused job owned by another user, and enforce
--              per-user active job limit (<= 5) and daily limit (<= 60/day).
--   - (M1) Add BEFORE INSERT OR UPDATE OR DELETE triggers enforcing
--          semesters.is_locked on prota_headers, prota_items, promes_headers,
--          and promes_week_allocations.
--   - (M5) Update claim_next_modul_ajar_ai_job() to require
--          attempt_count < max_attempts in SELECT ... FOR UPDATE SKIP LOCKED.
--   - (M11) Tighten ref_boilerplate_topik RLS: require owner_id = (SELECT auth.uid())
--           on INSERT WITH CHECK, and restrict owner_id IS NULL UPDATE to admins.
--   - (L3) Add CHECK (>= 0) on JP columns and CHECK (week_type IN (...)) on
--          kaldik_entries / school_kaldik_entries as NOT VALID + safe validate.
-- Nature   : IDEMPOTENT (safe to re-run)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. (H1) Tightened RLS on promes_headers & promes_week_allocations
-- -----------------------------------------------------------------------------
ALTER TABLE public.promes_headers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promes_week_allocations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage their own promes headers" ON public.promes_headers;
CREATE POLICY "Users can manage their own promes headers"
  ON public.promes_headers
  FOR ALL
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.prota_headers ph
      WHERE ph.id = promes_headers.prota_id
        AND ph.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.prota_headers ph
      WHERE ph.id = promes_headers.prota_id
        AND ph.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can manage allocations of their promes" ON public.promes_week_allocations;
CREATE POLICY "Users can manage allocations of their promes"
  ON public.promes_week_allocations
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.promes_headers pm
      JOIN public.prota_headers ph ON ph.id = pm.prota_id
      JOIN public.prota_items pi ON pi.id = promes_week_allocations.prota_item_id
        AND pi.prota_id = pm.prota_id
      WHERE pm.id = promes_week_allocations.promes_id
        AND pm.user_id = (SELECT auth.uid())
        AND ph.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.promes_headers pm
      JOIN public.prota_headers ph ON ph.id = pm.prota_id
      JOIN public.prota_items pi ON pi.id = promes_week_allocations.prota_item_id
        AND pi.prota_id = pm.prota_id
      WHERE pm.id = promes_week_allocations.promes_id
        AND pm.user_id = (SELECT auth.uid())
        AND ph.user_id = (SELECT auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- 2. (H4, M6) Harden enqueue_modul_ajar_ai_job()
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enqueue_modul_ajar_ai_job(
  p_input_json jsonb,
  p_request_fingerprint text
)
RETURNS public.ai_content_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_job public.ai_content_jobs;
  v_active_count integer;
  v_daily_count integer;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthenticated access';
  END IF;

  IF p_request_fingerprint IS NULL OR length(trim(p_request_fingerprint)) = 0 THEN
    RAISE EXCEPTION 'request_fingerprint cannot be empty';
  END IF;

  IF p_input_json IS NULL OR jsonb_typeof(p_input_json) <> 'object' THEN
    RAISE EXCEPTION 'input_json must be a valid JSON object';
  END IF;

  -- 1. Look for an active job with the same fingerprint
  SELECT * INTO v_job
  FROM public.ai_content_jobs
  WHERE request_fingerprint = p_request_fingerprint
    AND status IN ('pending', 'processing', 'retry_wait')
  ORDER BY created_at DESC
  LIMIT 1;

  -- 2. If none exists, enforce per-user rate limits before creating a new job
  IF v_job.id IS NULL THEN
    SELECT count(*) INTO v_active_count
    FROM public.ai_content_jobs
    WHERE requested_by = v_user_id
      AND status IN ('pending', 'processing', 'retry_wait');

    IF v_active_count >= 5 THEN
      RAISE EXCEPTION 'Batas maksimal 5 antrean AI aktif telah tercapai. Tunggu hingga selesai.';
    END IF;

    SELECT count(*) INTO v_daily_count
    FROM public.ai_content_jobs
    WHERE requested_by = v_user_id
      AND created_at >= (now() - interval '24 hours');

    IF v_daily_count >= 60 THEN
      RAISE EXCEPTION 'Batas maksimal 60 permintaan AI per hari telah tercapai.';
    END IF;

    BEGIN
      INSERT INTO public.ai_content_jobs (
        requested_by,
        request_fingerprint,
        input_json,
        status
      )
      VALUES (
        v_user_id,
        p_request_fingerprint,
        p_input_json,
        'pending'
      )
      RETURNING * INTO v_job;
    EXCEPTION WHEN unique_violation THEN
      SELECT * INTO v_job
      FROM public.ai_content_jobs
      WHERE request_fingerprint = p_request_fingerprint
        AND status IN ('pending', 'processing', 'retry_wait')
      ORDER BY created_at DESC
      LIMIT 1;
    END;
  END IF;

  -- 3. Record caller subscription in ai_content_job_requests
  IF v_job.id IS NOT NULL THEN
    INSERT INTO public.ai_content_job_requests (job_id, requested_by, request_fingerprint)
    VALUES (v_job.id, v_user_id, p_request_fingerprint)
    ON CONFLICT (requested_by, job_id) DO NOTHING;

    -- 4. Never leak another user's identity or raw input when reusing a job
    IF v_job.requested_by IS DISTINCT FROM v_user_id THEN
      v_job.requested_by := NULL;
      v_job.input_json := '{}'::jsonb;
    END IF;
  END IF;

  RETURN v_job;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enqueue_modul_ajar_ai_job(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_modul_ajar_ai_job(jsonb, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. (M5) Guard claim_next_modul_ajar_ai_job() with attempt_count < max_attempts
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_next_modul_ajar_ai_job(
  p_worker_id text
)
RETURNS public.ai_content_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_id uuid;
  v_claimed_job public.ai_content_jobs;
BEGIN
  SELECT id INTO v_target_id
  FROM public.ai_content_jobs
  WHERE (status = 'pending' OR (status = 'retry_wait' AND next_retry_at <= now()))
    AND attempt_count < max_attempts
  ORDER BY created_at ASC
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF v_target_id IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.ai_content_jobs
  SET status = 'processing',
      locked_at = now(),
      locked_by = p_worker_id,
      attempt_count = attempt_count + 1,
      updated_at = now()
  WHERE id = v_target_id
  RETURNING * INTO v_claimed_job;

  RETURN v_claimed_job;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_next_modul_ajar_ai_job(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_next_modul_ajar_ai_job(text) TO service_role;

-- -----------------------------------------------------------------------------
-- 4. (M11) Tighten ref_boilerplate_topik RLS
-- -----------------------------------------------------------------------------
ALTER TABLE public.ref_boilerplate_topik ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated insert boilerplate drafts" ON public.ref_boilerplate_topik;
CREATE POLICY "Authenticated insert boilerplate drafts"
  ON public.ref_boilerplate_topik
  FOR INSERT
  TO authenticated
  WITH CHECK (
    content_status IN ('draft_ai', 'draft_manual')
    AND owner_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS "Authenticated update boilerplate drafts" ON public.ref_boilerplate_topik;
CREATE POLICY "Authenticated update boilerplate drafts"
  ON public.ref_boilerplate_topik
  FOR UPDATE
  TO authenticated
  USING (
    content_status IN ('draft_ai', 'draft_manual')
    AND (
      owner_id = (SELECT auth.uid())
      OR public.is_admin_user((SELECT auth.uid()))
    )
  )
  WITH CHECK (
    content_status IN ('draft_ai', 'draft_manual')
    AND (
      owner_id = (SELECT auth.uid())
      OR public.is_admin_user((SELECT auth.uid()))
    )
  );

-- -----------------------------------------------------------------------------
-- 5. (M1) Semester lock triggers on Prota & Promes tables
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_perangkat_semester_locked(
  p_academic_year text,
  p_semester_number integer DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(p_academic_year, '') <> ''
     AND EXISTS (
       SELECT 1
       FROM public.semesters s
       JOIN public.academic_years ay ON ay.id = s.academic_year_id
       WHERE ay.name = p_academic_year
         AND ay.deleted_at IS NULL
         AND s.deleted_at IS NULL
         AND COALESCE(s.is_locked, false) = true
         AND (p_semester_number IS NULL OR s.semester_number = p_semester_number)
     );
$$;

REVOKE ALL ON FUNCTION public.is_perangkat_semester_locked(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_perangkat_semester_locked(text, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.check_prota_headers_semester_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') AND public.is_perangkat_semester_locked(NEW.academic_year, NULL) THEN
    RAISE EXCEPTION 'Semester pada tahun ajaran % terkunci. Perubahan Prota tidak diizinkan.', NEW.academic_year
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') AND public.is_perangkat_semester_locked(OLD.academic_year, NULL) THEN
    RAISE EXCEPTION 'Semester pada tahun ajaran % terkunci. Perubahan Prota tidak diizinkan.', OLD.academic_year
      USING ERRCODE = '42501';
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS trg_prota_headers_semester_lock ON public.prota_headers;
CREATE TRIGGER trg_prota_headers_semester_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.prota_headers
  FOR EACH ROW
  EXECUTE FUNCTION public.check_prota_headers_semester_lock();

CREATE OR REPLACE FUNCTION public.check_prota_items_semester_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_year text;
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT ph.academic_year INTO v_year
    FROM public.prota_headers ph
    WHERE ph.id = NEW.prota_id;

    IF public.is_perangkat_semester_locked(v_year, NEW.semester_number) THEN
      RAISE EXCEPTION 'Semester % tahun ajaran % terkunci. Perubahan item Prota tidak diizinkan.', NEW.semester_number, v_year
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT ph.academic_year INTO v_year
    FROM public.prota_headers ph
    WHERE ph.id = OLD.prota_id;

    IF public.is_perangkat_semester_locked(v_year, OLD.semester_number) THEN
      RAISE EXCEPTION 'Semester % tahun ajaran % terkunci. Perubahan item Prota tidak diizinkan.', OLD.semester_number, v_year
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS trg_prota_items_semester_lock ON public.prota_items;
CREATE TRIGGER trg_prota_items_semester_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.prota_items
  FOR EACH ROW
  EXECUTE FUNCTION public.check_prota_items_semester_lock();

CREATE OR REPLACE FUNCTION public.check_promes_headers_semester_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_year text;
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT ph.academic_year INTO v_year
    FROM public.prota_headers ph
    WHERE ph.id = NEW.prota_id;

    IF public.is_perangkat_semester_locked(v_year, NEW.semester_number) THEN
      RAISE EXCEPTION 'Semester % tahun ajaran % terkunci. Perubahan Promes tidak diizinkan.', NEW.semester_number, v_year
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT ph.academic_year INTO v_year
    FROM public.prota_headers ph
    WHERE ph.id = OLD.prota_id;

    IF public.is_perangkat_semester_locked(v_year, OLD.semester_number) THEN
      RAISE EXCEPTION 'Semester % tahun ajaran % terkunci. Perubahan Promes tidak diizinkan.', OLD.semester_number, v_year
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS trg_promes_headers_semester_lock ON public.promes_headers;
CREATE TRIGGER trg_promes_headers_semester_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.promes_headers
  FOR EACH ROW
  EXECUTE FUNCTION public.check_promes_headers_semester_lock();

CREATE OR REPLACE FUNCTION public.check_promes_allocations_semester_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_year text;
  v_semester integer;
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT ph.academic_year, pm.semester_number
      INTO v_year, v_semester
    FROM public.promes_headers pm
    JOIN public.prota_headers ph ON ph.id = pm.prota_id
    WHERE pm.id = NEW.promes_id;

    IF public.is_perangkat_semester_locked(v_year, v_semester) THEN
      RAISE EXCEPTION 'Semester % tahun ajaran % terkunci. Perubahan alokasi Promes tidak diizinkan.', v_semester, v_year
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT ph.academic_year, pm.semester_number
      INTO v_year, v_semester
    FROM public.promes_headers pm
    JOIN public.prota_headers ph ON ph.id = pm.prota_id
    WHERE pm.id = OLD.promes_id;

    IF public.is_perangkat_semester_locked(v_year, v_semester) THEN
      RAISE EXCEPTION 'Semester % tahun ajaran % terkunci. Perubahan alokasi Promes tidak diizinkan.', v_semester, v_year
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS trg_promes_allocations_semester_lock ON public.promes_week_allocations;
CREATE TRIGGER trg_promes_allocations_semester_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.promes_week_allocations
  FOR EACH ROW
  EXECUTE FUNCTION public.check_promes_allocations_semester_lock();

-- -----------------------------------------------------------------------------
-- 6. (L3) CHECK constraints on JP columns & week_type (NOT VALID + safe validate)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_prota_headers_jp_nonnegative'
      AND conrelid = 'public.prota_headers'::regclass
  ) THEN
    ALTER TABLE public.prota_headers
      ADD CONSTRAINT chk_prota_headers_jp_nonnegative
      CHECK (weekly_jp_quota >= 0 AND reserve_jp_sem1 >= 0 AND reserve_jp_sem2 >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_prota_items_target_jp_nonnegative'
      AND conrelid = 'public.prota_items'::regclass
  ) THEN
    ALTER TABLE public.prota_items
      ADD CONSTRAINT chk_prota_items_target_jp_nonnegative
      CHECK (target_jp >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_promes_headers_weekly_jp_nonnegative'
      AND conrelid = 'public.promes_headers'::regclass
  ) THEN
    ALTER TABLE public.promes_headers
      ADD CONSTRAINT chk_promes_headers_weekly_jp_nonnegative
      CHECK (weekly_jp_limit >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_promes_week_allocations_jp_nonnegative'
      AND conrelid = 'public.promes_week_allocations'::regclass
  ) THEN
    ALTER TABLE public.promes_week_allocations
      ADD CONSTRAINT chk_promes_week_allocations_jp_nonnegative
      CHECK (allocated_jp >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_kaldik_entries_week_type'
      AND conrelid = 'public.kaldik_entries'::regclass
  ) THEN
    ALTER TABLE public.kaldik_entries
      ADD CONSTRAINT chk_kaldik_entries_week_type
      CHECK (week_type IN (
        'KBM', 'MPLS', 'STS', 'SAS', 'RAPOR',
        'LIBUR_SEMESTER', 'LIBUR_NASIONAL', 'KEGIATAN_KHUSUS', 'NON_ACTIVE'
      )) NOT VALID;
  END IF;

  IF to_regclass('public.school_kaldik_entries') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_school_kaldik_entries_week_type'
      AND conrelid = 'public.school_kaldik_entries'::regclass
  ) THEN
    ALTER TABLE public.school_kaldik_entries
      ADD CONSTRAINT chk_school_kaldik_entries_week_type
      CHECK (week_type IN (
        'KBM', 'MPLS', 'STS', 'SAS', 'RAPOR',
        'LIBUR_SEMESTER', 'LIBUR_NASIONAL', 'KEGIATAN_KHUSUS', 'NON_ACTIVE'
      )) NOT VALID;
  END IF;
END $$;

DO $$
DECLARE
  v_cnt bigint;
BEGIN
  SELECT count(*) INTO v_cnt FROM public.prota_headers
  WHERE weekly_jp_quota < 0 OR reserve_jp_sem1 < 0 OR reserve_jp_sem2 < 0;
  IF v_cnt = 0 THEN
    ALTER TABLE public.prota_headers VALIDATE CONSTRAINT chk_prota_headers_jp_nonnegative;
  END IF;

  SELECT count(*) INTO v_cnt FROM public.prota_items WHERE target_jp < 0;
  IF v_cnt = 0 THEN
    ALTER TABLE public.prota_items VALIDATE CONSTRAINT chk_prota_items_target_jp_nonnegative;
  END IF;

  SELECT count(*) INTO v_cnt FROM public.promes_headers WHERE weekly_jp_limit < 0;
  IF v_cnt = 0 THEN
    ALTER TABLE public.promes_headers VALIDATE CONSTRAINT chk_promes_headers_weekly_jp_nonnegative;
  END IF;

  SELECT count(*) INTO v_cnt FROM public.promes_week_allocations WHERE allocated_jp < 0;
  IF v_cnt = 0 THEN
    ALTER TABLE public.promes_week_allocations VALIDATE CONSTRAINT chk_promes_week_allocations_jp_nonnegative;
  END IF;

  SELECT count(*) INTO v_cnt FROM public.kaldik_entries
  WHERE week_type NOT IN (
    'KBM', 'MPLS', 'STS', 'SAS', 'RAPOR',
    'LIBUR_SEMESTER', 'LIBUR_NASIONAL', 'KEGIATAN_KHUSUS', 'NON_ACTIVE'
  );
  IF v_cnt = 0 THEN
    ALTER TABLE public.kaldik_entries VALIDATE CONSTRAINT chk_kaldik_entries_week_type;
  END IF;

  IF to_regclass('public.school_kaldik_entries') IS NOT NULL THEN
    SELECT count(*) INTO v_cnt FROM public.school_kaldik_entries
    WHERE week_type NOT IN (
      'KBM', 'MPLS', 'STS', 'SAS', 'RAPOR',
      'LIBUR_SEMESTER', 'LIBUR_NASIONAL', 'KEGIATAN_KHUSUS', 'NON_ACTIVE'
    );
    IF v_cnt = 0 THEN
      ALTER TABLE public.school_kaldik_entries VALIDATE CONSTRAINT chk_school_kaldik_entries_week_type;
    END IF;
  END IF;
END $$;
