import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import JSZip from 'jszip';

const {
  mockRpc,
  mockAddRow,
  mockGetRow,
  mockWriteBuffer,
  mockAddWorksheet,
  mockExcelWorkbook,
  mockGetExcelJS,
  mockCellStore,
} =
  vi.hoisted(() => {
    const mockCellStore: Record<string, { numFmt?: string; value?: unknown }> = {};
    const mockAddRow = vi.fn((rowData: Record<string, unknown> | unknown[]) => ({
      eachCell: vi.fn(),
      getCell: vi.fn((key: string) => {
        if (!mockCellStore[key]) mockCellStore[key] = { numFmt: '' };
        return mockCellStore[key];
      }),
      font: {},
      ...(Array.isArray(rowData) ? {} : rowData),
    }));
    const mockGetRow = vi.fn(() => ({ font: {} }));
    const mockAddWorksheet = vi.fn(() => ({
      columns: [],
      getRow: mockGetRow,
      addRow: mockAddRow,
    }));
    const mockWriteBuffer = vi.fn().mockResolvedValue(new ArrayBuffer(8));
    const mockExcelWorkbook = vi.fn(function () {
      return {
        addWorksheet: mockAddWorksheet,
        xlsx: { writeBuffer: mockWriteBuffer },
      };
    });

    const mockGetExcelJS = vi.fn().mockResolvedValue({
      default: { Workbook: mockExcelWorkbook },
      Workbook: mockExcelWorkbook,
    });
    return {
      mockRpc: vi.fn(),
      mockAddRow,
      mockGetRow,
      mockWriteBuffer,
      mockAddWorksheet,
      mockExcelWorkbook,
      mockGetExcelJS,
      mockCellStore,
    };
  });

vi.mock('@/services/supabase', () => ({
  supabase: {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'teacher-1' } }, error: null }),
    },
    rpc: mockRpc,
    from: vi.fn(),
  },
}));

vi.mock('exceljs', () => ({
  default: {
    Workbook: mockExcelWorkbook,
  },
  Workbook: mockExcelWorkbook,
}));

vi.mock('@/utils/dynamicImports', () => ({
  getExcelJS: mockGetExcelJS,
}));

import * as cbtService from '@/services/cbtService';
import {
  extendParticipantDeadline,
  finalizeExpiredParticipants,
  forceSubmitParticipant,
  generateExamToken,
  getExamItemAnalysis,
  gradeEssayAnswer,
  reopenParticipant,
  rotateExamToken,
  sanitizeCbtAudioUrl,
  sanitizeCbtImageUrl,
  syncResultsToAcademicRecords,
} from '@/services/cbtService';
import { tokenizeMathSegments } from '@/components/pages/cbt/components/CbtMathText';
import { buildExamReceiptCode } from '@/components/pages/cbt/components/CbtExamReceiptCard';
import * as cbtExportUtils from '@/components/pages/cbt/cbtExportUtils';
import { exportCbtResultsToExcel } from '@/components/pages/cbt/cbtExportUtils';
import { parseDocxQuestions, toUpsertQuestionInput } from '@/components/pages/cbt/cbtWordImporter';

async function buildMockDocxFile(paragraphs: string[], rawXmlParagraphs?: string[]): Promise<File> {
  const zip = new JSZip();
  const body = rawXmlParagraphs
    ? rawXmlParagraphs.join('')
    : paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join('');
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
    mockAddRow.mockClear();
    mockGetRow.mockClear();
    mockAddWorksheet.mockClear();
    mockWriteBuffer.mockClear();
    mockExcelWorkbook.mockClear();
    mockGetExcelJS.mockClear();
    for (const key of Object.keys(mockCellStore)) delete mockCellStore[key];
  });

  afterEach(() => {
    vi.restoreAllMocks();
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

  describe('sanitizeCbtImageUrl', () => {
    it('allows valid https: and relative /assets-r2/ URLs', () => {
      expect(sanitizeCbtImageUrl('https://cdn.example.com/cbt/diagram.png')).toBe(
        'https://cdn.example.com/cbt/diagram.png'
      );
      expect(sanitizeCbtImageUrl('/assets-r2/cbt/diagram.webp')).toBe(
        '/assets-r2/cbt/diagram.webp'
      );
    });

    it('rejects javascript:, protocol-relative //attacker.tld/..., http:, and data: URLs', () => {
      expect(sanitizeCbtImageUrl('javascript:alert(1)')).toBe('');
      expect(sanitizeCbtImageUrl('  JAVASCRIPT:alert(1)  ')).toBe('');
      expect(sanitizeCbtImageUrl('//attacker.tld/evil.png')).toBe('');
      expect(sanitizeCbtImageUrl('http://insecure.example.com/img.png')).toBe('');
      expect(sanitizeCbtImageUrl('data:image/png;base64,iVBORw0KGgo=')).toBe('');
      expect(sanitizeCbtImageUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    });
  });

  describe('cbtExportUtils', () => {
    it('neutralizes formula injection prefixes including leading spaces and newlines in safeExcelCell', () => {
      const safeExcelCell = (
        cbtExportUtils as { safeExcelCell?: (raw: string) => string }
      ).safeExcelCell;
      expect(typeof safeExcelCell).toBe('function');
      if (!safeExcelCell) return;

      const dangerousInputs = [
        '=SUM(A1:A2)',
        '+1+1',
        '-1+1',
        '@SUM(1,2)',
        '\tcmd',
        '\rcmd',
        '\n=HYPERLINK("http://evil.tld")',
        '  =1+1',
        '   +cmd',
        ' \t-1',
      ];
      for (const input of dangerousInputs) {
        const sanitized = safeExcelCell(input);
        expect(sanitized.startsWith("'")).toBe(true);
      }

      expect(safeExcelCell('Budi Santoso')).toBe('Budi Santoso');
      expect(safeExcelCell('75.5')).toBe('75.5');
    });

    it('uses dynamic ExcelJS loading and formats score without Excel date coercion', async () => {
      const createObjectURLSpy = vi
        .spyOn(URL, 'createObjectURL')
        .mockReturnValue('blob:mock-excel');
      const revokeObjectURLSpy = vi
        .spyOn(URL, 'revokeObjectURL')
        .mockImplementation(() => undefined);
      const mockAnchor = {
        href: '',
        download: '',
        click: vi.fn(),
      } as unknown as HTMLAnchorElement;
      const origCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
        if (tagName.toLowerCase() === 'a') return mockAnchor;
        return origCreateElement(tagName);
      });

      await exportCbtResultsToExcel('SAS Ganjil', 'Matematika', [
        {
          id: 'res-1',
          exam_id: 'exam-1',
          participant_id: 'part-1',
          student_id: 'stu-1',
          class_id: 'cls-1',
          student_name: '=MALICIOUS()',
          student_nis: '1001',
          class_name: '6A',
          correct_count: 10,
          wrong_count: 2,
          unanswered_count: 0,
          total_score_obtained: 10,
          total_max_score: 12,
          final_grade: 83.3,
          is_passed: true,
          synced_to_academic_records: false,
          submitted_at: '2026-12-01T00:00:00Z',
        },
      ]);

      expect(mockGetExcelJS).toHaveBeenCalledTimes(1);
      expect(mockExcelWorkbook).toHaveBeenCalledTimes(1);
      expect(mockAddWorksheet).toHaveBeenCalledWith('Hasil CBT');

      const dataRowCall = mockAddRow.mock.calls.find(
        (call) => !Array.isArray(call[0]) && typeof call[0] === 'object' && call[0] !== null
      );
      expect(dataRowCall).toBeTruthy();
      const addedRow = dataRowCall?.[0] as Record<string, unknown>;
      expect(String(addedRow.name)).toBe("'=MALICIOUS()");
      expect(addedRow.scoreObtained).toBe(10);
      expect(addedRow.maxScore).toBe(12);
      expect(addedRow.scoreRatio).toBe('10/12');
      expect(mockCellStore.scoreRatio?.numFmt).toBe('@');

      expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
      expect(mockAnchor.click).toHaveBeenCalledTimes(1);
      expect(mockAnchor.download).toContain('Hasil_CBT_SAS_Ganjil_Matematika.xlsx');
      expect(revokeObjectURLSpy).toBeDefined();
    });
  });

  describe('cbtWordImporter', () => {
    it('parses PG, PGK, BENAR_SALAH, MENJODOHKAN, and ESSAY blocks accurately', async () => {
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
        'JENIS: BENAR_SALAH',
        'TANYA: Tentukan kebenaran pernyataan berikut:',
        'A. Bumi mengelilingi Matahari | BENAR',
        'B. Air mendidih pada 10 derajat C | SALAH',
        '[SOAL]',
        'JENIS: MENJODOHKAN',
        'TANYA: Jodohkan negara dan ibu kotanya:',
        'A. Indonesia => Jakarta',
        'B. Jepang => Tokyo',
        '[SOAL]',
        'TIPE: ESSAY',
        'BOBOT: 5',
        'TANYA: Jelaskan proses fotosintesis.',
      ]);

      const parsed = await parseDocxQuestions(file);
      expect(parsed).toHaveLength(5);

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
      expect(parsed[2].question_type).toBe('BENAR_SALAH');
      expect(parsed[2].answer_key_json).toEqual({ A: 'BENAR', B: 'SALAH' });
      expect(parsed[2].options[0].is_correct).toBe(true);
      expect(parsed[2].options[1].is_correct).toBe(false);

      expect(parsed[3].valid).toBe(true);
      expect(parsed[3].question_type).toBe('MENJODOHKAN');
      expect(parsed[3].answer_key_json).toEqual({ A: 'Jakarta', B: 'Tokyo' });
      expect(parsed[3].options[0].pair_text).toBe('Jakarta');

      expect(parsed[4].valid).toBe(true);
      expect(parsed[4].question_type).toBe('ESSAY');
      expect(parsed[4].weight).toBe(5);
      expect(parsed[4].answer_key_json).toBeNull();

      const input = toUpsertQuestionInput('bank-123', parsed[0]);
      expect(input.bank_id).toBe('bank-123');
      expect(input.options).toHaveLength(3);
    });

    it('extracts Word math <m:t> text and decodes decimal/hex numeric XML entities &#...;', async () => {
      const file = await buildMockDocxFile([], [
        '<w:p><w:r><w:t>[SOAL]</w:t></w:r></w:p>',
        '<w:p><w:r><w:t>TIPE: PG</w:t></w:r></w:p>',
        '<w:p><w:r><w:t>TANYA: Jika x &#8804; 5 dan &#x221A;16 = </w:t></w:r><m:oMath><m:r><m:t>4</m:t></m:r></m:oMath></w:p>',
        '<w:p><w:r><w:t>A. Benar</w:t></w:r></w:p>',
        '<w:p><w:r><w:t>B. Salah</w:t></w:r></w:p>',
        '<w:p><w:r><w:t>KUNCI: A</w:t></w:r></w:p>',
      ]);

      const parsed = await parseDocxQuestions(file);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].valid).toBe(true);
      expect(parsed[0].question_text).toContain('≤');
      expect(parsed[0].question_text).toContain('√16');
      expect(parsed[0].question_text).toContain('4');
    });

    it('adds warnings and marks question invalid when PG/PGK keys are missing or unmatched', async () => {
      const file = await buildMockDocxFile([
        '[SOAL]',
        'TIPE: PG',
        'TANYA: Soal tanpa kunci',
        'A. Satu',
        'B. Dua',
        '[SOAL]',
        'TIPE: PG',
        'TANYA: Soal kunci tidak cocok',
        'A. Satu',
        'B. Dua',
        'KUNCI: Z',
        '[SOAL]',
        'TIPE: PGK',
        'TANYA: Soal PGK kunci tidak cocok',
        'A. Satu',
        'B. Dua',
        'KUNCI: A, Z',
      ]);

      const parsed = await parseDocxQuestions(file);
      expect(parsed).toHaveLength(3);

      expect(parsed[0].valid).toBe(false);
      expect(parsed[0].error).toBeTruthy();
      expect(parsed[0].warnings.some((w) => /KUNCI/i.test(w))).toBe(true);

      expect(parsed[1].valid).toBe(false);
      expect(parsed[1].warnings.some((w) => /KUNCI PG "Z"/i.test(w))).toBe(true);

      expect(parsed[2].valid).toBe(false);
      expect(parsed[2].warnings.some((w) => /KUNCI PGK "Z"/i.test(w))).toBe(true);
    });

    it('warns when .docx contains more than 60 embedded images', async () => {
      const zip = new JSZip();
      const relLines: string[] = [];
      const bodyParts: string[] = [
        '<w:p><w:r><w:t>[SOAL]</w:t></w:r></w:p>',
        '<w:p><w:r><w:t>TIPE: PG</w:t></w:r></w:p>',
        '<w:p><w:r><w:t>TANYA: Soal dengan banyak gambar</w:t></w:r></w:p>',
      ];

      for (let i = 1; i <= 61; i++) {
        const rid = `rId${i}`;
        const fname = `media/img${i}.png`;
        relLines.push(
          `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${fname}"/>`
        );
        zip.file(`word/${fname}`, new Uint8Array([137, 80, 78, 71]));
        bodyParts.push(`<w:p><w:r><w:drawing><a:blip r:embed="${rid}"/></w:drawing></w:r></w:p>`);
      }

      bodyParts.push('<w:p><w:r><w:t>A. Pilihan A</w:t></w:r></w:p>');
      bodyParts.push('<w:p><w:r><w:t>B. Pilihan B</w:t></w:r></w:p>');
      bodyParts.push('<w:p><w:r><w:t>KUNCI: A</w:t></w:r></w:p>');

      zip.file(
        'word/_rels/document.xml.rels',
        `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relLines.join('')}</Relationships>`
      );
      zip.file(
        'word/document.xml',
        `<?xml version="1.0" encoding="UTF-8"?><w:document><w:body>${bodyParts.join('')}</w:body></w:document>`
      );

      const buffer = await zip.generateAsync({ type: 'arraybuffer' });
      const file = new File([buffer], 'banyak-gambar.docx', {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      Object.defineProperty(file, 'arrayBuffer', {
        value: () => Promise.resolve(buffer),
      });

      const parsed = await parseDocxQuestions(file);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].valid).toBe(true);
      expect(parsed[0].warnings.some((w) => /60/.test(w))).toBe(true);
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

  describe('Teacher RPC wrappers', () => {
    it('assertTeacherRpcSuccess throws on { success: false } across teacher RPC wrappers', async () => {
      const exportedAssert = (
        cbtService as { assertTeacherRpcSuccess?: (data: unknown, fallback: string) => unknown }
      ).assertTeacherRpcSuccess;
      if (typeof exportedAssert === 'function') {
        expect(() =>
          exportedAssert({ success: false, error: 'Gagal RPC' }, 'Fallback')
        ).toThrow('Gagal RPC');
        expect(() => exportedAssert(null, 'Fallback')).toThrow('Fallback');
      }

      mockRpc.mockResolvedValueOnce({
        data: { success: false, message: 'Akses ditolak untuk menilai jawaban ini.' },
        error: null,
      });
      await expect(gradeEssayAnswer('ans-2', 5)).rejects.toThrow('Akses ditolak');

      mockRpc.mockResolvedValueOnce({
        data: { success: false, error: 'Peserta tidak ditemukan.' },
        error: null,
      });
      await expect(forceSubmitParticipant('part-1')).rejects.toThrow('Peserta tidak ditemukan');

      mockRpc.mockResolvedValueOnce({
        data: { success: false, message: 'Tidak ada peserta expired.' },
        error: null,
      });
      await expect(finalizeExpiredParticipants('exam-1')).rejects.toThrow(
        'Tidak ada peserta expired'
      );

      mockRpc.mockResolvedValueOnce({
        data: { success: false, message: 'Perpanjangan ditolak.' },
        error: null,
      });
      await expect(extendParticipantDeadline('part-1', 15)).rejects.toThrow('Perpanjangan ditolak');

      mockRpc.mockResolvedValueOnce({
        data: { success: false, message: 'Analisis gagal.' },
        error: null,
      });
      await expect(getExamItemAnalysis('exam-1')).rejects.toThrow('Analisis gagal');
    });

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

    it('syncResultsToAcademicRecords passes p_semester_id and throws when RPC returns success: false', async () => {
      mockRpc.mockResolvedValueOnce({
        data: { success: true, synced_count: 24 },
        error: null,
      });

      const res = await syncResultsToAcademicRecords('exam-1', 'SAS Ganjil', 'sem-2026-1');
      expect(mockRpc).toHaveBeenCalledWith('cbt_teacher_sync_results_to_academic_records', {
        p_exam_id: 'exam-1',
        p_assessment_name: 'SAS Ganjil',
        p_semester_id: 'sem-2026-1',
      });
      expect(res.synced_count).toBe(24);

      mockRpc.mockResolvedValueOnce({
        data: { success: true, synced_count: 10 },
        error: null,
      });
      await syncResultsToAcademicRecords('exam-2', '   ', '   ');
      expect(mockRpc).toHaveBeenLastCalledWith('cbt_teacher_sync_results_to_academic_records', {
        p_exam_id: 'exam-2',
        p_assessment_name: null,
        p_semester_id: null,
      });

      mockRpc.mockResolvedValueOnce({
        data: { success: false, message: 'Semester terkunci.' },
        error: null,
      });
      await expect(syncResultsToAcademicRecords('exam-1', undefined, 'sem-locked')).rejects.toThrow(
        'Semester terkunci.'
      );
    });
    it('rotateExamToken calls cbt_teacher_rotate_exam_token RPC and throws on { success: false }', async () => {
      mockRpc.mockResolvedValueOnce({
        data: { success: true, exam_id: 'exam-1', exam_token: 'NEW89K' },
        error: null,
      });

      const res = await rotateExamToken('exam-1');
      expect(mockRpc).toHaveBeenCalledWith('cbt_teacher_rotate_exam_token', {
        p_exam_id: 'exam-1',
        p_new_token: null,
      });
      expect(res).toEqual({ exam_id: 'exam-1', exam_token: 'NEW89K' });

      mockRpc.mockResolvedValueOnce({
        data: { success: true, exam_id: 'exam-1', exam_token: 'AB12CD' },
        error: null,
      });
      const customRes = await rotateExamToken('exam-1', ' ab12cd ');
      expect(mockRpc).toHaveBeenLastCalledWith('cbt_teacher_rotate_exam_token', {
        p_exam_id: 'exam-1',
        p_new_token: 'AB12CD',
      });
      expect(customRes.exam_token).toBe('AB12CD');

      mockRpc.mockResolvedValueOnce({
        data: { success: false, message: 'Ujian tidak ditemukan atau akses ditolak.' },
        error: null,
      });
      await expect(rotateExamToken('exam-missing')).rejects.toThrow(
        'Ujian tidak ditemukan atau akses ditolak.'
      );
    });

    it('reopenParticipant calls cbt_teacher_reopen_participant RPC and throws on { success: false }', async () => {
      mockRpc.mockResolvedValueOnce({
        data: {
          success: true,
          status: 'IN_PROGRESS',
          server_deadline: '2026-12-18T12:30:00Z',
        },
        error: null,
      });

      const res = await reopenParticipant('part-1', 30);
      expect(mockRpc).toHaveBeenCalledWith('cbt_teacher_reopen_participant', {
        p_participant_id: 'part-1',
        p_extra_minutes: 30,
      });
      expect(res.success).toBe(true);
      expect(res.status).toBe('IN_PROGRESS');
      expect(res.server_deadline).toBe('2026-12-18T12:30:00Z');

      mockRpc.mockResolvedValueOnce({
        data: { success: true, status: 'IN_PROGRESS' },
        error: null,
      });
      await reopenParticipant('part-2');
      expect(mockRpc).toHaveBeenLastCalledWith('cbt_teacher_reopen_participant', {
        p_participant_id: 'part-2',
      });

      mockRpc.mockResolvedValueOnce({
        data: { success: false, message: 'Peserta belum mengumpulkan ujian.' },
        error: null,
      });
      await expect(reopenParticipant('part-active', 15)).rejects.toThrow(
        'Peserta belum mengumpulkan ujian.'
      );
    });
  });

  describe('sanitizeCbtAudioUrl', () => {
    it('allows valid https: and /assets-r2/ audio URLs', () => {
      expect(sanitizeCbtAudioUrl('https://cdn.example.com/cbt/audio/soal1.mp3')).toBe(
        'https://cdn.example.com/cbt/audio/soal1.mp3'
      );
      expect(sanitizeCbtAudioUrl('/assets-r2/cbt/audio/listening.ogg')).toBe(
        '/assets-r2/cbt/audio/listening.ogg'
      );
    });

    it('rejects javascript:, data:, protocol-relative //attacker.tld/..., and non-https URLs', () => {
      expect(sanitizeCbtAudioUrl('javascript:alert(1)')).toBeNull();
      expect(sanitizeCbtAudioUrl('  JAVASCRIPT:alert(1)  ')).toBeNull();
      expect(sanitizeCbtAudioUrl('data:audio/mpeg;base64,SUQz')).toBeNull();
      expect(sanitizeCbtAudioUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(sanitizeCbtAudioUrl('//attacker.tld/evil.mp3')).toBeNull();
      expect(sanitizeCbtAudioUrl('http://insecure.example.com/audio.mp3')).toBeNull();
      expect(sanitizeCbtAudioUrl('')).toBeNull();
      expect(sanitizeCbtAudioUrl(null)).toBeNull();
      expect(sanitizeCbtAudioUrl(undefined)).toBeNull();
    });
  });

  describe('tokenizeMathSegments', () => {
    it('tokenizes inline $...$ and display $$...$$ segments', () => {
      expect(tokenizeMathSegments('$x^2 + y^2 = r^2$')).toEqual([
        { type: 'inline', content: 'x^2 + y^2 = r^2' },
      ]);
      expect(tokenizeMathSegments('$$\\frac{a+b}{c}$$')).toEqual([
        { type: 'display', content: '\\frac{a+b}{c}' },
      ]);
    });

    it('preserves literal currency strings like $5, Rp 50.000, and Harga $5 dan $10 as plain text', () => {
      expect(tokenizeMathSegments('Harga buku $5 saja')).toEqual([
        { type: 'text', content: 'Harga buku $5 saja' },
      ]);
      expect(tokenizeMathSegments('Biaya pendaftaran Rp 50.000 per peserta')).toEqual([
        { type: 'text', content: 'Biaya pendaftaran Rp 50.000 per peserta' },
      ]);
      expect(tokenizeMathSegments('Harga $5 dan $10 untuk dua paket')).toEqual([
        { type: 'text', content: 'Harga $5 dan $10 untuk dua paket' },
      ]);
    });

    it('handles mixed plain text, inline math, display math, and escaped dollar signs', () => {
      expect(
        tokenizeMathSegments('Hitung $x^2 + 1$ lalu $$\\sqrt{16} = 4$$ dengan biaya \\$5.')
      ).toEqual([
        { type: 'text', content: 'Hitung ' },
        { type: 'inline', content: 'x^2 + 1' },
        { type: 'text', content: ' lalu ' },
        { type: 'display', content: '\\sqrt{16} = 4' },
        { type: 'text', content: ' dengan biaya $5.' },
      ]);
    });
  });

  describe('buildExamReceiptCode', () => {
    it('generates deterministic CBT-XXXX-XXXX codes and distinguishes different inputs', () => {
      const code1 = buildExamReceiptCode('part-abc-123', '2026-12-18T10:15:00.000Z');
      const code1Repeat = buildExamReceiptCode('part-abc-123', '2026-12-18T10:15:00.000Z');
      const codeDifferentParticipant = buildExamReceiptCode('part-xyz-999', '2026-12-18T10:15:00.000Z');
      const codeDifferentTime = buildExamReceiptCode('part-abc-123', '2026-12-18T10:20:00.000Z');

      expect(code1).toMatch(/^CBT-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
      expect(code1Repeat).toBe(code1);
      expect(codeDifferentParticipant).not.toBe(code1);
      expect(codeDifferentTime).not.toBe(code1);
    });
  });
});
