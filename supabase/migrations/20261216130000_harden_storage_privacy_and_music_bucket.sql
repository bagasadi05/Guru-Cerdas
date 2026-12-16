-- =============================================================================
-- Migration: 20261216130000_harden_storage_privacy_and_music_bucket.sql
-- Date     : 2026-12-16
-- Scope    :
--   1. Convert `student_assets` bucket to private (`public = false`) so student
--      certificates and sensitive journal assets require authenticated signed URLs.
--   2. Cap `music` bucket at 10 MB with strict audio MIME allowlist and require
--      approved staff/admin for write/delete operations (no open public uploads).
--   3. Harden `communication_attachments` write/delete policies with
--      `public.is_approved_staff((SELECT auth.uid()))` and anti-path-traversal checks.
-- Nature   : IDEMPOTENT (safe to re-run).
-- =============================================================================

-- 1. Make student_assets private
UPDATE storage.buckets
SET public = false
WHERE id = 'student_assets';

-- 2. Cap music bucket (10 MB, audio-only MIME allowlist) and harden write RLS
UPDATE storage.buckets
SET
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY[
    'audio/mpeg',
    'audio/mp3',
    'audio/ogg',
    'audio/wav',
    'audio/webm',
    'audio/mp4'
  ]
WHERE id = 'music';

DROP POLICY IF EXISTS "music_insert_approved_staff" ON storage.objects;
DROP POLICY IF EXISTS "music_update_approved_staff" ON storage.objects;
DROP POLICY IF EXISTS "music_delete_approved_staff" ON storage.objects;

CREATE POLICY "music_insert_approved_staff"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'music'
    AND name NOT LIKE '%..%'
    AND public.is_approved_staff((SELECT auth.uid()))
  );

CREATE POLICY "music_update_approved_staff"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'music'
    AND (owner = (SELECT auth.uid()) OR public.is_admin_user((SELECT auth.uid())))
  )
  WITH CHECK (
    bucket_id = 'music'
    AND name NOT LIKE '%..%'
    AND (owner = (SELECT auth.uid()) OR public.is_admin_user((SELECT auth.uid())))
  );

CREATE POLICY "music_delete_approved_staff"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'music'
    AND (owner = (SELECT auth.uid()) OR public.is_admin_user((SELECT auth.uid())))
  );

-- 3. Harden communication_attachments write/delete policies
DROP POLICY IF EXISTS "Allow authenticated uploads to communication_attachments" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated deletes from communication_attachments" ON storage.objects;
DROP POLICY IF EXISTS "communication_attachments_insert_approved_staff" ON storage.objects;
DROP POLICY IF EXISTS "communication_attachments_update_approved_staff" ON storage.objects;
DROP POLICY IF EXISTS "communication_attachments_delete_approved_staff" ON storage.objects;

CREATE POLICY "communication_attachments_insert_approved_staff"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'communication_attachments'
    AND name NOT LIKE '%..%'
    AND public.is_approved_staff((SELECT auth.uid()))
  );

CREATE POLICY "communication_attachments_update_approved_staff"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'communication_attachments'
    AND public.is_approved_staff((SELECT auth.uid()))
    AND (owner = (SELECT auth.uid()) OR public.is_admin_user((SELECT auth.uid())))
  )
  WITH CHECK (
    bucket_id = 'communication_attachments'
    AND name NOT LIKE '%..%'
    AND public.is_approved_staff((SELECT auth.uid()))
    AND (owner = (SELECT auth.uid()) OR public.is_admin_user((SELECT auth.uid())))
  );

CREATE POLICY "communication_attachments_delete_approved_staff"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'communication_attachments'
    AND public.is_approved_staff((SELECT auth.uid()))
    AND (owner = (SELECT auth.uid()) OR public.is_admin_user((SELECT auth.uid())))
  );
