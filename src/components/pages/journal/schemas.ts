import { z } from 'zod';

/**
 * Allow only explicit http:// or https:// URLs (rejects javascript:, data:, vbscript:, etc.).
 */
export const isSafeHttpUrl = (url?: string | null): boolean => {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export const journalSchema = z.object({
  class_id: z.string().uuid('Pilih kelas yang valid'),
  subject: z.string().trim().min(1, 'Mata pelajaran wajib diisi'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal wajib diisi dengan format YYYY-MM-DD'),
  meeting_number: z
    .number()
    .int('Pertemuan ke harus berupa bilangan bulat')
    .positive('Pertemuan ke harus lebih dari 0')
    .optional()
    .nullable(),
  topic: z.string().trim().min(1, 'Topik wajib diisi').max(200, 'Topik maksimal 200 karakter'),
  objectives: z.string().optional().nullable(),
  activities: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  attachment_url: z
    .string()
    .url('Format URL tidak valid')
    .refine((val) => isSafeHttpUrl(val), 'URL lampiran harus menggunakan protokol http:// atau https://')
    .optional()
    .nullable()
    .or(z.literal('')),
});

export type JournalFormValues = z.infer<typeof journalSchema>;
