-- Migration: Revoke PUBLIC and anon EXECUTE on can_collaborate_grade_promotion
-- Date: 2026-12-06
-- Description:
--   Hardens SECURITY DEFINER helper function public.can_collaborate_grade_promotion(uuid)
--   by revoking EXECUTE from PUBLIC and anon, and granting EXECUTE strictly to
--   authenticated and service_role.

DO $$
BEGIN
    IF to_regprocedure('public.can_collaborate_grade_promotion(uuid)') IS NOT NULL THEN
        REVOKE EXECUTE ON FUNCTION public.can_collaborate_grade_promotion(uuid) FROM PUBLIC, anon;
        GRANT EXECUTE ON FUNCTION public.can_collaborate_grade_promotion(uuid) TO authenticated, service_role;
    END IF;
END $$;
