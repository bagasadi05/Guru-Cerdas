import { supabase } from '../services/supabase';

export const PRIVATE_STORAGE_BUCKETS = new Set<string>(['student_assets']);

interface CacheEntry {
  signedUrl: string;
  expiresAtMs: number;
}

const signedUrlCache = new Map<string, CacheEntry>();

export interface ParsedStorageRef {
  bucket: string;
  path: string;
}

/**
 * Extracts bucket + object path from a Supabase Storage public/authenticated URL
 * (e.g. `https://<ref>.supabase.co/storage/v1/object/public/student_assets/folder/file.pdf`).
 */
export function parseSupabaseStorageUrl(rawUrl?: string | null): ParsedStorageRef | null {
  const value = (rawUrl ?? '').trim();
  if (!value) return null;

  const match = value.match(/\/storage\/v1\/object\/(?:public|authenticated|sign)\/([^/]+)\/(.+)$/i);
  if (!match) return null;

  const bucket = match[1];
  const rawPath = match[2].split('?')[0].split('#')[0];
  if (!bucket || !rawPath) return null;

  try {
    const decoded = decodeURIComponent(rawPath);
    if (!decoded || decoded.includes('..')) return null;
    return { bucket, path: decoded };
  } catch {
    return null;
  }
}

/**
 * Resolves a stored file URL into a browser-loadable URL.
 * - For objects inside private Supabase buckets (e.g. `student_assets`), mints and caches
 *   a short-lived signed URL via `supabase.storage.from(bucket).createSignedUrl(...)`.
 * - For public buckets, R2 `/assets-r2/...` paths, or already-signed URLs, returns the input unchanged.
 */
export async function resolveStorageFileUrl(
  rawUrl?: string | null,
  ttlSeconds = 3600
): Promise<string> {
  const value = (rawUrl ?? '').trim();
  if (!value) return '';

  // Already signed URL
  if (/\/storage\/v1\/object\/sign\//i.test(value) && value.includes('token=')) {
    return value;
  }

  const ref = parseSupabaseStorageUrl(value);
  if (!ref || !PRIVATE_STORAGE_BUCKETS.has(ref.bucket)) {
    return value;
  }

  const cacheKey = `${ref.bucket}:${ref.path}`;
  const now = Date.now();
  const cached = signedUrlCache.get(cacheKey);
  // Reuse cached signed URL if at least 60 seconds remain
  if (cached && cached.expiresAtMs - now > 60_000) {
    return cached.signedUrl;
  }

  const { data, error } = await supabase.storage
    .from(ref.bucket)
    .createSignedUrl(ref.path, ttlSeconds);

  if (error || !data?.signedUrl) {
    return value;
  }

  signedUrlCache.set(cacheKey, {
    signedUrl: data.signedUrl,
    expiresAtMs: now + ttlSeconds * 1000,
  });

  return data.signedUrl;
}

export function clearSignedUrlCache(): void {
  signedUrlCache.clear();
}
