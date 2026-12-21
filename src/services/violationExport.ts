/**
 * Service for exporting student violation data.
 * Supports PDF (Formal Report) and Excel (Structured Data).
 */

import { getAutoTable, getJsPDF, getXLSX } from '../utils/dynamicImports';
import { ViolationRow } from '../components/pages/student/types';
import { addPdfHeader, ensureLogosLoaded } from '../utils/pdfHeaderUtils';
import { buildExportFileName } from '../utils/exportUtils';

interface ViolationExportOptions {
    studentName: string;
    className?: string; // Optional if not provided
    schoolName: string;
    violations: ViolationRow[];
    teacherName?: string;
    studentNameById?: Record<string, string>;
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export const safeExcelCell = (value: unknown): string | number => {
    if (typeof value === 'number') return value;
    const str = value === null || value === undefined ? '' : String(value);
    if (FORMULA_PREFIX_RE.test(str) || FORMULA_PREFIX_RE.test(str.trimStart())) {
        return `'${str}`;
    }
    return str;
};

const parseLocalDate = (dateStr: string): Date => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
    if (match) {
        return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    }
    return new Date(dateStr);
};

const sanitizeFilePart = (value: string): string =>
    value.replace(/[/\\:*?"<>|]/g, '_').replace(/\s+/g, '_').trim();

const formatExportDate = () =>
    new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });

const getTotalViolationPoints = (violations: ViolationRow[]) =>
    violations.reduce((sum, violation) => sum + violation.points, 0);

const getTeacherSignatureText = (teacherName?: string) =>
    teacherName?.trim() ? `(${teacherName.trim()})` : '(___________________)';

const addSignatureBlocks = (
    doc: {
        setFontSize: (size: number) => void;
        setFont: (fontName: string, fontStyle: string) => void;
        text: (text: string, x: number, y: number, options?: { align?: 'center' | 'left' | 'right' }) => void;
        line: (x1: number, y1: number, x2: number, y2: number) => void;
    },
    pageWidth: number,
    signatureY: number,
    teacherName?: string
) => {
    const lineWidth = 60;
    const leftX = 50;
    const rightX = pageWidth - 50;
    const signatureLineY = signatureY + 30;

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');

    doc.text('Mengetahui,', leftX, signatureY, { align: 'center' });
    doc.text('Orang Tua/Wali', leftX, signatureY + 5, { align: 'center' });
    doc.line(leftX - lineWidth / 2, signatureLineY, leftX + lineWidth / 2, signatureLineY);

    doc.text('Mengetahui,', rightX, signatureY, { align: 'center' });
    doc.text('Wali Kelas', rightX, signatureY + 5, { align: 'center' });
    doc.line(rightX - lineWidth / 2, signatureLineY, rightX + lineWidth / 2, signatureLineY);

    doc.setFontSize(9);
    doc.text('(___________________)', leftX, signatureLineY + 5, { align: 'center' });
    doc.text(getTeacherSignatureText(teacherName), rightX, signatureLineY + 5, { align: 'center' });
};

/**
 * Export Violations to a Formal PDF Report
 */
export const exportViolationsToPDF = async (options: ViolationExportOptions) => {
    const { studentName, className, schoolName, violations, teacherName, studentNameById } = options;
    const includeStudentColumn = Boolean(studentNameById);
    const totalPoints = getTotalViolationPoints(violations);
    const totalViolations = violations.length;

    // Ensure logos are loaded
    await ensureLogosLoaded();

    const { default: jsPDF } = await getJsPDF();
    const { default: autoTable } = await getAutoTable();
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    // -- Header with Logos --
    let y = addPdfHeader(doc, { schoolName, orientation: 'portrait' });

    // -- Title --
    y += 2;
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.text('LAPORAN PELANGGARAN SISWA', pageWidth / 2, y, { align: 'center' });
    y += 10;

    // -- Student Info Section with proper alignment --
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    
    const labelX = 14;
    const colonX = 47;
    const valueX = 50;
    const lineHeight = 6;

    // Nama Siswa
    doc.text('Nama Siswa', labelX, y);
    doc.text(':', colonX, y);
    doc.setFont('helvetica', 'bold');
    doc.text(studentName.toUpperCase(), valueX, y);
    doc.setFont('helvetica', 'normal');
    y += lineHeight;

    // Kelas
    doc.text('Kelas', labelX, y);
    doc.text(':', colonX, y);
    doc.text(className || '-', valueX, y);
    y += lineHeight;

    // Tanggal
    const dateStr = formatExportDate();
    doc.text('Tanggal', labelX, y);
    doc.text(':', colonX, y);
    doc.text(dateStr, valueX, y);
    y += lineHeight;

    doc.text('Total Poin', labelX, y);
    doc.text(':', colonX, y);
    doc.setFont('helvetica', 'bold');
    doc.text(`${totalPoints} poin dari ${totalViolations} pelanggaran`, valueX, y);
    doc.setFont('helvetica', 'normal');
    
    const tableStartY = y + 10;

    // -- Table with improved styling --
    const tableBody = violations.map((v, index) => {
        const formattedDate = parseLocalDate(v.date).toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' });
        const severity = v.severity ? (v.severity.charAt(0).toUpperCase() + v.severity.slice(1)) : '-';
        const status = v.follow_up_status === 'resolved' ? 'Selesai' :
            v.follow_up_status === 'in_progress' ? 'Proses' : 'Belum';
        const notes = v.context_notes || '-';

        if (includeStudentColumn) {
            const resolvedStudentName = studentNameById?.[v.student_id] || v.students?.name || '-';
            return [
                index + 1,
                resolvedStudentName,
                formattedDate,
                v.description,
                v.points,
                severity,
                status,
                notes
            ];
        }

        return [
            index + 1,
            formattedDate,
            v.description,
            v.points,
            severity,
            status,
            notes
        ];
    });

    const tableHead = includeStudentColumn
        ? [['No', 'Nama Siswa', 'Tanggal', 'Pelanggaran', 'Poin', 'Kategori', 'Status', 'Keterangan']]
        : [['No', 'Tanggal', 'Pelanggaran', 'Poin', 'Kategori', 'Status', 'Keterangan']];

    const columnStyles: Record<string, { cellWidth: number | 'auto'; halign: 'left' | 'center' | 'right' }> = includeStudentColumn
        ? {
            0: { cellWidth: 9, halign: 'center' as const },   // No
            1: { cellWidth: 30, halign: 'left' as const },    // Nama Siswa
            2: { cellWidth: 21, halign: 'center' as const },  // Tanggal
            3: { cellWidth: 'auto' as const, halign: 'left' as const }, // Pelanggaran
            4: { cellWidth: 12, halign: 'center' as const },  // Poin
            5: { cellWidth: 18, halign: 'center' as const },  // Kategori
            6: { cellWidth: 16, halign: 'center' as const },  // Status
            7: { cellWidth: 'auto' as const, halign: 'left' as const }, // Keterangan
        }
        : {
            0: { cellWidth: 10, halign: 'center' as const }, // No
            1: { cellWidth: 24, halign: 'center' as const }, // Tanggal
            2: { cellWidth: 'auto' as const, halign: 'left' as const }, // Desc
            3: { cellWidth: 13, halign: 'center' as const }, // Poin
            4: { cellWidth: 20, halign: 'center' as const }, // Category
            5: { cellWidth: 18, halign: 'center' as const }, // Status
            6: { cellWidth: 'auto' as const, halign: 'left' as const }, // Keterangan
        };

    autoTable(doc, {
        startY: tableStartY,
        head: tableHead,
        body: tableBody,
        theme: 'grid',
        headStyles: { 
            fillColor: [50, 50, 50], 
            textColor: 255,
            fontStyle: 'bold',
            halign: 'center',
            fontSize: 9
        },
        styles: { 
            fontSize: 9,
            cellPadding: 3,
            lineColor: [0, 0, 0],
            lineWidth: 0.1
        },
        columnStyles
    });

    // -- Footer / Signature Section --
    const finalY = (doc as any).lastAutoTable?.finalY || 150;

    if (finalY < 235) {
        const signatureY = finalY + 15;
        addSignatureBlocks(doc, pageWidth, signatureY, teacherName);
    } else {
        doc.addPage();
        addSignatureBlocks(doc, pageWidth, 25, teacherName);
    }

    doc.save(`Pelanggaran_${sanitizeFilePart(studentName)}_${sanitizeFilePart(className || 'Kelas')}_${buildExportFileName([])}.pdf`);
};

/**
 * Export Violations to Excel
 */
export const exportViolationsToExcel = async (options: ViolationExportOptions): Promise<void> => {
    const { studentName, className, schoolName, violations, teacherName } = options;
    const totalPoints = getTotalViolationPoints(violations);
    const XLSX = await getXLSX();
    const wb = XLSX.utils.book_new();

    // 1. Header Information
    const ws_data: any[][] = [
        [safeExcelCell(schoolName)],
        ['LAPORAN PELANGGARAN SISWA'],
        [],
        ['Nama Siswa', safeExcelCell(studentName)],
        ['Kelas', safeExcelCell(className || '-')],
        ['Tanggal Export', new Date().toLocaleDateString('id-ID')],
        ['Total Poin', `${totalPoints} poin`],
        ['Total Pelanggaran', violations.length],
        [],
        ['No', 'Tanggal', 'Deskripsi Pelanggaran', 'Poin', 'Kategori', 'Status Tindak Lanjut', 'Catatan', 'Keterangan']
    ];

    // 2. Data Rows
    violations.forEach((v, index) => {
        ws_data.push([
            index + 1,
            parseLocalDate(v.date).toLocaleDateString('id-ID'),
            safeExcelCell(v.description),
            v.points,
            safeExcelCell(v.severity || '-'),
            safeExcelCell(v.follow_up_status || 'pending'),
            safeExcelCell(v.follow_up_notes || ''),
            safeExcelCell(v.context_notes || '')
        ]);
    });

    ws_data.push([]);
    ws_data.push(['', 'Mengetahui,', '', '', '', 'Mengetahui,']);
    ws_data.push(['', 'Orang Tua/Wali', '', '', '', 'Wali Kelas']);
    ws_data.push([]);
    ws_data.push([]);
    ws_data.push(['', '(___________________)', '', '', '', safeExcelCell(getTeacherSignatureText(teacherName))]);

    const ws = XLSX.utils.aoa_to_sheet(ws_data);

    // Styling logic relies on Cell Objects if using SheetJS Pro, 
    // but for community version we control column width at least.
    const wscols = [
        { wch: 5 },  // No
        { wch: 15 }, // Tanggal
        { wch: 40 }, // Deskripsi
        { wch: 8 },  // Poin
        { wch: 10 }, // Severity
        { wch: 15 }, // Status
        { wch: 30 }, // Catatan
        { wch: 30 }  // Keterangan
    ];
    ws['!cols'] = wscols;

    XLSX.utils.book_append_sheet(wb, ws, 'Pelanggaran');
    await XLSX.writeFile(wb, `Pelanggaran_${sanitizeFilePart(studentName)}_${sanitizeFilePart(className || 'Kelas')}_${buildExportFileName([])}.xlsx`);
};

// ============================
// BULK EXPORT (GROUPED BY STUDENT)
// ============================

interface StudentInfo {
    id: string;
    name: string;
    gender?: string;
    avatar_url?: string | null;
}

export interface BulkViolationExportOptions {
    className: string;
    schoolName: string;
    violations: ViolationRow[];
    students: StudentInfo[];
    teacherName?: string;
    includeStudentsWithoutViolations?: boolean;
    semesterLabel?: string;
    monthSlug?: string;
}

export interface BulkViolationPdfResult {
    exportedCount: number;
    filename: string;
}

type JsPdfWithAutoTable = {
    lastAutoTable?: {
        finalY?: number;
    };
};

/**
 * Export Class Violations to a Single Merged PDF - One Page Per Student (Report Card Style)
 */
export const exportBulkViolationsToPDF = async (
    options: BulkViolationExportOptions
): Promise<BulkViolationPdfResult> => {
    const {
        className,
        schoolName,
        violations,
        students,
        teacherName,
        includeStudentsWithoutViolations = false,
        semesterLabel,
        monthSlug,
    } = options;

    // Create student lookup map
    const studentInfoMap = new Map(students.map(s => [s.id, s]));

    // Group violations by student and sort each student's records chronologically
    const groupedByStudent = new Map<string, ViolationRow[]>();
    violations.forEach(v => {
        const existing = groupedByStudent.get(v.student_id) || [];
        existing.push(v);
        groupedByStudent.set(v.student_id, existing);
    });
    groupedByStudent.forEach((list) => {
        list.sort((a, b) => a.date.localeCompare(b.date));
    });

    // Determine target students (alphabetically sorted by Indonesian locale)
    const candidateIds = includeStudentsWithoutViolations
        ? Array.from(new Set([...students.map(s => s.id), ...groupedByStudent.keys()]))
        : Array.from(groupedByStudent.keys());

    const sortedStudentIds = candidateIds.sort((a, b) => {
        const nameA = studentInfoMap.get(a)?.name || '';
        const nameB = studentInfoMap.get(b)?.name || '';
        return nameA.localeCompare(nameB, 'id');
    });

    if (sortedStudentIds.length === 0) {
        return { exportedCount: 0, filename: '' };
    }

    // Ensure logos are loaded
    await ensureLogosLoaded();

    const { default: jsPDF } = await getJsPDF();
    const { default: autoTable } = await getAutoTable();
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    const dateStr = formatExportDate();

    let isFirstPage = true;

    // Generate one page per student in a single merged PDF document
    sortedStudentIds.forEach(studentId => {
        const studentViolations = groupedByStudent.get(studentId) || [];
        const studentInfo = studentInfoMap.get(studentId);
        const studentName = studentInfo?.name || 'Tidak Diketahui';
        const totalPoints = getTotalViolationPoints(studentViolations);

        // Add new page for subsequent students
        if (!isFirstPage) {
            doc.addPage();
        }
        isFirstPage = false;

        // -- Header with Logos --
        let y = addPdfHeader(doc, { schoolName, orientation: 'portrait' });

        // -- Title --
        y += 2;
        doc.setFontSize(13);
        doc.setFont('helvetica', 'bold');
        doc.text('LAPORAN PELANGGARAN SISWA', pageWidth / 2, y, { align: 'center' });
        y += 10;

        // -- Student Info Section with proper alignment --
        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');

        const labelX = 14;
        const colonX = 47;
        const valueX = 50;
        let currentY = y;
        const lineHeight = 6;

        // Nama Siswa
        doc.text('Nama Siswa', labelX, currentY);
        doc.text(':', colonX, currentY);
        doc.setFont('helvetica', 'bold');
        doc.text(studentName.toUpperCase(), valueX, currentY);
        doc.setFont('helvetica', 'normal');
        currentY += lineHeight;

        // Kelas
        doc.text('Kelas', labelX, currentY);
        doc.text(':', colonX, currentY);
        doc.text(className, valueX, currentY);
        currentY += lineHeight;

        // Gender (if available)
        if (studentInfo?.gender) {
            doc.text('Jenis Kelamin', labelX, currentY);
            doc.text(':', colonX, currentY);
            doc.text(studentInfo.gender, valueX, currentY);
            currentY += lineHeight;
        }

        // Semester (if provided)
        if (semesterLabel) {
            doc.text('Periode', labelX, currentY);
            doc.text(':', colonX, currentY);
            doc.text(semesterLabel, valueX, currentY);
            currentY += lineHeight;
        }

        // Tanggal
        doc.text('Tanggal', labelX, currentY);
        doc.text(':', colonX, currentY);
        doc.text(dateStr, valueX, currentY);
        currentY += lineHeight;

        doc.text('Total Poin', labelX, currentY);
        doc.text(':', colonX, currentY);
        doc.setFont('helvetica', 'bold');
        doc.text(`${totalPoints} poin dari ${studentViolations.length} pelanggaran`, valueX, currentY);
        doc.setFont('helvetica', 'normal');

        let finalY = currentY + 20;

        if (studentViolations.length > 0) {
            // -- Violations Table --
            const tableBody = studentViolations.map((v, index) => [
                index + 1,
                parseLocalDate(v.date).toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' }),
                v.description,
                v.points,
                v.severity ? (v.severity.charAt(0).toUpperCase() + v.severity.slice(1)) : '-',
                v.follow_up_status === 'resolved' ? 'Selesai' :
                    v.follow_up_status === 'in_progress' ? 'Proses' : 'Belum',
                v.context_notes || '-'
            ]);

            autoTable(doc, {
                startY: currentY + 10,
                head: [['No', 'Tanggal', 'Pelanggaran', 'Poin', 'Kategori', 'Status', 'Keterangan']],
                body: tableBody,
                theme: 'grid',
                headStyles: {
                    fillColor: [50, 50, 50],
                    textColor: 255,
                    fontStyle: 'bold',
                    halign: 'center',
                    fontSize: 9
                },
                styles: {
                    fontSize: 9,
                    cellPadding: 3,
                    lineColor: [0, 0, 0],
                    lineWidth: 0.1
                },
                columnStyles: {
                    0: { cellWidth: 10, halign: 'center' },   // No
                    1: { cellWidth: 24, halign: 'center' },   // Tanggal
                    2: { cellWidth: 'auto', halign: 'left' }, // Desc
                    3: { cellWidth: 13, halign: 'center' },   // Poin
                    4: { cellWidth: 20, halign: 'center' },   // Kategori
                    5: { cellWidth: 18, halign: 'center' },   // Status
                    6: { cellWidth: 'auto', halign: 'left' }, // Keterangan
                }
            });

            finalY = (doc as unknown as JsPdfWithAutoTable).lastAutoTable?.finalY || 150;
        } else {
            // Clean student record message (0 violations)
            const noteY = currentY + 14;
            doc.setFontSize(10);
            doc.setFont('helvetica', 'italic');
            doc.text(
                'Tidak ada catatan pelanggaran pada periode ini (Sangat Tertib).',
                pageWidth / 2,
                noteY,
                { align: 'center' }
            );
            doc.setFont('helvetica', 'normal');
            finalY = noteY + 10;
        }

        // -- Footer / Signature Section --
        if (finalY < 235) {
            const signatureY = finalY + 15;
            addSignatureBlocks(doc, pageWidth, signatureY, teacherName);
        } else {
            doc.addPage();
            addSignatureBlocks(doc, pageWidth, 25, teacherName);
        }
    });

    const safeMonthSegment = monthSlug ? `_${monthSlug.replace(/[^0-9A-Za-z-]/g, '')}` : '';
    const filename = `Pelanggaran_Kelas_${sanitizeFilePart(className)}${safeMonthSegment}_${buildExportFileName([])}.pdf`;
    doc.save(filename);
    return { exportedCount: sortedStudentIds.length, filename };
};

/**
 * Export Class Violations to Excel - One Sheet Per Student (Report Card Style)
 */
export const exportBulkViolationsToExcel = async (options: BulkViolationExportOptions) => {
    const {
        className,
        schoolName,
        violations,
        students,
        teacherName,
        includeStudentsWithoutViolations = false,
        semesterLabel,
        monthSlug,
    } = options;
    const XLSX = await getXLSX();
    const workbook = XLSX.utils.book_new();

    // Create student lookup map
    const studentMap = new Map(students.map(s => [s.id, s.name]));

    // Group violations by student and sort each student's records chronologically
    const groupedByStudent = new Map<string, ViolationRow[]>();
    violations.forEach(v => {
        const existing = groupedByStudent.get(v.student_id) || [];
        existing.push(v);
        groupedByStudent.set(v.student_id, existing);
    });
    groupedByStudent.forEach((list) => {
        list.sort((a, b) => a.date.localeCompare(b.date));
    });

    // Determine target students (alphabetically sorted by Indonesian locale)
    const candidateIds = includeStudentsWithoutViolations
        ? Array.from(new Set([...students.map(s => s.id), ...groupedByStudent.keys()]))
        : Array.from(groupedByStudent.keys());

    const sortedStudentIds = candidateIds.sort((a, b) => {
        const nameA = studentMap.get(a) || '';
        const nameB = studentMap.get(b) || '';
        return nameA.localeCompare(nameB, 'id');
    });

    const dateStr = new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });

    const usedSheetNames = new Set<string>();

    // Create one sheet per student
    sortedStudentIds.forEach((studentId, index) => {
        const studentViolations = groupedByStudent.get(studentId) || [];
        const studentName = studentMap.get(studentId) || 'Tidak Diketahui';
        const totalPoints = studentViolations.reduce((sum, v) => sum + v.points, 0);

        const baseName = `${index + 1}. ${studentName}`.replace(/[:\\/?*[\]]/g, ' ').trim();
        let sheetName = baseName.substring(0, 31) || `Siswa ${index + 1}`;
        let suffix = 2;
        while (usedSheetNames.has(sheetName)) {
            const suffixStr = ` (${suffix++})`;
            sheetName = `${baseName.substring(0, 31 - suffixStr.length)}${suffixStr}`;
        }
        usedSheetNames.add(sheetName);
        const rows: (string | number)[][] = [
            [safeExcelCell(schoolName.toUpperCase())],
            ['LAPORAN PELANGGARAN SISWA'],
            [],
            ['Nama Siswa:', safeExcelCell(studentName)],
            ['Kelas:', safeExcelCell(className)],
            ...(semesterLabel ? [['Periode:', safeExcelCell(semesterLabel)]] : []),
            ['Tanggal:', dateStr],
            ['Total Pelanggaran:', `${studentViolations.length} (${totalPoints} poin)`],
            [],
            ['No', 'Tanggal', 'Deskripsi Pelanggaran', 'Poin', 'Kategori', 'Status', 'Catatan', 'Keterangan'],
        ];

        studentViolations.forEach((v, idx) => {
            rows.push([
                idx + 1,
                parseLocalDate(v.date).toLocaleDateString('id-ID'),
                safeExcelCell(v.description),
                v.points,
                safeExcelCell(v.severity ? (v.severity.charAt(0).toUpperCase() + v.severity.slice(1)) : '-'),
                v.follow_up_status === 'resolved' ? 'Selesai' :
                    v.follow_up_status === 'in_progress' ? 'Proses' : 'Belum',
                safeExcelCell(v.follow_up_notes || ''),
                safeExcelCell(v.context_notes || '')
            ]);
        });

        rows.push([]);
        rows.push(['', 'Mengetahui,', '', '', '', 'Mengetahui,']);
        rows.push(['', 'Orang Tua/Wali', '', '', '', 'Wali Kelas']);
        rows.push([]);
        rows.push([]);
        rows.push(['', '(___________________)', '', '', '', safeExcelCell(getTeacherSignatureText(teacherName))]);

        const worksheet = XLSX.utils.aoa_to_sheet(rows);
        worksheet['!merges'] = [
            { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
            { s: { r: 1, c: 0 }, e: { r: 1, c: 7 } },
        ];
        worksheet['!cols'] = [
            { wch: 6 },
            { wch: 14 },
            { wch: 45 },
            { wch: 8 },
            { wch: 12 },
            { wch: 12 },
            { wch: 30 },
            { wch: 30 },
        ];

        XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    });

    const safeMonthSegment = monthSlug ? `_${monthSlug.replace(/[^0-9A-Za-z-]/g, '')}` : '';
    await XLSX.writeFile(workbook, `Pelanggaran_Kelas_${sanitizeFilePart(className)}${safeMonthSegment}_${buildExportFileName([])}.xlsx`);
};