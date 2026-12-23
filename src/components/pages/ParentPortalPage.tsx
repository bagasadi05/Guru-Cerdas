import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../services/supabase';
import { logger } from '../../services/logger';
import { useToast } from '../../hooks/useToast';
import { Select } from '../ui/Select';
import ThemeToggle from '../ui/ThemeToggle';
import { SkipLinks } from '../AccessibilityComponents';
import { useSemester } from '../../contexts/SemesterContext';
import { getSemesterTerm } from '../../utils/semesterUtils';
import { CalendarIcon, SettingsIcon } from '../Icons';
import { AlertCircle, ClipboardCheck, HelpCircle } from 'lucide-react';
import {
    AnnouncementsTicker,
    GlassCard,
    SettingsModal,
} from './portal/PortalComponents';
import {
    getAttentionItems,
    getAttendanceSummary,
    getAverageScore,
    getGuardianSummary,
    getQuickSummary,
    getRecentActivities,
    getRecentAnnouncements,
    getUnreadMessagesCount,
    getWeeklyGuardianSummary,
} from './portal/portalSelectors';
import { PortalHomeTab } from './portal/PortalHomeTab';
import {
    PortalLogoutConfirmModal,
    PortalMobileBottomNav,
    PortalMoreBottomSheet,
    PortalSidebar,
    getPortalPageMeta,
} from './portal/PortalNavigation';
import type {
    PortalAcademicRecord,
    PortalAnnouncement,
    PortalAttendance,
    PortalBintangEvaluation,
    PortalCommunication,
    PortalData,
    PortalMoreSection,
    PortalPrimaryTab,
    PortalQuizPoint,
    PortalReport,
    PortalSchedule,
    PortalPhSchedule,
    PortalSchoolInfo,
    PortalStudentInfo,
    PortalTask,
    PortalViolation,
    TeacherInfo,
    PortalStudentAchievement,
} from './portal/types';
import { ParentPortalPageSkeleton } from '../skeletons';

const PORTAL_TUTORIAL_STORAGE_KEY = 'portal_wali_tutorial_seen_v1';

const ChildDevelopmentAnalytics = lazy(() =>
    import('../ui/ChildDevelopmentAnalytics').then((m) => ({ default: m.ChildDevelopmentAnalytics }))
);
const PortalProgressTab = lazy(() =>
    import('./portal/PortalProgressTab').then((m) => ({ default: m.PortalProgressTab }))
);
const PortalAchievementsPanel = lazy(() =>
    import('./portal/PortalAchievementsPanel').then((m) => ({ default: m.PortalAchievementsPanel }))
);
const PortalAttendanceTab = lazy(() =>
    import('./portal/PortalAttendanceTab').then((m) => ({ default: m.PortalAttendanceTab }))
);
const PortalBintangTab = lazy(() =>
    import('./portal/PortalBintangTab').then((m) => ({ default: m.PortalBintangTab }))
);
const PortalCommunicationTab = lazy(() =>
    import('./portal/PortalCommunicationTab').then((m) => ({ default: m.PortalCommunicationTab }))
);
const PortalCommunicationPanel = lazy(() =>
    import('./portal/PortalCommunicationPanel').then((m) => ({ default: m.PortalCommunicationPanel }))
);
const PortalMoreTab = lazy(() =>
    import('./portal/PortalMoreTab').then((m) => ({ default: m.PortalMoreTab }))
);
const PortalOnboardingModal = lazy(() =>
    import('./portal/PortalOnboardingModal').then((m) => ({ default: m.PortalOnboardingModal }))
);

const PortalTabFallback: React.FC = () => (
    <div className="p-6 space-y-4 animate-pulse" aria-busy="true">
        <div className="h-7 w-44 rounded-xl bg-slate-200 dark:bg-slate-800" />
        <div className="grid gap-4 sm:grid-cols-3">
            <div className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800/70" />
            <div className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800/70" />
            <div className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800/70" />
        </div>
        <div className="h-44 rounded-2xl bg-slate-100 dark:bg-slate-800/70" />
    </div>
);

type PortalSemesterFilter = 'all' | 'ganjil' | 'genap';
type PortalSemesterTerm = Exclude<PortalSemesterFilter, 'all'>;
type PortalFilterableRecord = {
    semester_id?: string | null;
    date?: string | null;
    created_at?: string | null;
    due_date?: string | null;
    quiz_date?: string | null;
};

class PortalAuthError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'PortalAuthError';
    }
}

const readPortalAccessCode = (): string | null => {
    try {
        return sessionStorage.getItem('portal_access_code');
    } catch {
        return null;
    }
};

const clearPortalAccessCode = (): void => {
    try {
        sessionStorage.removeItem('portal_access_code');
    } catch {
        // Ignore storage errors
    }
};

const toArray = <T,>(value: unknown): T[] => (Array.isArray(value) ? value : []) as T[];

const toObject = <T,>(value: unknown, fallback: T): T => (
    value && typeof value === 'object' ? value as T : fallback
);

const normalizePortalCommunications = (value: unknown): PortalCommunication[] => (
    toArray<Record<string, unknown>>(value).map((item) => ({
        id: typeof item.id === 'string' ? item.id : '',
        message: typeof item.message === 'string'
            ? item.message
            : typeof item.content === 'string'
                ? item.content
                : '',
        is_read: Boolean(item.is_read),
        created_at: typeof item.created_at === 'string' ? item.created_at : '',
        sender: item.sender === 'parent' ? 'parent' : 'teacher',
        attachment_url: typeof item.attachment_url === 'string' ? item.attachment_url : undefined,
        attachment_type: item.attachment_type === 'image' || item.attachment_type === 'document'
            ? item.attachment_type
            : undefined,
        attachment_name: typeof item.attachment_name === 'string' ? item.attachment_name : undefined,
    }))
);

const normalizePortalQuizPoints = (value: unknown): PortalQuizPoint[] => (
    toArray<Record<string, unknown>>(value).map((item) => {
        const quizName = typeof item.quiz_name === 'string' ? item.quiz_name : null;
        const subject = typeof item.subject === 'string' ? item.subject : null;
        const category = typeof item.category === 'string' ? item.category : null;
        const reason = typeof item.reason === 'string' && item.reason.trim()
            ? item.reason
            : quizName || (subject ? `Keaktifan ${subject}` : 'Aktivitas kelas');
        const rawPoints = typeof item.points === 'number' ? item.points : Number(item.points);
        const safePoints = Number.isFinite(rawPoints) ? rawPoints : 0;
        const safeMaxPoints = typeof item.max_points === 'number' && Number.isFinite(item.max_points)
            ? item.max_points
            : null;

        return {
            id: typeof item.id === 'string' ? item.id : '',
            points: safePoints,
            type: typeof item.type === 'string' && item.type.trim()
                ? item.type
                : category || subject || 'Keaktifan',
            reason,
            created_at: typeof item.created_at === 'string' ? item.created_at : '',
            quiz_name: quizName,
            quiz_date: typeof item.quiz_date === 'string' ? item.quiz_date : null,
            subject,
            category,
            max_points: safeMaxPoints,
            is_used: typeof item.is_used === 'boolean' ? item.is_used : null,
            used_at: typeof item.used_at === 'string' ? item.used_at : null,
            used_for_subject: typeof item.used_for_subject === 'string' ? item.used_for_subject : null,
            semester_id: typeof item.semester_id === 'string' ? item.semester_id : null,
        };
    })
);

const getFilterableRecordDate = (record: PortalFilterableRecord): string | null => (
    record.date ?? record.quiz_date ?? record.created_at ?? record.due_date ?? null
);

const getRecordSemesterTerm = (
    record: PortalFilterableRecord,
    semesterTermsById: Map<string, PortalSemesterTerm | null>
): PortalSemesterTerm | null => {
    if (record.semester_id) {
        const semesterTerm = semesterTermsById.get(record.semester_id);
        if (semesterTerm) return semesterTerm;
    }

    const recordDate = getFilterableRecordDate(record);
    return getSemesterTerm(undefined, recordDate);
};

const filterRecordsBySemesterTerm = <T extends PortalFilterableRecord>(
    records: T[],
    selectedFilter: PortalSemesterFilter,
    semesterTermsById: Map<string, PortalSemesterTerm | null>
): T[] => {
    if (selectedFilter === 'all') return records;
    return records.filter((record) => getRecordSemesterTerm(record, semesterTermsById) === selectedFilter);
};

// Portal sessions run as `anon`, so all sensitive tables must be fetched through
// access_code-validated SECURITY DEFINER RPCs (never direct anon table queries).
const fetchPortalBintangEvaluations = async (
    studentId: string,
    accessCode: string
): Promise<{ evaluations: PortalBintangEvaluation[]; error: string | null }> => {
    const { data, error } = await supabase.rpc('get_student_portal_bintang', {
        student_id_param: studentId,
        access_code_param: accessCode,
    });

    if (!error) return { evaluations: toArray<PortalBintangEvaluation>(data), error: null };
    console.warn('Portal bintang RPC unavailable:', error.message);
    return { evaluations: [], error: error.message || 'Gagal memuat Rapor BINTANG.' };
};

const fetchPortalData = async (studentId: string, accessCode: string): Promise<PortalData> => {
    try {
        const [{ data, error }, bintangResult] = await Promise.all([
            supabase.rpc('get_student_portal_data', {
                student_id_param: studentId,
                access_code_param: accessCode,
            }),
            fetchPortalBintangEvaluations(studentId, accessCode),
        ]);

        if (error) {
            console.error('Portal access RPC failed:', error);
            throw new Error(`Gagal memuat data portal: ${error.message}.`);
        }

        const resultRows = Array.isArray(data) ? data : [];

        if (resultRows.length === 0) {
            throw new PortalAuthError('Akses ditolak. Kode akses mungkin tidak valid untuk siswa ini atau telah kedaluwarsa.');
        }

        const portalResult = toObject<Record<string, unknown>>(resultRows[0], {});

        const student = toObject<PortalStudentInfo>(portalResult.student, {
            id: studentId,
            name: 'Siswa',
            gender: 'Laki-laki',
            class_id: '',
            avatar_url: null,
            access_code: accessCode || null,
            parent_name: null,
            parent_phone: null,
            classes: { name: '-' },
        });

        return {
            student: { ...student, access_code: accessCode || null },
            reports: toArray<PortalReport>(portalResult.reports),
            attendanceRecords: toArray<PortalAttendance>(portalResult.attendanceRecords),
            academicRecords: toArray<PortalAcademicRecord>(portalResult.academicRecords),
            violations: toArray<PortalViolation>(portalResult.violations),
            quizPoints: normalizePortalQuizPoints(portalResult.quizPoints),
            communications: normalizePortalCommunications(portalResult.communications),
            schedules: toArray<PortalSchedule>(portalResult.schedules),
            tasks: toArray<PortalTask>(portalResult.tasks),
            announcements: toArray<PortalAnnouncement>(portalResult.announcements),
            achievements: toArray<PortalStudentAchievement>(portalResult.achievements),
            bintangEvaluations: bintangResult.evaluations,
            bintangError: bintangResult.error,
            phSchedules: toArray<PortalPhSchedule>(portalResult.phSchedules),
            teacher: toObject<TeacherInfo>(portalResult.teacher, null),
            schoolInfo: toObject<PortalSchoolInfo>(portalResult.schoolInfo, { school_name: 'Sekolah' }),
        };
    } catch (err) {
        logger.error('Gagal membangun data portal', undefined, err);
        throw err;
    }
};

export const ParentPortalPage: React.FC = () => {
    const { studentId } = useParams<{ studentId: string }>();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const accessCode = readPortalAccessCode();
    const toast = useToast();
    const queryClient = useQueryClient();
    const { activeAcademicYear, semesters } = useSemester();

    const validTabs: PortalPrimaryTab[] = ['beranda', 'perkembangan', 'kehadiran', 'bintang', 'komunikasi', 'lainnya'];
    const validSections: PortalMoreSection[] = ['tugas', 'jadwal', 'perilaku', 'dokumen', 'pengaturan'];
    const paramTab = searchParams.get('tab') as PortalPrimaryTab | null;
    const paramSection = searchParams.get('section') as PortalMoreSection | null;

    const [settingsOpen, setSettingsOpen] = useState(false);
    const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
    const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
    const [tutorialOpen, setTutorialOpen] = useState(false);
    const [activeTab, setActiveTabState] = useState<PortalPrimaryTab>(
        paramTab && validTabs.includes(paramTab) ? paramTab : 'beranda'
    );
    const [activeMoreSection, setActiveMoreSectionState] = useState<PortalMoreSection>(
        paramSection && validSections.includes(paramSection) ? paramSection : 'tugas'
    );
    const [selectedSemesterFilter, setSelectedSemesterFilter] = useState<PortalSemesterFilter>('all');
    const [isMobile, setIsMobile] = useState(() =>
        typeof window !== 'undefined' ? window.matchMedia('(max-width: 1023px)').matches : false
    );

    useEffect(() => {
        const nextTab = paramTab && validTabs.includes(paramTab) ? paramTab : 'beranda';
        const nextSection = paramSection && validSections.includes(paramSection) ? paramSection : 'tugas';
        setActiveTabState((prev) => (prev === nextTab ? prev : nextTab));
        setActiveMoreSectionState((prev) => (prev === nextSection ? prev : nextSection));
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [paramTab, paramSection]);

    useEffect(() => {
        const mq = window.matchMedia('(max-width: 1023px)');
        const onChange = (e: MediaQueryListEvent | MediaQueryList) => setIsMobile(e.matches);
        onChange(mq);
        if (mq.addEventListener) {
            mq.addEventListener('change', onChange);
            return () => mq.removeEventListener('change', onChange);
        }
        mq.addListener(onChange);
        return () => mq.removeListener(onChange);
    }, []);

    const setActiveTab = (tab: PortalPrimaryTab) => {
        setActiveTabState(tab);
        setIsMoreMenuOpen(false);
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set('tab', tab);
            if (tab !== 'lainnya') next.delete('section');
            return next;
        }, { replace: true });
    };

    const setActiveMoreSection = (section: PortalMoreSection) => {
        setActiveMoreSectionState(section);
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set('tab', 'lainnya');
            next.set('section', section);
            return next;
        }, { replace: true });
    };

    const { mutateAsync: updateParentInfoAsync } = useMutation({
        mutationFn: async ({ name, phone }: { name: string; phone: string }) => {
            if (!data?.student.access_code) throw new Error('Kode akses hilang.');
            const { data: result, error } = await supabase.rpc('update_parent_info', {
                student_id_param: studentId!,
                access_code_param: data.student.access_code,
                new_parent_name: name,
                new_parent_phone: phone,
            });
            if (error) throw error;
            if (result === false) throw new Error('Akses portal tidak valid.');
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['portalData', studentId, accessCode] });
            toast.success('Data orang tua berhasil diperbarui.');
        },
        onError: (err) => toast.error(`Gagal memperbarui data: ${err.message}`),
    });

    const { data, isLoading, isError, error, refetch } = useQuery({
        queryKey: ['portalData', studentId, accessCode],
        queryFn: () => fetchPortalData(studentId!, accessCode!),
        enabled: !!studentId && !!accessCode,
        retry: 1,
    });

    useEffect(() => {
        if (!accessCode) {
            navigate('/portal-login', { replace: true });
            return;
        }
        // Only clear session and redirect if access is explicitly denied (invalid code/expired)
        if (isError && error instanceof PortalAuthError) {
            console.warn('Portal access denied:', error.message);
            clearPortalAccessCode();
            navigate('/portal-login', { replace: true });
        }
    }, [accessCode, isError, error, navigate]);

    // Auto-show parent onboarding tutorial once on first visit
    useEffect(() => {
        if (!data?.student?.id) return;
        let shouldShow = false;
        try {
            shouldShow = !localStorage.getItem(PORTAL_TUTORIAL_STORAGE_KEY);
        } catch {
            // Ignore storage access errors
        }
        if (!shouldShow) return;
        const timer = window.setTimeout(() => setTutorialOpen(true), 0);
        return () => window.clearTimeout(timer);
    }, [data?.student?.id]);

    const handleLogout = () => {
        clearPortalAccessCode();
        queryClient.removeQueries({ queryKey: ['portalData'] });
        setLogoutConfirmOpen(false);
        setIsMoreMenuOpen(false);
        navigate('/', { replace: true });
    };

    const semesterTermsById = useMemo(() => (
        new Map(
            semesters.map((semester) => [
                semester.id,
                getSemesterTerm(semester.name, semester.start_date) as PortalSemesterTerm | null,
            ])
        )
    ), [semesters]);

    const filteredAttendance = useMemo(() => (
        data ? filterRecordsBySemesterTerm(data.attendanceRecords, selectedSemesterFilter, semesterTermsById) : []
    ), [data, selectedSemesterFilter, semesterTermsById]);

    const attendanceSummary = useMemo(() => getAttendanceSummary(filteredAttendance), [filteredAttendance]);

    const filteredViolations = useMemo(() => (
        data ? filterRecordsBySemesterTerm(data.violations, selectedSemesterFilter, semesterTermsById) : []
    ), [data, selectedSemesterFilter, semesterTermsById]);

    const filteredAcademicRecords = useMemo(() => (
        data ? filterRecordsBySemesterTerm(data.academicRecords, selectedSemesterFilter, semesterTermsById) : []
    ), [data, selectedSemesterFilter, semesterTermsById]);

    const filteredQuizPoints = useMemo(() => (
        data ? filterRecordsBySemesterTerm(data.quizPoints, selectedSemesterFilter, semesterTermsById) : []
    ), [data, selectedSemesterFilter, semesterTermsById]);

    const filteredCommunications = useMemo(() => (
        data ? filterRecordsBySemesterTerm(data.communications, selectedSemesterFilter, semesterTermsById) : []
    ), [data, selectedSemesterFilter, semesterTermsById]);

    const filteredTasks = useMemo(() => (
        data ? filterRecordsBySemesterTerm(data.tasks, selectedSemesterFilter, semesterTermsById) : []
    ), [data, selectedSemesterFilter, semesterTermsById]);

    const filteredReports = useMemo(() => (
        data ? filterRecordsBySemesterTerm(data.reports, selectedSemesterFilter, semesterTermsById) : []
    ), [data, selectedSemesterFilter, semesterTermsById]);

    const filteredAnnouncements = useMemo(() => (
        data ? filterRecordsBySemesterTerm(data.announcements, selectedSemesterFilter, semesterTermsById) : []
    ), [data, selectedSemesterFilter, semesterTermsById]);

    const filteredAchievements = useMemo(() => (
        data ? filterRecordsBySemesterTerm(data.achievements || [], selectedSemesterFilter, semesterTermsById) : []
    ), [data, selectedSemesterFilter, semesterTermsById]);

    const filteredPhSchedules = useMemo(() => (
        data ? filterRecordsBySemesterTerm(data.phSchedules || [], selectedSemesterFilter, semesterTermsById) : []
    ), [data, selectedSemesterFilter, semesterTermsById]);

    const filteredBintangEvaluations = useMemo(() => {
        const rows = data?.bintangEvaluations || [];
        if (selectedSemesterFilter === 'all') return rows;
        return rows.filter((ev) => {
            const monthStr = typeof ev?.month === 'string' ? ev.month.trim() : '';
            const parts = monthStr.split('-');
            if (parts.length < 2) return false;
            const monthNum = parseInt(parts[1], 10);
            if (!Number.isFinite(monthNum) || monthNum < 1 || monthNum > 12) return false;
            const term: PortalSemesterTerm = monthNum >= 7 ? 'ganjil' : 'genap';
            return term === selectedSemesterFilter;
        });
    }, [data, selectedSemesterFilter]);

    const averageScore = useMemo(() => (
        getAverageScore(filteredAcademicRecords)
    ), [filteredAcademicRecords]);

    const unreadMessagesCount = useMemo(() => (
        getUnreadMessagesCount(filteredCommunications)
    ), [filteredCommunications]);

    const recentAnnouncements = useMemo(() => (
        getRecentAnnouncements(filteredAnnouncements)
    ), [filteredAnnouncements]);

    const attentionItems = useMemo(() => (
        data ? getAttentionItems({
            tasks: filteredTasks,
            communications: filteredCommunications,
            attendance: filteredAttendance,
            violations: filteredViolations,
            announcements: filteredAnnouncements,
        }) : []
    ), [data, filteredAnnouncements, filteredAttendance, filteredCommunications, filteredTasks, filteredViolations]);

    const recentActivities = useMemo(() => (
        data ? getRecentActivities({
            communications: filteredCommunications,
            announcements: filteredAnnouncements,
            tasks: filteredTasks,
            attendance: filteredAttendance,
            violations: filteredViolations,
        }) : []
    ), [data, filteredAnnouncements, filteredAttendance, filteredCommunications, filteredTasks, filteredViolations]);

    const quickSummary = useMemo(() => (
        data ? getQuickSummary({
            academicRecords: filteredAcademicRecords,
            attendance: filteredAttendance,
            tasks: filteredTasks,
            communications: filteredCommunications,
            violations: filteredViolations,
        }) : {
            averageScore: null,
            presentCount: 0,
            activeTasksCount: 0,
            unreadMessagesCount: 0,
            violationPoints: 0,
        }
    ), [data, filteredAcademicRecords, filteredAttendance, filteredCommunications, filteredTasks, filteredViolations]);

    const guardianSummary = useMemo(() => (
        data ? getGuardianSummary({
            academicRecords: filteredAcademicRecords,
            attendance: filteredAttendance,
            tasks: filteredTasks,
            communications: filteredCommunications,
            violations: filteredViolations,
            quizPoints: filteredQuizPoints,
        }) : null
    ), [data, filteredAcademicRecords, filteredAttendance, filteredCommunications, filteredQuizPoints, filteredTasks, filteredViolations]);

    const weeklySummary = useMemo(() => (
        data ? getWeeklyGuardianSummary({
            academicRecords: filteredAcademicRecords,
            attendance: filteredAttendance,
            tasks: filteredTasks,
            communications: filteredCommunications,
            violations: filteredViolations,
            quizPoints: filteredQuizPoints,
        }) : null
    ), [data, filteredAcademicRecords, filteredAttendance, filteredCommunications, filteredQuizPoints, filteredTasks, filteredViolations]);

    const portalDataForExport = useMemo(() => {
        if (!data) return null;

        return {
            ...data,
            reports: filteredReports,
            attendanceRecords: filteredAttendance,
            academicRecords: filteredAcademicRecords,
            violations: filteredViolations,
            quizPoints: filteredQuizPoints,
            communications: filteredCommunications,
            tasks: filteredTasks,
            announcements: filteredAnnouncements,
            achievements: filteredAchievements,
            phSchedules: filteredPhSchedules,
            schoolInfo: {
                ...data.schoolInfo,
                semester: selectedSemesterFilter === 'ganjil'
                    ? 'Semester Ganjil'
                    : selectedSemesterFilter === 'genap'
                        ? 'Semester Genap'
                        : data.schoolInfo.semester,
            },
        };
    }, [
        data,
        filteredAcademicRecords,
        filteredAnnouncements,
        filteredAttendance,
        filteredCommunications,
        filteredQuizPoints,
        filteredReports,
        filteredTasks,
        filteredViolations,
        filteredAchievements,
        filteredPhSchedules,
        selectedSemesterFilter,
    ]);

    const handleDownloadPDF = async () => {
        if (portalDataForExport) {
            try {
                const { generateReportCardPDF } = await import('../exports/generateReportCardPDF');
                await generateReportCardPDF(portalDataForExport);
                toast.success('PDF berhasil diunduh.');
            } catch (error) {
                console.error('Failed to generate PDF', error);
                toast.error('Gagal mengunduh PDF.');
            }
        }
    };

    const handleDownloadGuardianSummaryPDF = async () => {
        if (portalDataForExport) {
            try {
                const semesterLabel = selectedSemesterFilter === 'ganjil'
                    ? 'Semester Ganjil'
                    : selectedSemesterFilter === 'genap'
                        ? 'Semester Genap'
                        : 'Semua Semester';
                const { generateGuardianSummaryPDF } = await import('../exports/generateGuardianSummaryPDF');
                await generateGuardianSummaryPDF(portalDataForExport, {
                    guardianSummary,
                    weeklySummary,
                    semesterLabel,
                });
                toast.success('Ringkasan wali berhasil diunduh.');
            } catch (error) {
                console.error('Failed to generate guardian summary PDF', error);
                toast.error('Gagal mengunduh ringkasan wali.');
            }
        }
    };

    if (isLoading) {
        return <ParentPortalPageSkeleton />;
    }

    if (isError && !data) {
        return (
            <div className="h-[100svh] overflow-y-auto flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
                <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center shadow-lg">
                    <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400">
                        <AlertCircle className="h-8 w-8" />
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
                        Gagal Memuat Data Portal
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
                        {error?.message || 'Terjadi gangguan koneksi ke server. Silakan periksa jaringan internet Anda dan coba lagi.'}
                    </p>
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        <button
                            type="button"
                            onClick={() => refetch()}
                            className="inline-flex min-h-[44px] items-center justify-center px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors"
                        >
                            Coba Lagi
                        </button>
                        <button
                            type="button"
                            onClick={handleLogout}
                            className="inline-flex min-h-[44px] items-center justify-center px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-sm font-medium transition-colors"
                        >
                            Keluar
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    if (!data) return null;

    const { student, teacher, schedules } = data;

    const handleOpenMoreSection = (section: PortalMoreSection) => {
        setActiveMoreSection(section);
        setActiveTab('lainnya');
    };

    const pageMeta = getPortalPageMeta(activeTab, activeMoreSection);

    return (
        <div className="flex h-[100svh] overflow-hidden bg-slate-50 dark:bg-slate-950/50 font-sans text-slate-900 dark:text-slate-100">
            <SkipLinks />

            {/* Desktop Sidebar — Exact Portal Guru w-72 Glass Sidebar (lg+) */}
            {!isMobile && (
                <div id="main-navigation" role="navigation" aria-label="Navigasi Portal Siswa" className="hidden lg:block">
                    <PortalSidebar
                        student={student}
                        activeTab={activeTab}
                        activeMoreSection={activeMoreSection}
                        unreadMessagesCount={unreadMessagesCount}
                        attentionCount={attentionItems.length}
                        onSelectTab={setActiveTab}
                        onSelectMoreSection={handleOpenMoreSection}
                        onOpenCbt={() => navigate('/cbt/ujian')}
                        onOpenSettings={() => setSettingsOpen(true)}
                        onOpenTutorial={() => setTutorialOpen(true)}
                        onRequestLogout={() => setLogoutConfirmOpen(true)}
                    />
                </div>
            )}

            {/* Main Content Column — Mirrors Portal Guru Layout.tsx */}
            <div className="flex flex-col flex-1 w-full overflow-hidden relative z-10">
                {/* Sticky Top Header (h-16 lg:h-20) */}
                <header
                    className="shrink-0 flex items-center justify-between px-4 lg:px-8 sticky top-0 z-20 transition-all duration-300"
                    style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
                    role="banner"
                >
                    <div className="absolute inset-0 bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl border-b border-slate-200/70 dark:border-white/5 shadow-sm" />

                    <div className="relative z-10 flex items-center justify-between gap-3 w-full h-16 lg:h-20">
                        {/* Left: Active Page Title + Student Context */}
                        <div className="min-w-0 flex-1">
                            <h2 className="truncate text-base lg:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                                {pageMeta.label}
                            </h2>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                {student.name} • Kelas {student.classes?.name || '-'}
                                {activeAcademicYear?.name ? ` • ${activeAcademicYear.name}` : ''}
                            </p>
                        </div>

                        {/* Right: Semester Filter + CBT + ThemeToggle + Settings */}
                        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                            <div className="relative w-36 sm:w-44">
                                <CalendarIcon className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-emerald-500" />
                                <Select
                                    value={selectedSemesterFilter}
                                    onChange={(event) => setSelectedSemesterFilter(event.target.value as PortalSemesterFilter)}
                                    aria-label="Filter semester portal siswa"
                                    className="h-11 min-h-[44px] w-full rounded-xl border-slate-200 bg-white/90 pl-8 pr-7 text-xs sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800/90 dark:text-white"
                                >
                                    <option value="all">Semua Smt</option>
                                    <option value="ganjil">Smt Ganjil</option>
                                    <option value="genap">Smt Genap</option>
                                </Select>
                            </div>

                            <button
                                type="button"
                                onClick={() => navigate('/cbt/ujian')}
                                className="hidden sm:inline-flex min-h-[44px] items-center gap-2 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-emerald-600/20 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                            >
                                <ClipboardCheck className="w-4 h-4" />
                                <span>Ujian CBT</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setTutorialOpen(true)}
                                aria-label="Panduan penggunaan portal wali murid"
                                title="Panduan Wali Murid"
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200/80 bg-white/70 hover:bg-white text-emerald-600 dark:border-white/10 dark:bg-slate-800/60 dark:text-emerald-400 dark:hover:bg-slate-800 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                            >
                                <HelpCircle className="w-5 h-5" />
                            </button>

                            <div className="hidden sm:block">
                                <ThemeToggle />
                            </div>

                            <button
                                type="button"
                                onClick={() => setSettingsOpen(true)}
                                aria-label="Pengaturan orang tua"
                                title="Pengaturan Data Orang Tua"
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200/80 bg-white/70 hover:bg-white text-slate-600 dark:border-white/10 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-800 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                            >
                                <SettingsIcon className="w-5 h-5" />
                            </button>
                        </div>
                    </div>
                </header>

                {/* Announcements Ticker Banner */}
                <AnnouncementsTicker announcements={filteredAnnouncements} />

                {/* Scrollable Main Area */}
                <main
                    id="main-content"
                    role="main"
                    className="flex-1 overflow-y-auto overscroll-contain px-4 lg:px-8 pt-4 lg:pt-6 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] lg:pb-8"
                >
                    <div className="max-w-7xl mx-auto">
                        <GlassCard>
                            {activeTab === 'beranda' && (
                                <PortalHomeTab
                                    student={student}
                                    attentionItems={attentionItems}
                                    guardianSummary={guardianSummary}
                                    weeklySummary={weeklySummary}
                                    quickSummary={quickSummary}
                                    recentActivities={recentActivities}
                                    recentAnnouncements={recentAnnouncements}
                                    onOpenTab={setActiveTab}
                                    onOpenMoreSection={handleOpenMoreSection}
                                    onOpenSettings={() => setSettingsOpen(true)}
                                    onOpenTutorial={() => setTutorialOpen(true)}
                                    onDownloadPdf={handleDownloadGuardianSummaryPDF}
                                />
                            )}

                            <Suspense fallback={<PortalTabFallback />}>
                                {activeTab === 'perkembangan' && (
                                    <div className="space-y-6">
                                        <PortalProgressTab
                                            academicRecords={filteredAcademicRecords}
                                            quizPoints={filteredQuizPoints}
                                            averageScore={averageScore}
                                            schoolInfo={data.schoolInfo}
                                            onDownloadPdf={handleDownloadPDF}
                                            analyticsContent={
                                                <ChildDevelopmentAnalytics
                                                    academicRecords={filteredAcademicRecords}
                                                    attendanceRecords={filteredAttendance}
                                                    violations={filteredViolations}
                                                    studentName={student.name}
                                                />
                                            }
                                        />
                                        <PortalAchievementsPanel achievements={filteredAchievements} />
                                    </div>
                                )}

                                {activeTab === 'kehadiran' && (
                                    <PortalAttendanceTab
                                        attendance={filteredAttendance}
                                        summary={attendanceSummary}
                                    />
                                )}

                                {activeTab === 'bintang' && (
                                    <PortalBintangTab
                                        evaluations={filteredBintangEvaluations}
                                        error={data.bintangError}
                                        onRetry={() => refetch()}
                                    />
                                )}

                                {activeTab === 'komunikasi' && (
                                    <PortalCommunicationTab communications={filteredCommunications} student={student} teacher={teacher}>
                                        <PortalCommunicationPanel communications={filteredCommunications} student={student} teacher={teacher} />
                                    </PortalCommunicationTab>
                                )}

                                {activeTab === 'lainnya' && (
                                    <PortalMoreTab
                                        activeSection={activeMoreSection}
                                        onSectionChange={setActiveMoreSection}
                                        tasks={filteredTasks}
                                        schedules={schedules}
                                        phSchedules={filteredPhSchedules}
                                        violations={filteredViolations}
                                        reports={filteredReports}
                                        schoolInfo={data.schoolInfo}
                                        onDownloadPdf={handleDownloadPDF}
                                        onOpenSettings={() => setSettingsOpen(true)}
                                    />
                                )}
                            </Suspense>
                        </GlassCard>
                    </div>
                </main>
            </div>

            {/* Mobile Navigation (Rendered via createPortal to document.body, only when isMobile) */}
            {isMobile && (
                <>
                    <PortalMobileBottomNav
                        activeTab={activeTab}
                        unreadMessagesCount={unreadMessagesCount}
                        attentionCount={attentionItems.length}
                        isMoreMenuOpen={isMoreMenuOpen}
                        onSelectTab={setActiveTab}
                        onToggleMoreMenu={() => setIsMoreMenuOpen((prev) => !prev)}
                    />
                    <PortalMoreBottomSheet
                        isOpen={isMoreMenuOpen}
                        activeTab={activeTab}
                        activeMoreSection={activeMoreSection}
                        onClose={() => setIsMoreMenuOpen(false)}
                        onSelectTab={setActiveTab}
                        onSelectMoreSection={handleOpenMoreSection}
                        onOpenCbt={() => navigate('/cbt/ujian')}
                        onOpenSettings={() => setSettingsOpen(true)}
                        onOpenTutorial={() => setTutorialOpen(true)}
                        onConfirmLogout={handleLogout}
                    />
                </>
            )}

            {/* Modals */}
            <SettingsModal
                isOpen={settingsOpen}
                onClose={() => setSettingsOpen(false)}
                student={student}
                accessCode={accessCode ?? ''}
                onSave={async (name, phone) => {
                    await updateParentInfoAsync({ name, phone });
                }}
            />

            <PortalLogoutConfirmModal
                isOpen={logoutConfirmOpen}
                onCancel={() => setLogoutConfirmOpen(false)}
                onConfirm={handleLogout}
            />

            {tutorialOpen && (
                <Suspense fallback={null}>
                    <PortalOnboardingModal
                        isOpen={tutorialOpen}
                        studentName={student.name}
                        onClose={() => setTutorialOpen(false)}
                        onOpenSettings={() => setSettingsOpen(true)}
                        onOpenCbt={() => navigate('/cbt/ujian')}
                    />
                </Suspense>
            )}
        </div>
    );
};
