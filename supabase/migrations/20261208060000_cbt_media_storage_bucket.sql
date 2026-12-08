-- =============================================================================
-- Migration: 20261208060000_cbt_media_storage_bucket.sql
-- Date     : 2026-12-08
-- Project  : Guru-Cerdas (CBT Question & Option Image Upload Storage Bucket)
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'cbt_media',
    'cbt_media',
    true,
    5242880, -- 5 MB max per uploaded image
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public read so 100+ anonymous CBT exam participants can load question/option images via CDN
DROP POLICY IF EXISTS "cbt_media_public_read" ON storage.objects;
CREATE POLICY "cbt_media_public_read"
ON storage.objects FOR SELECT
USING (bucket_id = 'cbt_media');

-- Authenticated teachers can upload only into their own uid folder
DROP POLICY IF EXISTS "cbt_media_auth_insert" ON storage.objects;
CREATE POLICY "cbt_media_auth_insert"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'cbt_media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

DROP POLICY IF EXISTS "cbt_media_auth_update" ON storage.objects;
CREATE POLICY "cbt_media_auth_update"
ON storage.objects FOR UPDATE TO authenticated
USING (
    bucket_id = 'cbt_media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
)
WITH CHECK (
    bucket_id = 'cbt_media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

DROP POLICY IF EXISTS "cbt_media_auth_delete" ON storage.objects;
CREATE POLICY "cbt_media_auth_delete"
ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'cbt_media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);
