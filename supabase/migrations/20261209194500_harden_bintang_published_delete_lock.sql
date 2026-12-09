-- =============================================================================
-- Migration: 20261209194500_harden_bintang_published_delete_lock
-- Tanggal  : 2026-12-09
-- Tujuan   : Mencegah penghapusan baris rapor BINTANG yang sudah dipublikasikan
--            baik melalui RLS policy maupun trigger BEFORE DELETE.
-- Sifat    : IDEMPOTENT.
-- =============================================================================

-- 1. Perketat RLS DELETE: hanya boleh hapus jika is_published = false
DROP POLICY IF EXISTS "Evaluations: evaluator, admin, or homeroom can delete" ON public.bintang_monthly_evaluations;
CREATE POLICY "Evaluations: evaluator, admin, or homeroom can delete"
    ON public.bintang_monthly_evaluations
    FOR DELETE
    TO authenticated
    USING (
        is_published = false
        AND (
            auth.uid() = evaluator_id
            OR public.is_leadership(auth.uid())
            OR EXISTS (
                SELECT 1
                FROM public.teacher_class_assignments tca
                JOIN public.students s ON s.class_id = tca.class_id
                WHERE s.id = bintang_monthly_evaluations.student_id
                  AND tca.teacher_user_id = auth.uid()
                  AND tca.assignment_role = 'homeroom'
                  AND tca.deleted_at IS NULL
            )
        )
    );

-- 2. Trigger BEFORE DELETE sebagai lapisan pertahanan kedua
CREATE OR REPLACE FUNCTION public.prevent_published_bintang_eval_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF OLD.is_published THEN
        RAISE EXCEPTION 'Rapor BINTANG yang sudah dipublikasikan tidak dapat dihapus. Batalkan publikasi terlebih dahulu.'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_lock_published_bintang_eval_delete ON public.bintang_monthly_evaluations;
CREATE TRIGGER trg_lock_published_bintang_eval_delete
    BEFORE DELETE ON public.bintang_monthly_evaluations
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_published_bintang_eval_delete();
