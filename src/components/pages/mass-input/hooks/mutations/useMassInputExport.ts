import { useState } from 'react';
import { supabase } from '../../../../../services/supabase';
import type { AppUser } from '../../../../../hooks/useAuth';
import { ClassRow, StudentRow } from '../../types';
import { formatExportDate } from '../../../../../utils/exportFormatUtils';
import { generateStudentReport, ReportData as ReportDataType } from '../../../../../services/pdfGenerator';
import { addPdfHeader, ensureLogosLoaded } from '../../../../../utils/pdfHeaderUtils';
import { getAutoTable, getJsPDF } from '../../../../../utils/dynamicImports';
import { sanitizeFilename } from '../../../../../services/securityEnhanced';
import { isSasAssessmentName } from './useSubjectGradeMutation';
import { dedupeAcademicRecords, dedupeQuizPoints, dedupeViolations } from '../../../../../utils/academicRecordUtils';
import { generateTeacherNotesBatched } from '../../../../../utils/aiBatch';
import { useToast } from '../../../../../hooks/useToast';
import { schoolDate } from '../../../../../utils/reminderDates';
import { fetchAllPages } from '../../../../../utils/fetchAllPages';

interface UseMassInputExportParams {
    selectedClass: string;
    subjectGradeInfo: { subject: string; assessment_name: string; notes: string; semester: string };
    academicPrintCategory?: 'ph' | 'sas';
    academicPrintAssessment?: string;
    selectedStudentIds: Set<string>;
    studentsData: StudentRow[] | undefined;
    classes: ClassRow[] | undefined;
    noteMethod: 'ai' | 'template';
    templateNote: string;
    activeSemester: { id: string; semester_number?: number } | null | undefined;
    activeAcademicYear: { name: string } | null | undefined;
    user: AppUser | null;
    toast: ReturnType<typeof useToast>;
}

export function useMassInputExport({
    selectedClass,
    subjectGradeInfo,
    academicPrintCategory = 'ph',
    academicPrintAssessment = '__ALL__',
    selectedStudentIds,
    studentsData,
    classes,
    noteMethod,
    templateNote,
    activeSemester,
    activeAcademicYear,
    user,
    toast,
}: UseMassInputExportParams) {
    const [isExporting, setIsExporting] = useState(false);
    const [exportProgress, setExportProgress] = useState('0%');

    const STUDENT_ID_CHUNK_SIZE = 100;

    const fetchChunked = async <T,>(
        studentIds: string[],
        fetchChunk: (chunk: string[], from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
    ): Promise<T[]> => {
        const results: T[] = [];
        for (let i = 0; i < studentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
            const chunk = studentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
            const rows = await fetchAllPages<T>((from, to) => fetchChunk(chunk, from, to));
            results.push(...rows);
        }
        return results;
    };

    const fetchBulkReportData = async (studentIds: string[], semesterId: string): Promise<ReportDataType[]> => {
        if (studentIds.length === 0) return [];
        // A class's attendance for one semester already passes the 1000-row
        // response cap, so every table is chunked by 100 students and paged
        // (ordered by id so pages neither overlap nor skip). A failed page fails
        // the export instead of printing reports from partial data.
        type StudentScoped = { student_id: string };
        const [
            studentsList,
            reportsRows,
            attendanceRows,
            academicRows,
            violationRows,
            quizPointRows,
            achievementRows,
        ] = await Promise.all([
            fetchChunked<{ id: string; name: string }>(studentIds, (chunk, from, to) =>
                supabase.from('students').select('*, classes(id, name)').in('id', chunk).is('deleted_at', null).order('id').range(from, to),
            ),
            fetchChunked<StudentScoped>(studentIds, (chunk, from, to) =>
                supabase.from('reports').select('*').in('student_id', chunk).is('deleted_at', null).order('id').range(from, to),
            ),
            fetchChunked<StudentScoped>(studentIds, (chunk, from, to) =>
                supabase.from('attendance').select('*').in('student_id', chunk).eq('semester_id', semesterId).is('deleted_at', null).order('id').range(from, to),
            ),
            fetchChunked<StudentScoped>(studentIds, (chunk, from, to) =>
                supabase.from('academic_records').select('*').in('student_id', chunk).eq('semester_id', semesterId).is('deleted_at', null).order('id').range(from, to),
            ),
            fetchChunked<StudentScoped>(studentIds, (chunk, from, to) =>
                supabase.from('violations').select('*').in('student_id', chunk).eq('semester_id', semesterId).is('deleted_at', null).order('id').range(from, to),
            ),
            fetchChunked<StudentScoped>(studentIds, (chunk, from, to) =>
                supabase.from('quiz_points').select('*').in('student_id', chunk).eq('semester_id', semesterId).is('deleted_at', null).order('id').range(from, to),
            ),
            fetchChunked<StudentScoped>(studentIds, (chunk, from, to) =>
                supabase.from('student_achievements').select('*').in('student_id', chunk).eq('semester_id', semesterId).is('deleted_at', null).order('id').range(from, to),
            ),
        ]).catch((err: unknown) => {
            const message = err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : String(err);
            throw new Error(`Data rapor gagal diambil lengkap: ${message}`);
        });

        const groupByStudent = (rows: StudentScoped[]) => {
            const byStudent = new Map<string, unknown[]>();
            rows.forEach((item) => {
                const arr = byStudent.get(item.student_id) || [];
                arr.push(item);
                byStudent.set(item.student_id, arr);
            });
            return byStudent;
        };
        const reportsByStudent = groupByStudent(reportsRows);
        const attendanceByStudent = groupByStudent(attendanceRows);
        const academicByStudent = groupByStudent(academicRows);
        const violationsByStudent = groupByStudent(violationRows);
        const quizPointsByStudent = groupByStudent(quizPointRows);
        const achievementsByStudent = groupByStudent(achievementRows);

        const studentMap = new Map(studentsList.map(s => [s.id, s]));
        return studentIds
            .map(id => studentMap.get(id))
            .filter(Boolean)
            .map(student => ({
                student: student as never,
                reports: (reportsByStudent.get(student!.id) || []) as never,
                attendanceRecords: (attendanceByStudent.get(student!.id) || []) as never,
                academicRecords: dedupeAcademicRecords((academicByStudent.get(student!.id) || []) as never) as never,
                violations: dedupeViolations((violationsByStudent.get(student!.id) || []) as never) as never,
                quizPoints: dedupeQuizPoints((quizPointsByStudent.get(student!.id) || []) as never) as never,
                achievements: (achievementsByStudent.get(student!.id) || []) as never
            }));
    };

    const handlePrintBulkReports = async () => {
        if (selectedStudentIds.size === 0) { toast.warning('Pilih setidaknya satu siswa.'); return; }
        if (!studentsData) return;
        setIsExporting(true); setExportProgress('0%'); toast.info(`Mulai proses cetak ${selectedStudentIds.size} rapor...`);
        const studentsToPrint = studentsData.filter(s => selectedStudentIds.has(s.id));
        try {
            setExportProgress('10%');
            if (!activeSemester?.id) throw new Error('Semester aktif tidak ditemukan.');
            const allReportData = await fetchBulkReportData(studentsToPrint.map(s => s.id), activeSemester.id);
            setExportProgress('40%');
            let teacherNotesMap: Map<string, string>;
            if (noteMethod === 'template') {
                teacherNotesMap = new Map(allReportData.map(data => [data.student.id, templateNote.replace(/\[Nama Siswa\]/g, data.student.name)]));
            } else {
                const studentDataForPrompt = allReportData.map(data => {
                    const academicSummary = data.academicRecords.length > 0
                        ? `Nilai rata-rata: ${Math.round(data.academicRecords.reduce((sum, r) => sum + r.score, 0) / data.academicRecords.length)}. Pelajaran terbaik: ${[...data.academicRecords].sort((a, b) => b.score - a.score)[0]?.subject || 'N/A'}.`
                        : 'Belum ada data nilai.';
                    const behaviorSummary = data.violations.length > 0
                        ? `${data.violations.length} pelanggaran dengan total ${data.violations.reduce((sum, v) => sum + v.points, 0)} poin.`
                        : 'Perilaku baik, tidak ada pelanggaran.';
                    const effectiveStatus = (r: { status: string; official_status?: string | null }) => (r as { status: string; official_status?: string | null }).official_status ?? r.status;
                    const attendanceSummary = `Sakit: ${data.attendanceRecords.filter(r => effectiveStatus(r) === 'Sakit').length}, Izin: ${data.attendanceRecords.filter(r => effectiveStatus(r) === 'Izin').length}, Alpha: ${data.attendanceRecords.filter(r => effectiveStatus(r) === 'Alpha').length}.`;
                    return { studentId: data.student.id, studentName: data.student.name, academicSummary, behaviorSummary, attendanceSummary };
                });
                const systemInstruction = `Anda adalah wali kelas yang menulis catatan rapor SINGKAT. ATURAN KETAT:
1. Setiap catatan HANYA 2-3 kalimat (maksimal 40 kata per siswa)
2. Format: [Penilaian singkat]. [Saran/motivasi].
3. TIDAK perlu menyebutkan angka/data yang sudah ada
4. Langsung, to the point, tidak bertele-tele
5. Bahasa Indonesia formal tapi hangat

Format JSON yang diharapkan:
{
  "notes": [
    { "studentId": "ID_SISWA", "teacherNote": "Catatan singkat 2-3 kalimat..." }
  ]
}`;
                teacherNotesMap = await generateTeacherNotesBatched(
                    studentDataForPrompt,
                    systemInstruction,
                    (done, total) => setExportProgress(Math.round(40 + (done / total) * 25) + '%')
                );
            }
            setExportProgress('70%');
            const { default: jsPDF } = await getJsPDF();
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
            let isFirstPage = true;
            for (let i = 0; i < allReportData.length; i++) {
                const reportData = allReportData[i];
                const teacherNote = teacherNotesMap.get(reportData.student.id) || 'Catatan tidak dapat dibuat.';
                if (!isFirstPage) doc.addPage();
                isFirstPage = false;
                const semNumber = activeSemester?.semester_number ?? 1;
                const semName = semNumber % 2 !== 0 ? 'Ganjil' : 'Genap';
                const acadYear = activeAcademicYear?.name || `${new Date().getFullYear()} / ${new Date().getFullYear() + 1}`;
                await generateStudentReport(doc, reportData, teacherNote, schoolDate(), semName, acadYear, user);
                setExportProgress(`${Math.round(70 + ((i + 1) / studentsToPrint.length) * 30)}%`);
            }
            const selectedClassName = classes?.find(c => c.id === selectedClass)?.name || 'Kelas';
            const exportDate = formatExportDate();
            const fileName = allReportData.length === 1
                ? `Rapor_${sanitizeFilename(allReportData[0]?.student.name || studentsToPrint[0]?.name || 'Siswa')}_${sanitizeFilename(selectedClassName)}_${exportDate}.pdf`
                : `Rapor_Massal_${sanitizeFilename(selectedClassName)}_${exportDate}.pdf`;
            doc.save(fileName);
            toast.success(allReportData.length === 1 ? 'Rapor siswa berhasil diunduh!' : 'Semua rapor terpilih berhasil digabung dalam satu PDF!');
        } catch (err) {
            console.error('Gagal membuat rapor massal:', err);
            toast.error(`Gagal membuat rapor massal: ${err instanceof Error ? err.message : 'Unknown error'}`);
        } finally { setIsExporting(false); }
    };

    const handlePrintGrades = async () => {
        if (!selectedClass || !subjectGradeInfo.subject) { toast.warning('Pilih kelas dan mata pelajaran.'); return; }
        if (selectedStudentIds.size === 0) { toast.warning('Pilih setidaknya satu siswa untuk mencetak.'); return; }
        setIsExporting(true); toast.info('Membuat rekap nilai...');
        try {
            await ensureLogosLoaded();
            const { default: jsPDF } = await getJsPDF();
            const { default: autoTable } = await getAutoTable();
            const doc = new jsPDF();
            const className = classes?.find(c => c.id === selectedClass)?.name || 'Kelas';
            const targetSemesterId = subjectGradeInfo.semester || activeSemester?.id || null;
            const categoryLabel = academicPrintCategory === 'sas' ? 'SAS / SAT' : 'PH / Sumatif';
            const pageWidth = doc.internal.pageSize.getWidth();
            let y = addPdfHeader(doc, { orientation: 'portrait' });
            doc.setFontSize(14); doc.setFont('helvetica', 'bold');
            doc.text(`Rekap Nilai ${categoryLabel}: ${subjectGradeInfo.subject}`, pageWidth / 2, y, { align: 'center' });
            y += 8;
            doc.setFontSize(11); doc.setFont('helvetica', 'normal');
            doc.text(`Kelas: ${className}`, 14, y);
            doc.text(`Tanggal Cetak: ${new Date().toLocaleDateString('id-ID')}`, pageWidth - 14, y, { align: 'right' });
            const tableStartY = y + 8;

            const rawAllSubjectGrades = await fetchChunked<{ student_id: string; subject: string; created_at: string; assessment_name?: string; score: number }>(
                Array.from(selectedStudentIds),
                (chunk, from, to) => {
                    let query = supabase
                        .from('academic_records')
                        .select('id, student_id, subject, assessment_name, score, semester_id, created_at')
                        .eq('subject', subjectGradeInfo.subject)
                        .in('student_id', chunk)
                        .is('deleted_at', null);
                    query = targetSemesterId
                        ? query.eq('semester_id', targetSemesterId)
                        : query.is('semester_id', null);
                    return query.order('id').range(from, to);
                },
            );

            const deduped = dedupeAcademicRecords(rawAllSubjectGrades);
            const filteredGrades = deduped.filter(r => {
                const name = r.assessment_name || 'Lainnya';
                const matchesCategory = academicPrintCategory === 'sas' ? isSasAssessmentName(name) : !isSasAssessmentName(name);
                if (!matchesCategory) return false;
                if (academicPrintAssessment && academicPrintAssessment !== '__ALL__') {
                    return name === academicPrintAssessment;
                }
                return true;
            });

            const allAssessments = [...new Set(filteredGrades.map((r) => r.assessment_name || 'Lainnya'))]
                .sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));

            if (allAssessments.length === 0) {
                toast.warning(`Belum ada nilai ${categoryLabel} untuk ${subjectGradeInfo.subject}.`);
                return;
            }

            const head = [['No', 'Nama Siswa', ...allAssessments]];
            const tableData = (studentsData || [])
                .filter(s => selectedStudentIds.has(s.id))
                .map((s, index) => {
                    const studentScores: Record<string, string | number> = {};
                    filteredGrades.filter(r => r.student_id === s.id).forEach(r => { studentScores[r.assessment_name || 'Lainnya'] = r.score; });
                    const rowData: (string | number)[] = [index + 1, s.name];
                    allAssessments.forEach(aName => { rowData.push(studentScores[aName] ?? '-'); });
                    return rowData;
                });

            autoTable(doc, { startY: tableStartY, head, body: tableData, theme: 'grid', headStyles: { fillColor: '#0284c7' } });
            const scopeSlug = academicPrintAssessment && academicPrintAssessment !== '__ALL__' ? academicPrintAssessment : categoryLabel;
            const safeFilename = sanitizeFilename(`Nilai_${subjectGradeInfo.subject}_${scopeSlug}_${className}_${formatExportDate()}.pdf`).replace(/\s+/g, '_');
            doc.save(safeFilename);
            toast.success('Rekap nilai berhasil diunduh.');
        } catch (err) {
            toast.error(`Gagal mencetak rekap nilai: ${err instanceof Error ? err.message : 'periksa koneksi lalu coba lagi.'}`);
        } finally {
            setIsExporting(false);
        }
    };

    return {
        handlePrintBulkReports,
        handlePrintGrades,
        isExporting,
        exportProgress,
    };
}
