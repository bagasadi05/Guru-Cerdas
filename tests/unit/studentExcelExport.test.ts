import { describe, it, expect } from 'vitest';
import {
  buildStudentsWorkbook,
  deriveStatsFromRows,
  formatIndonesianFullDate,
  safeStudentExcelCell,
  sanitizeWorksheetName,
} from '../../src/utils/studentExcelExport';

describe('studentExcelExport', () => {
  it('sanitizes formula-injection strings while preserving single-dash empty placeholders', () => {
    expect(safeStudentExcelCell('-')).toBe('-');
    expect(safeStudentExcelCell('=CMD()')).toBe("'=CMD()");
    expect(safeStudentExcelCell('+1+1')).toBe("'+1+1");
    expect(safeStudentExcelCell('-10')).toBe("'-10");
    expect(safeStudentExcelCell('@admin')).toBe("'@admin");
    expect(safeStudentExcelCell('ADHYASTHA ALSYAZANI')).toBe('ADHYASTHA ALSYAZANI');
  });

  it('formats ISO dates in Indonesian and sanitizes worksheet names to <= 31 chars', () => {
    expect(formatIndonesianFullDate('2026-12-17')).toBe('17 Desember 2026');
    expect(sanitizeWorksheetName('Data Siswa: Kelas 3A / [2026] Sangat Panjang')).toHaveLength(31);
    expect(sanitizeWorksheetName('Data Siswa: Kelas 3A')).toBe('Data Siswa Kelas 3A');
  });

  it('derives accurate student gender and access-code counts from export rows', () => {
    const stats = deriveStatsFromRows([
      { No: 1, 'Nama Lengkap': 'Siswa 1', 'Jenis Kelamin': 'Laki-laki', 'Kode Akses': '2H4R2K' },
      { No: 2, 'Nama Lengkap': 'Siswa 2', 'Jenis Kelamin': 'Perempuan', 'Kode Akses': 'Belum Ada' },
      { No: 3, 'Nama Lengkap': 'Siswa 3', 'Jenis Kelamin': 'Perempuan', 'Kode Akses': 'MUUXV2' },
    ]);
    expect(stats).toEqual({ total: 3, male: 1, female: 2, withAccessCode: 2 });
  });

  it('builds a styled ExcelJS workbook with header banner, freeze pane, text NISN format, auto-width, and A4 page setup', async () => {
    const rows = [
      {
        No: 1,
        'Nama Lengkap': 'BENING EMBUN PUTRI WIDJAYA',
        'Jenis Kelamin': 'Perempuan',
        NIS: '-',
        NISN: '0171798699',
        'Tanggal Lahir': '-',
        Kelas: 'Kelas 3A',
        'Nama Orang Tua': '-',
        'No. WhatsApp Orang Tua': '081234567890',
        'Kode Akses': 'NYJ5A6',
      },
      {
        No: 2,
        'Nama Lengkap': 'ADHYASTHA ALSYAZANI',
        'Jenis Kelamin': 'Laki-laki',
        NIS: '-',
        NISN: '3171926122',
        'Tanggal Lahir': '-',
        Kelas: 'Kelas 3A',
        'Nama Orang Tua': '-',
        'No. WhatsApp Orang Tua': '-',
        'Kode Akses': 'Belum Ada',
      },
    ];

    const workbook = await buildStudentsWorkbook(rows, {
      fileName: 'Data_Siswa_Kelas_3A',
      sheetName: 'Data Siswa - Kelas 3A',
      className: 'Kelas 3A',
      schoolName: 'MI Al Irsyad Kota Madiun',
      teacherName: 'Bagas Riyadi, S.Pd',
      semesterLabel: 'Ganjil',
      academicYear: '2026/2027',
      exportDateIso: '2026-12-17',
    });

    const sheet = workbook.worksheets[0];
    expect(sheet).toBeDefined();
    expect(sheet.name).toBe('Data Siswa - Kelas 3A');

    // Banner, title, metadata, and stats rows
    expect(sheet.getCell('A1').value).toBe('MI AL IRSYAD KOTA MADIUN');
    expect(sheet.getCell('A2').value).toBe('DAFTAR DATA SISWA — KELAS 3A');
    expect(String(sheet.getCell('A3').value)).toContain('2026/2027');
    expect(String(sheet.getCell('A3').value)).toContain('Bagas Riyadi, S.Pd');
    expect(String(sheet.getCell('A4').value)).toContain('Total Siswa: 2');
    expect(String(sheet.getCell('A4').value)).toContain('Kode Akses Aktif: 1/2');

    // Freeze pane at row 6 & AutoFilter configured
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 6 });
    expect(sheet.autoFilter).toBeDefined();

    // Preserves leading zeros on NISN and WhatsApp with '@' text format
    expect(sheet.getCell('E7').value).toBe('0171798699');
    expect(sheet.getCell('E7').numFmt).toBe('@');
    expect(sheet.getCell('I7').value).toBe('081234567890');
    expect(sheet.getCell('I7').numFmt).toBe('@');

    // Column widths are explicitly computed (never undefined)
    expect(sheet.getColumn(1).width).toBeGreaterThanOrEqual(6);
    expect(sheet.getColumn(2).width).toBeGreaterThanOrEqual(28);
    expect(sheet.getColumn(5).width).toBeGreaterThanOrEqual(16);

    // Print setup is A4 landscape fit-to-1-page-wide
    expect(sheet.pageSetup.paperSize).toBe(9);
    expect(sheet.pageSetup.orientation).toBe('landscape');
    expect(sheet.pageSetup.fitToPage).toBe(true);
    expect(sheet.pageSetup.fitToWidth).toBe(1);
    expect(sheet.pageSetup.printTitlesRow).toBe('1:6');
  });
});
