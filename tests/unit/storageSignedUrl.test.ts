import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockCreateSignedUrl, mockFrom } = vi.hoisted(() => {
  const mockCreateSignedUrl = vi.fn();
  const mockFrom = vi.fn(() => ({
    createSignedUrl: mockCreateSignedUrl,
  }));
  return { mockCreateSignedUrl, mockFrom };
});

vi.mock('../../src/services/supabase', () => ({
  supabase: {
    storage: {
      from: mockFrom,
    },
  },
}));

import {
  clearSignedUrlCache,
  parseSupabaseStorageUrl,
  resolveStorageFileUrl,
} from '../../src/utils/storageSignedUrl';

describe('storageSignedUrl', () => {
  beforeEach(() => {
    clearSignedUrlCache();
    mockCreateSignedUrl.mockReset();
    mockFrom.mockClear();
  });

  it('parses public and authenticated Supabase storage URLs and rejects path traversal', () => {
    expect(
      parseSupabaseStorageUrl(
        'https://demo.supabase.co/storage/v1/object/public/student_assets/achievement_certificates/cert-1.pdf'
      )
    ).toEqual({
      bucket: 'student_assets',
      path: 'achievement_certificates/cert-1.pdf',
    });

    expect(
      parseSupabaseStorageUrl(
        'https://demo.supabase.co/storage/v1/object/public/student_assets/../secret.pdf'
      )
    ).toBeNull();

    expect(parseSupabaseStorageUrl('/assets-r2/violations/pic.jpg')).toBeNull();
  });

  it('mints and caches signed URLs for private student_assets objects', async () => {
    mockCreateSignedUrl.mockResolvedValue({
      data: {
        signedUrl: 'https://demo.supabase.co/storage/v1/object/sign/student_assets/doc.pdf?token=abc',
      },
      error: null,
    });

    const raw = 'https://demo.supabase.co/storage/v1/object/public/student_assets/doc.pdf';
    const first = await resolveStorageFileUrl(raw, 3600);
    const second = await resolveStorageFileUrl(raw, 3600);

    expect(first).toContain('token=abc');
    expect(second).toBe(first);
    expect(mockFrom).toHaveBeenCalledWith('student_assets');
    expect(mockCreateSignedUrl).toHaveBeenCalledTimes(1);
  });

  it('passes through public bucket URLs, R2 URLs, and already-signed URLs without calling Storage API', async () => {
    const publicUrl = 'https://demo.supabase.co/storage/v1/object/public/cbt_media/u1/q.png';
    const r2Url = '/assets-r2/violations/photo.webp';
    const signed = 'https://demo.supabase.co/storage/v1/object/sign/student_assets/a.pdf?token=xyz';

    expect(await resolveStorageFileUrl(publicUrl)).toBe(publicUrl);
    expect(await resolveStorageFileUrl(r2Url)).toBe(r2Url);
    expect(await resolveStorageFileUrl(signed)).toBe(signed);
    expect(mockCreateSignedUrl).not.toHaveBeenCalled();
  });
});
