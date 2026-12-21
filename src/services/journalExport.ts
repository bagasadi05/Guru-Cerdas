/**
 * Service for exporting teaching journal data (Agenda KBM).
 * Supports Excel (.xlsx) and PDF (.pdf).
 *
 * @module services/journalExport
 */

import { supabase } from './supabase';
import { getAutoTable, getJsPDF, getXLSX } from '../utils/dynamicImports';
import { addPdfHeader, ensureLogosLoaded } from '../utils/pdfHeaderUtils';
import { isDateOnly, parseDateOnly } from '../utils/dateHelpers';
import type { TeachingJournal, TeachingJournalRekap } from '../types/teachingJournal';

export interface JournalExcelExportOptions {
    journals?: (TeachingJournal & { className?: string })[];
    rekap?: TeachingJournalRekap[];
    schoolName: string;
    teacherName?: string;
    className?: string; // Optional overall filter context
    subject?: string;   // Optional overall filter context
    startDate?: string;
    endDate?: string;
    allTeachers?: boolean;
}

export interface JournalPdfExportOptions {
    journals: (TeachingJournal & { className?: string })[];
    schoolName: string;
    teacherName?: string;
    className?: string; // Optional overall filter context
    subject?: string;   // Optional overall filter context
    startDate?: string;
    endDate?: string;
}

const ID_CHUNK_SIZE = 100;

/**
 * Prevent CSV/Excel formula injection (OWASP) by prefixing dangerous leading chars with `'`.
 */
const sanitizeExcelCell = (value: string | number | null | undefined): string | number => {
    if (typeof value === 'number') return value;
    if (value == null) return '';
    const str = String(value);
    return /^[=+\-@\t\r]/.test(str.trimStart()) ? `'${str}` : str;
};

/**
 * Sanitize export filename by replacing unsafe characters with underscores.
 */
const sanitizeFileName = (raw: string): string =>
    raw.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');

/**
 * Parse YYYY-MM-DD as local midnight (avoiding UTC shift).
 */
export const parseLocalDate = (dateStr: string): Date =>
    isDateOnly(dateStr) ? parseDateOnly(dateStr) : new Date(dateStr);

const getTeacherSignatureText = (teacherName?: string) =>
    teacherName?.trim() ? `(${teacherName.trim()})` : '(___________________)';

const formatExportDate = () =>
    new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });

/** Format tanggal untuk nama file: DD-MM-YYYY (tanpa spasi). */
const formatFileDate = () => {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
};

const formatDateString = (dateStr: string) => {
    try {
        const d = parseLocalDate(dateStr);
        if (Number.isNaN(d.getTime())) return dateStr;
        return d.toLocaleDateString('id-ID', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        });
    } catch {
        return dateStr;
    }
};

/**
 * Fetch class names map for the given class IDs in chunks.
 */
const fetchClassMap = async (classIds: string[]): Promise<Record<string, string>> => {
    const uniqueIds = [...new Set(classIds)].filter(Boolean);
    if (uniqueIds.length === 0) return {};

    const classMap: Record<string, string> = {};
    for (let i = 0; i < uniqueIds.length; i += ID_CHUNK_SIZE) {
        const chunk = uniqueIds.slice(i, i + ID_CHUNK_SIZE);
        try {
            const { data: classes, error } = await supabase
                .from('classes')
                .select('id, name')
                .in('id', chunk);

            if (error) {
                console.error('Failed to fetch class names for journal export:', error);
                continue;
            }
            if (classes) {
                for (const c of classes as { id: string; name: string }[]) {
                    classMap[c.id] = c.name;
                }
            }
        } catch (err) {
            console.error('Unexpected error fetching class names for journal export:', err);
        }
    }
    return classMap;
};

/**
 * Export Teaching Journals to Excel (xlsx)
 */
export const exportJournalsToExcel = async (options: JournalExcelExportOptions): Promise<void> => {
    const { journals, rekap, schoolName, teacherName, className, subject, startDate, endDate, allTeachers } = options;
    const XLSX = await getXLSX();
    const wb = XLSX.utils.book_new();

    const periodStr = startDate && endDate
        ? `${formatDateString(startDate)} - ${formatDateString(endDate)}`
        : 'Semua Periode';

    const showTeacherCol = Boolean(allTeachers);

    // ----------------------------------------------------
    // Sheet 1: Rekap (if provided)
    // ----------------------------------------------------
    if (rekap && rekap.length > 0) {
        const rekapHeader = showTeacherCol
            ? ['No', 'Guru', 'Kelas', 'Mata Pelajaran', 'Pertemuan Terisi', 'Tanggal Jurnal Terakhir']
            : ['No', 'Kelas', 'Mata Pelajaran', 'Pertemuan Terisi', 'Tanggal Jurnal Terakhir'];

        const ws_rekap_data: (string | number)[][] = [
            [sanitizeExcelCell(schoolName)],
            ['REKAPITULASI JURNAL MENGAJAR (AGENDA KBM)'],
            [],
            ['Wali Kelas / Guru', sanitizeExcelCell(teacherName || '-')],
            ['Periode', sanitizeExcelCell(periodStr)],
            ['Filter Kelas', sanitizeExcelCell(className || 'Semua Kelas')],
            ['Filter Mapel', sanitizeExcelCell(subject || 'Semua Mapel')],
            ['Tanggal Unduh', sanitizeExcelCell(formatExportDate())],
            [],
            rekapHeader
        ];

        rekap.forEach((item, index) => {
            const baseRow: (string | number)[] = [
                index + 1,
                ...(showTeacherCol ? [sanitizeExcelCell(item.teacherName || 'Guru')] : []),
                sanitizeExcelCell(item.className),
                sanitizeExcelCell(item.subject),
                item.journalsFilled,
                sanitizeExcelCell(item.lastJournalDate ? formatDateString(item.lastJournalDate) : '-')
            ];
            ws_rekap_data.push(baseRow);
        });

        ws_rekap_data.push([]);
        const sigPad = showTeacherCol ? ['', '', ''] : ['', ''];
        ws_rekap_data.push(['', 'Mengetahui,', ...sigPad, 'Mengetahui,']);
        ws_rekap_data.push(['', 'Orang Tua/Wali', ...sigPad, 'Wali Kelas / Guru']);
        ws_rekap_data.push([]);
        ws_rekap_data.push([]);
        ws_rekap_data.push(['', '(___________________)', ...sigPad, sanitizeExcelCell(getTeacherSignatureText(teacherName))]);

        const ws_rekap = XLSX.utils.aoa_to_sheet(ws_rekap_data);
        ws_rekap['!cols'] = [
            { wch: 5 },  // No
            ...(showTeacherCol ? [{ wch: 24 }] : []), // Guru
            { wch: 20 }, // Kelas
            { wch: 25 }, // Mapel
            { wch: 18 }, // Pertemuan Terisi
            { wch: 24 }  // Jurnal Terakhir
        ];
        XLSX.utils.book_append_sheet(wb, ws_rekap, 'Rekap Jurnal');
    }

    // ----------------------------------------------------
    // Sheet 2: Detail Journals (if provided)
    // ----------------------------------------------------
    if (journals && journals.length > 0) {
        const classIds = journals.map(j => j.class_id).filter((id): id is string => !!id);
        const classMap = await fetchClassMap(classIds);

        const ws_detail_data: (string | number)[][] = [
            [sanitizeExcelCell(schoolName)],
            ['DETAIL JURNAL MENGAJAR (AGENDA KBM)'],
            [],
            ['Wali Kelas / Guru', sanitizeExcelCell(teacherName || '-')],
            ['Periode', sanitizeExcelCell(periodStr)],
            ['Filter Kelas', sanitizeExcelCell(className || 'Semua Kelas')],
            ['Filter Mapel', sanitizeExcelCell(subject || 'Semua Mapel')],
            ['Tanggal Unduh', sanitizeExcelCell(formatExportDate())],
            [],
            [
                'No',
                'Tanggal',
                'Kelas',
                'Mata Pelajaran',
                'Pertemuan Ke',
                'Topik / Materi KBM',
                'Tujuan Pembelajaran',
                'Kegiatan Pembelajaran',
                'Catatan / Hambatan',
                'Lampiran'
            ]
        ];

        journals.forEach((j, index) => {
            const rowClassName = j.className || classMap[j.class_id || ''] || '-';
            ws_detail_data.push([
                index + 1,
                sanitizeExcelCell(formatDateString(j.date)),
                sanitizeExcelCell(rowClassName),
                sanitizeExcelCell(j.subject),
                j.meeting_number ?? '-',
                sanitizeExcelCell(j.topic),
                sanitizeExcelCell(j.objectives || '-'),
                sanitizeExcelCell(j.activities || '-'),
                sanitizeExcelCell(j.notes || '-'),
                j.attachment_url ? 'Ada' : 'Tidak Ada'
            ]);
        });

        ws_detail_data.push([]);
        ws_detail_data.push(['', 'Mengetahui,', '', '', '', 'Mengetahui,']);
        ws_detail_data.push(['', 'Orang Tua/Wali', '', '', '', 'Wali Kelas / Guru']);
        ws_detail_data.push([]);
        ws_detail_data.push([]);
        ws_detail_data.push(['', '(___________________)', '', '', '', sanitizeExcelCell(getTeacherSignatureText(teacherName))]);

        const ws_detail = XLSX.utils.aoa_to_sheet(ws_detail_data);
        ws_detail['!cols'] = [
            { wch: 5 },  // No
            { wch: 15 }, // Tanggal
            { wch: 15 }, // Kelas
            { wch: 20 }, // Mapel
            { wch: 15 }, // Pertemuan Ke
            { wch: 30 }, // Topik / Materi
            { wch: 30 }, // Tujuan
            { wch: 35 }, // Kegiatan
            { wch: 25 }, // Catatan
            { wch: 12 }  // Lampiran
        ];
        XLSX.utils.book_append_sheet(wb, ws_detail, 'Detail Jurnal');
    }

    const filePrefix = journals && journals.length > 0 ? 'Detail' : 'Rekap';
    const cleanFileName = sanitizeFileName(`Jurnal_Mengajar_${filePrefix}_${periodStr}_${formatFileDate()}.xlsx`);
    await XLSX.writeFile(wb, cleanFileName);
};

/**
 * Export Teaching Journals to PDF (Formal Report)
 */
export const exportJournalsToPDF = async (options: JournalPdfExportOptions): Promise<void> => {
    const { journals, schoolName, teacherName, className, subject, startDate, endDate } = options;

    // 1. Load logos
    await ensureLogosLoaded();

    // 2. Fetch class names if they aren't pre-populated
    const classIds = journals.map(j => j.class_id).filter((id): id is string => !!id);
    const classMap = await fetchClassMap(classIds);

    // 3. Initialize jsPDF & autoTable
    const { default: jsPDF } = await getJsPDF();
    const { default: autoTable } = await getAutoTable();
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    // -- Header --
    let y = addPdfHeader(doc, { schoolName, orientation: 'portrait' });

    // -- Title --
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.text('LAPORAN JURNAL MENGAJAR (AGENDA KBM)', pageWidth / 2, y, { align: 'center' });
    y += 8;

    // -- Subheader / Meta Info --
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');

    const periodStr = startDate && endDate
        ? `${formatDateString(startDate)} s.d. ${formatDateString(endDate)}`
        : 'Semua Periode';

    const metaLeft = [
        `Guru / Wali Kelas : ${teacherName || '-'}`,
        `Periode           : ${periodStr}`,
    ];

    const metaRight = [
        `Filter Kelas : ${className || 'Semua Kelas'}`,
        `Filter Mapel : ${subject || 'Semua Mapel'}`,
    ];

    const contentWidth = pageWidth - 28;
    const metaColWidth = Math.floor((contentWidth - 6) / 2);

    const metaLeftLines = metaLeft.flatMap((line) =>
        typeof doc.splitTextToSize === 'function'
            ? (doc.splitTextToSize(line, metaColWidth) as string[])
            : [line]
    );
    const metaRightLines = metaRight.flatMap((line) =>
        typeof doc.splitTextToSize === 'function'
            ? (doc.splitTextToSize(line, metaColWidth) as string[])
            : [line]
    );

    doc.text(metaLeftLines, 14, y);
    doc.text(metaRightLines, pageWidth - 14, y, { align: 'right' });
    const maxMetaLines = Math.max(metaLeftLines.length, metaRightLines.length);
    y += Math.max(14, maxMetaLines * 4.5 + 5);

    // -- Table Data --
    const tableBody = journals.map((j, index) => {
        const rowClassName = j.className || classMap[j.class_id || ''] || '-';
        const dateStr = formatDateString(j.date);
        
        // Format combined columns to save space
        const classSubject = `${rowClassName}\n${j.subject}`;
        const topicObjectives = `Materi:\n${j.topic}\n\nTujuan:\n${j.objectives || '-'}`;
        const activitiesNotes = `Kegiatan:\n${j.activities || '-'}\n\nCatatan:\n${j.notes || '-'}`;
        
        return [
            index + 1,
            dateStr,
            classSubject,
            j.meeting_number ?? '-',
            topicObjectives,
            activitiesNotes,
        ];
    });

    autoTable(doc, {
        startY: y,
        head: [['No', 'Tanggal', 'Kelas & Mapel', 'Pertemuan', 'Materi & Tujuan', 'Kegiatan & Catatan']],
        body: tableBody,
        theme: 'grid',
        headStyles: {
            fillColor: [16, 185, 129], // Emerald-500 matching the project color palette
            textColor: 255,
            fontStyle: 'bold',
            halign: 'center',
            valign: 'middle',
            fontSize: 9,
        },
        styles: {
            fontSize: 8.5,
            cellPadding: 3,
            lineColor: [200, 200, 200],
            lineWidth: 0.1,
            valign: 'top',
        },
        columnStyles: {
            0: { cellWidth: 8, halign: 'center' }, // No
            1: { cellWidth: 22, halign: 'center' }, // Tanggal
            2: { cellWidth: 30, halign: 'left' }, // Kelas & Mapel
            3: { cellWidth: 16, halign: 'center' }, // Pertemuan
            4: { cellWidth: 50, halign: 'left' }, // Materi & Tujuan
            5: { cellWidth: 56, halign: 'left' }, // Kegiatan & Catatan
        },
        didDrawPage: (data) => {
            // Draw page number in footer

            doc.setFontSize(8);
            doc.setFont('helvetica', 'normal');
            doc.setTextColor(100, 100, 100);
            
            const pageNumberStr = `Halaman ${data.pageNumber}`;
            const downloadDateStr = `Dicetak: ${formatExportDate()}`;
            
            doc.text(pageNumberStr, pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });
            doc.text(downloadDateStr, pageWidth - 14, doc.internal.pageSize.getHeight() - 10, { align: 'right' });
            
            doc.setDrawColor(220, 220, 220);
            doc.line(14, doc.internal.pageSize.getHeight() - 14, pageWidth - 14, doc.internal.pageSize.getHeight() - 14);
        }
    });

    // -- Signature Section --
    const finalY = (doc as any).lastAutoTable?.finalY || y + 20;
    const pageHeight = doc.internal.pageSize.getHeight();
    const signatureSpaceNeeded = 45;

    let sigY = finalY + 15;
    if (sigY + signatureSpaceNeeded > pageHeight - 15) {
        doc.addPage();
        sigY = 25; // Safe top margin on new page
    }

    const lineWidth = 60;
    const leftX = 45;
    const rightX = pageWidth - 45;
    const signatureLineY = sigY + 22;

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(0, 0, 0);

    doc.text('Mengetahui,', leftX, sigY, { align: 'center' });
    doc.text('Orang Tua/Wali', leftX, sigY + 4, { align: 'center' });
    doc.line(leftX - lineWidth / 2, signatureLineY, leftX + lineWidth / 2, signatureLineY);
    doc.text('(___________________)', leftX, signatureLineY + 5, { align: 'center' });

    doc.text('Mengetahui,', rightX, sigY, { align: 'center' });
    doc.text('Wali Kelas / Guru Pengajar', rightX, sigY + 4, { align: 'center' });
    doc.line(rightX - lineWidth / 2, signatureLineY, rightX + lineWidth / 2, signatureLineY);
    doc.text(getTeacherSignatureText(teacherName), rightX, signatureLineY + 5, { align: 'center' });

    // 4. Save file
    const cleanFileName = sanitizeFileName(`Jurnal_Mengajar_${periodStr}_${formatFileDate()}.pdf`);
    doc.save(cleanFileName);
};
