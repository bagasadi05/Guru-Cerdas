/**
 * Client-side Word (.docx) Question Importer using `jszip` (already installed in Guru-Cerdas)
 * Place at: src/components/pages/cbt/cbtWordImporter.ts
 *
 * Format supported in .docx:
 * [SOAL]
 * JENIS: PG | PGK | BENAR_SALAH | ESSAY
 * BOBOT: 1
 * TANYA: Teks pertanyaan...
 * A. Opsi A
 * B. Opsi B
 * C. Opsi C
 * D. Opsi D
 * KUNCI: A (atau A,C untuk PGK)
 * PEMBAHASAN: Penjelasan singkat (opsional)
 */

import JSZip from 'jszip';
import type { CbtQuestionType } from '@/types/cbt';
import type { UpsertQuestionInput } from '@/services/cbtService';

export interface ParsedWordQuestion {
  question_type: CbtQuestionType;
  weight: number;
  question_text: string;
  options: Array<{ option_label: string; option_text: string; pair_text?: string; is_correct: boolean }>;
  answer_key_json: unknown;
  discussion: string;
  valid: boolean;
  error?: string;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractParagraphsFromDocumentXml(xml: string): string[] {
  const paragraphs: string[] = [];
  const pMatches = xml.match(/<w:p[\s\S]*?<\/w:p>/g) ?? [];
  for (const pXml of pMatches) {
    const texts = pXml.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) ?? [];
    const line = texts
      .map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, '')))
      .join('')
      .trim();
    if (line) paragraphs.push(line);
  }
  return paragraphs;
}

export async function parseDocxQuestions(file: File): Promise<ParsedWordQuestion[]> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('File Word tidak valid (word/document.xml tidak ditemukan).');
  }

  const xml = await docFile.async('string');
  const lines = extractParagraphsFromDocumentXml(xml);

  const blocks: string[][] = [];
  let current: string[] = [];
  let inBlock = false;
  for (const line of lines) {
    if (/^\[SOAL\]/i.test(line)) {
      if (inBlock && current.length > 0) blocks.push(current);
      current = [];
      inBlock = true;
    } else if (inBlock) {
      current.push(line);
    }
  }
  if (inBlock && current.length > 0) blocks.push(current);

  return blocks.map((block) => parseSingleBlock(block));
}

function parseSingleBlock(lines: string[]): ParsedWordQuestion {
  let qType: CbtQuestionType = 'PG';
  let weight = 1;
  let questionText = '';
  let keyRaw = '';
  let discussion = '';
  const options: Array<{ option_label: string; option_text: string; pair_text?: string; is_correct: boolean }> = [];

  for (const line of lines) {
    if (/^(?:JENIS|TIPE)\s*:/i.test(line)) {
      const val = line.replace(/^(?:JENIS|TIPE)\s*:/i, '').trim().toUpperCase();
      if (['PG', 'PGK', 'MENJODOHKAN', 'BENAR_SALAH', 'ESSAY'].includes(val)) {
        qType = val as CbtQuestionType;
      }
    } else if (/^BOBOT\s*:/i.test(line)) {
      const parsed = Number(line.replace(/^BOBOT\s*:/i, '').trim());
      if (!Number.isNaN(parsed) && parsed > 0) weight = parsed;
    } else if (/^TANYA\s*:/i.test(line)) {
      questionText = line.replace(/^TANYA\s*:/i, '').trim();
    } else if (/^KUNCI\s*:/i.test(line)) {
      keyRaw = line.replace(/^KUNCI\s*:/i, '').trim().toUpperCase();
    } else if (/^PEMBAHASAN\s*:/i.test(line)) {
      discussion = line.replace(/^PEMBAHASAN\s*:/i, '').trim();
    } else if (/^[A-E][.)]\s+/i.test(line)) {
      const label = line.charAt(0).toUpperCase();
      const rawText = line.replace(/^[A-E][.)]\s+/i, '').trim();
      if (qType === 'MENJODOHKAN' && rawText.includes('=>')) {
        const [left, right] = rawText.split('=>').map((s) => s.trim());
        options.push({ option_label: label, option_text: left, pair_text: right ?? '', is_correct: true });
      } else if (qType === 'BENAR_SALAH' && rawText.includes('|')) {
        const [stmt, flag] = rawText.split('|').map((s) => s.trim());
        const upperFlag = (flag ?? 'BENAR').toUpperCase();
        options.push({ option_label: label, option_text: stmt, pair_text: upperFlag, is_correct: upperFlag === 'BENAR' });
      } else {
        options.push({ option_label: label, option_text: rawText, is_correct: false });
      }
    } else if (!questionText) {
      questionText = line;
    } else if (options.length === 0 && !keyRaw) {
      questionText += '\n' + line;
    }
  }

  let answerKey: unknown = null;
  if (qType === 'PG') {
    answerKey = keyRaw;
    for (const o of options) o.is_correct = o.option_label === keyRaw;
  } else if (qType === 'PGK') {
    const keys = keyRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    answerKey = keys;
    for (const o of options) o.is_correct = keys.includes(o.option_label);
  } else if (qType === 'BENAR_SALAH') {
    const map: Record<string, string> = {};
    for (const o of options) {
      map[o.option_label] = (o.pair_text || (o.is_correct ? 'BENAR' : 'SALAH')).toUpperCase();
    }
    answerKey = map;
  } else if (qType === 'MENJODOHKAN') {
    const map: Record<string, string> = {};
    for (const o of options) {
      if (o.pair_text) map[o.option_label] = o.pair_text;
    }
    answerKey = map;
  } else if (qType === 'ESSAY') {
    answerKey = keyRaw || null;
  }

  const valid =
    questionText.length > 0 &&
    (qType === 'ESSAY' ||
      (qType === 'BENAR_SALAH' && options.length >= 1) ||
      (qType === 'MENJODOHKAN' && options.length >= 2 && options.every((o) => Boolean(o.pair_text))) ||
      (options.length >= 2 && Boolean(keyRaw)));

  return {
    question_type: qType,
    weight,
    question_text: questionText,
    options,
    answer_key_json: answerKey,
    discussion,
    valid,
    error: valid ? undefined : 'Teks soal, opsi, atau KUNCI belum lengkap.',
  };
}

export function toUpsertQuestionInput(
  bankId: string,
  parsed: ParsedWordQuestion
): UpsertQuestionInput {
  return {
    bank_id: bankId,
    question_type: parsed.question_type,
    question_text: parsed.question_text,
    weight: parsed.weight,
    answer_key_json: parsed.answer_key_json,
    discussion: parsed.discussion,
    options: parsed.options,
  };
}
