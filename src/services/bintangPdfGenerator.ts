import type jsPDF from 'jspdf';
import { getAutoTable } from '../utils/dynamicImports';
import { addPdfHeader, ensureLogosLoaded } from '../utils/pdfHeaderUtils';
import { BintangGrade, calculateAspectPoints, bintangService, type BintangEvaluation } from './bintangService';
import { supabase } from './supabase';
import { formatExportDate } from '../utils/exportFormatUtils';
import { formatDegreeProperly } from '../utils/greetingUtils';
import { generateContextualHomeroomNote } from '../components/pages/bintang/bintangConstants';
import { violationList } from './violations.data';
import { normalizeTextForPdf } from '../utils/textSanitizer';
import { dedupeViolations, dedupeQuizPoints } from '../utils/academicRecordUtils';
import { fetchAllPages, SUPABASE_PAGE_SIZE } from '../utils/fetchAllPages';

const PDF_CHUNK_SIZE = 100;

function chunkArray<T>(items: T[], size: number = PDF_CHUNK_SIZE): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += size) {
        out.push(items.slice(i, i + size));
    }
    return out;
}

function parseLocalDate(dateStr?: string | null): Date | null {
    if (!dateStr) return null;
    const clean = String(dateStr).trim().split('T')[0];
    const parts = clean.split('-').map(n => parseInt(n, 10));
    if (parts.length === 3 && parts.every(Number.isFinite)) {
        return new Date(parts[0], parts[1] - 1, parts[2]);
    }
    const fallback = new Date(dateStr);
    return isNaN(fallback.getTime()) ? null : fallback;
}

function sanitizePdfFilenamePart(raw?: string | null, fallback = 'File'): string {
    const cleaned = String(raw || '')
        .trim()
        .replace(/\s+/g, '_')
        .replace(/[^a-zA-Z0-9_-]/g, '');
    return cleaned || fallback;
}

function fitTextWithEllipsis(targetDoc: jsPDF, text: string, maxWidth: number): string {
    if (!text) return '';
    if (targetDoc.getTextWidth(text) <= maxWidth) return text;
    const ellipsis = '...';
    let trimmed = text;
    while (trimmed.length > 0 && targetDoc.getTextWidth(trimmed + ellipsis) > maxWidth) {
        trimmed = trimmed.slice(0, -1);
    }
    return trimmed ? trimmed + ellipsis : ellipsis;
}

interface OrderedRangeQuery<T> {
    order: (column: string, opts: { ascending: boolean }) => {
        range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>;
    };
}

async function fetchChunkedPdfRows<T>(
    ids: string[],
    buildQuery: (chunk: string[]) => unknown
): Promise<T[]> {
    const results: T[] = [];
    for (const chunk of chunkArray(ids, PDF_CHUNK_SIZE)) {
        const paged = await fetchAllPages<T>(
            (from, to) => (buildQuery(chunk) as OrderedRangeQuery<T>).order('id', { ascending: true }).range(from, to),
            SUPABASE_PAGE_SIZE
        );
        results.push(...paged);
    }
    return results;
}

type AppUser = {
    id: string;
    email?: string;
    name: string;
    avatarUrl: string;
};

const DESKRIPSI_ASPEK = {
    ADAB: {
        A: "Ananda senantiasa menampilkan akhlakul karimah, bertutur kata santun, dan menghormati ustadz/ustadzah serta teman.",
        B: "Adab dan perilaku Ananda dinilai baik, mari terus dibimbing agar semakin santun dan berakhlak terpuji di madrasah.",
        C: "Adab dan tutur kata Ananda perlu bimbingan lebih di rumah agar senantiasa mencerminkan kesantunan pergaulan islami.",
        D: "Memerlukan bimbingan dan perhatian intensif dari orang tua terkait adab, sopan santun, dan pembiasaan akhlakul karimah."
    },
    KEDISIPLINAN: {
        A: "Sangat disiplin menaati tata tertib madrasah, tertib waktu, dan khusyuk mengikuti pembiasaan ibadah.",
        B: "Kedisiplinan Ananda cukup baik, sesekali masih perlu diingatkan untuk konsisten mematuhi aturan madrasah.",
        C: "Perlu motivasi dan pengawasan orang tua agar Ananda lebih disiplin hadir tepat waktu dan tertib saat KBM.",
        D: "Tingkat kedisiplinan memerlukan evaluasi serius dan kerja sama intensif antara madrasah dan orang tua di rumah."
    },
    KERAPIAN: {
        A: "Senantiasa menjaga kebersihan, kerapian seragam madrasah, serta kelengkapan atribut muslim/muslimah dengan istiqamah.",
        B: "Penampilan rapi, mohon pertahankan kelengkapan atribut seragam madrasah sesuai jadwal hari yang ditentukan.",
        C: "Kerapian seragam perlu dicek kembali sebelum berangkat ke madrasah agar senantiasa rapi, bersih, dan lengkap.",
        D: "Kerapian diri dan kelengkapan seragam madrasah sangat membutuhkan bimbingan dan pembiasaan dari orang tua di rumah."
    }
};

export const ensureBintangLogosLoaded = async (): Promise<void> => {
    await ensureLogosLoaded();
};

export const generateBintangReportPdf = async (
    doc: jsPDF,
    reports: Array<{
        student: { id: string; name?: string | null; classes?: { name?: string | null } | null; nis?: string | null; nisn?: string | null; class_id?: string | null; access_code?: string | null };
        evaluation: Record<string, string | number | boolean | string[] | null> | null;
        aspects: Record<'ADAB' | 'KEDISIPLINAN' | 'KERAPIAN', { grade: string; points?: number; count?: number; effectivePoints?: number }>;
        violations?: {
            date: string;
            description: string;
            points: number;
            severity?: string | null;
            context_notes?: string | null;
            follow_up_notes?: string | null;
            follow_up_status?: string | null;
        }[];
        quizPoints?: { quiz_name?: string | null; category?: string | null; points: number }[];
        attitude?: { spiritual?: string; social?: string };
        teacherName?: string;
    }>,
    monthName: string,
    printDate: string,
    user: AppUser | null,
    options?: { schoolName?: string; academicYear?: string; semesterName?: string; city?: string },
    onProgress?: (current: number, total: number) => void
) => {
    await ensureBintangLogosLoaded();
    const { default: autoTable } = await getAutoTable();

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;


    const PRIMARY_DARK = [0, 0, 0] as [number, number, number]; // Formal black for official reports (#000000)
    const MUTED = [51, 65, 85] as [number, number, number]; // slate-700
    const BORDER = [203, 213, 225] as [number, number, number]; // slate-300
    const BG_LIGHT = [248, 250, 252] as [number, number, number]; // slate-50

    interface LayoutConfig {
        isTwoPageReport: boolean;
        expansionFactor: number;
        p1Expansion: number;
        skipLogos?: boolean;
    }

    interface SingleReportRenderContext {
        autoTable: (d: jsPDF, opts: Record<string, unknown>) => void;
        pageWidth: number;
        pageHeight: number;
        margin: number;
        resolvedSchoolName: string;
        resolvedAcademicYear: string;
        resolvedSemester: string;
        resolvedCity: string;
        monthName: string;
        printDate: string;
        user: AppUser | null;
    }

    const renderSingleBintangReport = (
        targetDoc: jsPDF,
        report: typeof reports[0],
        layoutConfig: LayoutConfig,
        ctx: SingleReportRenderContext
    ): { finalY: number; pageCount: number; p1ContentFinalY: number } => {
        const { isTwoPageReport, expansionFactor, p1Expansion, skipLogos = false } = layoutConfig;
        const { autoTable, pageWidth, margin, resolvedSchoolName, resolvedAcademicYear, resolvedSemester, resolvedCity, monthName, printDate, user } = ctx;

        const reportStartPage = targetDoc.getNumberOfPages();
        addPdfHeader(targetDoc, { schoolName: resolvedSchoolName, skipLogos });
        let currentY = 41.5;

        // Resolve Notes, Aspects, and Metrics
        const adabScore = report.evaluation?.adab_score || report.aspects.ADAB.grade;
        const kedisiplinanScore = report.evaluation?.kedisiplinan_score || report.aspects.KEDISIPLINAN.grade;
        const kerapianScore = report.evaluation?.kerapian_score || report.aspects.KERAPIAN.grade;

        const hasQuiz = Boolean(report.quizPoints && report.quizPoints.length > 0);
        const catatanLetter = hasQuiz ? 'D' : 'C';
        const pengesahanLetter = hasQuiz ? 'E' : 'D';

        const formalTemplates = [
            "Ananda telah menunjukkan adab yang sangat baik dan budi pekerti luhur dalam berinteraksi dengan Bapak/Ibu Guru serta teman sebaya. Mohon untuk terus dipertahankan.",
            "Adab dan perilaku Ananda secara umum sudah baik, namun masih perlu arahan dan bimbingan agar senantiasa menjaga tata krama dan lisan dalam pergaulan sehari-hari.",
            "Adab Ananda masih perlu banyak bimbingan. Mohon perhatian orang tua untuk membantu Ananda memperbaiki tata krama dan sopan santun dalam pergaulan sehari-hari.",
            "Ananda memerlukan perhatian dan bimbingan ekstra dari orang tua di rumah terkait etika dan kesantunan, agar dapat mencerminkan akhlak mulia sesuai harapan kita bersama.",
            "Ananda memiliki kedisiplinan yang sangat tinggi, senantiasa mematuhi aturan kelas, dan menjalankan tugas dengan penuh tanggung jawab.",
            "Kedisiplinan Ananda sudah cukup memadai, namun mohon bantuan orang tua untuk terus memotivasi agar lebih konsisten dalam mematuhi tata tertib sekolah.",
            "Kedisiplinan Ananda masih kurang konsisten. Mohon bantuan orang tua untuk lebih tegas mengawasi kepatuhan Ananda terhadap jadwal dan aturan sekolah.",
            "Tingkat kedisiplinan Ananda masih butuh perhatian khusus. Kami memohon sinergi dari orang tua untuk lebih intensif memantau dan membimbing kedisiplinan Ananda.",
            "Ananda senantiasa menjaga kebersihan dan kerapian diri dengan konsisten, serta selalu mengenakan atribut seragam sekolah dengan sangat rapi.",
            "Kerapian Ananda terpantau cukup baik, namun sesekali masih perlu diingatkan terkait kelengkapan atribut seragam sekolah sesuai hari yang ditentukan.",
            "Kerapian Ananda masih perlu banyak perbaikan. Mohon orang tua membiasakan Ananda untuk selalu mengecek kelengkapan dan kerapian seragam sebelum berangkat sekolah.",
            "Ananda masih perlu bimbingan dalam menjaga kerapian berpenampilan. Mohon kerja sama orang tua untuk senantiasa mengecek seragam Ananda sebelum berangkat sekolah.",
            "Sangat santun dan ramah kepada guru maupun teman.",
            "Mohon tingkatkan lagi tata krama saat berinteraksi.",
            "Pertahankan sikap saling menghargai di kelas.",
            "Sangat disiplin dan tepat waktu.",
            "Mohon perhatikan agar datang lebih awal.",
            "Tingkatkan fokus dan tidak mengobrol saat pelajaran.",
            "Selalu berpakaian rapi dan bersih.",
            "Mohon lengkapi atribut seragam sekolah.",
            "Perlu merapikan rambut sesuai tata tertib sekolah.",
            "Sangat membutuhkan bimbingan intensif dari Ayah/Bunda di rumah terkait adab, sopan santun, dan pembiasaan akhlakul karimah.",
            "Tingkat kedisiplinan Ananda memerlukan perhatian dan kerja sama pengawasan yang intensif antara madrasah dan Ayah/Bunda di rumah.",
            "Kerapian dan kelengkapan seragam madrasah sangat perlu bimbingan dan pembiasaan rutin dari Ayah/Bunda di rumah.",
            "Perlu perhatian lebih pada kerapian diri dan kelengkapan atribut seragam madrasah sesuai jadwal hari yang telah ditentukan."
        ];
        const cleanNote = (n: string | undefined) => n && !formalTemplates.includes(n.trim()) ? n : '-';

        const notesWidth = pageWidth - (margin * 2) - 8;
        const notesFontSize = isTwoPageReport ? 9.0 : (8.5 + (expansionFactor * 0.5));
        const notesLineHeightFactor = isTwoPageReport ? 1.45 : (1.15 + (expansionFactor * 0.15));
        const notesTopPadding = isTwoPageReport ? 5.0 : (3.8 + (expansionFactor * 0.8));
        targetDoc.setFont('helvetica', 'normal');
        targetDoc.setFontSize(notesFontSize);

        const catatanWaliStr = report.evaluation?.catatan_wali ? String(report.evaluation.catatan_wali) : '';
        let generalNotes = (catatanWaliStr.trim() !== '')
            ? cleanNote(catatanWaliStr.trim())
            : '-';

        const hasViolations = Boolean(report.violations && report.violations.length > 0);
        const hasContradictoryZeroViolationClaim = hasViolations && (
            generalNotes.toLowerCase().includes('tidak memiliki catatan pelanggaran') ||
            generalNotes.toLowerCase().includes('tanpa catatan pelanggaran') ||
            generalNotes.toLowerCase().includes('tidak ada catatan pelanggaran')
        );

        if (generalNotes === '-' || hasContradictoryZeroViolationClaim) {
            generalNotes = generateContextualHomeroomNote({
                studentName: normalizeTextForPdf(report.student.name || '') || undefined,
                adabGrade: adabScore as BintangGrade,
                kedisGrade: kedisiplinanScore as BintangGrade,
                kerapianGrade: kerapianScore as BintangGrade,
                activePoints: report.quizPoints?.reduce((s, q) => s + (Number(q.points) || 0), 0) || 0,
                violations: report.violations?.map(v => {
                    const item = violationList.find(i => i.description === v.description);
                    return {
                        description: v.description,
                        points: Number(v.points) || 0,
                        bintangAspect: item?.bintangAspect,
                        category: v.severity,
                    };
                }) || [],
                seed: report.student.id,
                spiritualPredicate: report.attitude?.spiritual,
                socialPredicate: report.attitude?.social,
            });
        }

        generalNotes = normalizeTextForPdf(generalNotes);
        const notesLines = targetDoc.splitTextToSize(generalNotes, notesWidth);
        const notesLinesCount = notesLines.length;

        // Group quiz points if present
        const groupedQP = new Map<string, { activity: string; count: number; totalPoints: number }>();
        if (hasQuiz && report.quizPoints) {
            report.quizPoints.forEach((item: { quiz_name?: string | null; category?: string | null; points: number }) => {
                const activity = normalizeTextForPdf(item.quiz_name || item.category || 'Aktivitas');
                const safePts = Number(item.points) || 0;
                const current = groupedQP.get(activity);
                if (current) {
                    current.count += 1;
                    current.totalPoints += safePts;
                } else {
                    groupedQP.set(activity, { activity, count: 1, totalPoints: safePts });
                }
            });
        }

        // Dynamically calibrated sizing parameters
        const sectionGap = isTwoPageReport ? (4.5 + (p1Expansion * 2.0)) : (3.2 + (expansionFactor * 2.0));
        const titleSubtitleGap = isTwoPageReport ? (4.0 + (p1Expansion * 1.0)) : (3.6 + (expansionFactor * 0.8));
        const titleBottomGap = isTwoPageReport ? (4.2 + (p1Expansion * 1.8)) : (3.8 + (expansionFactor * 1.4));

        const infoBoxHeight = isTwoPageReport ? (18.0 + (p1Expansion * 3.0)) : (16.0 + (expansionFactor * 3.0));
        const infoTopPadding = isTwoPageReport ? (3.8 + (p1Expansion * 0.8)) : (3.6 + (expansionFactor * 0.8));
        const infoLineSpacing = isTwoPageReport ? (4.6 + (p1Expansion * 1.0)) : (4.0 + (expansionFactor * 0.7));

        const tableACellPadding = isTwoPageReport
            ? { top: 2.0 + (p1Expansion * 0.4), bottom: 2.0 + (p1Expansion * 0.4), left: 2.5, right: 2.5 }
            : { top: 1.4 + (expansionFactor * 0.5), bottom: 1.4 + (expansionFactor * 0.5), left: 2.0, right: 2.0 };
        const tableAFontSize = isTwoPageReport ? 8.5 : (8.0 + (expansionFactor * 0.4));

        const tableBCellPadding = isTwoPageReport
            ? { top: 2.2 + (p1Expansion * 0.4), bottom: 2.2 + (p1Expansion * 0.4), left: 2.5, right: 2.5 }
            : { top: 1.5 + (expansionFactor * 0.5), bottom: 1.5 + (expansionFactor * 0.5), left: 2.0, right: 2.0 };
        const tableBFontSize = isTwoPageReport ? 8.5 : (8.0 + (expansionFactor * 0.4));

        // Exact jsPDF pt->mm line height matching the rendered font size & lineHeightFactor
        const notesLineH = notesFontSize * 0.352778 * notesLineHeightFactor;
        const notesBottomPadding = isTwoPageReport ? 4.0 : (3.0 + (expansionFactor * 1.2));
        const measuredNotesHeight = notesTopPadding + (notesLinesCount * notesLineH) + notesBottomPadding;
        const notesBoxHeight = isTwoPageReport
            ? (hasQuiz
                ? Math.max(36.0, measuredNotesHeight)
                : Math.max(46.0, measuredNotesHeight))
            : Math.max(12.0, measuredNotesHeight);

        const signatureBoxHeight = isTwoPageReport ? 55.0 : (35.0 + (expansionFactor * 5.0));
        const p2SectionGap = isTwoPageReport ? (hasQuiz ? 10.0 : 16.0) : sectionGap;

        // Helper: Section header bar
        const renderSectionHeader = (title: string) => {
            const barHeight = isTwoPageReport ? 6.0 : (5.2 + (expansionFactor * 0.5));
            targetDoc.setFillColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
            targetDoc.roundedRect(margin, currentY, pageWidth - (margin * 2), barHeight, 1.5, 1.5, 'F');
            targetDoc.setFont('helvetica', 'bold');
            targetDoc.setFontSize(8.5);
            targetDoc.setTextColor(255, 255, 255);
            targetDoc.text(title, margin + 3, currentY + (barHeight * 0.68));
            currentY += barHeight + 0.8;
        };

        // Title
        targetDoc.setFont('helvetica', 'bold');
        targetDoc.setFontSize(14);
        targetDoc.setTextColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
        targetDoc.text("LAPORAN PROGRAM BINTANG", pageWidth / 2, currentY, { align: 'center' });
        
        currentY += titleSubtitleGap;
        
        targetDoc.setFont('helvetica', 'italic');
        targetDoc.setFontSize(8.5);
        targetDoc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
        targetDoc.text("(Bina Tertib dan Tanggung Jawab)", pageWidth / 2, currentY, { align: 'center' });
        
        currentY += titleBottomGap;

        // Student Info Box
        const nisVal = report.student.nis?.trim() || '';
        const nisnVal = report.student.nisn?.trim() || '';
        const hasNisNisn = !!(nisVal || nisnVal);
        targetDoc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
        targetDoc.setFillColor(BG_LIGHT[0], BG_LIGHT[1], BG_LIGHT[2]);
        targetDoc.roundedRect(margin, currentY, pageWidth - (margin * 2), infoBoxHeight, 1.5, 1.5, 'FD');

        targetDoc.setFontSize(8.5);
        
        const col1X = margin + 4;
        const col2X = pageWidth / 2 + 4;
        let lineY = currentY + infoTopPadding;
        const colonOffset = 21;
        const valueOffset = 24;

        // Row 1
        targetDoc.setFont('helvetica', 'bold');
        targetDoc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
        targetDoc.text("Nama Siswa", col1X, lineY);
        targetDoc.text(":", col1X + colonOffset, lineY);
        targetDoc.setFont('helvetica', 'normal');
        targetDoc.setTextColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
        const rawStudentName = normalizeTextForPdf(report.student.name || '').toUpperCase();
        const maxNameWidth = col2X - (col1X + valueOffset) - 3;
        const fittedName = fitTextWithEllipsis(targetDoc, rawStudentName, maxNameWidth);
        targetDoc.text(fittedName, col1X + valueOffset, lineY);

        targetDoc.setFont('helvetica', 'bold');
        targetDoc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
        targetDoc.text("Tahun Ajaran", col2X, lineY);
        targetDoc.text(":", col2X + colonOffset, lineY);
        targetDoc.setFont('helvetica', 'normal');
        targetDoc.setTextColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
        targetDoc.text((resolvedAcademicYear || '').toUpperCase(), col2X + valueOffset, lineY);

        lineY += infoLineSpacing;

        // Row 2
        targetDoc.setFont('helvetica', 'bold');
        targetDoc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
        targetDoc.text("Kelas", col1X, lineY);
        targetDoc.text(":", col1X + colonOffset, lineY);
        targetDoc.setFont('helvetica', 'normal');
        targetDoc.setTextColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
        targetDoc.text(normalizeTextForPdf(report.student.classes?.name || '-').toUpperCase(), col1X + valueOffset, lineY);

        targetDoc.setFont('helvetica', 'bold');
        targetDoc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
        targetDoc.text("Semester", col2X, lineY);
        targetDoc.text(":", col2X + colonOffset, lineY);
        targetDoc.setFont('helvetica', 'normal');
        targetDoc.setTextColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
        targetDoc.text((resolvedSemester || '').toUpperCase(), col2X + valueOffset, lineY);

        lineY += infoLineSpacing;

        // Row 3
        if (hasNisNisn) {
            const idLabel = nisVal && nisnVal ? 'NIS/NISN' : nisnVal ? 'NISN' : 'NIS';
            const idValue = nisVal && nisnVal ? `${nisVal} / ${nisnVal}` : (nisnVal || nisVal);
            targetDoc.setFont('helvetica', 'bold');
            targetDoc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
            targetDoc.text(idLabel, col1X, lineY);
            targetDoc.text(":", col1X + colonOffset, lineY);
            targetDoc.setFont('helvetica', 'normal');
            targetDoc.setTextColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
            const fittedIdValue = fitTextWithEllipsis(targetDoc, normalizeTextForPdf(idValue).toUpperCase(), maxNameWidth);
            targetDoc.text(fittedIdValue, col1X + valueOffset, lineY);

            targetDoc.setFont('helvetica', 'bold');
            targetDoc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
            targetDoc.text("Periode", col2X, lineY);
            targetDoc.text(":", col2X + colonOffset, lineY);
            targetDoc.setFont('helvetica', 'normal');
            targetDoc.setTextColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
            targetDoc.text((monthName || '').toUpperCase(), col2X + valueOffset, lineY);
        } else {
            targetDoc.setFont('helvetica', 'bold');
            targetDoc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
            targetDoc.text("Periode", col1X, lineY);
            targetDoc.text(":", col1X + colonOffset, lineY);
            targetDoc.setFont('helvetica', 'normal');
            targetDoc.setTextColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
            targetDoc.text((monthName || '').toUpperCase(), col1X + valueOffset, lineY);
        }

        currentY += infoBoxHeight + sectionGap;

        // 6. Main Evaluation Table (Section A)
        renderSectionHeader("A. Rekapitulasi Penilaian Bintang");

        const adabDesc = (report.evaluation?.adab_notes && String(report.evaluation.adab_notes).trim())
            ? normalizeTextForPdf(String(report.evaluation.adab_notes).trim())
            : (DESKRIPSI_ASPEK.ADAB[adabScore as BintangGrade] || '');

        const kedisiplinanDesc = (report.evaluation?.kedisiplinan_notes && String(report.evaluation.kedisiplinan_notes).trim())
            ? normalizeTextForPdf(String(report.evaluation.kedisiplinan_notes).trim())
            : (DESKRIPSI_ASPEK.KEDISIPLINAN[kedisiplinanScore as BintangGrade] || '');

        const kerapianDesc = (report.evaluation?.kerapian_notes && String(report.evaluation.kerapian_notes).trim())
            ? normalizeTextForPdf(String(report.evaluation.kerapian_notes).trim())
            : (DESKRIPSI_ASPEK.KERAPIAN[kerapianScore as BintangGrade] || '');

        const tableABody: (string | null)[][] = [
            ['1', 'Adab', String(adabScore), adabDesc],
            ['2', 'Kedisiplinan', String(kedisiplinanScore), kedisiplinanDesc],
            ['3', 'Kerapian', String(kerapianScore), kerapianDesc]
        ];

        autoTable(targetDoc, {
            startY: currentY,
            margin: { left: margin, right: margin, bottom: 14 },
            pageBreak: 'avoid',
            head: [['No', 'Aspek Penilaian', 'Nilai', 'Deskripsi']],
            body: tableABody,
            theme: 'grid',
            headStyles: {
                fillColor: [248, 250, 252],
                textColor: PRIMARY_DARK,
                fontStyle: 'bold',
                halign: 'center',
                lineWidth: 0.1,
                lineColor: BORDER,
                fontSize: tableAFontSize + 0.5,
                cellPadding: tableACellPadding
            },
            bodyStyles: {
                textColor: PRIMARY_DARK,
                fontSize: tableAFontSize,
                lineWidth: 0.1,
                lineColor: BORDER,
                cellPadding: tableACellPadding,
                valign: 'middle',
            },
            columnStyles: {
                0: { halign: 'center', cellWidth: 10, textColor: MUTED, valign: 'middle' },
                1: { fontStyle: 'bold', cellWidth: 32, valign: 'middle' },
                2: { halign: 'center', fontStyle: 'bold', cellWidth: 12, textColor: PRIMARY_DARK, valign: 'middle' },
                3: { cellWidth: 'auto', textColor: MUTED, halign: 'justify', valign: 'middle' }
            },
            didDrawPage: (data: { cursor?: { y: number } | null }) => {
                currentY = data.cursor?.y || currentY;
            }
        });

        currentY += sectionGap;

        // 7. Rincian Poin Pelanggaran (Section B)
        renderSectionHeader("B. Rincian Poin Pelanggaran");

        if (!report.violations || report.violations.length === 0) {
            const noVioBoxHeight = isTwoPageReport ? 8.5 : (8.0 + (expansionFactor * 1.5));
            targetDoc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
            targetDoc.setFillColor(255, 255, 255);
            targetDoc.roundedRect(margin, currentY, pageWidth - (margin * 2), noVioBoxHeight, 1.5, 1.5, 'FD');
            targetDoc.setFont('helvetica', 'normal');
            targetDoc.setTextColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);

            const noVioText = "Tidak terdapat catatan pelanggaran bulan ini. Ananda telah menunjukkan akhlak dan kedisiplinan yang baik sesuai tata tertib madrasah.";
            const maxTextWidth = pageWidth - (margin * 2) - 8;

            // Dynamically calibrate font size so the single line spans full width without overflowing the right border
            let noVioFontSize = 8.1;
            targetDoc.setFontSize(noVioFontSize);
            while (targetDoc.getTextWidth(noVioText) > (maxTextWidth - 1) && noVioFontSize > 6.0) {
                noVioFontSize -= 0.1;
                targetDoc.setFontSize(noVioFontSize);
            }

            targetDoc.text(noVioText, margin + 4, currentY + (noVioBoxHeight * 0.58) + 0.3, {
                maxWidth: maxTextWidth
            });

            currentY += noVioBoxHeight + sectionGap;
        } else {
            const totalPoin = report.violations.reduce((sum, v) => sum + (Number(v.points) || 0), 0);
            const viosData = report.violations.map((v, idx: number) => {
                const parsed = parseLocalDate(v.date);
                const vDate = parsed
                    ? parsed.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
                    : '-';

                let rincian = normalizeTextForPdf(v.description || '-');
                const notes: string[] = [];
                if (v.context_notes && v.context_notes.trim()) {
                    notes.push(`• Kronologi: ${normalizeTextForPdf(v.context_notes.trim())}`);
                }
                if (v.follow_up_notes && v.follow_up_notes.trim()) {
                    notes.push(`• Tindak Lanjut: ${normalizeTextForPdf(v.follow_up_notes.trim())}`);
                }
                if (notes.length > 0) {
                    rincian += '\n' + notes.join('\n');
                }

                const safePoints = Number(v.points) || 0;
                return [
                    (idx + 1).toString(),
                    vDate,
                    rincian,
                    safePoints.toString()
                ];
            });

            // Add TOTAL row
            viosData.push(['', 'TOTAL', `${report.violations.length} pelanggaran`, totalPoin.toString()]);

            autoTable(targetDoc, {
                startY: currentY,
                margin: { left: margin, right: margin, bottom: 14 },
                head: [['No', 'Tanggal', 'Rincian Pelanggaran', 'Poin']],
                body: viosData,
                theme: 'grid',
                headStyles: {
                    fillColor: [248, 250, 252],
                    textColor: PRIMARY_DARK,
                    fontStyle: 'bold',
                    halign: 'center',
                    lineWidth: 0.1,
                    lineColor: BORDER,
                    fontSize: tableBFontSize + 0.5,
                    cellPadding: tableBCellPadding
                },
                bodyStyles: {
                    textColor: PRIMARY_DARK,
                    fontSize: tableBFontSize,
                    lineWidth: 0.1,
                    lineColor: BORDER,
                    cellPadding: tableBCellPadding,
                    lineHeightFactor: 1.25,
                    valign: 'middle',
                },
                columnStyles: {
                    0: { halign: 'center', cellWidth: 10, textColor: MUTED, valign: 'middle' },
                    1: { halign: 'center', cellWidth: 28, valign: 'middle' },
                    2: { cellWidth: 'auto', valign: 'middle' },
                    3: { halign: 'center', cellWidth: 14, fontStyle: 'bold', textColor: [225, 29, 72], valign: 'middle' }
                },
                didParseCell: (data: { row: { index: number }; table: { body: unknown[] }; column: { index: number }; cell: { styles: { fillColor?: number[]; fontStyle?: string; textColor?: number[]; valign?: string } } }) => {
                    // Highlight TOTAL row with amber background
                    if (data.row.index === data.table.body.length - 1) {
                        data.cell.styles.fillColor = [254, 243, 199]; // amber-100
                        data.cell.styles.fontStyle = 'bold';
                        data.cell.styles.valign = 'middle';
                        if (data.column.index === 3) {
                            data.cell.styles.textColor = [180, 83, 9]; // amber-700
                        }
                    }
                },
                didDrawPage: (data: { cursor?: { y: number } | null }) => {
                    currentY = data.cursor?.y || currentY;
                }
            });
            currentY += sectionGap;
        }

        // 8. Rincian Poin Keaktifan & Prestasi (Section C - Conditional)
        let p1ContentFinalY = currentY;
        if (hasQuiz && report.quizPoints) {
            const estC = 6.8 + 7.6 + (groupedQP.size * 7.4) + sectionGap;
            const shouldMoveCToP2 = (currentY + estC > 266);
            if (shouldMoveCToP2) {
                targetDoc.addPage();
                addPdfHeader(targetDoc, { schoolName: resolvedSchoolName, skipLogos });
                currentY = 44.0;
            }

            renderSectionHeader("C. Rincian Poin Keaktifan & Prestasi");

            const qpData = Array.from(groupedQP.values())
                .sort((a, b) => b.totalPoints - a.totalPoints)
                .map((q, idx) => [
                    (idx + 1).toString(),
                    q.activity,
                    q.count + 'x',
                    q.totalPoints.toString()
                ]);

            autoTable(targetDoc, {
                startY: currentY,
                margin: { left: margin, right: margin, bottom: 14 },
                pageBreak: 'avoid',
                head: [['No', 'Kegiatan / Prestasi', 'Frekuensi', 'Total Poin']],
                body: qpData,
                theme: 'grid',
                headStyles: {
                    fillColor: [248, 250, 252],
                    textColor: PRIMARY_DARK,
                    fontStyle: 'bold',
                    halign: 'center',
                    lineWidth: 0.1,
                    lineColor: BORDER,
                    fontSize: tableBFontSize + 0.5,
                    cellPadding: tableBCellPadding
                },
                bodyStyles: {
                    textColor: PRIMARY_DARK,
                    fontSize: tableBFontSize,
                    lineWidth: 0.1,
                    lineColor: BORDER,
                    cellPadding: tableBCellPadding,
                    lineHeightFactor: 1.25,
                    valign: 'middle',
                },
                columnStyles: {
                    0: { halign: 'center', cellWidth: 10, textColor: MUTED, valign: 'middle' },
                    1: { cellWidth: 'auto', valign: 'middle' },
                    2: { halign: 'center', cellWidth: 26, fontStyle: 'bold', valign: 'middle' },
                    3: { halign: 'center', cellWidth: 22, fontStyle: 'bold', textColor: [5, 150, 105], valign: 'middle' } // emerald-600
                },
                didDrawPage: (data: { cursor?: { y: number } | null }) => {
                    currentY = data.cursor?.y || currentY;
                }
            });
            currentY += (targetDoc.getCurrentPageInfo().pageNumber > reportStartPage ? p2SectionGap : sectionGap);
            if (targetDoc.getCurrentPageInfo().pageNumber === reportStartPage) {
                p1ContentFinalY = currentY;
            }
        }

        // 9. Multi-Page Split & Anti-Orphan Protection
        const sectionHeaderHeight = (isTwoPageReport ? 6.0 : (5.2 + (expansionFactor * 0.5))) + 0.8;
        const currentGap = targetDoc.getCurrentPageInfo().pageNumber > reportStartPage ? p2SectionGap : sectionGap;
        const totalNotesSpace = sectionHeaderHeight + notesBoxHeight + currentGap;
        const totalSigSpace = sectionHeaderHeight + signatureBoxHeight;
        const combinedNotesAndSigSpace = totalNotesSpace + totalSigSpace;

        if ((isTwoPageReport && targetDoc.getCurrentPageInfo().pageNumber === reportStartPage) || (currentY + combinedNotesAndSigSpace > 272)) {
            targetDoc.addPage();
            addPdfHeader(targetDoc, { schoolName: resolvedSchoolName, skipLogos });
            currentY = 44.0;
        }

        // Render Catatan Wali Kelas
        renderSectionHeader(`${catatanLetter}. Catatan Wali Kelas`);

        targetDoc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
        targetDoc.setFillColor(255, 255, 255);
        targetDoc.rect(margin, currentY, pageWidth - (margin * 2), notesBoxHeight, 'FD');

        targetDoc.setFont('helvetica', 'normal');
        targetDoc.setFontSize(notesFontSize);
        targetDoc.setTextColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
        targetDoc.text(generalNotes, margin + 4, currentY + notesTopPadding, {
            align: 'justify',
            maxWidth: notesWidth,
            lineHeightFactor: notesLineHeightFactor
        });

        currentY += notesBoxHeight + (targetDoc.getCurrentPageInfo().pageNumber > reportStartPage ? p2SectionGap : sectionGap);

        // Render Pengesahan (Signatures)
        if (currentY + totalSigSpace > 272) {
            targetDoc.addPage();
            addPdfHeader(targetDoc, { schoolName: resolvedSchoolName, skipLogos });
            currentY = 44.0;
        }

        renderSectionHeader(`${pengesahanLetter}. Pengesahan`);

        targetDoc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
        targetDoc.setFillColor(255, 255, 255);
        targetDoc.rect(margin, currentY, pageWidth - (margin * 2), signatureBoxHeight, 'FD');

        // Divider line in middle
        targetDoc.line(pageWidth / 2, currentY, pageWidth / 2, currentY + signatureBoxHeight);

        const halfBoxWidth = (pageWidth - (margin * 2)) / 2;
        const leftCenterX = margin + (halfBoxWidth / 2);
        const rightCenterX = (pageWidth / 2) + (halfBoxWidth / 2);

        // Header strips
        const stripHeight = isTwoPageReport ? 6.0 : (5.0 + (expansionFactor * 0.5));
        targetDoc.setFillColor(BG_LIGHT[0], BG_LIGHT[1], BG_LIGHT[2]);
        targetDoc.rect(margin, currentY, halfBoxWidth, stripHeight, 'F');
        targetDoc.rect(pageWidth / 2, currentY, halfBoxWidth, stripHeight, 'F');
        targetDoc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
        targetDoc.line(margin, currentY + stripHeight, pageWidth - margin, currentY + stripHeight);

        // Header titles
        targetDoc.setFont('helvetica', 'bold');
        targetDoc.setFontSize(isTwoPageReport ? 8.5 : (8.0 + (expansionFactor * 0.5)));
        targetDoc.setTextColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
        targetDoc.text("PIHAK ORANG TUA / WALI", leftCenterX, currentY + (stripHeight * 0.7), { align: 'center' });
        targetDoc.text("WALI KELAS", rightCenterX, currentY + (stripHeight * 0.7), { align: 'center' });

        // Subtitle (Date)
        const subtitleY = currentY + stripHeight + (isTwoPageReport ? 4.5 : (3.5 + (expansionFactor * 0.5)));
        targetDoc.setFont('helvetica', 'normal');
        targetDoc.setFontSize(isTwoPageReport ? 8.0 : (7.5 + (expansionFactor * 0.5)));
        targetDoc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
        targetDoc.text("Mengetahui,", leftCenterX, subtitleY, { align: 'center' });
        targetDoc.text(`${resolvedCity}, ${printDate}`, rightCenterX, subtitleY, { align: 'center' });

        // Signer names & lines
        const signerLineY = currentY + signatureBoxHeight - (isTwoPageReport ? 7.5 : (4.5 + (expansionFactor * 1.0)));
        const parentRoleY = signerLineY - (isTwoPageReport ? 5.5 : (4.0 + (expansionFactor * 0.5)));

        targetDoc.setFont('helvetica', 'normal');
        targetDoc.setFontSize(isTwoPageReport ? 8.0 : (7.5 + (expansionFactor * 0.5)));
        targetDoc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
        targetDoc.text("Orang Tua / Wali Murid", leftCenterX, parentRoleY, { align: 'center' });
        targetDoc.setFontSize(isTwoPageReport ? 8.5 : (8.0 + (expansionFactor * 0.5)));
        targetDoc.setTextColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
        targetDoc.text("( ................................... )", leftCenterX, signerLineY, { align: 'center' });

        const resolvedTeacherName = report.teacherName || (user?.name && user.name.trim() !== '' && user.name.trim().toLowerCase() !== 'wali kelas' ? user.name.trim() : '');
        const hasValidTeacherName = Boolean(resolvedTeacherName);
        const rawTeacherName = hasValidTeacherName ? normalizeTextForPdf(formatDegreeProperly(resolvedTeacherName)) : "...................................";
        targetDoc.setFont('helvetica', 'bold');
        targetDoc.setFontSize(isTwoPageReport ? 8.5 : (8.0 + (expansionFactor * 0.5)));
        targetDoc.setTextColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
        const teacherName = fitTextWithEllipsis(targetDoc, rawTeacherName, halfBoxWidth - 8);
        targetDoc.text(teacherName, rightCenterX, signerLineY, { align: 'center' });

        const textWidth = targetDoc.getTextWidth(teacherName);
        targetDoc.setDrawColor(PRIMARY_DARK[0], PRIMARY_DARK[1], PRIMARY_DARK[2]);
        targetDoc.setLineWidth(0.2);
        targetDoc.line(rightCenterX - (textWidth / 2) - 2, signerLineY + 1.0, rightCenterX + (textWidth / 2) + 2, signerLineY + 1.0);

        currentY += signatureBoxHeight;

        const pageCount = targetDoc.getNumberOfPages() - reportStartPage + 1;
        return {
            finalY: currentY,
            pageCount,
            p1ContentFinalY
        };
    };

    const resolvedSchoolName = options?.schoolName || 'MI AL IRSYAD AL ISLAMIYYAH KOTA MADIUN';
    const resolvedAcademicYear = options?.academicYear || '2026/2027';
    const resolvedSemester = options?.semesterName || 'Ganjil';
    const resolvedCity = options?.city?.trim() || 'Madiun';

    const renderCtx: SingleReportRenderContext = {
        autoTable: autoTable as (d: jsPDF, opts: Record<string, unknown>) => void,
        pageWidth,
        pageHeight,
        margin,
        resolvedSchoolName,
        resolvedAcademicYear,
        resolvedSemester,
        resolvedCity,
        monthName,
        printDate,
        user
    };

    const totalReports = reports.length;
    if (totalReports === 0) return;

    const { default: JsPDF } = await import('jspdf');
    for (let i = 0; i < totalReports; i++) {
        // Report progress before generating each student's page & yield so UI repaints
        onProgress?.(i + 1, totalReports);
        await new Promise((resolve) => setTimeout(resolve, 0));

        const report = reports[i];

        // =========================================================================
        // PASS 1: VIRTUAL DRY-RUN MEASUREMENT
        // =========================================================================
        const probeDoc = new JsPDF();
        const probe1 = renderSingleBintangReport(
            probeDoc,
            report,
            { isTwoPageReport: false, expansionFactor: 0, p1Expansion: 0, skipLogos: true },
            renderCtx
        );

        let isTwoPageReport = false;
        let expansionFactor = 0;
        let p1Expansion = 0;

        if (probe1.pageCount === 1 && probe1.finalY <= 270) {
            // Fits cleanly on 1 page!
            isTwoPageReport = false;
            const remainingSpace = Math.max(0, 260 - probe1.finalY);
            // Dynamic scaling: allows expansionFactor up to 2.0 for low-content students
            let targetExpansion = Math.min(2.0, Math.max(0, remainingSpace / 22));

            // Verify with an in-memory probe that targetExpansion does not cause overflow
            if (targetExpansion > 0.2) {
                const testDoc = new JsPDF();
                const testProbe = renderSingleBintangReport(
                    testDoc,
                    report,
                    { isTwoPageReport: false, expansionFactor: targetExpansion, p1Expansion: 0, skipLogos: true },
                    renderCtx
                );
                if (testProbe.pageCount > 1 || testProbe.finalY > 270) {
                    // Back off to guaranteed safe expansion
                    targetExpansion = Math.max(0, Math.min(1.0, (260 - probe1.finalY) / 50));
                }
            }
            expansionFactor = targetExpansion;
            p1Expansion = 0;
        } else {
            // Definitively requires 2 pages!
            isTwoPageReport = true;
            expansionFactor = 0;

            const probe2Doc = new JsPDF();
            const probe2 = renderSingleBintangReport(
                probe2Doc,
                report,
                { isTwoPageReport: true, expansionFactor: 0, p1Expansion: 0, skipLogos: true },
                renderCtx
            );

            // probe2.p1ContentFinalY is the physically measured final Y on Page 1!
            const p1Remaining = Math.max(0, 252 - probe2.p1ContentFinalY);
            p1Expansion = Math.min(1.0, Math.max(0, p1Remaining / 50));
        }

        // =========================================================================
        // PASS 2: FINAL PRECISION RENDER ONTO ACTUAL DOCUMENT
        // =========================================================================
        if (i > 0) {
            doc.addPage();
        }

        renderSingleBintangReport(
            doc,
            report,
            { isTwoPageReport, expansionFactor, p1Expansion },
            renderCtx
        );
    }
};

export const downloadBintangReportAction = async ({
    studentId,
    targetStudentIds,
    classId,
    month,
    user,
    customPrintDate,
    onProgress
}: {
    studentId?: string;
    targetStudentIds?: string[];
    classId?: string;
    month: string;
    user: AppUser | null;
    customPrintDate?: string;
    onProgress?: (current: number, total: number) => void;
}) => {
    if (!studentId && (!targetStudentIds || targetStudentIds.length === 0) && !classId) return;

    let studentsToFetch: Array<{ id: string; name?: string | null; access_code?: string | null; class_id?: string | null; nis?: string | null; nisn?: string | null; classes?: { name: string | null } | null }> = [];
    const classMap = new Map<string, { id: string; name: string; user_id?: string | null; wali_kelas_id?: string | null }>();
    
    if (targetStudentIds && targetStudentIds.length > 0) {
        const sData = await fetchChunkedPdfRows<{ id: string; name?: string | null; access_code?: string | null; class_id?: string | null; nis?: string | null; nisn?: string | null }>(
            targetStudentIds,
            (ids) => supabase
                .from('students')
                .select('id, name, access_code, class_id, nis, nisn')
                .in('id', ids)
                .is('deleted_at', null)
        );
        sData.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'id'));

        const distinctClassIds = [...new Set(sData.map(s => s.class_id).filter(Boolean) as string[])];
        if (distinctClassIds.length > 0) {
            for (const chunk of chunkArray(distinctClassIds)) {
                const { data: cData, error: cError } = await supabase
                    .from('classes')
                    .select('id, name, user_id, wali_kelas_id')
                    .in('id', chunk);
                if (cError) {
                    console.warn('Failed to fetch classes for PDF bulk export', cError);
                } else {
                    (cData || []).forEach(c => classMap.set(c.id, c));
                }
            }
        }

        studentsToFetch = sData.map(s => ({
            ...s,
            classes: { name: (s.class_id && classMap.get(s.class_id)?.name) || '-' }
        }));
    } else if (studentId) {
        const { data: sData, error: sError } = await supabase
            .from('students')
            .select('id, name, access_code, class_id, nis, nisn')
            .eq('id', studentId)
            .is('deleted_at', null)
            .single();
        if (sError) throw sError;

        let className = '-';
        if (sData.class_id) {
            const { data: cData, error: cError } = await supabase
                .from('classes')
                .select('id, name, user_id, wali_kelas_id')
                .eq('id', sData.class_id)
                .maybeSingle();
            if (cError) {
                console.warn('Failed to fetch class for single student PDF export', cError);
            } else if (cData) {
                className = cData.name;
                classMap.set(cData.id, cData);
            }
        }
        studentsToFetch = [{ ...sData, classes: { name: className } }];
    } else if (classId) {
        const { data: cData, error: cError } = await supabase
            .from('classes')
            .select('id, name, user_id, wali_kelas_id')
            .eq('id', classId)
            .maybeSingle();
        if (cError) {
            console.warn('Failed to fetch class metadata for class PDF export', cError);
        } else if (cData) {
            classMap.set(cData.id, cData);
        }
        const className = cData?.name || '-';

        const { data: sData, error: sError } = await supabase
            .from('students')
            .select('id, name, access_code, class_id, nis, nisn')
            .eq('class_id', classId)
            .is('deleted_at', null)
            .order('name', { ascending: true });
        if (sError) throw sError;
        studentsToFetch = (sData || []).map(s => ({ ...s, classes: { name: className } }));
    }

    if (studentsToFetch.length === 0) {
        throw new Error('Data siswa tidak ditemukan.');
    }

    // Resolve homeroom teacher assignments first, then classes.wali_kelas_id / user_id
    const allClassIds = Array.from(classMap.keys());
    const homeroomByClassId = new Map<string, string>();
    if (allClassIds.length > 0) {
        try {
            for (const chunk of chunkArray(allClassIds)) {
                const { data: tcaRows, error: tcaError } = await supabase
                    .from('teacher_class_assignments')
                    .select('class_id, teacher_user_id')
                    .in('class_id', chunk)
                    .eq('assignment_role', 'homeroom')
                    .is('deleted_at', null);
                if (tcaError) {
                    console.warn('Failed to fetch teacher_class_assignments for homeroom', tcaError);
                } else {
                    (tcaRows || []).forEach((row: { class_id?: string | null; teacher_user_id?: string | null }) => {
                        if (row.class_id && row.teacher_user_id && !homeroomByClassId.has(row.class_id)) {
                            homeroomByClassId.set(row.class_id, row.teacher_user_id);
                        }
                    });
                }
            }
        } catch (e) {
            console.warn('Failed to fetch teacher_class_assignments for homeroom', e);
        }
    }

    const teacherUserIds = Array.from(
        new Set([
            ...Array.from(homeroomByClassId.values()),
            ...Array.from(classMap.values())
                .flatMap(c => [c.wali_kelas_id, c.user_id])
                .filter(Boolean) as string[],
        ])
    );

    const teacherNameByUser = new Map<string, string>();
    if (teacherUserIds.length > 0) {
        try {
            for (const chunk of chunkArray(teacherUserIds)) {
                const { data: roleRows, error: roleError } = await supabase
                    .from('user_roles')
                    .select('user_id, full_name')
                    .in('user_id', chunk);
                if (roleError) {
                    console.warn('Failed to fetch homeroom teacher names from user_roles', roleError);
                } else {
                    (roleRows || []).forEach(r => {
                        if (r.user_id && r.full_name?.trim()) {
                            teacherNameByUser.set(r.user_id, r.full_name.trim());
                        }
                    });
                }
            }
        } catch (e) {
            console.warn('Failed to fetch homeroom teacher names from user_roles', e);
        }
    }

    const getClassTeacherName = (cId?: string | null): string => {
        if (!cId) return '';
        const assignedTeacherId = homeroomByClassId.get(cId);
        if (assignedTeacherId && teacherNameByUser.has(assignedTeacherId)) {
            return teacherNameByUser.get(assignedTeacherId)!;
        }
        const classRow = classMap.get(cId);
        if (!classRow) return '';
        const teacherUserId = classRow.wali_kelas_id || classRow.user_id;
        if (teacherUserId && teacherNameByUser.has(teacherUserId)) {
            return teacherNameByUser.get(teacherUserId)!;
        }
        return '';
    };

    const fallbackTeacherName = (user?.name && user.name.trim() !== '' && user.name.trim().toLowerCase() !== 'wali kelas')
        ? user.name.trim()
        : '';

    const effectiveUser: AppUser | null = user || null;

    const reports = [];

    // Batch fetch untuk seluruh siswa (chunked & paginated untuk menghindari batas URL/1000 row)
    const studentIds = studentsToFetch.map(s => s.id);
    const [year, monthNum] = month.split('-');
    const nextMonthNum = parseInt(monthNum) === 12 ? 1 : parseInt(monthNum) + 1;
    const nextYear = parseInt(monthNum) === 12 ? parseInt(year) + 1 : parseInt(year);
    const monthStart = `${month}-01`;
    const monthEnd = `${nextYear}-${nextMonthNum.toString().padStart(2, '0')}-01`;

    interface PdfViolationRow {
        id: string;
        student_id: string;
        description: string;
        points: number;
        date: string;
        created_at: string;
        severity?: string | null;
        context_notes?: string | null;
        follow_up_notes?: string | null;
        follow_up_status?: string | null;
    }

    interface PdfQuizRow {
        id: string;
        student_id: string;
        quiz_name: string | null;
        subject: string | null;
        points: number;
        category: string | null;
        quiz_date: string | null;
        created_at: string;
        semester_id: string | null;
    }

    const [allEvals, rawVios, rawQuiz, attitudeMap] = await Promise.all([
        studentIds.length > 0
            ? fetchChunkedPdfRows<BintangEvaluation>(
                studentIds,
                (ids) => supabase
                    .from('bintang_monthly_evaluations')
                    .select('*')
                    .in('student_id', ids)
                    .eq('month', month)
            )
            : Promise.resolve([] as BintangEvaluation[]),
        studentIds.length > 0
            ? fetchChunkedPdfRows<PdfViolationRow>(
                studentIds,
                (ids) => supabase
                    .from('violations')
                    .select('id, student_id, description, points, date, created_at, severity, context_notes, follow_up_notes, follow_up_status')
                    .in('student_id', ids)
                    .gte('date', monthStart)
                    .lt('date', monthEnd)
                    .is('deleted_at', null)
                    .order('date', { ascending: true })
            )
            : Promise.resolve([] as PdfViolationRow[]),
        studentIds.length > 0
            ? fetchChunkedPdfRows<PdfQuizRow>(
                studentIds,
                (ids) => supabase
                    .from('quiz_points')
                    .select('id, student_id, quiz_name, subject, points, category, quiz_date, created_at, semester_id')
                    .in('student_id', ids)
                    .is('deleted_at', null)
                    .gte('quiz_date', monthStart)
                    .lt('quiz_date', monthEnd)
                    .order('quiz_date', { ascending: true })
            )
            : Promise.resolve([] as PdfQuizRow[]),
        studentIds.length > 0
            ? bintangService.getAttitudeMapForStudentsInMonth(studentIds, month)
            : Promise.resolve({} as Record<string, { spiritual?: string; social?: string }>),
    ]);

    const allVios = dedupeViolations(rawVios);
    const allQuiz = dedupeQuizPoints(rawQuiz);

    const viosByStudent = new Map<string, PdfViolationRow[]>();
    for (const v of allVios) {
        const list = viosByStudent.get(v.student_id) || [];
        list.push(v);
        viosByStudent.set(v.student_id, list);
    }
    const quizByStudent = new Map<string, number>();
    for (const q of allQuiz) {
        quizByStudent.set(q.student_id, (quizByStudent.get(q.student_id) || 0) + (Number(q.points) || 0));
    }

    for (const student of studentsToFetch) {
        const currentEval = allEvals.find((e) => e.student_id === student.id && e.month === month) || null;
        const vios = viosByStudent.get(student.id) || [];
        const totalQuizPoints = quizByStudent.get(student.id) || 0;
        const aspects = calculateAspectPoints(vios, totalQuizPoints);

        const classTeacher = getClassTeacherName(student.class_id);
        const hasKnownClass = Boolean(student.class_id && classMap.has(student.class_id));
        const resolvedTeacherName = classTeacher || (hasKnownClass ? '' : fallbackTeacherName);

        reports.push({
            student,
            teacherName: resolvedTeacherName ? formatDegreeProperly(resolvedTeacherName) : undefined,
            evaluation: currentEval || null,
            aspects,
            violations: vios,
            quizPoints: allQuiz.filter(q => q.student_id === student.id),
            attitude: attitudeMap?.[student.id],
        });
    }

    const { default: jsPDF } = await import('jspdf');
    const doc = new jsPDF();

    const [yearStr, monthStr] = month.split('-');
    const parsedYear = parseInt(yearStr, 10) || new Date().getFullYear();
    const parsedMonthNum = parseInt(monthStr, 10) || (new Date().getMonth() + 1);
    const monthDate = new Date(parsedYear, parsedMonthNum - 1, 1);
    const monthName = monthDate.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    let printDate = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    if (customPrintDate && customPrintDate.trim()) {
        const rawDate = customPrintDate.trim();
        const parsed = parseLocalDate(rawDate);
        if (parsed) {
            printDate = parsed.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
        } else {
            printDate = rawDate;
        }
    }

    // Derive academic year and semester from the selected month (month >= 7 -> Sem 1, else Sem 2)
    const monthSemester = parsedMonthNum >= 7 ? '1' : '2';
    const monthAcadYearStart = monthSemester === '1' ? parsedYear : parsedYear - 1;
    const academicYear = `${monthAcadYearStart}/${monthAcadYearStart + 1}`;
    const semesterName = monthSemester === '1' ? 'Ganjil' : 'Genap';

    await generateBintangReportPdf(doc, reports, monthName, printDate, effectiveUser, {
        schoolName: undefined, // Will use default from addPdfHeader
        academicYear,
        semesterName
    }, onProgress);

    const exportDate = formatExportDate();
    const safeMonth = sanitizePdfFilenamePart(monthName);
    let fileName = `Bintang_${safeMonth}_${exportDate}.pdf`;
    if (targetStudentIds && targetStudentIds.length > 0) {
        const className = reports[0]?.student?.classes?.name;
        const safeClassPart = className ? `${sanitizePdfFilenamePart(className)}_` : '';
        fileName = `Bintang_Bulk_${safeClassPart}${targetStudentIds.length}Siswa_${safeMonth}_${exportDate}.pdf`;
    } else if (classId) {
        const safeClass = sanitizePdfFilenamePart(reports[0]?.student?.classes?.name || classId);
        fileName = `Bintang_Kelas_${safeClass}_${safeMonth}_${exportDate}.pdf`;
    } else if (reports[0]?.student?.name) {
        const safeStudentName = sanitizePdfFilenamePart(reports[0].student.name);
        fileName = `Bintang_${safeStudentName}_${safeMonth}_${exportDate}.pdf`;
    }

    doc.save(fileName);
};
