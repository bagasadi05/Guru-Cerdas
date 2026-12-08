/**
 * Client-side Word (.docx) Question Importer using `jszip` (already installed in Guru-Cerdas)
 * Place at: src/components/pages/cbt/cbtWordImporter.ts
 *
 * Format supported in .docx:
 * [SOAL]
 * JENIS: PG | PGK | BENAR_SALAH | MENJODOHKAN | ESSAY
 * BOBOT: 1
 * TANYA: Teks pertanyaan... (gambar tertanam di bawah/dalam paragraf soal otomatis diekstrak)
 * GAMBAR: https://... (opsional jika menggunakan URL manual)
 * A. Opsi A (gambar tertanam pada/tepat sesudah baris opsi otomatis terpasang ke opsi tersebut)
 * B. Opsi B
 * C. Opsi C
 * D. Opsi D
 * KUNCI: A (atau A,C untuk PGK)
 * PEMBAHASAN: Penjelasan singkat (opsional)
 */

import JSZip from 'jszip';
import type { CbtQuestionType } from '@/types/cbt';
import { sanitizeCbtImageUrl, type UpsertQuestionInput } from '@/services/cbtService';

const MAX_DOCX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_DOCX_XML_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_DOCX_IMAGES = 60;
const MAX_DOCX_TOTAL_IMAGE_BYTES = 40 * 1024 * 1024; // 40 MB

export interface ParsedWordOption {
  option_label: string;
  option_text: string;
  option_image_url?: string;
  option_image_blob?: Blob;
  pair_text?: string;
  is_correct: boolean;
}

export interface ParsedWordQuestion {
  question_type: CbtQuestionType;
  weight: number;
  question_text: string;
  question_image_url?: string;
  question_image_blob?: Blob;
  options: ParsedWordOption[];
  answer_key_json: unknown;
  discussion: string;
  valid: boolean;
  error?: string;
}

interface DocxParagraph {
  text: string;
  imageRids: string[];
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function guessMimeFromPath(targetPath: string): string | null {
  const lower = targetPath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return null;
}

function parseRelationshipsXml(relsXml: string): Map<string, string> {
  const map = new Map<string, string>();
  const relMatches = relsXml.match(/<Relationship\b[^>]*>/g) ?? [];
  for (const tag of relMatches) {
    if (/\bTargetMode="External"/i.test(tag)) continue;
    const typeMatch = tag.match(/\bType="([^"]+)"/);
    if (typeMatch && !typeMatch[1].toLowerCase().includes('/image')) continue;
    const idMatch = tag.match(/\bId="([^"]+)"/);
    const targetMatch = tag.match(/\bTarget="([^"]+)"/);
    if (idMatch && targetMatch) {
      const normalized = targetMatch[1].replace(/^\/+/, '');
      if (normalized.includes('..')) {
        const cleaned = normalized.replace(/^(?:\.\.\/)+/, '');
        map.set(idMatch[1], cleaned.startsWith('word/') ? cleaned : `word/${cleaned}`);
      } else {
        map.set(idMatch[1], normalized.startsWith('word/') ? normalized : `word/${normalized}`);
      }
    }
  }
  return map;
}

function extractParagraphsFromDocumentXml(xml: string): DocxParagraph[] {
  const paragraphs: DocxParagraph[] = [];
  // Remove mc:Fallback blocks to prevent duplicate text/images from alternate DrawingML shapes
  const cleanedXml = xml.replace(/<mc:Fallback\b[\s\S]*?<\/mc:Fallback>/g, '');
  // Match strictly <w:p> or <w:p ...>, never <w:pPr> or <w:pStyle>
  const pMatches = cleanedXml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) ?? [];
  for (const pXml of pMatches) {
    const texts = pXml.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) ?? [];
    const text = texts
      .map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, '')))
      .join('')
      .trim();

    const imageRids: string[] = [];
    // Only extract image relationships inside DrawingML (<a:blip>) or VML (<v:imagedata>), supporting non-numeric rIds
    const imgTags = pXml.match(/<(?:a:blip|v:imagedata)\b[^>]*>/g) ?? [];
    for (const tag of imgTags) {
      const m = tag.match(/\br:(?:embed|id)="([^"]+)"/);
      if (m?.[1] && !imageRids.includes(m[1])) imageRids.push(m[1]);
    }

    if (text || imageRids.length > 0) {
      paragraphs.push({ text, imageRids });
    }
  }
  return paragraphs;
}

async function resolveImageBlobs(
  zip: JSZip,
  relsMap: Map<string, string>,
  paragraphs: DocxParagraph[]
): Promise<Map<string, Blob>> {
  const neededRids = new Set<string>();
  for (const p of paragraphs) {
    for (const rid of p.imageRids) neededRids.add(rid);
  }

  const blobMap = new Map<string, Blob>();
  let totalBytes = 0;
  let count = 0;
  for (const rid of neededRids) {
    if (count >= MAX_DOCX_IMAGES) break;
    const mediaPath = relsMap.get(rid);
    if (!mediaPath) continue;
    const mime = guessMimeFromPath(mediaPath);
    if (!mime) continue;
    const entry = zip.file(mediaPath);
    if (!entry) continue;
    const ab = await entry.async('arraybuffer');
    totalBytes += ab.byteLength;
    if (totalBytes > MAX_DOCX_TOTAL_IMAGE_BYTES) {
      throw new Error('Total ukuran gambar di dalam file Word terlalu besar (maksimal 40 MB).');
    }
    blobMap.set(rid, new Blob([ab], { type: mime }));
    count += 1;
  }
  return blobMap;
}

export async function parseDocxQuestions(file: File): Promise<ParsedWordQuestion[]> {
  if (file.size > MAX_DOCX_FILE_BYTES) {
    throw new Error('Ukuran file Word terlalu besar (maksimal 25 MB).');
  }
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('File Word tidak valid (word/document.xml tidak ditemukan).');
  }

  const xml = await docFile.async('string');
  if (xml.length > MAX_DOCX_XML_BYTES) {
    throw new Error('Konten XML file Word terlalu besar (maksimal 10 MB).');
  }
  const paragraphs = extractParagraphsFromDocumentXml(xml);

  const relsFile = zip.file('word/_rels/document.xml.rels');
  const relsMap = relsFile ? parseRelationshipsXml(await relsFile.async('string')) : new Map<string, string>();
  const imageBlobMap = await resolveImageBlobs(zip, relsMap, paragraphs);

  const blocks: DocxParagraph[][] = [];
  let current: DocxParagraph[] = [];
  let inBlock = false;
  for (const para of paragraphs) {
    if (para.text && /^\[SOAL\]/i.test(para.text)) {
      if (inBlock && current.length > 0) blocks.push(current);
      current = [];
      inBlock = true;
    } else if (inBlock) {
      current.push(para);
    }
  }
  if (inBlock && current.length > 0) blocks.push(current);

  return blocks.map((block) => parseSingleBlock(block, imageBlobMap));
}

function parseSingleBlock(
  paragraphs: DocxParagraph[],
  imageBlobMap: Map<string, Blob>
): ParsedWordQuestion {
  let qType: CbtQuestionType = 'PG';
  let weight = 1;
  let questionText = '';
  let questionImageUrl = '';
  let questionImageBlob: Blob | undefined;
  let keyRaw = '';
  let discussion = '';
  const options: ParsedWordOption[] = [];

  for (const para of paragraphs) {
    const line = para.text;
    const firstBlob = para.imageRids.map((rid) => imageBlobMap.get(rid)).find(Boolean);

    if (!line && firstBlob) {
      // Standalone image paragraph: attach to latest option if options started, else question image (ignore post-KUNCI images)
      if (options.length > 0 && !keyRaw) {
        const lastOpt = options[options.length - 1];
        if (!lastOpt.option_image_blob) lastOpt.option_image_blob = firstBlob;
      } else if (options.length === 0 && !keyRaw && !questionImageBlob) {
        questionImageBlob = firstBlob;
      }
      continue;
    }

    if (/^(?:JENIS|TIPE)\s*:/i.test(line)) {
      const val = line.replace(/^(?:JENIS|TIPE)\s*:/i, '').trim().toUpperCase();
      if (['PG', 'PGK', 'MENJODOHKAN', 'BENAR_SALAH', 'ESSAY'].includes(val)) {
        qType = val as CbtQuestionType;
      }
    } else if (/^BOBOT\s*:/i.test(line)) {
      const parsed = Number(line.replace(/^BOBOT\s*:/i, '').trim());
      if (!Number.isNaN(parsed) && parsed > 0) weight = parsed;
    } else if (/^GAMBAR\s*:/i.test(line)) {
      questionImageUrl = sanitizeCbtImageUrl(line.replace(/^GAMBAR\s*:/i, '').trim()) ?? '';
    } else if (/^TANYA\s*:/i.test(line)) {
      questionText = line.replace(/^TANYA\s*:/i, '').trim();
      if (firstBlob && !questionImageBlob) questionImageBlob = firstBlob;
    } else if (/^KUNCI\s*:/i.test(line)) {
      keyRaw = line.replace(/^KUNCI\s*:/i, '').trim().toUpperCase();
    } else if (/^PEMBAHASAN\s*:/i.test(line)) {
      discussion = line.replace(/^PEMBAHASAN\s*:/i, '').trim();
    } else if (/^[A-E][.)]\s+/i.test(line) && !/^(?:e\.g\.|a\.m\.|a\.n\.)/i.test(line)) {
      const label = line.charAt(0).toUpperCase();
      const rawText = line.replace(/^[A-E][.)]\s+/i, '').trim();
      if (qType === 'MENJODOHKAN' && rawText.includes('=>')) {
        const [left, right] = rawText.split('=>').map((s) => s.trim());
        options.push({
          option_label: label,
          option_text: left,
          option_image_blob: firstBlob,
          pair_text: right ?? '',
          is_correct: true,
        });
      } else if (qType === 'BENAR_SALAH' && rawText.includes('|')) {
        const [stmt, flag] = rawText.split('|').map((s) => s.trim());
        const upperFlag = (flag ?? 'BENAR').toUpperCase();
        options.push({
          option_label: label,
          option_text: stmt,
          option_image_blob: firstBlob,
          pair_text: upperFlag,
          is_correct: upperFlag === 'BENAR',
        });
      } else {
        options.push({
          option_label: label,
          option_text: rawText,
          option_image_blob: firstBlob,
          is_correct: false,
        });
      }
    } else if (!questionText) {
      questionText = line;
      if (firstBlob && !questionImageBlob) questionImageBlob = firstBlob;
    } else if (options.length === 0 && !keyRaw) {
      questionText += '\n' + line;
      if (firstBlob && !questionImageBlob) questionImageBlob = firstBlob;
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
    question_image_url: questionImageUrl || undefined,
    question_image_blob: questionImageBlob,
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
    question_image_url: parsed.question_image_url,
    weight: parsed.weight,
    answer_key_json: parsed.answer_key_json,
    discussion: parsed.discussion,
    options: parsed.options.map((o) => ({
      option_label: o.option_label,
      option_text: o.option_text,
      option_image_url: o.option_image_url,
      pair_text: o.pair_text,
      is_correct: o.is_correct,
    })),
  };
}
