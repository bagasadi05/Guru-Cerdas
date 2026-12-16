import { getExcelJS } from './dynamicImports';
import { sanitizeFilename } from '../services/securityEnhanced';

export interface RdmGradeRowInput {
  studentId: string;
  studentName: string;
  nisn?: string | null;
  formativeScore?: number | null;
  summativeScore?: number | null;
  finalScore: number | null;
  notes?: string | null;
}

export interface RdmExportOptions {
  className: string;
  subject: string;
  assessmentName?: string;
  semesterLabel?: string;
  academicYear?: string;
  schoolName?: string;
  teacherName?: string;
  kkm?: number;
  filename?: string;
}

/**
 * Neutralizes Excel spreadsheet formula injection (=, +, -, @, tab, CR/LF)
 * including leading whitespace/control characters.
 */
export function safeRdmCell(raw: string | null | undefined): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  if (/^[\s\t\r\n]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Derives Kemenag RDM predicate (A/B/C/D) using standard KKTP/KKM interval bands.
 */
export function getRdmPredicate(score: number | null, kkm = 75): 'A' | 'B' | 'C' | 'D' | '-' {
  if (score === null || !Number.isFinite(score)) return '-';
  const rounded = Math.round(score);
  const clampedKkm = Math.max(50, Math.min(95, Math.round(kkm)));
  const interval = Math.max(1, Math.floor((100 - clampedKkm) / 3));
  if (rounded >= 100 - interval) return 'A';
  if (rounded >= clampedKkm + interval) return 'B';
  if (rounded >= clampedKkm) return 'C';
  return 'D';
}

export function buildRdmCompetencyDescription(
  studentName: string,
  subject: string,
  score: number | null,
  kkm = 75,
  customNote?: string | null
): string {
  const cleaned = (customNote || '').replace(/\[\s*semester[^\]]*\]/gi, '').trim();
  if (cleaned) return cleaned;
  if (score === null || !Number.isFinite(score)) return '-';

  const predicate = getRdmPredicate(score, kkm);
  const shortName = studentName.trim().split(/\s+/)[0] || 'Ananda';
  switch (predicate) {
    case 'A':
      return `Ananda ${shortName} menunjukkan penguasaan sangat baik pada capaian pembelajaran ${subject}.`;
    case 'B':
      return `Ananda ${shortName} menunjukkan penguasaan baik pada capaian pembelajaran ${subject}.`;
    case 'C':
      return `Ananda ${shortName} sudah mencapai ketuntasan pada ${subject} dan perlu penguatan latihan mandiri.`;
    case 'D':
    default:
      return `Ananda ${shortName} memerlukan bimbingan dan pendampingan lanjutan pada materi ${subject}.`;
  }
}

/**
 * Exports class subject grades into a Kemenag RDM (Rapor Digital Madrasah)-ready .xlsx workbook.
 */
export async function exportGradesToRdmExcel(
  rows: RdmGradeRowInput[],
  options: RdmExportOptions
): Promise<void> {
  const kkm = typeof options.kkm === 'number' && Number.isFinite(options.kkm) ? options.kkm : 75;
  const ExcelJSModule = await getExcelJS();
  const ExcelJS =
    (ExcelJSModule as unknown as { default?: typeof ExcelJSModule }).default ?? ExcelJSModule;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = options.teacherName || 'Portal Guru Cerdas';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Template RDM', {
    views: [{ state: 'frozen', ySplit: 7 }],
  });

  // Title & Metadata block (rows 1..6)
  sheet.mergeCells('A1:I1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = `TEMPLATE NILAI RDM (RAPOR DIGITAL MADRASAH) — ${safeRdmCell(options.schoolName || 'MI Al Irsyad Kota Madiun').toUpperCase()}`;
  titleCell.font = { bold: true, size: 13, color: { argb: 'FF065F46' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(1).height = 24;

  const metaRows: Array<[string, string, string, string]> = [
    ['Kelas', safeRdmCell(options.className), 'Semester / Tahun Ajaran', safeRdmCell(`${options.semesterLabel || 'Ganjil'} ${options.academicYear || ''}`.trim())],
    ['Mata Pelajaran', safeRdmCell(options.subject), 'KKTP / KKM', String(kkm)],
    ['Penilaian', safeRdmCell(options.assessmentName || 'Rekap Nilai Semester'), 'Guru Pengampu', safeRdmCell(options.teacherName || '-')],
  ];

  metaRows.forEach(([k1, v1, k2, v2], idx) => {
    const rowIdx = idx + 2;
    const row = sheet.getRow(rowIdx);
    row.getCell(1).value = k1;
    row.getCell(1).font = { bold: true, size: 10 };
    row.getCell(2).value = v1;
    row.getCell(2).font = { size: 10 };
    sheet.mergeCells(`B${rowIdx}:D${rowIdx}`);
    row.getCell(5).value = k2;
    row.getCell(5).font = { bold: true, size: 10 };
    row.getCell(6).value = v2;
    row.getCell(6).font = { size: 10 };
    sheet.mergeCells(`F${rowIdx}:I${rowIdx}`);
  });

  // Blank spacer at row 5 & 6 info
  sheet.mergeCells('A6:I6');
  const noteCell = sheet.getCell('A6');
  noteCell.value = 'Catatan: Kolom Nilai Akhir (0–100), Predikat, dan Deskripsi Capaian siap disalin/diunggah ke RDM Kemenag.';
  noteCell.font = { italic: true, size: 9, color: { argb: 'FF475569' } };

  // Table header row 7
  sheet.columns = [
    { key: 'no', width: 6 },
    { key: 'nisn', width: 16 },
    { key: 'name', width: 32 },
    { key: 'formative', width: 14 },
    { key: 'summative', width: 14 },
    { key: 'finalScore', width: 14 },
    { key: 'predicate', width: 11 },
    { key: 'status', width: 16 },
    { key: 'description', width: 52 },
  ];

  const headerRow = sheet.getRow(7);
  headerRow.values = [
    'No',
    'NISN',
    'Nama Peserta Didik',
    'Nilai Harian',
    'Nilai Sumatif',
    'Nilai Akhir',
    'Predikat',
    'Status KKTP',
    'Deskripsi Capaian Kompetensi',
  ];
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  const sorted = [...rows].sort((a, b) => a.studentName.localeCompare(b.studentName, 'id'));
  sorted.forEach((item, idx) => {
    const roundedFinal = item.finalScore !== null && Number.isFinite(item.finalScore) ? Math.round(item.finalScore) : null;
    const roundedFormative =
      item.formativeScore !== undefined && item.formativeScore !== null && Number.isFinite(item.formativeScore)
        ? Math.round(item.formativeScore)
        : roundedFinal;
    const roundedSummative =
      item.summativeScore !== undefined && item.summativeScore !== null && Number.isFinite(item.summativeScore)
        ? Math.round(item.summativeScore)
        : null;
    const predicate = getRdmPredicate(roundedFinal, kkm);
    const status = roundedFinal === null ? 'Belum Dinilai' : roundedFinal >= kkm ? 'Tuntas' : 'Perlu Bimbingan';
    const desc = buildRdmCompetencyDescription(
      item.studentName,
      options.subject,
      roundedFinal,
      kkm,
      item.notes
    );

    const row = sheet.addRow({
      no: idx + 1,
      nisn: safeRdmCell(item.nisn || ''),
      name: safeRdmCell(item.studentName),
      formative: roundedFormative ?? '',
      summative: roundedSummative ?? '',
      finalScore: roundedFinal ?? '',
      predicate,
      status,
      description: safeRdmCell(desc),
    });

    row.eachCell((cell, colNumber) => {
      cell.font = { size: 10, color: { argb: 'FF0F172A' } };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      if (colNumber === 1 || colNumber === 2 || colNumber >= 4 && colNumber <= 8) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      }
      if (colNumber === 2) {
        cell.numFmt = '@'; // Keep NISN as exact text without scientific notation
      }
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download =
    options.filename ||
    sanitizeFilename(
      `RDM_${options.className || 'Kelas'}_${options.subject || 'Mapel'}_${options.assessmentName || 'Semester'}.xlsx`
    );
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
