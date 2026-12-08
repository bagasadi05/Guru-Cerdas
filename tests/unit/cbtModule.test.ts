import { describe, it, expect, vi, beforeEach } from 'vitest';
import JSZip from 'jszip';

const { mockRpc } = vi.hoisted(() => ({
  mockRpc: vi.fn(),
}));

vi.mock('@/services/supabase', () => ({
  supabase: {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'teacher-1' } }, error: null }),
    },
    rpc: mockRpc,
    from: vi.fn(),
  },
}));

import { generateExamToken, gradeEssayAnswer } from '@/services/cbtService';
import { parseDocxQuestions, toUpsertQuestionInput } from '@/components/pages/cbt/cbtWordImporter';

async function buildMockDocxFile(paragraphs: string[]): Promise<File> {
  const zip = new JSZip();
  const body = paragraphs
    .map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`)
    .join('');
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?><w:document><w:body>${body}</w:body></w:document>`
  );
  const buffer = await zip.generateAsync({ type: 'arraybuffer' });
  const file = new File([buffer], 'soal-cbt.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  Object.defineProperty(file, 'arrayBuffer', {
    value: () => Promise.resolve(buffer),
  });
  return file;
}

describe('CBT Module', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  describe('generateExamToken', () => {
    it('generates uppercase alphanumeric tokens without ambiguous 0/O/1/I characters', () => {
      for (let i = 0; i < 20; i++) {
        const token = generateExamToken(6);
        expect(token).toHaveLength(6);
        expect(token).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
      }
    });
  });

  describe('cbtWordImporter', () => {
    it('parses PG, PGK, and ESSAY blocks from .docx XML and decodes XML entities', async () => {
      const file = await buildMockDocxFile([
        '[SOAL]',
        'TIPE: PG',
        'BOBOT: 2',
        'TANYA: Berapa hasil 2 &amp; 3 jika dijumlahkan?',
        'A. 4',
        'B. 5',
        'C. 6',
        'KUNCI: B',
        'PEMBAHASAN: 2 + 3 = 5',
        '[SOAL]',
        'TIPE: PGK',
        'TANYA: Pilih bilangan genap:',
        'A) 2',
        'B) 3',
        'C) 4',
        'KUNCI: A, C',
        '[SOAL]',
        'TIPE: ESSAY',
        'BOBOT: 5',
        'TANYA: Jelaskan proses fotosintesis.',
      ]);

      const parsed = await parseDocxQuestions(file);
      expect(parsed).toHaveLength(3);

      expect(parsed[0].valid).toBe(true);
      expect(parsed[0].question_type).toBe('PG');
      expect(parsed[0].weight).toBe(2);
      expect(parsed[0].question_text).toBe('Berapa hasil 2 & 3 jika dijumlahkan?');
      expect(parsed[0].answer_key_json).toBe('B');
      expect(parsed[0].options.find((o) => o.option_label === 'B')?.is_correct).toBe(true);

      expect(parsed[1].valid).toBe(true);
      expect(parsed[1].question_type).toBe('PGK');
      expect(parsed[1].answer_key_json).toEqual(['A', 'C']);

      expect(parsed[2].valid).toBe(true);
      expect(parsed[2].question_type).toBe('ESSAY');
      expect(parsed[2].weight).toBe(5);
      expect(parsed[2].answer_key_json).toBeNull();

      const input = toUpsertQuestionInput('bank-123', parsed[0]);
      expect(input.bank_id).toBe('bank-123');
      expect(input.options).toHaveLength(3);
    });

    it('marks PG question without valid key as invalid', async () => {
      const file = await buildMockDocxFile([
        '[SOAL]',
        'TIPE: PG',
        'TANYA: Soal tanpa kunci',
        'A. Satu',
        'B. Dua',
      ]);

      const parsed = await parseDocxQuestions(file);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].valid).toBe(false);
      expect(parsed[0].error).toBeTruthy();
    });

    it('extracts embedded question and option images from .docx media relationships', async () => {
      const zip = new JSZip();
      zip.file(
        'word/_rels/document.xml.rels',
        `<?xml version="1.0" encoding="UTF-8"?>
        <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
          <Relationship Id="rId10" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/q1.png"/>
          <Relationship Id="rId11" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/optA.jpg"/>
        </Relationships>`
      );
      zip.file('word/media/q1.png', new Uint8Array([137, 80, 78, 71]));
      zip.file('word/media/optA.jpg', new Uint8Array([255, 216, 255, 224]));
      zip.file(
        'word/document.xml',
        `<?xml version="1.0" encoding="UTF-8"?><w:document><w:body>
          <w:p><w:r><w:t>[SOAL]</w:t></w:r></w:p>
          <w:p><w:r><w:t>JENIS: PG</w:t></w:r></w:p>
          <w:p><w:r><w:t>TANYA: Perhatikan bangun berikut:</w:t></w:r></w:p>
          <w:p><w:r><w:drawing><a:blip r:embed="rId10"/></w:drawing></w:r></w:p>
          <w:p><w:r><w:t>A. Segitiga</w:t><w:drawing><a:blip r:embed="rId11"/></w:drawing></w:r></w:p>
          <w:p><w:r><w:t>B. Persegi</w:t></w:r></w:p>
          <w:p><w:r><w:t>KUNCI: A</w:t></w:r></w:p>
        </w:body></w:document>`
      );
      const buffer = await zip.generateAsync({ type: 'arraybuffer' });
      const file = new File([buffer], 'soal-gambar.docx', {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      Object.defineProperty(file, 'arrayBuffer', {
        value: () => Promise.resolve(buffer),
      });

      const parsed = await parseDocxQuestions(file);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].valid).toBe(true);
      expect(parsed[0].question_image_blob).toBeInstanceOf(Blob);
      expect(parsed[0].question_image_blob?.type).toBe('image/png');
      expect(parsed[0].options[0].option_image_blob).toBeInstanceOf(Blob);
      expect(parsed[0].options[0].option_image_blob?.type).toBe('image/jpeg');
      expect(parsed[0].options[1].option_image_blob).toBeUndefined();
    });
  });

  describe('gradeEssayAnswer', () => {
    it('calls cbt_teacher_grade_essay RPC and returns recalculated final_grade', async () => {
      mockRpc.mockResolvedValueOnce({
        data: { success: true, score_obtained: 4, final_grade: 85, is_passed: true },
        error: null,
      });

      const res = await gradeEssayAnswer('ans-1', 4);
      expect(mockRpc).toHaveBeenCalledWith('cbt_teacher_grade_essay', {
        p_answer_id: 'ans-1',
        p_score: 4,
      });
      expect(res.final_grade).toBe(85);
      expect(res.is_passed).toBe(true);
    });

    it('throws when RPC returns success: false', async () => {
      mockRpc.mockResolvedValueOnce({
        data: { success: false, message: 'Akses ditolak untuk menilai jawaban ini.' },
        error: null,
      });

      await expect(gradeEssayAnswer('ans-2', 5)).rejects.toThrow('Akses ditolak');
    });
  });
});
