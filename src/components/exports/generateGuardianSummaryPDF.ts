import { getAutoTable, getJsPDF } from '../../utils/dynamicImports';
import type { PortalData, PortalGuardianSummary, PortalWeeklySummary } from '../pages/portal/types';
import { addPdfHeader, ensureLogosLoaded } from '../../utils/pdfHeaderUtils';
import { formatExportDate } from '../../utils/exportUtils';
import { normalizeAttendanceStatus } from '../pages/portal/portalSelectors';

interface GuardianSummaryPdfOptions {
    guardianSummary: PortalGuardianSummary | null;
    weeklySummary: PortalWeeklySummary | null;
    semesterLabel: string;
}

const countAttendance = (data: PortalData, status: 'Hadir' | 'Sakit' | 'Izin' | 'Alpha') => (
    (data.attendanceRecords || []).filter((record) => normalizeAttendanceStatus(record?.status) === status).length
);

const maskPhone = (phone?: string | null): string => {
    const trimmed = phone?.trim();
    if (!trimmed) return '-';
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length <= 4) return '****';
    return `****-${digits.slice(-4)}`;
};

export const generateGuardianSummaryPDF = async (
    data: PortalData,
    options: GuardianSummaryPdfOptions
): Promise<void> => {
    const { default: jsPDF } = await getJsPDF();
    const { default: autoTable } = await getAutoTable();
    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;
    const bottomMargin = 20;
    const lineHeight = 5;
    const maxY = pageHeight - bottomMargin;

    const ensureSpace = (currentY: number, neededHeight: number): number => {
        if (currentY + neededHeight > maxY) {
            doc.addPage();
            return margin;
        }
        return currentY;
    };

    const drawWrappedText = (text: string, startY: number, padding = 4): number => {
        const lines: string[] = doc.splitTextToSize(text, pageWidth - margin * 2);
        const blockHeight = lines.length * lineHeight + padding;
        const nextY = ensureSpace(startY, blockHeight);
        doc.text(lines, margin, nextY);
        return nextY + blockHeight;
    };

    const schoolName = data.schoolInfo?.school_name || 'Sekolah';
    const schoolAddress = data.schoolInfo?.school_address || '';
    const academicYear = data.schoolInfo?.academic_year || '-';
    const studentName = data.student?.name || 'Siswa';
    const className = data.student?.classes?.name || '-';
    const guardianSummary = options.guardianSummary;
    const weeklySummary = options.weeklySummary;

    await ensureLogosLoaded();
    const headerY = addPdfHeader(doc, { schoolName, schoolAddress, orientation: 'portrait' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('RINGKASAN PERKEMBANGAN SISWA', pageWidth / 2, headerY + 4, { align: 'center' });
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Tahun Ajaran: ${academicYear} | ${options.semesterLabel}`, pageWidth / 2, headerY + 10, { align: 'center' });
    doc.line(margin, headerY + 14, pageWidth - margin, headerY + 14);

    autoTable(doc, {
        startY: headerY + 20,
        body: [
            ['Nama Siswa', studentName],
            ['Kelas', className],
            ['Wali/Orang Tua', data.student?.parent_name || '-'],
            ['Kontak Wali', maskPhone(data.student?.parent_phone)],
        ],
        theme: 'plain',
        styles: { fontSize: 10, cellPadding: 2 },
        columnStyles: {
            0: { fontStyle: 'bold', cellWidth: 40 },
            1: { cellWidth: 130 },
        },
    });

    let y = ((doc as any).lastAutoTable?.finalY ?? headerY + 40) + 8;
    y = ensureSpace(y, 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('1. Kesimpulan Untuk Wali Murid', margin, y);
    y += 6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const summaryText = guardianSummary
        ? `${guardianSummary.title}. ${guardianSummary.message}`
        : 'Belum ada kesimpulan yang dapat dibuat dari data siswa.';
    y = drawWrappedText(summaryText, y, 6);

    const highlights = guardianSummary?.highlights || [];
    if (highlights.length > 0) {
        y = ensureSpace(y, 20);
        autoTable(doc, {
            startY: y,
            head: [['Indikator', 'Nilai', 'Keterangan']],
            body: highlights.map((item) => [item.label, item.value, item.description]),
            theme: 'grid',
            headStyles: { fillColor: [15, 23, 42], textColor: 255 },
            styles: { fontSize: 9, cellPadding: 3 },
            columnStyles: {
                0: { cellWidth: 45 },
                1: { cellWidth: 25, halign: 'center' },
                2: { cellWidth: 100 },
            },
        });
        y = ((doc as any).lastAutoTable?.finalY ?? y) + 8;
    }

    y = ensureSpace(y, 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('2. Ringkasan Mingguan', margin, y);
    y += 6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    y = drawWrappedText(weeklySummary?.narrative || 'Belum ada ringkasan mingguan.', y, 6);

    y = ensureSpace(y, 20);
    autoTable(doc, {
        startY: y,
        head: [['Kehadiran', 'Nilai Akademik', 'Tugas', 'Catatan']],
        body: [[
            `Hadir ${countAttendance(data, 'Hadir')}, Sakit ${countAttendance(data, 'Sakit')}, Izin ${countAttendance(data, 'Izin')}, Alpha ${countAttendance(data, 'Alpha')}`,
            `${(data.academicRecords || []).length} nilai tercatat`,
            `${(data.tasks || []).filter((task) => task.status !== 'done').length} tugas aktif`,
            `${(data.violations || []).length} catatan perilaku`,
        ]],
        theme: 'grid',
        headStyles: { fillColor: [16, 185, 129], textColor: 255 },
        styles: { fontSize: 9, cellPadding: 3 },
    });
    y = ((doc as any).lastAutoTable?.finalY ?? y) + 8;

    y = ensureSpace(y, 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('3. Saran Tindak Lanjut', margin, y);
    y += 6;

    const actions = guardianSummary?.actions || [];
    const suggestions = weeklySummary?.suggestions?.length
        ? weeklySummary.suggestions
        : actions.length > 0
            ? actions.map((action) => `${action.label}: ${action.description}`)
            : ['Pertahankan komunikasi rutin antara wali murid, siswa, dan guru.'];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    suggestions.forEach((suggestion, index) => {
        y = drawWrappedText(`${index + 1}. ${suggestion}`, y, 3);
    });

    const totalPages = doc.getNumberOfPages();
    const printedAt = new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
    });
    for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100);
        doc.text(`Dicetak pada ${printedAt}`, margin, pageHeight - 10);
        doc.text(`Halaman ${i} dari ${totalPages}`, pageWidth - margin, pageHeight - 10, { align: 'right' });
    }

    const dateStr = formatExportDate();
    doc.save(`ringkasan-wali-${dateStr}.pdf`);
};

export default generateGuardianSummaryPDF;
