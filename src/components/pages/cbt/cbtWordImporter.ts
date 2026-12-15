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
 * PEMBAHASAN: Penjelasan singkat (opsional, mendukung multi-baris)
 */

import JSZip from 'jszip';
import type { CbtQuestionType } from '@/types/cbt';
import { sanitizeCbtImageUrl, type UpsertQuestionInput } from '@/services/cbtService';

const MAX_DOCX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_DOCX_XML_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_DOCX_IMAGES = 60;
const MAX_DOCX_TOTAL_IMAGE_BYTES = 40 * 1024 * 1024; // 40 MB
const MAX_DOCX_TOTAL_UNCOMPRESSED_BYTES = 80 * 1024 * 1024; // 80 MB zip-bomb guard
const MAX_ZIP_COMPRESSION_RATIO = 100;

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
  warnings: string[];
}

interface DocxParagraph {
  text: string;
  imageRids: string[];
}

type ActiveSection = 'NONE' | 'QUESTION' | 'OPTION' | 'KEY' | 'DISCUSSION';

interface ZipEntryInternalData {
  uncompressedSize?: number;
  compressedSize?: number;
}

function getZipEntrySizes(entry: JSZip.JSZipObject): ZipEntryInternalData {
  const internal = (entry as unknown as { _data?: ZipEntryInternalData })._data;
  return {
    uncompressedSize: typeof internal?.uncompressedSize === 'number' ? internal.uncompressedSize : undefined,
    compressedSize: typeof internal?.compressedSize === 'number' ? internal.compressedSize : undefined,
  };
}

function assertZipEntrySafe(
  entry: JSZip.JSZipObject,
  maxUncompressedBytes: number,
  label: string
): void {
  const { uncompressedSize, compressedSize } = getZipEntrySizes(entry);
  if (typeof uncompressedSize === 'number' && uncompressedSize > maxUncompressedBytes) {
    throw new Error(
      `Ukuran ${label} setelah ekstraksi melebihi batas aman (${Math.round(maxUncompressedBytes / (1024 * 1024))} MB).`
    );
  }
  if (
    typeof uncompressedSize === 'number' &&
    typeof compressedSize === 'number' &&
    compressedSize > 0 &&
    uncompressedSize > 1024 * 1024 &&
    uncompressedSize / compressedSize > MAX_ZIP_COMPRESSION_RATIO
  ) {
    throw new Error(`File Word ditolak karena rasio kompresi pada ${label} tidak wajar (indikasi zip bomb).`);
  }
}

function assertZipArchiveSafe(zip: JSZip): void {
  let totalUncompressed = 0;
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    assertZipEntrySafe(entry, MAX_DOCX_TOTAL_UNCOMPRESSED_BYTES, name);
    const { uncompressedSize } = getZipEntrySizes(entry);
    if (typeof uncompressedSize === 'number' && uncompressedSize > 0) {
      totalUncompressed += uncompressedSize;
      if (totalUncompressed > MAX_DOCX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error('Total ukuran konten terkompresi di dalam file Word melebihi batas aman (80 MB).');
      }
    }
  }
}

function decodeXmlEntities(str: string): string {
  return str.replace(
    /&(?:#(\d+)|#x([0-9a-fA-F]+)|amp|lt|gt|quot|apos);/g,
    (full, dec: string | undefined, hex: string | undefined) => {
      if (dec) {
        const cp = Number.parseInt(dec, 10);
        return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      if (hex) {
        const cp = Number.parseInt(hex, 16);
        return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      switch (full) {
        case '&amp;':
          return '&';
        case '&lt;':
          return '<';
        case '&gt;':
          return '>';
        case '&quot;':
          return '"';
        case '&apos;':
          return "'";
        default:
          return full;
      }
    }
  );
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
    // Preserve both standard Word runs (<w:t>) and Office Math runs (<m:t> inside <m:oMath>/<m:oMathPara>)
    const texts = pXml.match(/<(?:w|m):t(?:\s[^>]*)?>([\s\S]*?)<\/(?:w|m):t>/g) ?? [];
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
): Promise<{ blobMap: Map<string, Blob>; skippedImageRids: Set<string> }> {
  const neededRids = new Set<string>();
  for (const p of paragraphs) {
    for (const rid of p.imageRids) neededRids.add(rid);
  }

  const blobMap = new Map<string, Blob>();
  const skippedImageRids = new Set<string>();
  let totalBytes = 0;
  let count = 0;
  for (const rid of neededRids) {
    const mediaPath = relsMap.get(rid);
    if (!mediaPath) continue;
    const mime = guessMimeFromPath(mediaPath);
    if (!mime) continue;
    const entry = zip.file(mediaPath);
    if (!entry) continue;

    if (count >= MAX_DOCX_IMAGES) {
      skippedImageRids.add(rid);
      continue;
    }

    assertZipEntrySafe(entry, MAX_DOCX_TOTAL_IMAGE_BYTES, mediaPath);
    const { uncompressedSize } = getZipEntrySizes(entry);
    if (
      typeof uncompressedSize === 'number' &&
      totalBytes + uncompressedSize > MAX_DOCX_TOTAL_IMAGE_BYTES
    ) {
      throw new Error('Total ukuran gambar di dalam file Word terlalu besar (maksimal 40 MB).');
    }

    const ab = await entry.async('arraybuffer');
    totalBytes += ab.byteLength;
    if (totalBytes > MAX_DOCX_TOTAL_IMAGE_BYTES) {
      throw new Error('Total ukuran gambar di dalam file Word terlalu besar (maksimal 40 MB).');
    }
    blobMap.set(rid, new Blob([ab], { type: mime }));
    count += 1;
  }
  return { blobMap, skippedImageRids };
}

export async function parseDocxQuestions(file: File): Promise<ParsedWordQuestion[]> {
  if (file.size > MAX_DOCX_FILE_BYTES) {
    throw new Error('Ukuran file Word terlalu besar (maksimal 25 MB).');
  }
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  assertZipArchiveSafe(zip);

  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('File Word tidak valid (word/document.xml tidak ditemukan).');
  }
  assertZipEntrySafe(docFile, MAX_DOCX_XML_BYTES, 'word/document.xml');

  const xml = await docFile.async('string');
  if (xml.length > MAX_DOCX_XML_BYTES) {
    throw new Error('Konten XML file Word terlalu besar (maksimal 10 MB).');
  }
  const paragraphs = extractParagraphsFromDocumentXml(xml);

  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    assertZipEntrySafe(relsFile, MAX_DOCX_XML_BYTES, 'word/_rels/document.xml.rels');
  }
  const relsMap = relsFile ? parseRelationshipsXml(await relsFile.async('string')) : new Map<string, string>();
  const { blobMap: imageBlobMap, skippedImageRids } = await resolveImageBlobs(zip, relsMap, paragraphs);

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

  return blocks.map((block) => parseSingleBlock(block, imageBlobMap, skippedImageRids));
}

function parseSingleBlock(
  paragraphs: DocxParagraph[],
  imageBlobMap: Map<string, Blob>,
  skippedImageRids: Set<string>
): ParsedWordQuestion {
  let qType: CbtQuestionType = 'PG';
  let weight = 1;
  let questionText = '';
  let questionImageUrl = '';
  let questionImageBlob: Blob | undefined;
  let keyRaw = '';
  let discussion = '';
  let activeSection: ActiveSection = 'NONE';
  const options: ParsedWordOption[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  let hasSkippedImageWarning = false;

  for (const para of paragraphs) {
    const line = para.text;
    const firstBlob = para.imageRids.map((rid) => imageBlobMap.get(rid)).find(Boolean);
    if (!hasSkippedImageWarning && para.imageRids.some((rid) => skippedImageRids.has(rid))) {
      warnings.push(
        `Sebagian gambar pada soal ini dilewati karena jumlah gambar melebihi batas maksimal (${MAX_DOCX_IMAGES} gambar per file Word).`
      );
      hasSkippedImageWarning = true;
    }

    if (!line && firstBlob) {
      // Standalone image paragraph: attach to latest option if in OPTION section, else question image (ignore post-KUNCI/DISCUSSION images)
      if (activeSection === 'OPTION' && options.length > 0 && !keyRaw) {
        const lastOpt = options[options.length - 1];
        if (!lastOpt.option_image_blob) lastOpt.option_image_blob = firstBlob;
      } else if (
        (activeSection === 'NONE' || activeSection === 'QUESTION') &&
        options.length === 0 &&
        !keyRaw &&
        !questionImageBlob
      ) {
        questionImageBlob = firstBlob;
      }
      continue;
    }

    if (/^(?:JENIS|TIPE)\s*:/i.test(line)) {
      const val = line.replace(/^(?:JENIS|TIPE)\s*:/i, '').trim().toUpperCase();
      if (['PG', 'PGK', 'MENJODOHKAN', 'BENAR_SALAH', 'ESSAY'].includes(val)) {
        qType = val as CbtQuestionType;
      } else if (val) {
        warnings.push(`Jenis soal "${val}" tidak dikenali; menggunakan PG sebagai default.`);
      }
    } else if (/^BOBOT\s*:/i.test(line)) {
      const rawWeight = line.replace(/^BOBOT\s*:/i, '').trim();
      const parsed = Number(rawWeight);
      if (!Number.isNaN(parsed) && parsed > 0) {
        weight = parsed;
      } else if (rawWeight) {
        warnings.push(`Nilai BOBOT "${rawWeight}" tidak valid; menggunakan bobot 1.`);
      }
    } else if (/^GAMBAR\s*:/i.test(line)) {
      questionImageUrl = sanitizeCbtImageUrl(line.replace(/^GAMBAR\s*:/i, '').trim()) ?? '';
    } else if (/^TANYA\s*:/i.test(line)) {
      questionText = line.replace(/^TANYA\s*:/i, '').trim();
      if (firstBlob && !questionImageBlob) questionImageBlob = firstBlob;
      activeSection = 'QUESTION';
    } else if (/^KUNCI\s*:/i.test(line)) {
      keyRaw = line.replace(/^KUNCI\s*:/i, '').trim().toUpperCase();
      activeSection = 'KEY';
    } else if (/^PEMBAHASAN\s*:/i.test(line)) {
      discussion = line.replace(/^PEMBAHASAN\s*:/i, '').trim();
      activeSection = 'DISCUSSION';
    } else if (
      activeSection !== 'DISCUSSION' &&
      /^[A-E][.)]\s+/i.test(line) &&
      !/^(?:e\.g\.|a\.m\.|a\.n\.)/i.test(line)
    ) {
      const label = line.charAt(0).toUpperCase();
      const rawText = line.replace(/^[A-E][.)]\s+/i, '').trim();
      if (qType === 'MENJODOHKAN' && rawText.includes('=>')) {
        const arrowIdx = rawText.indexOf('=>');
        const left = rawText.slice(0, arrowIdx).trim();
        const right = rawText.slice(arrowIdx + 2).trim();
        options.push({
          option_label: label,
          option_text: left,
          option_image_blob: firstBlob,
          pair_text: right,
          is_correct: Boolean(right),
        });
      } else if (qType === 'BENAR_SALAH' && rawText.includes('|')) {
        const pipeIdx = rawText.lastIndexOf('|');
        const stmt = rawText.slice(0, pipeIdx).trim();
        const upperFlag = rawText.slice(pipeIdx + 1).trim().toUpperCase();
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
      activeSection = 'OPTION';
    } else if (activeSection === 'DISCUSSION') {
      discussion = discussion ? `${discussion}\n${line}` : line;
    } else if (activeSection === 'OPTION' && options.length > 0) {
      const lastOpt = options[options.length - 1];
      if (qType === 'BENAR_SALAH' && !lastOpt.pair_text && line.includes('|')) {
        const pipeIdx = line.lastIndexOf('|');
        const extraStmt = line.slice(0, pipeIdx).trim();
        const upperFlag = line.slice(pipeIdx + 1).trim().toUpperCase();
        if (extraStmt) {
          lastOpt.option_text = lastOpt.option_text ? `${lastOpt.option_text}\n${extraStmt}` : extraStmt;
        }
        lastOpt.pair_text = upperFlag;
        lastOpt.is_correct = upperFlag === 'BENAR';
      } else if (qType === 'MENJODOHKAN' && !lastOpt.pair_text && line.includes('=>')) {
        const arrowIdx = line.indexOf('=>');
        const extraLeft = line.slice(0, arrowIdx).trim();
        const right = line.slice(arrowIdx + 2).trim();
        if (extraLeft) {
          lastOpt.option_text = lastOpt.option_text ? `${lastOpt.option_text}\n${extraLeft}` : extraLeft;
        }
        lastOpt.pair_text = right;
        lastOpt.is_correct = Boolean(right);
      } else if (qType === 'MENJODOHKAN' && lastOpt.pair_text) {
        lastOpt.pair_text = `${lastOpt.pair_text}\n${line}`;
      } else {
        lastOpt.option_text = lastOpt.option_text ? `${lastOpt.option_text}\n${line}` : line;
      }
      if (firstBlob && !lastOpt.option_image_blob) lastOpt.option_image_blob = firstBlob;
    } else if (!questionText) {
      questionText = line;
      if (firstBlob && !questionImageBlob) questionImageBlob = firstBlob;
      activeSection = 'QUESTION';
    } else if (activeSection === 'QUESTION' || (options.length === 0 && !keyRaw)) {
      questionText += '\n' + line;
      if (firstBlob && !questionImageBlob) questionImageBlob = firstBlob;
      activeSection = 'QUESTION';
    }
  }

  const seenLabels = new Set<string>();
  const duplicateLabels: string[] = [];
  for (const o of options) {
    if (seenLabels.has(o.option_label)) {
      duplicateLabels.push(o.option_label);
    }
    seenLabels.add(o.option_label);
  }
  if (duplicateLabels.length > 0) {
    warnings.push(`Label opsi duplikat terdeteksi: ${Array.from(new Set(duplicateLabels)).join(', ')}.`);
  }

  if (!questionText) {
    errors.push('Teks soal (TANYA) masih kosong.');
  }

  let answerKey: unknown = null;
  if (qType === 'PG') {
    const normalizedKey = keyRaw.trim().toUpperCase();
    answerKey = normalizedKey;
    for (const o of options) o.is_correct = o.option_label === normalizedKey;

    if (options.length < 2) {
      errors.push('Soal PG minimal harus memiliki 2 opsi jawaban.');
    }
    if (!normalizedKey) {
      const msg = 'KUNCI jawaban PG masih kosong.';
      errors.push(msg);
      warnings.push(msg);
    } else if (!seenLabels.has(normalizedKey)) {
      const available = Array.from(seenLabels).join(', ') || '-';
      const msg = `KUNCI PG "${normalizedKey}" tidak cocok dengan label opsi (${available}).`;
      errors.push(msg);
      warnings.push(msg);
    }
  } else if (qType === 'PGK') {
    const keys = Array.from(
      new Set(
        keyRaw
          .split(/[,;]+/)
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      )
    );
    answerKey = keys;
    for (const o of options) o.is_correct = keys.includes(o.option_label);

    if (options.length < 2) {
      errors.push('Soal PGK minimal harus memiliki 2 opsi jawaban.');
    }
    if (keys.length === 0) {
      const msg = 'KUNCI jawaban PGK masih kosong.';
      errors.push(msg);
      warnings.push(msg);
    } else {
      const invalidKeys = keys.filter((k) => !seenLabels.has(k));
      if (invalidKeys.length > 0) {
        const available = Array.from(seenLabels).join(', ') || '-';
        const msg = `KUNCI PGK "${invalidKeys.join(', ')}" tidak cocok dengan label opsi (${available}).`;
        errors.push(msg);
        warnings.push(msg);
      }
    }
  } else if (qType === 'BENAR_SALAH') {
    const map: Record<string, string> = {};
    if (options.length < 1) {
      errors.push('Soal BENAR_SALAH minimal harus memiliki 1 pernyataan.');
    }
    for (const o of options) {
      const flag = (o.pair_text ?? '').trim().toUpperCase();
      if (flag !== 'BENAR' && flag !== 'SALAH') {
        const msg = `Pernyataan ${o.option_label} pada BENAR_SALAH wajib menggunakan pemisah "| BENAR" atau "| SALAH".`;
        errors.push(msg);
        warnings.push(msg);
      } else {
        o.pair_text = flag;
        o.is_correct = flag === 'BENAR';
        map[o.option_label] = flag;
      }
    }
    answerKey = map;
  } else if (qType === 'MENJODOHKAN') {
    const map: Record<string, string> = {};
    if (options.length < 2) {
      errors.push('Soal MENJODOHKAN minimal harus memiliki 2 pasangan.');
    }
    const missingPairs: string[] = [];
    for (const o of options) {
      if (o.pair_text && o.pair_text.trim()) {
        map[o.option_label] = o.pair_text.trim();
      } else {
        missingPairs.push(o.option_label);
      }
    }
    if (missingPairs.length > 0) {
      const msg = `Pasangan MENJODOHKAN belum lengkap (gunakan "=>") pada opsi: ${missingPairs.join(', ')}.`;
      errors.push(msg);
      warnings.push(msg);
    }
    answerKey = map;
  } else if (qType === 'ESSAY') {
    answerKey = keyRaw || null;
  }

  const valid = errors.length === 0;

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
    error: valid ? undefined : errors.join(' '),
    warnings,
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
