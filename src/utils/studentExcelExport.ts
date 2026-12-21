import type { Workbook, Worksheet } from 'exceljs';
import { getExcelJS } from './dynamicImports';
import { sanitizeFilename } from '../services/securityEnhanced';
import { schoolDate } from './reminderDates';
import type { ExportRow } from './exportUtils';

export interface StudentExcelExportStats {
  total: number;
  male: number;
  female: number;
  withAccessCode: number;
}

export interface StudentExcelExportOptions {
  fileName: string;
  sheetName?: string;
  className?: string;
  schoolName?: string;
  schoolCity?: string;
  teacherName?: string;
  semesterLabel?: string;
  academicYear?: string;
  documentTitle?: string;
  exportDateIso?: string;
  stats?: StudentExcelExportStats;
}

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const TEXT_FORMAT_HEADERS = new Set([
  'NIS',
  'NISN',
  'No. WhatsApp Orang Tua',
  'Kode Akses',
]);

const LEFT_ALIGN_HEADERS = new Set([
  'Nama Lengkap',
  'Nama Orang Tua',
]);

const COLUMN_MIN_MAX_WIDTH: Record<string, { min: number; max: number }> = {
  No: { min: 6, max: 7 },
  'Nama Lengkap': { min: 28, max: 42 },
  'Jenis Kelamin': { min: 15, max: 18 },
  NIS: { min: 13, max: 18 },
  NISN: { min: 16, max: 18 },
  'Tanggal Lahir': { min: 15, max: 18 },
  Kelas: { min: 13, max: 18 },
  'Nama Orang Tua': { min: 22, max: 34 },
  'No. WhatsApp Orang Tua': { min: 21, max: 25 },
  'Kode Akses': { min: 14, max: 16 },
};

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR/LF)
 * while preserving the single dash placeholder ("-") used for empty fields.
 */
export function safeStudentExcelCell(raw: unknown): string {
  const value = String(raw ?? '').trim();
  if (!value || value === '-') return value;
  if (/^[\s\t\r\n]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function formatIndonesianFullDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const monthName = INDONESIAN_MONTHS[monthIdx];
  if (!monthName || !Number.isFinite(day)) return isoDate;
  return `${day} ${monthName} ${year}`;
}

export function sanitizeWorksheetName(rawName: string, fallback = 'Data Siswa'): string {
  const cleaned = (rawName || '').replace(/[\\/?*:[\]]/g, '').trim().slice(0, 31);
  return cleaned || fallback;
}

export function deriveStatsFromRows(rows: ExportRow[]): StudentExcelExportStats {
  let male = 0;
  let female = 0;
  let withAccessCode = 0;

  for (const row of rows) {
    const genderRaw = String(row['Jenis Kelamin'] ?? '').toLowerCase().trim();
    if (genderRaw === 'laki-laki' || genderRaw === 'l') male += 1;
    else if (genderRaw === 'perempuan' || genderRaw === 'p') female += 1;

    const codeRaw = String(row['Kode Akses'] ?? '').trim();
    if (codeRaw && codeRaw !== '-' && codeRaw.toLowerCase() !== 'belum ada') {
      withAccessCode += 1;
    }
  }

  return {
    total: rows.length,
    male,
    female,
    withAccessCode,
  };
}

function getColumnLetter(colNumber: number): string {
  let n = colNumber;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters || 'A';
}

function computeColumnWidths(headers: string[], rows: ExportRow[]): number[] {
  return headers.map((header) => {
    const bounds = COLUMN_MIN_MAX_WIDTH[header] ?? { min: 14, max: 32 };
    let maxLen = header.length;
    for (const row of rows) {
      const val = String(row[header] ?? '');
      if (val.length > maxLen) maxLen = val.length;
    }
    const desired = maxLen + 4;
    return Math.max(bounds.min, Math.min(bounds.max, desired));
  });
}

function populateStudentsWorksheet(
  sheet: Worksheet,
  headers: string[],
  rows: ExportRow[],
  options: StudentExcelExportOptions
): void {
  const colCount = headers.length;
  const lastColLetter = getColumnLetter(colCount);
  const schoolName = (options.schoolName || 'MI AL IRSYAD KOTA MADIUN').trim().toUpperCase();
  const className = (options.className || 'Semua Kelas').trim();
  const docTitle = (options.documentTitle || 'DAFTAR DATA SISWA').trim().toUpperCase();
  const exportDateStr = formatIndonesianFullDate(options.exportDateIso || schoolDate());
  const stats = options.stats ?? deriveStatsFromRows(rows);

  // Page setup: A4 auto-fit to 1 page wide, repeat header rows 1..6 on printed pages
  sheet.pageSetup = {
    paperSize: 9,
    orientation: colCount >= 6 ? 'landscape' : 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printTitlesRow: '1:6',
    margins: {
      left: 0.4,
      right: 0.4,
      top: 0.45,
      bottom: 0.45,
      header: 0.2,
      footer: 0.2,
    },
  };

  // Row 1: School Banner (Deep Emerald)
  sheet.mergeCells(`A1:${lastColLetter}1`);
  const row1 = sheet.getRow(1);
  row1.height = 30;
  const cell1 = sheet.getCell('A1');
  cell1.value = safeStudentExcelCell(schoolName);
  cell1.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  cell1.alignment = { vertical: 'middle', horizontal: 'center' };
  cell1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };

  // Row 2: Document Title Banner (Soft Emerald)
  sheet.mergeCells(`A2:${lastColLetter}2`);
  const row2 = sheet.getRow(2);
  row2.height = 23;
  const cell2 = sheet.getCell('A2');
  cell2.value = safeStudentExcelCell(`${docTitle} — ${className.toUpperCase()}`);
  cell2.font = { name: 'Calibri', size: 11.5, bold: true, color: { argb: 'FF065F46' } };
  cell2.alignment = { vertical: 'middle', horizontal: 'center' };
  cell2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };

  // Row 3: Metadata Strip
  sheet.mergeCells(`A3:${lastColLetter}3`);
  const row3 = sheet.getRow(3);
  row3.height = 19;
  const metaParts: string[] = [];
  if (options.academicYear) metaParts.push(`Tahun Pelajaran: ${options.academicYear}`);
  if (options.semesterLabel) metaParts.push(`Semester: ${options.semesterLabel}`);
  if (options.teacherName) metaParts.push(`Guru/Wali Kelas: ${options.teacherName}`);
  metaParts.push(`Diekspor: ${exportDateStr}`);
  const cell3 = sheet.getCell('A3');
  cell3.value = safeStudentExcelCell(metaParts.join('   •   '));
  cell3.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };
  cell3.alignment = { vertical: 'middle', horizontal: 'center' };
  cell3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };

  // Row 4: Quick Statistics Pill Bar
  sheet.mergeCells(`A4:${lastColLetter}4`);
  const row4 = sheet.getRow(4);
  row4.height = 22;
  const statParts: string[] = [`Total Siswa: ${stats.total}`];
  if (stats.male > 0 || stats.female > 0) {
    statParts.push(`Laki-laki: ${stats.male}`);
    statParts.push(`Perempuan: ${stats.female}`);
  }
  if (headers.includes('Kode Akses')) {
    statParts.push(`Kode Akses Aktif: ${stats.withAccessCode}/${stats.total}`);
  }
  const cell4 = sheet.getCell('A4');
  cell4.value = statParts.join('    |    ');
  cell4.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF115E59' } };
  cell4.alignment = { vertical: 'middle', horizontal: 'center' };
  cell4.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDFA' } };
  cell4.border = {
    top: { style: 'thin', color: { argb: 'FF99F6E4' } },
    bottom: { style: 'thin', color: { argb: 'FF99F6E4' } },
    left: { style: 'thin', color: { argb: 'FF99F6E4' } },
    right: { style: 'thin', color: { argb: 'FF99F6E4' } },
  };

  // Row 5: Breathing Spacer
  sheet.getRow(5).height = 8;

  // Row 6: Table Header Row
  const headerRow = sheet.getRow(6);
  headerRow.height = 28;
  headers.forEach((header, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = header;
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF064E3B' } };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF064E3B' } },
      bottom: { style: 'medium', color: { argb: 'FF10B981' } },
      left: { style: 'thin', color: { argb: 'FF047857' } },
      right: { style: 'thin', color: { argb: 'FF047857' } },
    };
  });

  // Auto-size columns cleanly
  const widths = computeColumnWidths(headers, rows);
  widths.forEach((width, idx) => {
    sheet.getColumn(idx + 1).width = width;
  });

  // Data Rows (Row 7..)
  const dataStartRow = 7;
  rows.forEach((rowData, rowIdx) => {
    const excelRow = sheet.getRow(dataStartRow + rowIdx);
    excelRow.height = 22;
    const isEvenRow = rowIdx % 2 === 1;

    headers.forEach((header, colIdx) => {
      const cell = excelRow.getCell(colIdx + 1);
      const rawVal = rowData[header];
      const isNoCol = header === 'No';

      if (isNoCol && typeof rawVal === 'number') {
        cell.value = rawVal;
      } else {
        cell.value = safeStudentExcelCell(rawVal ?? '-');
      }

      const strVal = String(cell.value ?? '').trim();
      const isPlaceholder = strVal === '' || strVal === '-';
      const isAccessCodeCol = header === 'Kode Akses';
      const isGenderCol = header === 'Jenis Kelamin';

      // Default typography & zebra fill
      let fontColor = isPlaceholder ? 'FF94A3B8' : 'FF0F172A';
      let fontBold = isNoCol;
      let fontItalic = false;
      let fontName = 'Calibri';
      let fillColor = isEvenRow ? 'FFF8FAFC' : 'FFFFFFFF';

      if (isGenderCol && !isPlaceholder) {
        const lower = strVal.toLowerCase();
        if (lower === 'laki-laki' || lower === 'l') {
          fontColor = 'FF1D4ED8';
          fontBold = true;
        } else if (lower === 'perempuan' || lower === 'p') {
          fontColor = 'FFBE185D';
          fontBold = true;
        }
      }

      if (isAccessCodeCol) {
        if (!isPlaceholder && strVal.toLowerCase() !== 'belum ada') {
          fontName = 'Consolas';
          fontColor = 'FF047857';
          fontBold = true;
          fillColor = 'FFECFDF5';
        } else {
          fontColor = 'FFB45309';
          fontItalic = true;
          fillColor = 'FFFFFBEB';
        }
      }

      cell.font = {
        name: fontName,
        size: 10,
        bold: fontBold,
        italic: fontItalic,
        color: { argb: fontColor },
      };

      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: fillColor },
      };

      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };

      if (LEFT_ALIGN_HEADERS.has(header)) {
        cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: true };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      }

      if (TEXT_FORMAT_HEADERS.has(header)) {
        cell.numFmt = '@';
      }
    });
  });

  const dataEndRow = dataStartRow + rows.length - 1;

  // Enable Excel AutoFilter over the full table header + data range
  sheet.autoFilter = {
    from: { row: 6, column: 1 },
    to: { row: dataEndRow, column: colCount },
  };

  // Summary Footer Row
  const footerRowNum = dataEndRow + 1;
  sheet.mergeCells(`A${footerRowNum}:${lastColLetter}${footerRowNum}`);
  const footerRow = sheet.getRow(footerRowNum);
  footerRow.height = 24;
  const footerCell = sheet.getCell(`A${footerRowNum}`);
  const footerGender =
    stats.male > 0 || stats.female > 0
      ? `  (Laki-laki: ${stats.male}  |  Perempuan: ${stats.female})`
      : '';
  footerCell.value = `Jumlah Total: ${stats.total} Siswa${footerGender}`;
  footerCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF065F46' } };
  footerCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  footerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
  footerCell.border = {
    top: { style: 'medium', color: { argb: 'FF0F766E' } },
    bottom: { style: 'medium', color: { argb: 'FF0F766E' } },
    left: { style: 'thin', color: { argb: 'FF0F766E' } },
    right: { style: 'thin', color: { argb: 'FF0F766E' } },
  };

  // Signature Block for Print-Ready Official Report (when table has >= 4 columns)
  if (colCount >= 4) {
    const sigStart = footerRowNum + 2;
    const leftEndCol = Math.max(2, Math.floor(colCount / 2));
    const rightStartCol = Math.max(leftEndCol + 1, colCount - Math.min(2, colCount - leftEndCol));
    const leftEndLetter = getColumnLetter(leftEndCol);
    const rightStartLetter = getColumnLetter(rightStartCol);

    sheet.mergeCells(`A${sigStart}:${leftEndLetter}${sigStart}`);
    sheet.getCell(`A${sigStart}`).value = 'Mengetahui,';
    sheet.getCell(`A${sigStart}`).font = { name: 'Calibri', size: 10, color: { argb: 'FF334155' } };
    sheet.getCell(`A${sigStart}`).alignment = { horizontal: 'center', vertical: 'middle' };

    const locationPrefix = options.schoolCity?.trim() ? `${options.schoolCity.trim()}, ` : '';
    sheet.mergeCells(`${rightStartLetter}${sigStart}:${lastColLetter}${sigStart}`);
    sheet.getCell(`${rightStartLetter}${sigStart}`).value = safeStudentExcelCell(`${locationPrefix}${exportDateStr}`);
    sheet.getCell(`${rightStartLetter}${sigStart}`).font = { name: 'Calibri', size: 10, color: { argb: 'FF334155' } };
    sheet.getCell(`${rightStartLetter}${sigStart}`).alignment = { horizontal: 'center', vertical: 'middle' };

    sheet.mergeCells(`A${sigStart + 1}:${leftEndLetter}${sigStart + 1}`);
    sheet.getCell(`A${sigStart + 1}`).value = 'Kepala Madrasah';
    sheet.getCell(`A${sigStart + 1}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    sheet.getCell(`A${sigStart + 1}`).alignment = { horizontal: 'center', vertical: 'middle' };

    sheet.mergeCells(`${rightStartLetter}${sigStart + 1}:${lastColLetter}${sigStart + 1}`);
    sheet.getCell(`${rightStartLetter}${sigStart + 1}`).value = 'Wali Kelas / Guru';
    sheet.getCell(`${rightStartLetter}${sigStart + 1}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    sheet.getCell(`${rightStartLetter}${sigStart + 1}`).alignment = { horizontal: 'center', vertical: 'middle' };

    sheet.getRow(sigStart + 2).height = 20;
    sheet.getRow(sigStart + 3).height = 20;

    sheet.mergeCells(`A${sigStart + 4}:${leftEndLetter}${sigStart + 4}`);
    sheet.getCell(`A${sigStart + 4}`).value = '( ___________________________ )';
    sheet.getCell(`A${sigStart + 4}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    sheet.getCell(`A${sigStart + 4}`).alignment = { horizontal: 'center', vertical: 'middle' };

    sheet.mergeCells(`${rightStartLetter}${sigStart + 4}:${lastColLetter}${sigStart + 4}`);
    sheet.getCell(`${rightStartLetter}${sigStart + 4}`).value = options.teacherName
      ? safeStudentExcelCell(options.teacherName)
      : '( ___________________________ )';
    sheet.getCell(`${rightStartLetter}${sigStart + 4}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    sheet.getCell(`${rightStartLetter}${sigStart + 4}`).alignment = { horizontal: 'center', vertical: 'middle' };
  }
}

/**
 * Builds a styled ExcelJS Workbook for student data export.
 * Exported separately from DOM download so both browser export and automated tests share identical logic.
 */
export async function buildStudentsWorkbook(
  rows: ExportRow[],
  options: StudentExcelExportOptions
): Promise<Workbook> {
  const ExcelJSModule = await getExcelJS();
  const ExcelJS =
    (ExcelJSModule as unknown as { default?: typeof ExcelJSModule }).default ?? ExcelJSModule;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = options.teacherName || options.schoolName || 'Portal Guru Cerdas';
  workbook.created = new Date();

  const headers = rows.length > 0 ? Object.keys(rows[0]) : ['No', 'Nama Lengkap'];
  const tabName = sanitizeWorksheetName(options.sheetName || options.className || 'Data Siswa');
  const sheet = workbook.addWorksheet(tabName, {
    views: [{ state: 'frozen', ySplit: 6, showGridLines: true }],
  });

  if (rows.length > 0) {
    populateStudentsWorksheet(sheet, headers, rows, options);
  }

  return workbook;
}

/**
 * Exports student directory data into a professionally styled, print-ready .xlsx file.
 */
export async function exportStudentsToExcel(
  rows: ExportRow[],
  options: StudentExcelExportOptions
): Promise<void> {
  if (!rows || rows.length === 0) {
    return;
  }

  const workbook = await buildStudentsWorkbook(rows, options);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const baseName = options.fileName.replace(/\.xlsx$/i, '');
  anchor.href = url;
  anchor.download = sanitizeFilename(`${baseName}.xlsx`);
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
