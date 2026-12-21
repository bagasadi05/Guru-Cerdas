import React, { useState, useMemo, useEffect } from 'react';
import { MotionDiv } from '../ui/MotionComponents';
import { useRef } from 'react';
import { staggerContainerVariants, staggerItemVariants } from '../../utils/animations';
import { triggerSubtleConfetti } from '../../utils/confetti';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { PlusIcon, ClockIcon, CalendarIcon, BookOpenIcon, GraduationCapIcon, BrainCircuitIcon, DownloadCloudIcon, AlertCircleIcon, ClipboardPenIcon } from '../Icons';
import { MoreHorizontal } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { DropdownMenu, DropdownTrigger, DropdownContent, DropdownItem } from '../ui/DropdownMenu';
import { MarkdownText } from '../ui/MarkdownText';
import { generateGeminiJson } from '../../services/geminiService';
import { supabase } from '../../services/supabase';
import { softDelete } from '../../services/SoftDeleteService';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import JurnalMengajarPage from './JurnalMengajarPage';
import PhScheduleTab from '../schedule/PhScheduleTab';
import { useToast } from '../../hooks/useToast';
import { Database } from '../../services/database.types';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useOfflineStatus } from '../../hooks/useOfflineStatus';
import { ValidationService } from '../../services/ValidationService';
import { ValidationRules } from '../../types';
import { componentStyles } from '../../styles/designTokens';
import { CustomDropdown } from '../ui/CustomDropdown';
import { SchedulePageSkeleton } from '../skeletons/PageSkeletons';
import { WeeklyScheduleView } from '../schedule/WeeklyScheduleView';
import { ScheduleDaySelector } from '../schedule/ScheduleDaySelector';
import { ScheduleViewToolbar } from '../schedule/ScheduleViewToolbar';
import { ScheduleCard } from '../schedule/ScheduleCard';
import { FormInputWrapper } from '../schedule/FormInputWrapper';
import { NotificationPrompt } from '../schedule/NotificationPrompt';
import { daysOfWeek, formatTimeRange } from '../../utils/scheduleUtils';
import { exportSchedulePdf, exportScheduleIcs } from '../../services/scheduleExportService';
import { type ScheduleViewMode } from '../schedule/scheduleMenuConfig';
import { useOptionalSemester } from '../../contexts/SemesterContext';
import { SemesterLockedBanner } from '../ui/SemesterSelector';
import { ScheduleRow, PhScheduleRow } from '../../types';

const toMinutes = (timeStr: string): number => {
    const [h = 0, m = 0] = (timeStr || '').split(':').map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};

const safeStorageGet = (key: string): string | null => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};

const safeStorageSet = (key: string, value: string): void => {
    try {
        localStorage.setItem(key, value);
    } catch {
        // Ignore storage quota or private-mode errors
    }
};

const scheduleRules: ValidationRules = {
    subject: [ValidationService.validators.required("Mata pelajaran harus diisi")],
    class_id: [ValidationService.validators.required("Kelas harus diisi")],
    start_time: [ValidationService.validators.required("Waktu mulai harus diisi")],
    end_time: [ValidationService.validators.required("Waktu selesai harus diisi")]
};

// ScheduleWithClassName is no longer needed here; push subscription is handled by PushNotificationService
type ScheduleMutationVars =
    | { mode: 'add'; data: Database['public']['Tables']['schedules']['Insert'] }
    | { mode: 'edit'; data: Database['public']['Tables']['schedules']['Update']; id: string };

const toLiveSchedulePayload = (
    data: Database['public']['Tables']['schedules']['Insert'] | Database['public']['Tables']['schedules']['Update']
) => {
    const { day, start_time, end_time, subject, class_id, user_id } = data;
    return {
        ...(day !== undefined ? { day } : {}),
        ...(start_time !== undefined ? { start_time } : {}),
        ...(end_time !== undefined ? { end_time } : {}),
        ...(subject !== undefined ? { subject } : {}),
        ...(class_id !== undefined ? { class_id } : {}),
        ...(user_id !== undefined ? { user_id } : {}),
    };
};

const inputStyles = `${componentStyles.input} pl-10 min-h-[44px]`;

const REMINDER_PROMPT_SNOOZE_KEY = 'scheduleReminderPromptSnoozedUntil';
const REMINDER_PROMPT_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_NAMES = ['Minggu', ...daysOfWeek] as const;

const MAIN_TABS = [
    { key: 'jadwal', param: 'mengajar', label: 'Mengajar', fullLabel: 'Jadwal Mengajar', icon: CalendarIcon },
    { key: 'ph', param: 'ph', label: 'Jadwal ASH', fullLabel: 'Jadwal ASH', icon: ClipboardPenIcon },
    { key: 'jurnal', param: 'jurnal', label: 'Jurnal', fullLabel: 'Jurnal', icon: BookOpenIcon },
] as const;

const SchedulePage: React.FC = () => {
    const { user, loading: authLoading, isNotificationsEnabled } = useAuth();
    const semesterContext = useOptionalSemester();
    const isSemesterLocked = Boolean(semesterContext?.activeSemester?.is_locked);
    const navigate = useNavigate();
    const toast = useToast();
    const queryClient = useQueryClient();
    const isOnline = useOfflineStatus();

    const getDateOffsetForDay = (dayName: string): Date => {
        const today = new Date();
        const targetIdx = DAY_NAMES.indexOf(dayName as typeof DAY_NAMES[number]);
        if (targetIdx === -1) return today;
        const diff = targetIdx - today.getDay();
        const d = new Date(today);
        d.setDate(today.getDate() + diff);
        return d;
    };
    const getLocalDateStringForDay = (dayName: string): string => getDateOffsetForDay(dayName).toLocaleDateString('sv-SE');

    const handleIsiJurnal = (item: ScheduleRow) => {
        const dateStr = getLocalDateStringForDay(item.day);
        const params = new URLSearchParams({ classId: item.class_id || '', subject: item.subject, date: dateStr, scheduleId: item.id, tab: 'jurnal' });
        navigate(`/jadwal?${params.toString()}`);
    };
    const [modalState, setModalState] = useState<{ isOpen: boolean; mode: 'add' | 'edit'; data: ScheduleRow | null }>({ isOpen: false, mode: 'add', data: null });
    const [formData, setFormData] = useState<Omit<Database['public']['Tables']['schedules']['Insert'], 'id' | 'created_at' | 'user_id'>>({ day: 'Senin', start_time: '08:00', end_time: '09:30', subject: '', class_id: '' });
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [viewMode, setViewMode] = useState<ScheduleViewMode>('daily');
    const [selectedDay, setSelectedDay] = useState<string>(() => DAY_NAMES[new Date().getDay()]);
    const [selectedClassId, setSelectedClassId] = useState<string>('');
    const [isAnalysisModalOpen, setAnalysisModalOpen] = useState(false);
    const [analysisResult, setAnalysisResult] = useState<{ sections: { title: string; points: string[] }[] } | { error: string } | null>(null);
    const [isAnalysisLoading, setAnalysisLoading] = useState(false);
    const [isEnablingNotifications, setIsEnablingNotifications] = useState(false);
    const [notificationsEnabled, setNotificationsEnabled] = useState(isNotificationsEnabled);
    const [isReminderPromptSnoozed, setIsReminderPromptSnoozed] = useState(
        () => Number(safeStorageGet(REMINDER_PROMPT_SNOOZE_KEY) || 0) > Date.now()
    );
    const [currentTime, setCurrentTime] = useState(new Date());
    const [confirmModalState, setConfirmModalState] = useState<{ isOpen: boolean; data: ScheduleRow | null }>({ isOpen: false, data: null });
    const lastScheduleErrorRef = useRef<string | null>(null);
    const lastAuxErrorRef = useRef<string | null>(null);

    useEffect(() => {
        const timerId = setInterval(() => setCurrentTime(new Date()), 60000);
        return () => clearInterval(timerId);
    }, []);

    useEffect(() => {
        setNotificationsEnabled(isNotificationsEnabled);
    }, [isNotificationsEnabled]);

    useEffect(() => {
        if (!daysOfWeek.includes(selectedDay)) {
            setSelectedDay('Senin');
        }
    }, [selectedDay]);

    const getDayNumber = (dayName: string) => {
        const d = getDateOffsetForDay(dayName);
        return d.getDate();
    };

    const { data: rawSchedule = [], isLoading: pageLoading, isError, error: queryError } = useQuery({
        queryKey: ['schedule', user?.id],
        queryFn: async (): Promise<ScheduleRow[]> => {
            const { data, error } = await supabase
                .from('schedules')
                .select('*')
                .eq('user_id', user!.id)
                .is('deleted_at', null)
                .order('day')
                .order('start_time');
            if (error) throw error;
            return data || [];
        },
        enabled: !!user,
    });

    const { data: classes = [], isLoading: isLoadingClasses, isError: isClassesError, refetch: refetchClasses } = useQuery({
        queryKey: ['classes', 'schedule', user?.id],
        queryFn: async () => {
            const { data, error } = await supabase
                .from('classes')
                .select('*')
                .is('deleted_at', null)
                .eq('is_archived', false)
                .order('name');
            if (error) throw error;
            return data || [];
        },
        enabled: !!user,
    });

    const { data: teacherAssignments = [], isError: isAssignmentsError, error: assignmentsError } = useQuery({
        queryKey: ['teacherClassAssignments', 'schedule', user?.id],
        queryFn: async () => {
            if (!user) return [];
            const { data, error } = await supabase
                .from('teacher_class_assignments')
                .select('*')
                .eq('teacher_user_id', user.id)
                .is('deleted_at', null);
            if (error) throw error;
            return data || [];
        },
        enabled: !!user,
    });

    const accessibleClasses = useMemo(() => {
        const assignedClassIds = new Set(
            teacherAssignments.map(a => a.class_id)
        );
        return classes.filter(c =>
            c.user_id === user?.id || assignedClassIds.has(c.id)
        );
    }, [classes, user, teacherAssignments]);

    const todayStr = useMemo(() => new Date().toLocaleDateString('sv-SE'), []);
    const { data: todayPhSchedules = [], isError: isTodayPhError, error: todayPhError } = useQuery({
        queryKey: ['today-ph-schedules', user?.id, todayStr],
        queryFn: async (): Promise<PhScheduleRow[]> => {
            if (!user) return [];
            const { data, error } = await supabase
                .from('ph_schedules')
                .select('*')
                .eq('date', todayStr)
                .is('deleted_at', null);
            if (error) throw error;
            return (data || []) as PhScheduleRow[];
        },
        enabled: !!user,
    });

    useEffect(() => {
        const errorDetails = isTodayPhError
            ? `Gagal memuat jadwal ASH hari ini: ${(todayPhError as Error)?.message || 'Kesalahan tidak diketahui'}`
            : isAssignmentsError
            ? `Gagal memuat penugasan kelas: ${(assignmentsError as Error)?.message || 'Kesalahan tidak diketahui'}`
            : isClassesError
            ? 'Gagal memuat daftar kelas.'
            : null;
        if (!errorDetails) {
            lastAuxErrorRef.current = null;
            return;
        }
        if (lastAuxErrorRef.current !== errorDetails) {
            toast.error(errorDetails);
            lastAuxErrorRef.current = errorDetails;
        }
    }, [isTodayPhError, todayPhError, isAssignmentsError, assignmentsError, isClassesError, toast]);

    const classNameMap = useMemo(() => {
        const map = new Map<string, string>();
        classes.forEach(c => map.set(c.id, c.name));
        return map;
    }, [classes]);

    const rawScheduleByDay = useMemo(() => {
        const map: Record<string, ScheduleRow[]> = {};
        daysOfWeek.forEach(day => { map[day] = []; });
        rawSchedule.forEach(item => { if (map[item.day]) map[item.day].push(item); });
        daysOfWeek.forEach(day => {
            if (map[day].length > 1) map[day].sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time));
        });
        return map;
    }, [rawSchedule]);

    const filteredSchedule = useMemo(() => {
        if (!selectedClassId) return rawSchedule;
        return rawSchedule.filter(item => item.class_id === selectedClassId);
    }, [rawSchedule, selectedClassId]);

    const schedule = filteredSchedule;
    const scheduleByDay = useMemo(() => {
        const map: Record<string, ScheduleRow[]> = {};
        daysOfWeek.forEach(day => { map[day] = []; });
        schedule.forEach(item => { if (map[item.day]) map[item.day].push(item); });
        daysOfWeek.forEach(day => {
            if (map[day].length > 1) map[day].sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time));
        });
        return map;
    }, [schedule]);

    useEffect(() => {
        if (!isError) { lastScheduleErrorRef.current = null; return; }
        const message = `Gagal memuat jadwal: ${(queryError as Error).message}`;
        if (lastScheduleErrorRef.current !== message) {
            toast.error(message);
            lastScheduleErrorRef.current = message;
        }
    }, [isError, queryError, toast]);

    const conflictWarnings = useMemo(() => {
        const conflicts: { day: string; time: string; subjects: string[] }[] = [];
        daysOfWeek.forEach(day => {
            const daySchedule = rawScheduleByDay[day] || [];
            for (let i = 0; i < daySchedule.length; i++) {
                const a = daySchedule[i];
                const aStart = toMinutes(a.start_time);
                const aEnd = toMinutes(a.end_time);
                for (let j = i + 1; j < daySchedule.length; j++) {
                    const b = daySchedule[j];
                    const bStart = toMinutes(b.start_time);
                    const bEnd = toMinutes(b.end_time);
                    if (aStart < bEnd && aEnd > bStart) {
                        const overlapStart = aStart >= bStart ? a.start_time : b.start_time;
                        const overlapEnd = aEnd <= bEnd ? a.end_time : b.end_time;
                        const conflictTime = formatTimeRange(overlapStart, overlapEnd);
                        const existingConflict = conflicts.find(c => c.day === day && c.time === conflictTime);
                        if (existingConflict) {
                            if (!existingConflict.subjects.includes(a.subject)) existingConflict.subjects.push(a.subject);
                            if (!existingConflict.subjects.includes(b.subject)) existingConflict.subjects.push(b.subject);
                        } else {
                            conflicts.push({ day, time: conflictTime, subjects: [a.subject, b.subject] });
                        }
                    }
                }
            }
        });
        return conflicts;
    }, [rawScheduleByDay]);

    const invalidateScheduleQueries = () => {
        void queryClient.invalidateQueries({ queryKey: ['schedule'] });
        void queryClient.invalidateQueries({ queryKey: ['schedules'] });
        void queryClient.invalidateQueries({ queryKey: ['schedules-with-classes'] });
        void queryClient.invalidateQueries({ queryKey: ['scheduleWithClasses'] });
        void queryClient.invalidateQueries({ queryKey: ['scheduleForICS'] });
        void queryClient.invalidateQueries({ queryKey: ['dashboard-schedule'] });
    };

    const scheduleMutation = useMutation({
        mutationFn: async (scheduleData: ScheduleMutationVars) => {
            if (isSemesterLocked) {
                throw new Error('Semester sedang terkunci dan jadwal tidak dapat diubah.');
            }
            if (scheduleData.mode === 'add') {
                const { error } = await supabase.from('schedules').insert(toLiveSchedulePayload(scheduleData.data) as Database['public']['Tables']['schedules']['Insert']);
                if (error) throw error;
            } else {
                const { error } = await supabase.from('schedules').update(toLiveSchedulePayload(scheduleData.data) as Database['public']['Tables']['schedules']['Update']).eq('id', scheduleData.id);
                if (error) throw error;
            }
        },
        onSuccess: () => {
            invalidateScheduleQueries();
            toast.success("Jadwal berhasil disimpan!");
            handleCloseModal();
            setTimeout(() => triggerSubtleConfetti(), 300);
        },
        onError: (error: Error) => toast.error(error.message)
    });

    const deleteScheduleMutation = useMutation({
        mutationFn: async (id: string) => {
            if (isSemesterLocked) {
                throw new Error('Semester sedang terkunci dan jadwal tidak dapat dihapus.');
            }
            const result = await softDelete('schedules', id);
            if (!result || !result.success) throw new Error(result?.error || 'Gagal menghapus jadwal');
        },
        onSuccess: () => {
            invalidateScheduleQueries();
            setConfirmModalState({ isOpen: false, data: null });
            toast.success("Jadwal berhasil dihapus.");
        },
        onError: (error: Error) => toast.error(error.message)
    });

    const handleOpenAddModal = (day?: string) => {
        if (isSemesterLocked) {
            toast.error('Semester sedang terkunci dan jadwal tidak dapat ditambah.');
            return;
        }
        setFormData({ day: (day || selectedDay || 'Senin') as 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu' | 'Minggu', start_time: '08:00', end_time: '09:30', subject: '', class_id: '' });
        setModalState({ isOpen: true, mode: 'add', data: null });
        setErrors({});
    };
    const handleOpenEditModal = (item: ScheduleRow) => {
        if (isSemesterLocked) {
            toast.error('Semester sedang terkunci dan jadwal tidak dapat diubah.');
            return;
        }
        setFormData({ day: item.day, start_time: item.start_time, end_time: item.end_time, subject: item.subject, class_id: item.class_id });
        setModalState({ isOpen: true, mode: 'edit', data: item });
        setErrors({});
    };
    const handleCloseModal = () => { if (scheduleMutation.isPending) return; setModalState({ isOpen: false, mode: 'add', data: null }); setErrors({}); };

    const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!user || scheduleMutation.isPending) return;
        if (isSemesterLocked) {
            toast.error('Semester sedang terkunci dan jadwal tidak dapat diubah.');
            return;
        }
        const validationResult = ValidationService.validateForm({
            subject: formData.subject, class_id: formData.class_id, start_time: formData.start_time, end_time: formData.end_time
        }, scheduleRules);
        if (!validationResult.isValid) { setErrors(validationResult.errors); return; }

        const formStart = toMinutes(formData.start_time);
        const formEnd = toMinutes(formData.end_time);

        if (formEnd <= formStart) {
            setErrors({ end_time: 'Waktu selesai harus setelah waktu mulai.' });
            return;
        }

        if (!accessibleClasses.some((classItem) => classItem.id === formData.class_id)) {
            setErrors({ class_id: 'Pilih kelas yang tersedia pada daftar.' });
            return;
        }

        const hasConflict = rawSchedule.some((item) => {
            const itemStart = toMinutes(item.start_time);
            const itemEnd = toMinutes(item.end_time);
            return (
                item.id !== modalState.data?.id
                && item.day === formData.day
                && formStart < itemEnd
                && formEnd > itemStart
            );
        });
        if (hasConflict) {
            setErrors({ start_time: 'Waktu ini bertabrakan dengan jadwal mengajar lain.' });
            return;
        }

        setErrors({});
        if (modalState.mode === 'add') {
            scheduleMutation.mutate({ mode: 'add', data: { ...formData, user_id: user.id } });
        } else if (modalState.data) {
            scheduleMutation.mutate({ mode: 'edit', data: formData, id: modalState.data.id });
        }
    };

    const handleDeleteClick = (item: ScheduleRow) => {
        if (isSemesterLocked) {
            toast.error('Semester sedang terkunci dan jadwal tidak dapat dihapus.');
            return;
        }
        setConfirmModalState({ isOpen: true, data: item });
    };
    const handleConfirmDelete = () => {
        if (deleteScheduleMutation.isPending) return;
        if (isSemesterLocked) {
            toast.error('Semester sedang terkunci dan jadwal tidak dapat dihapus.');
            return;
        }
        if (confirmModalState.data) {
            deleteScheduleMutation.mutate(confirmModalState.data.id);
        }
    };

    const handleAnalyzeSchedule = async () => {
        setAnalysisModalOpen(true); setAnalysisLoading(true); setAnalysisResult(null);
        const systemInstruction = `Anda adalah seorang analis efisiensi jadwal...`;
        const prompt = `Analisis data jadwal JSON berikut dan berikan wawasan. Fokus pada: 1. Konflik Jadwal... Data Jadwal: ${JSON.stringify(rawSchedule)}`;
        try {
            const result = await generateGeminiJson<{ sections: { title: string; points: string[] }[] }>(prompt, systemInstruction);
            setAnalysisResult(result);
        } catch (error) {
            console.error("Schedule Analysis Error:", error);
            setAnalysisResult({ error: "Gagal menganalisis jadwal. Silakan coba lagi." });
        } finally { setAnalysisLoading(false); }
    };

    const handleExportPdf = () => exportSchedulePdf(rawSchedule, rawScheduleByDay, user?.name || 'Guru', toast, classNameMap);
    const handleExportToIcs = () => exportScheduleIcs(rawSchedule, toast, classNameMap);

    const handleEnableNotifications = async () => {
        if (isEnablingNotifications) return;
        setIsEnablingNotifications(true);
        if (!user) {
            toast.warning("Anda harus login terlebih dahulu.");
            setIsEnablingNotifications(false);
            return;
        }
        if (!rawSchedule || rawSchedule.length === 0) {
            toast.warning("Tidak ada data jadwal untuk notifikasi.");
            setIsEnablingNotifications(false);
            return;
        }
        try {
            const { pushNotificationService } = await import('../../services/PushNotificationService');
            const result = await pushNotificationService.enable(user.id);
            if (result.enabled && result.serverRegistered) {
                safeStorageSet('scheduleNotificationsEnabled', 'true');
                setNotificationsEnabled(true);
                toast.success('Notifikasi jadwal berhasil diaktifkan! Anda akan diingatkan sebelum jam mengajar.');
            } else if (result.permission === 'denied') {
                toast.error("Izin notifikasi ditolak oleh browser. Buka pengaturan browser untuk mengizinkan notifikasi.");
            } else {
                toast.warning("Notifikasi belum bisa diaktifkan. Pastikan browser mendukung Web Push.");
            }
        } catch (error) {
            console.error('Enable notifications error:', error);
            const msg = error instanceof Error ? error.message : 'Gagal mengaktifkan notifikasi.';
            toast.error(msg);
        } finally {
            setIsEnablingNotifications(false);
        }
    };

    const handleSnoozeReminderPrompt = () => {
        safeStorageSet(REMINDER_PROMPT_SNOOZE_KEY, String(Date.now() + REMINDER_PROMPT_SNOOZE_MS));
        setIsReminderPromptSnoozed(true);
    };

    const getScheduleStatus = (item: ScheduleRow, now: Date) => {
        const currentDayName = now.toLocaleDateString('id-ID', { weekday: 'long' });
        if (item.day !== currentDayName) return 'upcoming';
        const [startHour, startMinute] = item.start_time.split(':').map(Number);
        const [endHour, endMinute] = item.end_time.split(':').map(Number);
        const startTime = new Date(now); startTime.setHours(startHour, startMinute, 0);
        const endTime = new Date(now); endTime.setHours(endHour, endMinute, 0);
        if (now >= startTime && now <= endTime) return 'ongoing';
        if (now > endTime) return 'past';
        return 'upcoming';
    };

    const getDuration = (start: string, end: string) => {
        const [startH, startM] = start.split(':').map(Number);
        const [endH, endM] = end.split(':').map(Number);
        return (endH * 60 + endM) - (startH * 60 + startM);
    };

    const [searchParams, setSearchParams] = useSearchParams();
    const rawTab = searchParams.get('tab');

    // PH notifications link to /jadwal?tab=ph&kelas=<id>.
    const classParam = searchParams.get('kelas');
    useEffect(() => {
        if (classParam) setSelectedClassId(classParam);
    }, [classParam]);
    // A bare /jadwal opens today's teaching timetable, the screen teachers come for.
    const activeMainTab = rawTab === 'jurnal' ? 'jurnal' : (rawTab === 'ph' || rawTab === 'ash') ? 'ph' : 'jadwal';

    if (authLoading || pageLoading) return <SchedulePageSkeleton />;

    const currentDaySchedule = scheduleByDay[selectedDay] || [];

    return (
        <div className="w-full min-h-full text-slate-800 dark:text-white pb-24">
            <div className="max-w-7xl mx-auto py-2 sm:p-4 md:p-6 lg:p-8 space-y-4 sm:space-y-6">
                        <header className="space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h1 className="text-lg sm:text-2xl font-bold tracking-tight font-serif text-slate-900 dark:text-white">
                                        {activeMainTab === 'ph'
                                            ? 'Jadwal Asesmen Sumatif Harian (ASH)'
                                            : activeMainTab === 'jurnal'
                                            ? 'Jurnal Mengajar'
                                            : 'Jadwal Mengajar'}
                                    </h1>
                                    <p className="hidden sm:block mt-1 text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-2xl font-sans">
                                        {activeMainTab === 'ph'
                                            ? 'Susun agenda asesmen sumatif harian, catat materi penilaian, dan bagikan jadwal ke siswa atau orang tua.'
                                            : activeMainTab === 'jurnal'
                                            ? 'Catat pelaksanaan belajar mengajar, kehadiran kelas, dan catatan penting setiap pertemuan.'
                                            : 'Lihat jam mengajar hari ini dan isi jurnal setelah pelajaran selesai.'}
                                    </p>
                                </div>

                                {activeMainTab === 'jadwal' && (
                                    <div className="flex items-center gap-2 shrink-0">
                                        <Button onClick={() => handleOpenAddModal()} variant="outline" size="sm"
                                            disabled={isSemesterLocked}
                                            className="min-h-11 px-3 sm:px-4 rounded-xl text-sm font-semibold cursor-pointer active:scale-95 transition-all"
                                            title={isSemesterLocked ? 'Semester sedang terkunci' : 'Tambah jadwal mengajar baru'}>
                                            <PlusIcon className="w-4 h-4 mr-1.5 shrink-0" />
                                            <span>Tambah Jadwal</span>
                                        </Button>
                                        <DropdownMenu>
                                            <DropdownTrigger aria-label="Pilihan lain jadwal mengajar" className="!min-h-11 !min-w-11 !h-11 !w-11 !p-0 !rounded-xl">
                                                <MoreHorizontal className="h-5 w-5" />
                                            </DropdownTrigger>
                                            <DropdownContent align="right">
                                                <DropdownItem className="min-h-11" icon={<BrainCircuitIcon className="w-4 h-4" />} onClick={handleAnalyzeSchedule} disabled={!isOnline || rawSchedule.length === 0}>Cek jadwal dengan AI</DropdownItem>
                                                <DropdownItem className="min-h-11" icon={<DownloadCloudIcon className="w-4 h-4" />} onClick={handleExportPdf} disabled={rawSchedule.length === 0}>Unduh PDF</DropdownItem>
                                                <DropdownItem className="min-h-11" icon={<CalendarIcon className="w-4 h-4" />} onClick={handleExportToIcs} disabled={rawSchedule.length === 0}>Simpan ke kalender HP</DropdownItem>
                                            </DropdownContent>
                                        </DropdownMenu>
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-[#0d1524] p-1 rounded-2xl border border-slate-200/80 dark:border-[#1c2b44] sm:inline-grid" role="tablist" aria-label="Pilihan Tab Jadwal">
                                {MAIN_TABS.map((tab) => {
                                    const isActive = activeMainTab === tab.key;
                                    const TabIcon = tab.icon;
                                    return (
                                        <button
                                            key={tab.key}
                                            id={`schedule-tab-${tab.key}`}
                                            type="button"
                                            role="tab"
                                            aria-selected={isActive}
                                            aria-controls={`schedule-tabpanel-${tab.key}`}
                                            onClick={() => {
                                                const nextParams = new URLSearchParams(searchParams);
                                                nextParams.set('tab', tab.param);
                                                setSearchParams(nextParams);
                                            }}
                                            className={`min-h-11 px-1.5 sm:px-4 text-xs sm:text-sm font-semibold rounded-xl transition-all flex items-center justify-center gap-1.5 sm:gap-2 min-w-0 whitespace-nowrap cursor-pointer active:scale-95 ${
                                                isActive
                                                    ? 'bg-white dark:bg-[#111c2e] text-emerald-700 dark:text-[#00d284] shadow-sm'
                                                    : 'text-slate-600 dark:text-[#94a3b8] hover:text-slate-900 dark:hover:text-white'
                                            }`}
                                        >
                                            <TabIcon className="w-4 h-4 shrink-0" />
                                            <span className="sm:hidden">{tab.label}</span>
                                            <span className="hidden sm:inline">{tab.fullLabel}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </header>

                <div
                    id={`schedule-tabpanel-${activeMainTab}`}
                    role="tabpanel"
                    aria-labelledby={`schedule-tab-${activeMainTab}`}
                    className="space-y-4 sm:space-y-6"
                >
                {activeMainTab === 'jurnal' ? (
                    <JurnalMengajarPage embedded={true} />
                ) : activeMainTab === 'ph' ? (
                    <PhScheduleTab
                        selectedClassId={selectedClassId}
                        onSelectClassId={setSelectedClassId}
                    />
                ) : (
                    <>

                <SemesterLockedBanner isLocked={isSemesterLocked} />

                {!notificationsEnabled && !isReminderPromptSnoozed && schedule.length > 0 && (
                    <NotificationPrompt onEnable={handleEnableNotifications} isLoading={isEnablingNotifications} onDismiss={handleSnoozeReminderPrompt} />
                )}

                {conflictWarnings.length > 0 && (
                    <div className="bg-red-50 dark:bg-red-500/10 rounded-2xl border border-red-200 dark:border-red-500/20 p-4 animate-fade-in">
                        <div className="flex items-start gap-3">
                            <AlertCircleIcon className="w-6 h-6 text-red-500 dark:text-red-400 flex-shrink-0 mt-0.5" />
                            <div>
                                <h4 className="font-bold text-red-700 dark:text-red-200 mb-1">Perhatian: Ada Jadwal yang Bentrok!</h4>
                                <ul className="list-disc list-inside text-sm text-red-600 dark:text-red-300 space-y-1">
                                    {conflictWarnings.map((conflict, idx) => (
                                        <li key={idx}>
                                            <span className="font-semibold">{conflict.day}</span> ({conflict.time}): {conflict.subjects.join(' & ')}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    </div>
                )}

                <div className="space-y-4 sm:space-y-6">
                    <ScheduleDaySelector days={daysOfWeek} selectedDay={selectedDay} onSelectDay={setSelectedDay} getDayNumber={getDayNumber} />
                    <ScheduleViewToolbar
                        viewMode={viewMode}
                        selectedDay={selectedDay}
                        currentDaySessions={currentDaySchedule.length}
                        onViewModeChange={setViewMode}
                        selectedClassId={selectedClassId}
                        onClassChange={setSelectedClassId}
                        classes={accessibleClasses}
                    />

                    {viewMode === 'weekly' ? (
                        <WeeklyScheduleView schedule={schedule} classes={accessibleClasses} onEdit={handleOpenEditModal} onIsiJurnal={handleIsiJurnal} />
                    ) : (
                        <>
                            {currentDaySchedule.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-12 sm:py-16 px-4 text-center bg-white dark:bg-[#0F172A] rounded-3xl border border-dashed border-slate-200 dark:border-slate-800 shadow-sm">
                                    <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800/50 rounded-2xl flex items-center justify-center mb-4">
                                        <CalendarIcon className="w-7 h-7 text-slate-400 dark:text-slate-600" />
                                    </div>
                                    <h3 className="text-base font-semibold text-slate-700 dark:text-slate-200 mb-1">Belum Ada Jadwal Pelajaran</h3>
                                    <p className="text-sm text-slate-500 dark:text-slate-400 max-w-[240px] mx-auto mb-4">
                                        Belum ada jadwal mengajar pada hari {selectedDay}. Ketuk tombol di bawah untuk menambahkan jadwal kelas.
                                    </p>
                                    <Button onClick={() => handleOpenAddModal()} variant="primary" size="sm" className="min-h-11 rounded-xl" disabled={isSemesterLocked}>
                                        <PlusIcon className="w-4 h-4 mr-1.5" /> Tambah Jadwal
                                    </Button>
                                </div>
                            ) : (
                                <MotionDiv className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4"
                                    variants={staggerContainerVariants} initial="initial" animate="animate">
                                    {currentDaySchedule.map((item, index) => {
                                        const status = getScheduleStatus(item, currentTime);
                                        const isToday = selectedDay === DAY_NAMES[new Date().getDay()];
                                        const hasPhToday = isToday && todayPhSchedules.some(
                                            ph => ph.class_id === item.class_id && (!ph.subject || ph.subject.trim().toLowerCase() === item.subject.trim().toLowerCase())
                                        );
                                        return (
                                            <MotionDiv key={item.id} variants={staggerItemVariants} custom={index}>
                                                <ScheduleCard
                                                    item={item}
                                                    classNameLabel={item.class_id ? classNameMap.get(item.class_id) : undefined}
                                                    isOngoing={status === 'ongoing'}
                                                    isPast={status === 'past'}
                                                    hasPhToday={hasPhToday}
                                                    onEdit={handleOpenEditModal}
                                                    onDuplicate={(item) => {
                                                        if (isSemesterLocked) {
                                                            toast.error('Semester sedang terkunci dan jadwal tidak dapat ditambah.');
                                                            return;
                                                        }
                                                        setFormData({ day: item.day, start_time: item.start_time, end_time: item.end_time, subject: item.subject, class_id: item.class_id });
                                                        setModalState({ isOpen: true, mode: 'add', data: null });
                                                    }}
                                                    onDelete={handleDeleteClick}
                                                    getDuration={getDuration}
                                                    onIsiJurnal={handleIsiJurnal}
                                                />
                                            </MotionDiv>
                                        );
                                    })}
                                </MotionDiv>
                            )}
                        </>
                    )}
                </div>
                </>
                )}
                </div>
            </div>

            <Modal isOpen={modalState.isOpen} onClose={handleCloseModal} title={modalState.mode === 'add' ? 'Tambah Jadwal Baru' : 'Edit Jadwal'} icon={<CalendarIcon className="h-5 w-5" />}>
                <form onSubmit={handleFormSubmit} className="space-y-4">
                    <FormInputWrapper label="Hari" icon={CalendarIcon} htmlFor="schedule-day-select">
                        <CustomDropdown
                            id="schedule-day-select"
                            value={formData.day}
                            onChange={(val) => setFormData({ ...formData, day: val as ScheduleRow['day'] })}
                            options={daysOfWeek.map(d => ({ value: d, label: d }))}
                        />
                    </FormInputWrapper>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FormInputWrapper label="Waktu Mulai" icon={ClockIcon} htmlFor="schedule-start-time"><Input id="schedule-start-time" aria-label="Waktu Mulai" type="time" value={formData.start_time} onChange={e => setFormData({ ...formData, start_time: e.target.value })} className={inputStyles} error={errors.start_time} /></FormInputWrapper>
                        <FormInputWrapper label="Waktu Selesai" icon={ClockIcon} htmlFor="schedule-end-time"><Input id="schedule-end-time" aria-label="Waktu Selesai" type="time" value={formData.end_time} onChange={e => setFormData({ ...formData, end_time: e.target.value })} className={inputStyles} error={errors.end_time} /></FormInputWrapper>
                    </div>
                    <FormInputWrapper label="Mata Pelajaran" icon={BookOpenIcon} htmlFor="schedule-subject"><Input id="schedule-subject" aria-label="Mata Pelajaran" value={formData.subject} onChange={e => setFormData({ ...formData, subject: e.target.value })} className={inputStyles} placeholder="cth. Matematika" error={errors.subject} /></FormInputWrapper>
                    <FormInputWrapper label="Kelas" icon={GraduationCapIcon} htmlFor="schedule-class-select">
                        {isLoadingClasses ? (
                            <div className="h-11 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" aria-label="Memuat kelas" />
                        ) : isClassesError ? (
                            <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 dark:border-red-900/50 px-3 py-2 text-sm text-red-600 dark:text-red-300">
                                <span>Gagal memuat kelas.</span>
                                <Button type="button" size="sm" variant="ghost" onClick={() => refetchClasses()}>Coba lagi</Button>
                            </div>
                        ) : accessibleClasses.length > 0 ? (
                            <CustomDropdown
                                id="schedule-class-select"
                                value={formData.class_id ?? ''}
                                onChange={(val) => setFormData({ ...formData, class_id: val })}
                                options={accessibleClasses.map(c => ({ value: c.id, label: c.name }))}
                                placeholder="Pilih Kelas"
                            />
                        ) : (
                            <p className="rounded-lg border border-amber-200 dark:border-amber-900/50 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
                                Belum ada kelas aktif. Tambahkan kelas terlebih dahulu sebelum membuat jadwal.
                            </p>
                        )}
                        {errors.class_id && <p className="text-red-500 text-xs mt-1">{errors.class_id}</p>}
                    </FormInputWrapper>
                    <div className="flex justify-end gap-2 pt-4">
                        <Button type="button" variant="ghost" onClick={handleCloseModal} disabled={scheduleMutation.isPending}>Batal</Button>
                        <Button type="submit" disabled={isSemesterLocked || scheduleMutation.isPending || isLoadingClasses || isClassesError || accessibleClasses.length === 0}>{scheduleMutation.isPending ? 'Menyimpan...' : 'Simpan'}</Button>
                    </div>
                </form>
            </Modal>

            <Modal isOpen={isAnalysisModalOpen} onClose={() => setAnalysisModalOpen(false)} title="Bantuan AI: Analisis Beban Mengajar" icon={<BrainCircuitIcon className="h-5 w-5" />}>
                {isAnalysisLoading ? (
                    <div className="flex flex-col items-center py-12">
                        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mb-4" />
                        <p className="text-sm text-slate-500">Menganalisis jadwal...</p>
                    </div>
                ) : analysisResult ? (
                    'error' in analysisResult ? (
                        <p className="text-red-700 dark:text-red-400">{(analysisResult as { error: string }).error}</p>
                    ) : (
                        <div className="space-y-4">
                            {(analysisResult as { sections: { title: string; points: string[] }[] }).sections?.map((section, index) => (
                                <div key={index}>
                                    <h4 className="font-bold text-lg text-brand-700 dark:text-brand-300"><MarkdownText text={section.title} /></h4>
                                    <ul className="list-disc list-inside space-y-1 mt-2 text-slate-700 dark:text-gray-300">
                                        {section.points?.map((point, pIndex) => <li key={pIndex}><MarkdownText text={point} /></li>)}
                                    </ul>
                                </div>
                            ))}
                        </div>
                    )
                ) : (
                    <div className="text-center py-8 text-sm text-slate-500">Tidak ada hasil analisis.</div>
                )}
            </Modal>

            <Modal isOpen={confirmModalState.isOpen} onClose={() => { if (deleteScheduleMutation.isPending) return; setConfirmModalState({ isOpen: false, data: null }); }} title="Hapus Jadwal Mengajar?">
                <p>Apakah Bapak/Ibu yakin ingin menghapus jadwal <strong className="text-slate-900 dark:text-white">"{confirmModalState.data?.subject}"</strong> pada hari <strong className="text-slate-900 dark:text-white">{confirmModalState.data?.day}</strong>?</p>
                <div className="flex justify-end gap-2 pt-4 mt-4">
                    <Button variant="ghost" onClick={() => setConfirmModalState({ isOpen: false, data: null })} disabled={deleteScheduleMutation.isPending}>Batal</Button>
                    <Button variant="destructive" onClick={handleConfirmDelete} disabled={isSemesterLocked || deleteScheduleMutation.isPending}>{deleteScheduleMutation.isPending ? 'Menghapus...' : 'Ya, Hapus'}</Button>
                </div>
            </Modal>
        </div>
    );
};

export default SchedulePage;
