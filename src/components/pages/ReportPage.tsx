import React, { useMemo, useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase, isAiEnabled } from '../../services/supabase';
import { generateGeminiContent, getAssistantContent } from '../../services/geminiService';
import { useAuth } from '../../hooks/useAuth';
import { useUserSettings } from '../../hooks/useUserSettings';
import { Database } from '../../services/database.types';
import { generateStudentReport, ReportData, ensureLogoLoaded } from '../../services/pdfGenerator';
import { resolveHistoricalClassName } from '../../services/gradePromotionService';
import { Button } from '../ui/Button';
import { PrinterIcon, ArrowLeftIcon, SettingsIcon, CalendarIcon, PencilIcon, SparklesIcon, Share2Icon } from '../Icons';
import { Loader2 } from 'lucide-react';
import { createWhatsAppLink, generateReportMessage } from '../../utils/whatsappUtils';
import { getJsPDF } from '../../utils/dynamicImports';
import { useToast } from '../../hooks/useToast';
import { useSemester } from '../../contexts/SemesterContext';
import { formatExportDate } from '../../utils/exportFormatUtils';
import { fetchAllPages } from '../../utils/fetchAllPages';
import { dedupeAcademicRecords, dedupeQuizPoints, dedupeViolations } from '../../utils/academicRecordUtils';
import { ReportPageSkeleton } from '../skeletons';
import { StudentAchievement } from '../../types';

type AcademicRecordRow = Database['public']['Tables']['academic_records']['Row'];
type AttendanceRow = Database['public']['Tables']['attendance']['Row'];

const DEFAULT_ACADEMIC_DESCRIPTION = 'Capaian sesuai dengan nilai yang diperoleh.';

const fetchReportData = async (studentId: string): Promise<ReportData> => {
    const studentRes = await supabase
        .from('students')
        .select('id, name, user_id, class_id, gender, avatar_url, access_code, parent_name, parent_phone, nis, nisn, birth_date, created_at, deleted_at, status, graduation_year, last_class_name, classes(id, name)')
        .eq('id', studentId)
        .is('deleted_at', null)
        .single();
    if (studentRes.error) throw new Error(studentRes.error.message);

    const [reports, attendance, attendanceArchive, academicRecords, violations, quizPoints, achievements, schoolInfoRes] = await Promise.all([
        fetchAllPages<ReportData['reports'][number]>((from, to) =>
            supabase
                .from('reports')
                .select('id, user_id, student_id, title, notes, date, category, attachment_url, tags, created_at, deleted_at')
                .eq('student_id', studentId)
                .is('deleted_at', null)
                .order('id')
                .range(from, to),
        ),
        fetchAllPages<AttendanceRow>((from, to) =>
            supabase
                .from('attendance')
                .select('id, student_id, user_id, date, status, notes, semester_id, created_at, deleted_at, official_at, official_by, official_status, teacher_id, teacher_status')
                .eq('student_id', studentId)
                .is('deleted_at', null)
                .order('id')
                .range(from, to),
        ),
        fetchAllPages<AttendanceRow>((from, to) =>
            supabase
                .from('attendance_archive' as any)
                .select('id, student_id, user_id, date, status, notes, semester_id, created_at, deleted_at, official_at, official_by, official_status, teacher_id, teacher_status')
                .eq('student_id', studentId)
                .is('deleted_at', null)
                .order('id')
                .range(from, to),
        ).catch(() => [] as AttendanceRow[]),
        fetchAllPages<AcademicRecordRow>((from, to) =>
            supabase
                .from('academic_records')
                .select('id, student_id, user_id, subject, score, assessment_name, notes, semester_id, created_at, version, deleted_at')
                .eq('student_id', studentId)
                .is('deleted_at', null)
                .order('id')
                .range(from, to),
        ),
        fetchAllPages<ReportData['violations'][number]>((from, to) =>
            supabase
                .from('violations')
                .select('id, student_id, user_id, date, description, context_notes, points, type, severity, semester_id, follow_up_status, follow_up_notes, evidence_url, parent_notified, parent_notified_at, created_at, deleted_at')
                .eq('student_id', studentId)
                .is('deleted_at', null)
                .order('id')
                .range(from, to),
        ),
        fetchAllPages<ReportData['quizPoints'][number]>((from, to) =>
            supabase
                .from('quiz_points')
                .select('id, student_id, user_id, quiz_date, quiz_name, subject, points, max_points, category, is_used, used_at, used_for_subject, semester_id, created_at, deleted_at')
                .eq('student_id', studentId)
                .is('deleted_at', null)
                .order('id')
                .range(from, to),
        ),
        fetchAllPages<StudentAchievement>((from, to) =>
            supabase
                .from('student_achievements')
                .select('*')
                .eq('student_id', studentId)
                .is('deleted_at', null)
                .order('id')
                .range(from, to),
        ),
        supabase.from('school_info').select('school_name, school_address, school_phone').is('deleted_at', null).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    ]);

    if (schoolInfoRes.error) {
        throw new Error(schoolInfoRes.error.message);
    }

    const attendanceById = new Map<string, AttendanceRow>();
    attendance.forEach((row) => attendanceById.set(row.id, row));
    attendanceArchive.forEach((row) => {
        if (!attendanceById.has(row.id)) {
            attendanceById.set(row.id, row);
        }
    });

    return {
        student: studentRes.data,
        reports,
        attendanceRecords: Array.from(attendanceById.values()),
        academicRecords,
        violations,
        quizPoints,
        achievements,
        schoolInfo: schoolInfoRes.data || null,
    };
};

const deriveKurikulumFase = (className?: string | null): string => {
    if (!className) return '-';
    const digitMatch = className.match(/\b([1-6])\b/) || className.match(/([1-6])/);
    const grade = digitMatch ? Number(digitMatch[1]) : 0;
    if (grade === 1 || grade === 2) return 'Fase A';
    if (grade === 3 || grade === 4) return 'Fase B';
    if (grade === 5 || grade === 6) return 'Fase C';
    return '-';
};

const getAcademicPredicate = (score: number) => {
    if (score >= 90) return 'A';
    if (score >= 80) return 'B';
    if (score >= 70) return 'C';
    if (score >= 60) return 'D';
    return 'E';
};

const sanitizeAcademicDescription = (note?: string | null) => (
    (note || '')
        .replace(/\[\s*semester[^\]]*\]/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
);

const formatAcademicDescription = (note?: string | null) => {
    const cleanedNote = sanitizeAcademicDescription(note);
    return cleanedNote || DEFAULT_ACADEMIC_DESCRIPTION;
};

const summarizeQuizPoints = (items: Database['public']['Tables']['quiz_points']['Row'][]) => {
    const grouped = new Map<string, { activity: string; count: number; totalPoints: number }>();

    items.forEach((item) => {
        const activity = item.quiz_name || item.category || 'Aktivitas';
        const current = grouped.get(activity);

        if (current) {
            current.count += 1;
            current.totalPoints += item.points;
            return;
        }

        grouped.set(activity, {
            activity,
            count: 1,
            totalPoints: item.points
        });
    });

    return Array.from(grouped.values()).sort((a, b) => {
        if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
        return a.activity.localeCompare(b.activity, 'id');
    });
};

const summarizeViolations = (items: Database['public']['Tables']['violations']['Row'][]) => {
    const grouped = new Map<string, { note: string; count: number; totalPoints: number }>();

    items.forEach((item) => {
        const note = item.description?.trim() || 'Catatan perilaku';
        const current = grouped.get(note);

        if (current) {
            current.count += 1;
            current.totalPoints += item.points;
            return;
        }

        grouped.set(note, {
            note,
            count: 1,
            totalPoints: item.points
        });
    });

    return Array.from(grouped.values()).sort((a, b) => {
        if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
        return a.note.localeCompare(b.note, 'id');
    });
};

const ReportPage: React.FC = () => {
    const { studentId } = useParams<{ studentId: string }>();
    const { user } = useAuth();
    const { schoolName } = useUserSettings();
    const toast = useToast();
    const [showAllSubjects, setShowAllSubjects] = useState(true);
    const [selectedSubjects, setSelectedSubjects] = useState<Set<string>>(new Set());

    // New State for Customization
    const [customNote, setCustomNote] = useState('');
    const [reportDate, setReportDate] = useState(new Date().toISOString().split('T')[0]);
    const { semesters, activeSemester, activeAcademicYear } = useSemester();
    const [selectedSemesterId, setSelectedSemesterId] = useState<string>('');
    const [academicYear, setAcademicYear] = useState('');
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isGeneratingAi, setIsGeneratingAi] = useState(false);

    // Initialize with active semester
    useEffect(() => {
        if (activeSemester && !selectedSemesterId) {
            setSelectedSemesterId(activeSemester.id);
            setAcademicYear(activeAcademicYear?.name || `${new Date().getFullYear()} / ${new Date().getFullYear() + 1}`);
        }
    }, [activeSemester, activeAcademicYear?.name, selectedSemesterId]);

    // Derived semester name for display
    const semesterName = useMemo(() => {
        const sem = semesters.find(s => s.id === selectedSemesterId);
        return sem ? (sem.semester_number % 2 !== 0 ? 'Ganjil' : 'Genap') : 'Ganjil';
    }, [semesters, selectedSemesterId]);

    const { data, isLoading, isError, error } = useQuery<ReportData>({
        queryKey: ['reportData', studentId, user?.id],
        queryFn: () => fetchReportData(studentId!),
        enabled: !!studentId && !!user,
    });

    const generateAiNote = async () => {
        if (!data) return;

        if (!isAiEnabled) {
            toast.error("API Key Gemini belum diset. Harap cek file .env dan restart server.");
            return;
        }

        setIsGeneratingAi(true);
        try {
            const avgScore = Math.round(filteredAcademicRecords.reduce((a, b) => a + b.score, 0) / (filteredAcademicRecords.length || 1));
            const attendanceRate = filteredAttendance.length > 0
                ? Math.round((filteredAttendance.filter(r => r.status === 'Hadir').length / filteredAttendance.length) * 100)
                : 100;
            const violationCount = filteredViolations.length;

            const systemPrompt = `Anda adalah wali kelas yang menulis catatan rapor. ATURAN KETAT:
1. Tulis HANYA 2-3 kalimat singkat (maksimal 50 kata)
2. Gunakan format: [Penilaian Singkat]. [Saran/Motivasi].
3. Hindari pengulangan data angka
4. Langsung to the point, tidak bertele-tele
5. Bahasa Indonesia formal tapi hangat`;

            const prompt = `Buat catatan wali kelas SINGKAT untuk:
- Nama: ${data.student.name}
- Nilai rata-rata: ${avgScore}  
- Kehadiran: ${attendanceRate}%
- Pelanggaran: ${violationCount}

Contoh format yang diharapkan:
"${data.student.name} menunjukkan prestasi akademik yang baik dengan sikap disiplin. Terus pertahankan semangat belajar dan keaktifan di kelas."

Tulis catatan sesuai format di atas (2-3 kalimat saja):`;

            const response = await generateGeminiContent([
                { role: 'system', content: systemPrompt },
                { role: 'user', content: prompt }
            ]);

            let text = getAssistantContent(response) || '';

            // Clean up: remove quotes and excessive whitespace
            text = text.replace(/^["']|["']$/g, '').trim();

            // Limit to ~3 sentences if AI still generates too much
            const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
            if (sentences.length > 3) {
                text = sentences.slice(0, 3).join('. ').trim() + '.';
            }

            setCustomNote(text);
            toast.success("Catatan berhasil dibuat oleh AI!");
        } catch (error) {
            console.error(error);
            toast.error("Gagal membuat catatan AI.");
        } finally {
            setIsGeneratingAi(false);
        }
    };

    const allSubjects = useMemo(() => {
        if (!data) return [];
        return [...new Set(data.academicRecords.map(r => r.subject || 'Lainnya'))];
    }, [data]);

    useEffect(() => {
        if (allSubjects.length > 0) {
            setSelectedSubjects(prev => prev.size === 0 ? new Set(allSubjects) : prev);
        }
    }, [allSubjects]);

    const toggleSubject = (subject: string) => {
        setSelectedSubjects(prev => {
            const newSet = new Set(prev);
            if (newSet.has(subject)) {
                newSet.delete(subject);
            } else {
                newSet.add(subject);
            }
            return newSet;
        });
    };

    const handlePrint = async () => {
        if (!data) {
            toast.error("Data laporan tidak tersedia untuk dicetak.");
            return;
        }
        try {
            // Ensure logo is loaded before generating PDF
            await ensureLogoLoaded();

            const { default: jsPDF } = await getJsPDF();
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
            const selectedSemObj = semesters.find(s => s.id === selectedSemesterId);
            const historicalClassName = await resolveHistoricalClassName(
                data.student.id,
                selectedSemObj?.academic_year_id || null,
                data.student.classes?.name || data.student.last_class_name
            );
            const studentWithHistoricalClass = {
                ...data.student,
                classes: {
                    id: data.student.classes?.id || data.student.class_id || '',
                    name: historicalClassName,
                },
            };
            await generateStudentReport(doc, {
                ...data,
                student: studentWithHistoricalClass,
                academicRecords: filteredAcademicRecords,
                attendanceRecords: filteredAttendance,
                quizPoints: filteredQuizPoints,
                violations: filteredViolations,
                achievements: filteredAchievements
            }, customNote, reportDate, semesterName, academicYear, user);
            const safeName = data.student.name.replace(/[^a-zA-Z0-9_-]/g, '_');
            const safeClass = (historicalClassName || 'Kelas').replace(/[^a-zA-Z0-9_-]/g, '_');
            const safeSemester = (semesterName || 'Semester').replace(/[^a-zA-Z0-9_-]/g, '_');
            doc.save(`Rapor_${safeName}_${safeClass}_${safeSemester}_${formatExportDate()}.pdf`);
            toast.success("Rapor berhasil diunduh sebagai PDF!");
        } catch (e: unknown) {
            toast.error(`Gagal membuat PDF: ${(e as Error).message}`);
        }
    };

    const filteredAcademicRecords = useMemo((): AcademicRecordRow[] => {
        if (!data) return [];
        const deduped = dedupeAcademicRecords(data.academicRecords);
        if (!selectedSemesterId) return deduped;
        return deduped.filter((r) => r.semester_id === selectedSemesterId);
    }, [data, selectedSemesterId]);

    const academicRecordsBySubject = useMemo((): Record<string, AcademicRecordRow[]> => {
        if (!data) return {};
        const filtered = showAllSubjects
            ? filteredAcademicRecords
            : filteredAcademicRecords.filter((r) => selectedSubjects.has(r.subject || 'Lainnya'));

        return filtered.reduce((acc: Record<string, AcademicRecordRow[]>, record: AcademicRecordRow) => {
            const subject = record.subject || 'Lainnya';
            if (!acc[subject]) acc[subject] = [];
            acc[subject].push(record);
            return acc;
        }, {} as Record<string, AcademicRecordRow[]>);
    }, [data, filteredAcademicRecords, showAllSubjects, selectedSubjects]);

    const filteredAttendance = useMemo(() => {
        if (!data) return [];
        if (!selectedSemesterId) return data.attendanceRecords;
        return data.attendanceRecords.filter(r => r.semester_id === selectedSemesterId);
    }, [data, selectedSemesterId]);

    const filteredQuizPoints = useMemo(() => {
        if (!data) return [];
        const deduped = dedupeQuizPoints(data.quizPoints);
        if (!selectedSemesterId) return deduped;
        return deduped.filter((r) => r.semester_id === selectedSemesterId);
    }, [data, selectedSemesterId]);

    const summarizedQuizPoints = useMemo(() => summarizeQuizPoints(filteredQuizPoints), [filteredQuizPoints]);

    const filteredViolations = useMemo(() => {
        if (!data) return [];
        const deduped = dedupeViolations(data.violations);
        if (!selectedSemesterId) return deduped;
        return deduped.filter((r) => r.semester_id === selectedSemesterId);
    }, [data, selectedSemesterId]);
    const summarizedViolations = useMemo(() => summarizeViolations(filteredViolations), [filteredViolations]);

    const filteredAchievements = useMemo(() => {
        if (!data) return [];
        if (!selectedSemesterId) return data.achievements;
        return data.achievements.filter(ach => ach.semester_id === selectedSemesterId);
    }, [data, selectedSemesterId]);

    const attendanceSummary = useMemo(() => {
        const summary: { Sakit: number; Izin: number; Alpha: number } = { Sakit: 0, Izin: 0, Alpha: 0 };
        for (const record of filteredAttendance) {
            if (record.status === 'Sakit' || record.status === 'Izin' || record.status === 'Alpha') {
                summary[record.status] += 1;
            }
        }
        return summary;
    }, [filteredAttendance]);

    if (isLoading) return <ReportPageSkeleton />;
    if (isError) return <div className="flex items-center justify-center h-[100svh] bg-slate-50 dark:bg-slate-950 text-red-600">Error: {error.message}</div>;
    if (!data) return null;

    const whatsappShareHref = createWhatsAppLink(
        data.student.parent_phone || '',
        generateReportMessage(
            data.student.name,
            Math.round(filteredAcademicRecords.reduce((a, b) => a + b.score, 0) / (filteredAcademicRecords.length || 1)),
            semesterName,
        ),
    );

    return (
        <div className="h-[100svh] flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950 font-sans overflow-hidden">
            {/* Sidebar / Settings Panel */}
            <aside className={`
                fixed inset-y-0 left-0 z-30 w-full md:w-80 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl transform transition-transform duration-300 ease-in-out border-r border-slate-200 dark:border-slate-800
                ${isSettingsOpen ? 'translate-x-0' : '-translate-x-full'} md:relative md:translate-x-0 md:shadow-none flex flex-col
            `}>
                <div
                    className="px-5 pb-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center bg-slate-50/50 dark:bg-slate-900/50"
                    style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 1.25rem)' }}
                >
                    <h2 className="font-bold text-lg text-slate-900 dark:text-white flex items-center gap-2">
                        <SettingsIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                        Pengaturan Rapor
                    </h2>
                    <Button variant="ghost" size="icon" className="md:hidden h-11 w-11 min-h-[44px] min-w-[44px]" onClick={() => setIsSettingsOpen(false)} aria-label="Tutup pengaturan rapor">
                        <ArrowLeftIcon className="w-5 h-5" />
                    </Button>
                </div>

                <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-6 custom-scrollbar">
                    {/* Academic Info Settings */}
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <label htmlFor="report-academic-year" className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                                Tahun Ajaran
                            </label>
                            <input
                                id="report-academic-year"
                                type="text"
                                value={academicYear}
                                onChange={(e) => setAcademicYear(e.target.value)}
                                className="w-full min-h-[44px] rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm focus:border-emerald-500 focus:ring-emerald-500 transition-all"
                                placeholder="Contoh: 2024 / 2025"
                            />
                        </div>
                        <div className="space-y-2">
                            <label htmlFor="report-semester" className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                                Semester
                            </label>
                            <select
                                id="report-semester"
                                value={selectedSemesterId}
                                onChange={(e) => setSelectedSemesterId(e.target.value)}
                                className="w-full min-h-[44px] rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm focus:border-emerald-500 focus:ring-emerald-500 transition-all font-medium text-sm"
                            >
                                {semesters.map(sem => (
                                    <option key={sem.id} value={sem.id}>
                                        {sem.academic_years?.name} - {sem.semester_number % 2 !== 0 ? 'Ganjil' : 'Genap'}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {/* Date Picker */}
                    <div className="space-y-2">
                        <label htmlFor="report-date" className="text-sm font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                            <CalendarIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            Tanggal Rapor
                        </label>
                        <input
                            id="report-date"
                            type="date"
                            value={reportDate}
                            onChange={(e) => setReportDate(e.target.value)}
                            className="w-full min-h-[44px] rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm focus:border-emerald-500 focus:ring-emerald-500 transition-all"
                        />
                    </div>

                    {/* Teacher Note Editor */}
                    <div className="space-y-2">
                        <div className="flex justify-between items-center gap-2">
                            <label htmlFor="report-teacher-note" className="text-sm font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                                <PencilIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                                Catatan Wali Kelas
                            </label>
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={generateAiNote}
                                disabled={isGeneratingAi}
                                className="text-emerald-600 border-emerald-200 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-900/30 text-xs min-h-[44px] sm:min-h-0 sm:h-8 px-3 rounded-lg"
                            >
                                {isGeneratingAi ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <SparklesIcon className="w-3 h-3 mr-1" />}
                                Buat dengan AI
                            </Button>
                        </div>
                        <textarea
                            id="report-teacher-note"
                            value={customNote}
                            onChange={(e) => setCustomNote(e.target.value)}
                            rows={6}
                            className="w-full rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm focus:border-emerald-500 focus:ring-emerald-500 text-sm p-4 transition-all text-justify min-h-[150px] overflow-y-auto whitespace-pre-wrap resize-y"
                            placeholder="Tulis catatan untuk siswa..."
                        />
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Catatan ini akan muncul di bagian bawah rapor.
                        </p>
                    </div>

                    {/* Subject Filter */}
                    <div className="space-y-2">
                        <span className="block text-sm font-semibold text-slate-700 dark:text-slate-300">
                            Filter Mata Pelajaran
                        </span>
                        <div className="flex flex-wrap gap-2">
                            <button type="button"
                                onClick={() => { setShowAllSubjects(true); setSelectedSubjects(new Set(allSubjects)); }}
                                className={`min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs rounded-lg border transition-all font-medium ${showAllSubjects
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-900/30 dark:border-emerald-800 dark:text-emerald-300'
                                    : 'bg-white border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'}`}
                            >
                                Semua
                            </button>
                            <button type="button"
                                onClick={() => setShowAllSubjects(false)}
                                className={`min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs rounded-lg border transition-all font-medium ${!showAllSubjects
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-900/30 dark:border-emerald-800 dark:text-emerald-300'
                                    : 'bg-white border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'}`}
                            >
                                Pilih Manual
                            </button>
                        </div>

                        {!showAllSubjects && (
                            <div className="flex flex-wrap gap-2 mt-2 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-700">
                                {allSubjects.map(subject => (
                                    <button type="button"
                                        key={subject}
                                        onClick={() => toggleSubject(subject)}
                                        className={`min-h-[44px] sm:min-h-0 px-3 py-1.5 sm:px-2 sm:py-1 text-xs rounded-md border transition-all ${selectedSubjects.has(subject)
                                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-900/30 dark:border-emerald-800 dark:text-emerald-300'
                                            : 'bg-white border-slate-200 text-slate-500 dark:bg-slate-800 dark:border-slate-600 dark:text-slate-400'}`}
                                    >
                                        {subject}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                <div
                    className="px-5 pt-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 space-y-3"
                    style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1.25rem)' }}
                >
                    <Button onClick={handlePrint} className="w-full bg-emerald-500 hover:bg-emerald-600 text-white shadow-lg shadow-emerald-500/20 h-12 rounded-xl text-base font-bold">
                        <PrinterIcon className="w-5 h-5 mr-2" />
                        Cetak PDF Sekarang
                    </Button>

                    <a
                        href={whatsappShareHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full flex items-center justify-center bg-green-600 hover:bg-green-700 text-white shadow-lg shadow-green-500/20 h-12 rounded-xl text-base font-bold transition-all"
                    >
                        <Share2Icon className="w-5 h-5 mr-2" />
                        Kirim ke WhatsApp
                    </a>
                </div>
            </aside>

            {/* Main Preview Area */}
            <div className="flex-1 flex flex-col h-full overflow-hidden relative bg-slate-100 dark:bg-black/20">
                {/* Mobile Header */}
                <header
                    className="flex-shrink-0 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-3 md:hidden z-20"
                    style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
                >
                    <div className="flex items-center gap-2 h-16 min-w-0">
                        <Link to={`/siswa/${studentId}`} aria-label="Kembali ke detail siswa" className="h-11 w-11 min-h-[44px] min-w-[44px] -ml-1 flex items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0">
                            <ArrowLeftIcon className="w-5 h-5 text-slate-600 dark:text-slate-400" />
                        </Link>
                        <div className="min-w-0">
                            <h1 className="font-bold text-sm text-slate-900 dark:text-white truncate">Pratinjau Rapor</h1>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{data.student.name}</p>
                        </div>
                    </div>
                    <Button variant="ghost" size="icon" className="h-11 w-11 min-h-[44px] min-w-[44px]" onClick={() => setIsSettingsOpen(true)} aria-label="Buka pengaturan rapor">
                        <SettingsIcon className="w-5 h-5 text-slate-600 dark:text-slate-400" />
                    </Button>
                </header>

                {/* Desktop Header */}
                <header className="hidden md:flex flex-shrink-0 h-16 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 items-center justify-between px-6 shadow-sm z-10">
                    <div className="flex items-center gap-4">
                        <Link to={`/siswa/${studentId}`}>
                            <Button variant="ghost" size="sm" className="text-slate-600 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400">
                                <ArrowLeftIcon className="w-4 h-4 mr-2" /> Kembali
                            </Button>
                        </Link>
                        <div className="h-6 w-px bg-slate-200 dark:bg-slate-800"></div>
                        <h1 className="font-bold text-lg text-slate-900 dark:text-white">Pratinjau Rapor Siswa</h1>
                    </div>
                    <div className="text-sm font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 px-3 py-1 rounded-full border border-slate-200 dark:border-slate-800">
                        {data.student.name} - Kelas {data.student.classes?.name}
                    </div>
                </header>

                {/* Preview Content */}
                <main className="flex-1 overflow-y-auto p-4 md:p-8 flex justify-center custom-scrollbar bg-gradient-to-br from-slate-100 to-slate-200/30 dark:from-slate-900 dark:to-emerald-950/20">
                    <div id="printable-area" className="w-full md:w-[210mm] md:min-h-[297mm] bg-white/80 dark:bg-slate-900/60 backdrop-blur-xl text-slate-800 dark:text-slate-200 shadow-xl md:shadow-2xl rounded-2xl p-6 md:p-[20mm] origin-top transform transition-transform animate-fade-in border border-slate-200 dark:border-slate-700">
                        {/* --- HEADER --- */}
                        <header className="-mx-6 md:-mx-[20mm] -mt-6 md:-mt-[20mm] px-6 md:px-[20mm] pt-6 md:pt-[18mm] pb-5 mb-6 rounded-t-2xl bg-white dark:bg-slate-900 border-b-4 border-slate-800 dark:border-slate-100">
                            <div className="rounded-2xl border border-slate-300 dark:border-slate-700 px-4 py-4 md:px-6 md:py-5">
                                <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
                                    <div className="w-20 md:w-24 flex justify-center">
                                        <img
                                            src="/logo_sekolah.png"
                                            alt="Logo Sekolah"
                                            className="w-16 h-16 md:w-20 md:h-20 object-contain"
                                            onError={(e) => {
                                                (e.target as HTMLImageElement).style.display = 'none';
                                            }}
                                        />
                                    </div>
                                    <div className="flex-1 text-center">
                                        <p className="text-xxs md:text-xs uppercase tracking-[0.28em] text-slate-500 dark:text-slate-400">Kementerian Agama Republik Indonesia</p>
                                        <p className="text-xxs md:text-xs uppercase tracking-[0.22em] text-slate-500 dark:text-slate-400 mt-1">Madrasah Ibtidaiyah</p>
                                        <h1 className="text-lg md:text-3xl font-bold uppercase tracking-[0.08em] font-serif text-slate-900 dark:text-white mt-2">Laporan Hasil Belajar Siswa</h1>
                                        <h2 className="text-sm md:text-lg font-bold mt-2 text-emerald-800 dark:text-emerald-300">{(data.schoolInfo?.school_name || schoolName || 'Portal Guru').toUpperCase()}</h2>
                                        {(data.schoolInfo?.school_address || data.schoolInfo?.school_phone) && (
                                            <p className="text-xxs md:text-sm mt-2 text-slate-600 dark:text-slate-400">
                                                {[
                                                    data.schoolInfo?.school_address,
                                                    data.schoolInfo?.school_phone ? `Telp. ${data.schoolInfo.school_phone}` : null,
                                                ].filter(Boolean).join(' | ')}
                                            </p>
                                        )}
                                    </div>
                                    <div className="w-16 md:w-20 flex justify-center">
                                        <img
                                            src="/logo_kemenag.png"
                                            alt="Logo Kemenag"
                                            className="w-14 md:w-16 object-contain"
                                            onError={(e) => {
                                                (e.target as HTMLImageElement).style.display = 'none';
                                            }}
                                        />
                                    </div>
                                </div>
                            </div>
                        </header>

                        {/* --- STUDENT INFO --- */}
                        <div className="mb-8 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-5">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                                <div className="grid grid-cols-[108px_10px_1fr] gap-y-2">
                                    <span className="font-semibold text-slate-600 dark:text-slate-400">Nama Siswa</span>
                                    <span className="text-slate-500">:</span>
                                    <span className="font-semibold text-slate-900 dark:text-white">{data.student.name}</span>
                                    <span className="font-semibold text-slate-600 dark:text-slate-400">Kelas</span>
                                    <span className="text-slate-500">:</span>
                                    <span className="font-semibold text-slate-900 dark:text-white">{data.student.classes?.name || '-'}</span>
                                    <span className="font-semibold text-slate-600 dark:text-slate-400">NIS/NISN</span>
                                    <span className="text-slate-500">:</span>
                                    <span className="font-semibold text-slate-900 dark:text-white">{`${data.student.nis || '-'} / ${data.student.nisn || '-'}`}</span>
                                </div>
                                <div className="grid grid-cols-[108px_10px_1fr] gap-y-2">
                                    <span className="font-semibold text-slate-600 dark:text-slate-400">Tahun Ajaran</span>
                                    <span className="text-slate-500">:</span>
                                    <span className="font-semibold text-slate-900 dark:text-white">{academicYear}</span>
                                    <span className="font-semibold text-slate-600 dark:text-slate-400">Semester</span>
                                    <span className="text-slate-500">:</span>
                                    <span className="font-semibold text-slate-900 dark:text-white">{semesterName}</span>
                                    <span className="font-semibold text-slate-600 dark:text-slate-400">Fase</span>
                                    <span className="text-slate-500">:</span>
                                    <span className="font-semibold text-slate-900 dark:text-white">{deriveKurikulumFase(data.student.classes?.name)}</span>
                                </div>
                            </div>
                        </div>

                        {/* --- ACADEMICS --- */}
                        <section className="mb-8">
                            <div className="rounded-t-xl bg-emerald-800 dark:bg-emerald-700 px-4 py-2.5">
                                <h3 className="text-sm font-bold uppercase tracking-[0.08em] text-white">A. Capaian Akademik</h3>
                            </div>
                            <div className="overflow-x-auto rounded-b-xl border border-t-0 border-slate-300 dark:border-slate-700">
                                <table className="w-full text-sm border-collapse min-w-[680px] md:min-w-0" aria-label="Tabel Capaian Akademik">
                                    <thead>
                                        <tr className="bg-slate-800 dark:bg-slate-700 text-white">
                                            <th className="p-3 text-center w-10 font-bold">No</th>
                                            <th className="p-3 text-left font-bold">Mata Pelajaran</th>
                                            <th className="p-3 text-left font-bold">Penilaian</th>
                                            <th className="p-3 text-center w-16 font-bold">Nilai</th>
                                            <th className="p-3 text-center w-16 font-bold">Pred</th>
                                            <th className="p-3 text-left font-bold">Deskripsi Capaian</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {Object.entries(academicRecordsBySubject).map(([subject, records], subjIndex) => (
                                            <React.Fragment key={subject}>
                                                <tr className="border-t-2 border-slate-300 bg-slate-100/90 dark:border-slate-600 dark:bg-slate-800/90">
                                                    <td colSpan={6} className="px-4 py-2.5 font-bold text-slate-800 dark:text-slate-100">
                                                        Mata Pelajaran: {subject}
                                                    </td>
                                                </tr>
                                                {(records as AcademicRecordRow[]).map((record, index) => {
                                                    const predicate = getAcademicPredicate(record.score);
                                                    return (
                                                        <tr key={record.id} className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                                                            <td className="p-3 text-center text-slate-600 dark:text-slate-400">{subjIndex + 1}.{index + 1}</td>
                                                            <td className="p-3 font-semibold text-slate-900 dark:text-slate-100">{index === 0 ? subject : ''}</td>
                                                            <td className="p-3 text-slate-700 dark:text-slate-300">{record.assessment_name || '-'}</td>
                                                            <td className="p-3 text-center font-bold text-slate-900 dark:text-slate-100">{record.score}</td>
                                                            <td className="p-3 text-center font-bold text-slate-900 dark:text-slate-100">{predicate}</td>
                                                            <td className="p-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{index === 0 ? formatAcademicDescription(record.notes) : ''}</td>
                                                        </tr>
                                                    );
                                                })}
                                            </React.Fragment>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>

                        {/* --- PORTFOLIO PRESTASI --- */}
                        {filteredAchievements.length > 0 && (
                            <section className="mb-8">
                                <h3 className="text-base font-bold mb-3 border-b-2 border-emerald-500 dark:border-emerald-400 pb-1 uppercase tracking-wide text-emerald-700 dark:text-emerald-400">B. Portofolio Prestasi</h3>
                                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                                    <table className="w-full text-sm border-collapse min-w-[600px] md:min-w-0" aria-label="Tabel Portofolio Prestasi">
                                        <thead>
                                            <tr className="bg-gradient-to-r from-emerald-700 to-emerald-800 text-white">
                                                <th className="p-3 text-center w-10 font-bold">No</th>
                                                <th className="p-3 text-left font-bold">Nama Prestasi / Lomba</th>
                                                <th className="p-3 text-left font-bold">Bidang</th>
                                                <th className="p-3 text-left font-bold">Tingkat</th>
                                                <th className="p-3 text-left font-bold">Peringkat</th>
                                                <th className="p-3 text-center w-24 font-bold">Tanggal</th>
                                                <th className="p-3 text-left font-bold">Penyelenggara</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {filteredAchievements.map((ach, index) => {
                                                const catLabel = ach.category.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
                                                const lvlLabel = ach.level.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
                                                const rnkLabel = ach.rank ? ach.rank.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase()) : '-';
                                                return (
                                                    <tr key={ach.id} className="hover:bg-emerald-50 dark:hover:bg-emerald-900/20 border-b border-slate-100 dark:border-slate-800">
                                                        <td className="p-3 text-center text-slate-600 dark:text-slate-400">{index + 1}</td>
                                                        <td className="p-3 font-semibold text-slate-800 dark:text-slate-200">{ach.title}</td>
                                                        <td className="p-3 text-slate-700 dark:text-slate-300">{catLabel}</td>
                                                        <td className="p-3 text-slate-700 dark:text-slate-300">{lvlLabel}</td>
                                                        <td className="p-3 text-slate-700 dark:text-slate-300">{rnkLabel}</td>
                                                        <td className="p-3 text-center text-slate-600 dark:text-slate-400">
                                                            {new Date(ach.date).toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                                                        </td>
                                                        <td className="p-3 text-slate-700 dark:text-slate-300">{ach.organizer || '-'}</td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </section>
                        )}

                        {/* --- BEHAVIOR & ATTENDANCE --- */}
                        <section className="mb-8 flex flex-col md:flex-row gap-8">
                            <div className="flex-1">
                                <h3 className="text-base font-bold mb-3 border-b-2 border-emerald-500 dark:border-emerald-400 pb-1 uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                                    {filteredAchievements.length > 0 ? 'C. Ketidakhadiran' : 'B. Ketidakhadiran'}
                                </h3>
                                <table className="w-full text-sm border-collapse rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700" aria-label="Rekap Ketidakhadiran Siswa">
                                    <thead>
                                        <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                                            <th scope="col" className="p-3 text-left font-semibold text-slate-700 dark:text-slate-300">Keterangan</th>
                                            <th scope="col" className="p-3 text-center font-semibold text-slate-700 dark:text-slate-300">Jumlah</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr className="border-b border-slate-100 dark:border-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-900/10">
                                            <td className="p-3 font-medium text-slate-700 dark:text-slate-300">Sakit</td>
                                            <td className="p-3 text-center font-bold text-slate-800 dark:text-slate-200">{attendanceSummary.Sakit} hari</td>
                                        </tr>
                                        <tr className="border-b border-slate-100 dark:border-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-900/10">
                                            <td className="p-3 font-medium text-slate-700 dark:text-slate-300">Izin</td>
                                            <td className="p-3 text-center font-bold text-slate-800 dark:text-slate-200">{attendanceSummary.Izin} hari</td>
                                        </tr>
                                        <tr className="hover:bg-emerald-50 dark:hover:bg-emerald-900/10">
                                            <td className="p-3 font-medium text-slate-700 dark:text-slate-300">Tanpa Keterangan</td>
                                            <td className="p-3 text-center font-bold text-slate-800 dark:text-slate-200">{attendanceSummary.Alpha} hari</td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            <div className="flex-[1.5]">
                                <h3 className="text-base font-bold mb-3 border-b-2 border-emerald-500 dark:border-emerald-400 pb-1 uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                                    {filteredAchievements.length > 0 ? 'D. Catatan Perilaku' : 'C. Catatan Perilaku'}
                                </h3>
                                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                                    <table className="w-full text-sm border-collapse min-w-[520px] md:min-w-0" aria-label="Tabel Catatan Perilaku">
                                        <thead>
                                            <tr className="bg-gradient-to-r from-emerald-700 to-emerald-800 text-white">
                                                <th className="p-3 text-center w-10 font-bold">No</th>
                                                <th className="p-3 text-left font-bold">Catatan</th>
                                                <th className="p-3 text-center w-24 font-bold">Frekuensi</th>
                                                <th className="p-3 text-center w-24 font-bold">Total Poin</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {summarizedViolations.length > 0 ? summarizedViolations.map((v, index) => (
                                                <tr key={`${v.note}-${index}`} className="hover:bg-emerald-50 dark:hover:bg-emerald-900/20 border-b border-slate-100 dark:border-slate-800">
                                                    <td className="p-3 text-center text-slate-600 dark:text-slate-400">{index + 1}</td>
                                                    <td className="p-3 text-slate-800 dark:text-slate-200">{v.note}</td>
                                                    <td className="p-3 text-center font-semibold text-slate-700 dark:text-slate-300">{v.count}x</td>
                                                    <td className="p-3 text-center font-bold text-amber-600 dark:text-amber-400">{v.totalPoints}</td>
                                                </tr>
                                            )) : (
                                                <tr>
                                                    <td colSpan={4} className="p-4 text-center italic text-slate-600 dark:text-slate-400 bg-emerald-50/50 dark:bg-emerald-900/10">
                                                        Siswa menunjukkan sikap yang baik dan terpuji selama pembelajaran.
                                                     </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </section>

                        {/* --- QUIZ POINTS (NEW) --- */}
                        {filteredQuizPoints.length > 0 && (
                            <section className="mb-8">
                                <h3 className="text-base font-bold mb-3 border-b-2 border-emerald-500 dark:border-emerald-400 pb-1 uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                                    {filteredAchievements.length > 0 ? 'E. Keaktifan & Prestasi' : 'D. Keaktifan & Prestasi'}
                                </h3>
                                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                                    <table className="w-full text-sm border-collapse min-w-[520px] md:min-w-0" aria-label="Tabel Keaktifan dan Prestasi">
                                        <thead>
                                            <tr className="bg-gradient-to-r from-emerald-700 to-emerald-800 text-white">
                                                <th className="p-3 text-center w-10 font-bold">No</th>
                                                <th className="p-3 text-left font-bold">Kegiatan</th>
                                                <th className="p-3 text-center w-24 font-bold">Frekuensi</th>
                                                <th className="p-3 text-center w-24 font-bold">Total Poin</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {summarizedQuizPoints.map((q, index) => (
                                                <tr key={`${q.activity}-${index}`} className="hover:bg-emerald-50 dark:hover:bg-emerald-900/20 border-b border-slate-100 dark:border-slate-800">
                                                    <td className="p-3 text-center text-slate-600 dark:text-slate-400">{index + 1}</td>
                                                    <td className="p-3 text-slate-800 dark:text-slate-200">{q.activity}</td>
                                                    <td className="p-3 text-center font-semibold text-slate-700 dark:text-slate-300">{q.count}x</td>
                                                    <td className="p-3 text-center font-bold text-emerald-600 dark:text-emerald-400">{q.totalPoints}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </section>
                        )}

                        {/* --- TEACHER NOTE --- */}
                        <section className="mb-12">
                            <h3 className="text-base font-bold mb-3 border-b-2 border-emerald-500 dark:border-emerald-400 pb-1 uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                                {(() => {
                                    let letter = 'D';
                                    if (filteredAchievements.length > 0 && filteredQuizPoints.length > 0) {
                                        letter = 'F';
                                    } else if (filteredAchievements.length > 0 || filteredQuizPoints.length > 0) {
                                        letter = 'E';
                                    }
                                    return `${letter}. Catatan Wali Kelas`;
                                })()}
                            </h3>
                            <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-6 min-h-[100px] text-sm italic bg-gradient-to-br from-emerald-50/30 to-emerald-100/10 dark:from-emerald-900/10 dark:to-emerald-950/10 font-serif leading-relaxed text-slate-700 dark:text-slate-300 shadow-sm text-justify">
                                {customNote || "Tidak ada catatan khusus."}
                            </div>
                        </section>

                        {/* --- SIGNATURES --- */}
                        <div className="flex flex-col md:flex-row justify-between items-center md:items-start text-sm mt-12 gap-12 md:gap-0">
                            <div className="text-center w-full md:w-64">
                                <p className="mb-24 font-medium text-slate-600 dark:text-slate-400">Orang Tua/Wali</p>
                                <p className="border-t border-slate-400 dark:border-slate-600 pt-2 mx-8 text-slate-800 dark:text-slate-300 font-medium">( ....................................... )</p>
                            </div>
                            <div className="text-center w-full md:w-64">
                                <p className="mb-1 text-slate-600 dark:text-slate-400">{new Date(reportDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                                <p className="mb-24 font-medium text-slate-600 dark:text-slate-400">Wali Kelas</p>
                                <p className="font-bold border-b border-slate-400 dark:border-slate-600 pb-1 mx-8 text-slate-800 dark:text-slate-200">{user?.name}</p>
                            </div>
                        </div>
                    </div>
                </main>

                {/* Mobile Sticky Action Bar — safe-area aware, zero content occlusion */}
                <div
                    className="md:hidden shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl px-3 pt-2.5 flex items-center gap-2 z-20"
                    style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 0.75rem)' }}
                >
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => setIsSettingsOpen(true)}
                        className="h-11 min-h-[44px] px-3 rounded-xl shrink-0"
                        aria-label="Pengaturan Rapor"
                    >
                        <SettingsIcon className="w-4 h-4 mr-1.5" />
                        Atur
                    </Button>
                    <Button
                        type="button"
                        onClick={handlePrint}
                        className="flex-1 h-11 min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-sm"
                    >
                        <PrinterIcon className="w-4 h-4 mr-1.5" />
                        Cetak PDF
                    </Button>
                    <a
                        href={whatsappShareHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Kirim ringkasan rapor via WhatsApp"
                        className="h-11 min-h-[44px] px-3.5 inline-flex items-center justify-center rounded-xl bg-green-600 hover:bg-green-700 text-white font-semibold text-sm shrink-0 transition-colors"
                    >
                        <Share2Icon className="w-4 h-4 mr-1.5" />
                        WA
                    </a>
                </div>
            </div>
        </div>
    );
};

export default ReportPage;