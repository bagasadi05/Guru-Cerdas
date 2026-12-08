-- =============================================================================
-- Migration: 20261208173000_harden_cbt_media_storage_rls.sql
-- Date     : 2026-12-08
-- Project  : Guru-Cerdas (Harden `cbt_media` Storage Bucket RLS & Egress Cap)
-- Fixes    :
--   1. [HIGH/SEC] Drop `cbt_media_public_read` SELECT policy on storage.objects
--      which allowed anonymous `storage.from('cbt_media').list()` enumeration of
--      unpublished exam images & teacher UIDs. Direct public CDN URLs continue
--      to work because the bucket itself has `public = true`.
--   2. Scope SELECT/INSERT/UPDATE/DELETE to authenticated users' own UID folder
--      under `question/` or `option/` with path-traversal protection.
--   3. Tighten bucket `file_size_limit` to 2 MB (WebP compressed) to protect
--      Supabase Free Tier 5 GB/mo egress for 100+ concurrent students.
-- =============================================================================

UPDATE storage.buckets
SET public = TRUE,
    file_size_limit = 2097152,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
WHERE id = 'cbt_media';

DROP POLICY IF EXISTS "cbt_media_public_read" ON storage.objects;

DROP POLICY IF EXISTS "cbt_media_auth_select_own" ON storage.objects;
CREATE POLICY "cbt_media_auth_select_own" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'cbt_media'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS "cbt_media_auth_insert" ON storage.objects;
CREATE POLICY "cbt_media_auth_insert" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'cbt_media'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
        AND (storage.foldername(name))[2] IN ('question', 'option')
        AND name !~ '(^|/)\.\.(/|$)'
    );

DROP POLICY IF EXISTS "cbt_media_auth_update" ON storage.objects;
CREATE POLICY "cbt_media_auth_update" ON storage.objects
    FOR UPDATE TO authenticated
    USING (
        bucket_id = 'cbt_media'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    )
    WITH CHECK (
        bucket_id = 'cbt_media'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
        AND (storage.foldername(name))[2] IN ('question', 'option')
        AND name !~ '(^|/)\.\.(/|$)'
    );

DROP POLICY IF EXISTS "cbt_media_auth_delete" ON storage.objects;
CREATE POLICY "cbt_media_auth_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'cbt_media'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );
