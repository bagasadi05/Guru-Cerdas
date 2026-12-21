-- Migration: Harden student_development_analyses uniqueness for active rows
-- Prevents duplicate active single-semester and comparative analyses per student/user/period.

-- 1. Soft-delete duplicate active single-semester analyses (keep newest by updated_at, created_at, id)
WITH ranked_single AS (
    SELECT
        id,
        ROW_NUMBER() OVER (
            PARTITION BY
                student_id,
                user_id,
                COALESCE(semester_id, '00000000-0000-0000-0000-000000000000'::uuid)
            ORDER BY updated_at DESC, created_at DESC, id DESC
        ) AS rn
    FROM public.student_development_analyses
    WHERE deleted_at IS NULL
      AND COALESCE(analysis_data->>'isComparative', 'false') <> 'true'
)
UPDATE public.student_development_analyses t
SET deleted_at = timezone('utc'::text, now())
FROM ranked_single r
WHERE t.id = r.id
  AND r.rn > 1;

-- 2. Soft-delete duplicate active comparative analyses (keep newest by updated_at, created_at, id)
WITH ranked_comparative AS (
    SELECT
        id,
        ROW_NUMBER() OVER (
            PARTITION BY
                student_id,
                user_id,
                COALESCE(academic_year_id, '00000000-0000-0000-0000-000000000000'::uuid)
            ORDER BY updated_at DESC, created_at DESC, id DESC
        ) AS rn
    FROM public.student_development_analyses
    WHERE deleted_at IS NULL
      AND semester_id IS NULL
      AND analysis_data->>'isComparative' = 'true'
)
UPDATE public.student_development_analyses t
SET deleted_at = timezone('utc'::text, now())
FROM ranked_comparative r
WHERE t.id = r.id
  AND r.rn > 1;

-- 3. Unique partial index for active single-semester analyses
CREATE UNIQUE INDEX IF NOT EXISTS idx_student_dev_analyses_unique_single_active
ON public.student_development_analyses (
    student_id,
    user_id,
    COALESCE(semester_id, '00000000-0000-0000-0000-000000000000'::uuid)
)
WHERE deleted_at IS NULL
  AND COALESCE(analysis_data->>'isComparative', 'false') <> 'true';

-- 4. Unique partial index for active comparative analyses
CREATE UNIQUE INDEX IF NOT EXISTS idx_student_dev_analyses_unique_comparative_active
ON public.student_development_analyses (
    student_id,
    user_id,
    COALESCE(academic_year_id, '00000000-0000-0000-0000-000000000000'::uuid)
)
WHERE deleted_at IS NULL
  AND semester_id IS NULL
  AND analysis_data->>'isComparative' = 'true';
