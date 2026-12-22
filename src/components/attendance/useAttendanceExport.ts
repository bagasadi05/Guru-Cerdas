/**
 * @fileoverview useAttendanceExport — Export attendance data to PDF/Excel
 *
 * Extracted from useAttendance.ts to reduce complexity.
 * Handles export modal state, data fetching, and PDF/Excel generation.
 */

import { useState, useEffect } from 'react';
import type { CellHookData, RowInput } from 'jspdf-autotable';
import { supabase } from '../../services/supabase';
import { useToast } from '../../hooks/useToast';
import { AttendanceStatus, StudentRow, ClassRow, AttendanceRow } from '../../types';
import { getAutoTable, getJsPDF } from '../../utils/dynamicImports';
import {
  exportAttendanceToExcel,
  exportSemesterAttendanceToExcel,
  getSemesterMonths,
  sanitizeExportFileName,
} from '../../utils/exportUtils';
import { addPdfHeader, ensureLogosLoaded } from '../../utils/pdfHeaderUtils';
import { fetchAllPages } from '../../utils/fetchAllPages';

const STUDENT_ID_CHUNK_SIZE = 150;
const EXPORT_MONTH_REGEX = /^\d{4}-\d{2}$/;

/** Format YYYY-MM menggunakan waktu lokal agar tidak mundur 1 bulan saat jam 00:00-06:59 WIB */
function getLocalYearMonth(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

interface ExportData {
  students: StudentRow[];
  attendance: AttendanceRow[];
  classes: ClassRow[];
  teacherNameMap: Map<string, string>;
}

interface ExportSemester {
  id: string;
  start_date: string;
  end_date: string;
  semester_number?: number;
  academic_years?: { name?: string | null } | null;
}

type JsPdfWithAutoTable = { lastAutoTable?: { finalY?: number } };

/** Format tanggal export: 15-08-2026 (DD-MM-YYYY) */
function formatExportDate(d: Date = new Date()): string {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}-${month}-${d.getFullYear()}`;
}

/** Nama file export mengikuti kelas terpilih: Kelas_Bulan_tanggal */
function buildExportFileName(classes: { name: string }[], _period: 'monthly' | 'semester', monthOrLabel: string): string {
  const dateStr = formatExportDate();
  const safeMonthPart = (monthOrLabel || 'PERIODE')
    .replace(/[^a-zA-Z0-9-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'PERIODE';

  if (classes.length === 1) {
    const safeName = classes[0].name.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase();
    return sanitizeExportFileName(`${safeName || 'Kelas'}_${safeMonthPart}_${dateStr}`);
  }
  return sanitizeExportFileName(`SEMUA_KELAS_${safeMonthPart}_${dateStr}`);
}

export const useAttendanceExport = (
  user: { id: string; name?: string } | null,
  attendanceClasses: ClassRow[],
  semesters: ExportSemester[],
  activeSemester: ExportSemester | null,
  signatureCity?: string,
) => {
  const toast = useToast();
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportMonth, setExportMonth] = useState(() => getLocalYearMonth());
  const [selectedExportClasses, setSelectedExportClasses] = useState<string[]>([]);
  const [exportPeriod, setExportPeriod] = useState<'monthly' | 'semester'>('monthly');
  const [exportSemesterId, setExportSemesterId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (activeSemester && !exportSemesterId) {
      setExportSemesterId(activeSemester.id);
    }
  }, [activeSemester, exportSemesterId]);

  const fetchAttendanceDataForExport = async (): Promise<ExportData | null> => {
    if (!user) return null;
    let startDate: string, endDate: string;

    if (exportPeriod === 'monthly') {
      if (!EXPORT_MONTH_REGEX.test(exportMonth)) {
        throw new Error('Format bulan export tidak valid (gunakan YYYY-MM).');
      }
      const [year, monthNum] = exportMonth.split('-').map(Number);
      if (!year || !monthNum || monthNum < 1 || monthNum > 12) {
        throw new Error('Bulan export tidak valid.');
      }
      startDate = `${year}-${String(monthNum).padStart(2, '0')}-01`;
      endDate = `${year}-${String(monthNum).padStart(2, '0')}-${String(new Date(year, monthNum, 0).getDate()).padStart(2, '0')}`;
    } else {
      const semester = semesters.find(s => s.id === exportSemesterId);
      if (!semester) throw new Error('Semester tidak valid');
      startDate = semester.start_date;
      endDate = semester.end_date;
    }

    const exportClasses = selectedExportClasses.length === 0
      ? attendanceClasses
      : attendanceClasses.filter((classRow) => selectedExportClasses.includes(classRow.id));

    if (exportClasses.length === 0) {
      return { students: [], attendance: [], classes: [], teacherNameMap: new Map() };
    }

    const classIds = exportClasses.map((classRow) => classRow.id);

    // Ambil seluruh siswa kelas terpilih dengan paginasi (PostgREST membatasi 1000 baris per request)
    const studentRows = await fetchAllPages<StudentRow>((from, to) =>
      supabase
        .from('students')
        .select('id, name, class_id, user_id')
        .in('class_id', classIds)
        .is('deleted_at', null)
        .order('id')
        .range(from, to)
    );

    const studentIds = studentRows.map((s) => s.id);
    if (studentIds.length === 0) {
      return { students: [], attendance: [], classes: [], teacherNameMap: new Map() };
    }

    // Pecah studentIds per chunk + paginasi fetchAllPages agar tidak pernah terpotong batas 1000 baris / panjang URL
    type RawAttendanceExportRow = {
      id: string;
      student_id: string;
      date: string;
      status: AttendanceStatus;
      official_status?: AttendanceStatus | null;
      teacher_status?: AttendanceStatus | null;
    };

    const rawAttendanceRows: RawAttendanceExportRow[] = [];
    for (let idx = 0; idx < studentIds.length; idx += STUDENT_ID_CHUNK_SIZE) {
      const idChunk = studentIds.slice(idx, idx + STUDENT_ID_CHUNK_SIZE);
      const chunkRows = await fetchAllPages<RawAttendanceExportRow>((from, to) =>
        supabase
          .from('attendance')
          .select('id, student_id, date, status, official_status, teacher_status')
          .in('student_id', idChunk)
          .gte('date', startDate)
          .lte('date', endDate)
          .is('deleted_at', null)
          .order('id')
          .range(from, to)
      );
      rawAttendanceRows.push(...chunkRows);
    }

    // Prioritaskan status resmi wali kelas (official_status) -> teacher_status -> status asli
    const attendanceRows = rawAttendanceRows.map((row) => ({
      ...row,
      status: (row.official_status || row.teacher_status || row.status) as AttendanceStatus,
    })) as unknown as AttendanceRow[];

    const classRows = exportClasses;
    const classMap = new Map(classRows.map(c => [c.id, { name: c.name }]));
    const studentsWithClasses = studentRows.map((s: StudentRow) => ({
      ...s,
      classes: s.class_id ? (classMap.get(s.class_id) || null) : null
    }));

    // Fetch homeroom teacher names for exported classes
    const teacherNameMap = new Map<string, string>();
    const teacherUserIds = Array.from(new Set(
      exportClasses.flatMap(c => [c.wali_kelas_id, c.user_id]).filter(Boolean) as string[]
    ));

    if (teacherUserIds.length > 0) {
      const { data: roleRows, error: roleError } = await supabase
        .from('user_roles')
        .select('user_id, full_name')
        .in('user_id', teacherUserIds);
      if (roleError) throw roleError;
      (roleRows || []).forEach(r => {
        if (r.user_id && r.full_name) {
          teacherNameMap.set(r.user_id, r.full_name);
        }
      });
    }

    const { data: tcaRows, error: tcaError } = await supabase
      .from('teacher_class_assignments')
      .select('class_id, teacher_user_id, semester_id')
      .in('class_id', classIds)
      .eq('assignment_role', 'homeroom')
      .is('deleted_at', null);
    if (tcaError) throw tcaError;

    if (tcaRows && tcaRows.length > 0) {
      const targetSemesterId = exportPeriod === 'semester' ? exportSemesterId : activeSemester?.id;
      const tcaUserIds = Array.from(new Set(tcaRows.map(t => t.teacher_user_id).filter(Boolean) as string[]));
      if (tcaUserIds.length > 0) {
        const { data: tcaRoleRows, error: tcaRoleError } = await supabase
          .from('user_roles')
          .select('user_id, full_name')
          .in('user_id', tcaUserIds);
        if (tcaRoleError) throw tcaRoleError;
        const tcaMap = new Map((tcaRoleRows || []).map(r => [r.user_id, r.full_name]));
        // Isi fallback dulu, lalu timpa dengan penugasan semester target agar akurat
        tcaRows.forEach(t => {
          if (t.class_id && t.teacher_user_id && tcaMap.get(t.teacher_user_id) && !teacherNameMap.has(t.class_id)) {
            teacherNameMap.set(t.class_id, tcaMap.get(t.teacher_user_id)!);
          }
        });
        if (targetSemesterId) {
          tcaRows
            .filter(t => t.semester_id === targetSemesterId)
            .forEach(t => {
              if (t.class_id && t.teacher_user_id && tcaMap.get(t.teacher_user_id)) {
                teacherNameMap.set(t.class_id, tcaMap.get(t.teacher_user_id)!);
              }
            });
        }
      }
    }

    return { students: studentsWithClasses, attendance: attendanceRows, classes: classRows, teacherNameMap };
  };

  const handleExport = async (format: 'pdf' | 'excel', schoolName: string, cityOverride?: string) => {
    setIsExporting(true);
    toast.info(`Membuat laporan ${format.toUpperCase()}...`);
    try {
      const resolvedCity = (cityOverride ?? signatureCity ?? '').trim();
      const data = await fetchAttendanceDataForExport();
      if (!data || !data.students || data.students.length === 0) {
        toast.warning('Tidak ada data untuk periode yang dipilih.');
        return;
      }

      const { students, attendance, classes, teacherNameMap } = data;

      let exportTitle = '';
      if (exportPeriod === 'monthly') {
        const [year, monthNum] = exportMonth.split('-').map(Number);
        const monthName = new Date(year, monthNum - 1).toLocaleString('id-ID', { month: 'long' });
        exportTitle = `Absensi ${monthName} ${year}`;
      } else {
        const semester = semesters.find(s => s.id === exportSemesterId);
        exportTitle = `Absensi Semester ${semester?.semester_number === 1 ? 'Ganjil' : 'Genap'} ${semester?.academic_years?.name || ''}`;
      }

      let studentsByClass = classes.map((c: ClassRow) => {
        const teacherName = teacherNameMap.get(c.id)
          || (c.wali_kelas_id ? teacherNameMap.get(c.wali_kelas_id) : undefined)
          || (c.user_id ? teacherNameMap.get(c.user_id) : undefined)
          || (user?.name && user.name !== 'Guru' ? user.name : '');

        return {
          ...c,
          teacherName,
          students: students.filter((s: StudentRow) => s.class_id === c.id).sort((a: StudentRow, b: StudentRow) => a.name.localeCompare(b.name))
        };
      }).filter((c) => c.students.length > 0);

      if (selectedExportClasses.length > 0) {
        studentsByClass = studentsByClass.filter((c) => selectedExportClasses.includes(c.id));
      }

      if (studentsByClass.length === 0) {
        toast.warning('Tidak ada data siswa untuk kelas yang dipilih.');
        return;
      }

      if (exportPeriod === 'monthly' && format === 'pdf') {
        await ensureLogosLoaded();
        const [year, monthNum] = exportMonth.split('-').map(Number);
        const daysInMonth = new Date(year, monthNum, 0).getDate();
        const monthName = new Date(year, monthNum - 1).toLocaleString('id-ID', { month: 'long' });
        const acadYearStart = monthNum >= 7 ? year : year - 1;
        const academicYear = `${acadYearStart}/${acadYearStart + 1}`;

        const { default: jsPDF } = await getJsPDF();
        const { default: autoTable } = await getAutoTable();
        const doc = new jsPDF({ orientation: 'landscape' });
        const pageHeight = doc.internal.pageSize.getHeight();
        const pageWidth = doc.internal.pageSize.getWidth();
        const attendanceMap = new Map<string, Map<string, AttendanceStatus>>();
        attendance.forEach((r: AttendanceRow) => {
          const stdMap = attendanceMap.get(r.student_id) || new Map<string, AttendanceStatus>();
          stdMap.set(r.date, r.status as AttendanceStatus);
          attendanceMap.set(r.student_id, stdMap);
        });

        let isFirstClass = true;

        for (const classData of studentsByClass) {
          if (!isFirstClass) doc.addPage('landscape');
          isFirstClass = false;

          const cleanClassName = classData.name.trim().replace(/^kelas\s+/i, '');
          const titleText = `DAFTAR HADIR KELAS ${cleanClassName.toUpperCase()}`;
          const subText = `BULAN: ${monthName.toUpperCase()} ${year} - TAHUN PELAJARAN ${academicYear}`;
          const headerY = addPdfHeader(doc, { schoolName, orientation: 'landscape' });
          const pageWidthHeader = doc.internal.pageSize.getWidth();
          doc.setFontSize(11);
          doc.setFont('helvetica', 'bold');
          doc.text(titleText, pageWidthHeader / 2, headerY - 1, { align: 'center' });
          doc.setFontSize(8.5);
          doc.setFont('helvetica', 'normal');
          doc.text(subText, pageWidthHeader / 2, headerY + 3.5, { align: 'center' });

          // Garis pemisah kelas
          doc.setDrawColor(15, 118, 110);
          doc.setLineWidth(0.4);
          doc.line(14, headerY + 6.5, pageWidthHeader - 14, headerY + 6.5);
          doc.setDrawColor(0, 0, 0);



          const tableHead = [
            [
              { content: 'NO', rowSpan: 2, styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [51, 65, 85] } },
              { content: 'NAMA LENGKAP', rowSpan: 2, styles: { halign: 'left' as const, valign: 'middle' as const, fillColor: [51, 65, 85] } },
              { content: 'TANGGAL', colSpan: daysInMonth, styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [245, 158, 11] } },
              { content: 'JUMLAH', colSpan: 4, styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [2, 132, 199] } },
            ],
            [
              ...Array.from({ length: daysInMonth }, (_, i) => ({
                content: String(i + 1),
                styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [253, 230, 138], textColor: [15, 23, 42] }
              })),
              { content: 'S', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [186, 230, 253], textColor: [15, 23, 42] } },
              { content: 'I', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [186, 230, 253], textColor: [15, 23, 42] } },
              { content: 'A', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [186, 230, 253], textColor: [15, 23, 42] } },
              { content: 'H', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [186, 230, 253], textColor: [15, 23, 42] } },
            ]
          ];

          const rows = classData.students.map((student: StudentRow, index: number) => {
            const stdMap = attendanceMap.get(student.id);
            const rowData: string[] = [String(index + 1), student.name];
            let h = 0, s = 0, izin = 0, a = 0;

            for (let day = 1; day <= daysInMonth; day++) {
              const dateStr = `${year}-${String(monthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const status = stdMap?.get(dateStr);
              if (status === 'Hadir') { rowData.push('H'); h++; }
              else if (status === 'Sakit') { rowData.push('S'); s++; }
              else if (status === 'Izin') { rowData.push('I'); izin++; }
              else if (status === 'Alpha') { rowData.push('A'); a++; }
              else { rowData.push(''); }
            }

            rowData.push(String(s), String(izin), String(a), String(h));
            return rowData;
          });

          autoTable(doc, {
            head: tableHead as RowInput[],
            body: rows,
            startY: headerY + 8.5,
            showHead: 'everyPage',
            margin: { top: 12, bottom: 55, left: 10, right: 10 },
            styles: { fontSize: 6.2, cellPadding: 0.45, halign: 'center' },
            columnStyles: {
              0: { cellWidth: 7, halign: 'center' },
              1: { halign: 'left', fontStyle: 'bold', cellWidth: 46 }
            },
            alternateRowStyles: { fillColor: [248, 250, 252] },
            didParseCell: (data: CellHookData) => {
              if (data.section === 'body') {
                const colIdx = data.column.index;
                const val = String(data.cell.raw || '');
                // Kolom tanggal
                if (colIdx >= 2 && colIdx < 2 + daysInMonth) {
                  if (val === 'H') {
                    data.cell.styles.textColor = [21, 128, 61];
                    data.cell.styles.fontStyle = 'bold';
                  } else if (val === 'S') {
                    data.cell.styles.textColor = [180, 83, 9];
                    data.cell.styles.fillColor = [254, 243, 199];
                    data.cell.styles.fontStyle = 'bold';
                  } else if (val === 'I') {
                    data.cell.styles.textColor = [29, 78, 216];
                    data.cell.styles.fillColor = [219, 234, 254];
                    data.cell.styles.fontStyle = 'bold';
                  } else if (val === 'A') {
                    data.cell.styles.textColor = [185, 28, 28];
                    data.cell.styles.fillColor = [254, 226, 226];
                    data.cell.styles.fontStyle = 'bold';
                  }
                }
                // Kolom jumlah (S, I, A, H)
                else if (colIdx >= 2 + daysInMonth) {
                  data.cell.styles.fontStyle = 'bold';
                  data.cell.styles.fillColor = [240, 249, 255];
                  if (colIdx === 2 + daysInMonth) data.cell.styles.textColor = [180, 83, 9];
                  else if (colIdx === 2 + daysInMonth + 1) data.cell.styles.textColor = [29, 78, 216];
                  else if (colIdx === 2 + daysInMonth + 2) data.cell.styles.textColor = [185, 28, 28];
                  else if (colIdx === 2 + daysInMonth + 3) data.cell.styles.textColor = [21, 128, 61];
                }
              }
            },
            didDrawPage: () => {
              doc.setFontSize(8);
              doc.setTextColor(100);
              doc.text(`Dicetak dari ${schoolName} pada ${new Date().toLocaleDateString('id-ID')}`, 14, pageHeight - 6);
              doc.text(`Halaman ${doc.internal.pages!.length - 1}`, pageWidth - 25, pageHeight - 6);
            }
          });

          // Tanda Tangan Wali Kelas — langsung di bawah tabel pada halaman akhir tabel (tidak akan yatim)
          const finalY = (doc as unknown as JsPdfWithAutoTable).lastAutoTable?.finalY || (headerY + 20);
          const rightColX = pageWidth - 60;
          const printDateStr = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

          const signatureDateText = resolvedCity ? `${resolvedCity}, ${printDateStr}` : printDateStr;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9);
          doc.setTextColor(0, 0, 0);
          doc.text(signatureDateText, rightColX, finalY + 6, { align: 'center' });
          doc.text('Mengetahui,', rightColX, finalY + 10.5, { align: 'center' });
          doc.text(`Wali Kelas ${cleanClassName}`, rightColX, finalY + 15, { align: 'center' });

          const teacherDisplay = classData.teacherName?.trim() ? classData.teacherName.trim() : '....................................';

          doc.setFont('helvetica', 'bold');
          doc.text(`( ${teacherDisplay} )`, rightColX, finalY + 33, { align: 'center' });
        }

        const fileName = sanitizeExportFileName(buildExportFileName(studentsByClass, 'monthly', exportMonth));
        doc.save(`${fileName}.pdf`);
        toast.success('Laporan PDF berhasil diunduh!');
      } else if (exportPeriod === 'semester' && format === 'pdf') {
        await ensureLogosLoaded();
        const { default: jsPDF } = await getJsPDF();
        const { default: autoTable } = await getAutoTable();
        const doc = new jsPDF({ orientation: 'landscape' });
        const pageHeight = doc.internal.pageSize.getHeight();
        const pageWidth = doc.internal.pageSize.getWidth();
        let isFirstClass = true;

        const semester = semesters.find(s => s.id === exportSemesterId);
        const resolvedMonths = getSemesterMonths(
          attendance,
          exportTitle,
          semester?.start_date,
          semester?.end_date
        );

        const totalMonthCols = resolvedMonths.length * 4;
        const totalStartCol = 2 + totalMonthCols;

        const attendanceByStudent = new Map<string, AttendanceRow[]>();
        attendance.forEach((a: AttendanceRow) => {
          const list = attendanceByStudent.get(a.student_id) || [];
          list.push(a);
          attendanceByStudent.set(a.student_id, list);
        });

        for (const classData of studentsByClass) {
          if (!isFirstClass) doc.addPage('landscape');
          isFirstClass = false;

          const cleanClassName = classData.name.trim().replace(/^kelas\s+/i, '');
          const titleText = `REKAPITULASI KEHADIRAN SISWA - KELAS ${cleanClassName.toUpperCase()}`;
          const subText = `${exportTitle.toUpperCase()} • ${schoolName || '-'}`;
          const headerY = addPdfHeader(doc, { schoolName, orientation: 'landscape' });
          const pageWidthHeader2 = doc.internal.pageSize.getWidth();
          doc.setFontSize(11);
          doc.setFont('helvetica', 'bold');
          doc.text(titleText, pageWidthHeader2 / 2, headerY - 1, { align: 'center' });
          doc.setFontSize(8.5);
          doc.setFont('helvetica', 'normal');
          doc.text(subText, pageWidthHeader2 / 2, headerY + 3.5, { align: 'center' });

          // Garis pemisah kelas
          doc.setDrawColor(15, 118, 110);
          doc.setLineWidth(0.4);
          doc.line(10, headerY + 6.5, pageWidthHeader2 - 10, headerY + 6.5);
          doc.setDrawColor(0, 0, 0);

          const tableHead = [
            [
              { content: 'NO', rowSpan: 2, styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [51, 65, 85] } },
              { content: 'NAMA LENGKAP', rowSpan: 2, styles: { halign: 'left' as const, valign: 'middle' as const, fillColor: [51, 65, 85] } },
              ...resolvedMonths.map((m) => ({
                content: m.label.toUpperCase(),
                colSpan: 4,
                styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [245, 158, 11] }
              })),
              {
                content: 'TOTAL SEMESTER',
                colSpan: 5,
                styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [2, 132, 199] }
              }
            ],
            [
              ...resolvedMonths.flatMap(() => [
                { content: 'S', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [254, 243, 199], textColor: [180, 83, 9] } },
                { content: 'I', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [219, 234, 254], textColor: [29, 78, 216] } },
                { content: 'A', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [254, 226, 226], textColor: [185, 28, 28] } },
                { content: 'H', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [220, 252, 231], textColor: [21, 128, 61] } },
              ]),
              { content: 'S', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [224, 242, 254], textColor: [180, 83, 9] } },
              { content: 'I', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [224, 242, 254], textColor: [29, 78, 216] } },
              { content: 'A', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [224, 242, 254], textColor: [185, 28, 28] } },
              { content: 'H', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [224, 242, 254], textColor: [21, 128, 61] } },
              { content: '%', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [224, 242, 254], textColor: [3, 105, 161] } },
            ]
          ];

          const rows = classData.students.map((student: StudentRow, index: number) => {
            const studentAttendance = attendanceByStudent.get(student.id) || [];
            const rowData: string[] = [String(index + 1), student.name];
            let totalH = 0, totalS = 0, totalI = 0, totalA = 0;

            resolvedMonths.forEach((m) => {
              const monthRecords = studentAttendance.filter((a: AttendanceRow) => a.date?.startsWith(m.key));
              const h = monthRecords.filter((a: AttendanceRow) => a.status === 'Hadir').length;
              const s = monthRecords.filter((a: AttendanceRow) => a.status === 'Sakit').length;
              const i = monthRecords.filter((a: AttendanceRow) => a.status === 'Izin').length;
              const a = monthRecords.filter((a: AttendanceRow) => a.status === 'Alpha').length;

              totalH += h;
              totalS += s;
              totalI += i;
              totalA += a;

              rowData.push(
                s > 0 ? String(s) : '-',
                i > 0 ? String(i) : '-',
                a > 0 ? String(a) : '-',
                h > 0 ? String(h) : '-'
              );
            });

            const totalDays = totalH + totalS + totalI + totalA;
            const percentage = totalDays > 0 ? `${Math.round((totalH / totalDays) * 100)}%` : '-';

            rowData.push(
              String(totalS),
              String(totalI),
              String(totalA),
              String(totalH),
              percentage
            );

            return rowData;
          });

          autoTable(doc, {
            head: tableHead as RowInput[],
            body: rows,
            startY: headerY + 8.5,
            showHead: 'everyPage',
            margin: { top: 12, bottom: 55, left: 10, right: 10 },
            styles: { fontSize: 6.5, cellPadding: 0.8, halign: 'center' },
            columnStyles: {
              0: { cellWidth: 8, halign: 'center' },
              1: { halign: 'left', fontStyle: 'bold', cellWidth: 44 }
            },
            alternateRowStyles: { fillColor: [248, 250, 252] },
            didParseCell: (data: CellHookData) => {
              if (data.section === 'body') {
                const colIdx = data.column.index;
                const val = String(data.cell.raw || '');
                if (colIdx >= 2 && colIdx < totalStartCol) {
                  const subIdx = (colIdx - 2) % 4;
                  if (subIdx === 0 && val !== '-') {
                    data.cell.styles.textColor = [180, 83, 9];
                    data.cell.styles.fillColor = [254, 243, 199];
                    data.cell.styles.fontStyle = 'bold';
                  } else if (subIdx === 1 && val !== '-') {
                    data.cell.styles.textColor = [29, 78, 216];
                    data.cell.styles.fillColor = [219, 234, 254];
                    data.cell.styles.fontStyle = 'bold';
                  } else if (subIdx === 2 && val !== '-') {
                    data.cell.styles.textColor = [185, 28, 28];
                    data.cell.styles.fillColor = [254, 226, 226];
                    data.cell.styles.fontStyle = 'bold';
                  } else if (subIdx === 3 && val !== '-') {
                    data.cell.styles.textColor = [21, 128, 61];
                  }
                } else if (colIdx >= totalStartCol) {
                  data.cell.styles.fontStyle = 'bold';
                  data.cell.styles.fillColor = [240, 249, 255];
                  if (colIdx === totalStartCol) data.cell.styles.textColor = [180, 83, 9];
                  else if (colIdx === totalStartCol + 1) data.cell.styles.textColor = [29, 78, 216];
                  else if (colIdx === totalStartCol + 2) data.cell.styles.textColor = [185, 28, 28];
                  else if (colIdx === totalStartCol + 3) data.cell.styles.textColor = [21, 128, 61];
                  else if (colIdx === totalStartCol + 4) data.cell.styles.textColor = [2, 132, 199];
                }
              }
            },
            didDrawPage: () => {
              doc.setFontSize(8);
              doc.setTextColor(100);
              doc.text(`Dicetak dari ${schoolName} pada ${new Date().toLocaleDateString('id-ID')}`, 10, pageHeight - 6);
              doc.text(`Halaman ${doc.internal.pages!.length - 1}`, pageWidth - 25, pageHeight - 6);
            }
          });

          // Tanda Tangan Wali Kelas — langsung di bawah tabel pada halaman akhir tabel
          const finalY = (doc as unknown as JsPdfWithAutoTable).lastAutoTable?.finalY || (headerY + 20);
          const rightColX = pageWidth - 60;
          const printDateStr = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

          const signatureDateText = resolvedCity ? `${resolvedCity}, ${printDateStr}` : printDateStr;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9);
          doc.setTextColor(0, 0, 0);
          doc.text(signatureDateText, rightColX, finalY + 6, { align: 'center' });
          doc.text('Mengetahui,', rightColX, finalY + 10.5, { align: 'center' });
          doc.text(`Wali Kelas ${cleanClassName}`, rightColX, finalY + 15, { align: 'center' });

          const teacherDisplay = classData.teacherName?.trim() ? classData.teacherName.trim() : '....................................';

          doc.setFont('helvetica', 'bold');
          doc.text(`( ${teacherDisplay} )`, rightColX, finalY + 33, { align: 'center' });
        }

        const fileName = sanitizeExportFileName(buildExportFileName(studentsByClass, 'semester', exportTitle.replace(/\s+/g, '_')));
        doc.save(`${fileName}.pdf`);
        toast.success('Laporan PDF berhasil diunduh!');
      } else if (format === 'excel') {
        if (exportPeriod === 'monthly') {
          const year = parseInt(exportMonth.slice(0, 4), 10);
          const monthNum = parseInt(exportMonth.slice(5, 7), 10);
          const daysInMonth = new Date(year, monthNum, 0).getDate();
          const monthName = new Date(year, monthNum - 1).toLocaleString('id-ID', { month: 'long' });

          await exportAttendanceToExcel(
            studentsByClass,
            attendance,
            monthName,
            year,
            monthNum,
            daysInMonth,
            buildExportFileName(studentsByClass, 'monthly', exportMonth),
            schoolName || 'MI AL IRSYAD KOTA MADIUN',
            resolvedCity || undefined
          );
        } else {
          const semester = semesters.find(s => s.id === exportSemesterId);
          const resolvedMonths = getSemesterMonths(
            attendance,
            exportTitle,
            semester?.start_date,
            semester?.end_date
          );

          await exportSemesterAttendanceToExcel(
            studentsByClass,
            attendance,
            exportTitle,
            buildExportFileName(studentsByClass, 'semester', exportTitle.replace(/\s+/g, '_')),
            schoolName || 'MI AL IRSYAD KOTA MADIUN',
            resolvedMonths,
            resolvedCity || undefined
          );
        }
        toast.success('Laporan Excel berhasil diunduh!');
      }
    } catch (err: unknown) {
      toast.error(`Gagal mengekspor laporan: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsExporting(false);
      setIsExportModalOpen(false);
    }
  };

  return {
    isExportModalOpen,
    setIsExportModalOpen,
    exportMonth,
    setExportMonth,
    selectedExportClasses,
    setSelectedExportClasses,
    exportPeriod,
    setExportPeriod,
    exportSemesterId,
    setExportSemesterId,
    isExporting,
    handleExport,
  };
};
