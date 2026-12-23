import React, { Suspense, lazy, useState, useCallback, useMemo } from 'react';
import { Trophy, Plus, UserCog, Sparkles } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useSemester } from '../../contexts/SemesterContext';
import { useToast } from '../../hooks/useToast';

// Types & Utils
import {
    Extracurricular,
    ExtracurricularStudent,
    EnrollmentView,
} from './extracurricular/types';
import {
    formatLocalDate,
    getGradeFromScore,
    gradeDraftFromSaved,
    isGradeDraftDirty,
    DEFAULT_GRADE_DESCRIPTIONS,
    GradeDraft,
    AttendanceExportPeriodConfig,
} from './extracurricular/extracurricularUtils';
import { useExtracurricularData } from './extracurricular/useExtracurricularData';
import { useExtracurricularMutations } from './extracurricular/useExtracurricularMutations';

// Primary View (eager)
import { ExtracurricularMasterView } from './extracurricular/ExtracurricularMasterView';

// Types from Modals (type-only to avoid eager bundling)
import type { ExtracurricularFormData } from './extracurricular/modals/ExtracurricularFormModal';
import type { NewStudentRow } from './extracurricular/modals/ExternalStudentModals';

// Lazy-loaded Detail Views, Tabs & Modals
const ExtracurricularDetailView = lazy(() =>
    import('./extracurricular/ExtracurricularDetailView').then((m) => ({ default: m.ExtracurricularDetailView }))
);
const MembersTab = lazy(() =>
    import('./extracurricular/MembersTab').then((m) => ({ default: m.MembersTab }))
);
const AttendanceTab = lazy(() =>
    import('./extracurricular/AttendanceTab').then((m) => ({ default: m.AttendanceTab }))
);
const GradesTab = lazy(() =>
    import('./extracurricular/GradesTab').then((m) => ({ default: m.GradesTab }))
);
const ExternalStudentsManager = lazy(() =>
    import('./extracurricular/ExternalStudentsManager').then((m) => ({ default: m.ExternalStudentsManager }))
);
const ExtracurricularFormModal = lazy(() =>
    import('./extracurricular/modals/ExtracurricularFormModal').then((m) => ({ default: m.ExtracurricularFormModal }))
);
const DeleteExtracurricularDialog = lazy(() =>
    import('./extracurricular/modals/DeleteExtracurricularDialog').then((m) => ({ default: m.DeleteExtracurricularDialog }))
);
const AddExternalStudentModal = lazy(() =>
    import('./extracurricular/modals/ExternalStudentModals').then((m) => ({ default: m.AddExternalStudentModal }))
);
const EditExternalStudentModal = lazy(() =>
    import('./extracurricular/modals/ExternalStudentModals').then((m) => ({ default: m.EditExternalStudentModal }))
);
const DeleteExternalStudentDialog = lazy(() =>
    import('./extracurricular/modals/ExternalStudentModals').then((m) => ({ default: m.DeleteExternalStudentDialog }))
);
const ConfirmMarkAllDialog = lazy(() =>
    import('./extracurricular/modals/ConfirmMarkAllDialog').then((m) => ({ default: m.ConfirmMarkAllDialog }))
);
const ExtracurricularAttendanceExportModal = lazy(() =>
    import('./extracurricular/modals/ExtracurricularAttendanceExportModal').then((m) => ({
        default: m.ExtracurricularAttendanceExportModal,
    }))
);

const ExtracurricularViewFallback: React.FC = () => (
    <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4 animate-pulse">
        <div className="h-6 w-48 rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="h-36 rounded-xl bg-slate-100 dark:bg-slate-800/70" />
    </div>
);

const ExtracurricularPage: React.FC = () => {
    const { userRole } = useAuth();
    const isLeadership =
        userRole === 'kepala_madrasah' ||
        userRole === 'waka_kesiswaan' ||
        userRole === 'waka_kurikulum';
    const canAdd = !isLeadership;
    const toast = useToast();
    const { isLocked } = useSemester();

    // ==================== STATE ====================
    // Navigation / Router State
    const [selectedExtracurricularId, setSelectedExtracurricularId] = useState<string>('');
    const [isExternalStudentsView, setIsExternalStudentsView] = useState(false);

    // Detail State
    const [selectedClassId, setSelectedClassId] = useState<string>('');
    const [selectedDate, setSelectedDate] = useState(() => formatLocalDate(new Date()));

    // Attendance Local State
    const [autoSaveAttendance, setAutoSaveAttendance] = useState(true);
    const [localAttendance, setLocalAttendance] = useState<Record<string, string>>({});

    // Grades Local State
    const [gradeDrafts, setGradeDrafts] = useState<Record<string, GradeDraft>>({});

    // Extracurricular Modals State
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingExtracurricular, setEditingExtracurricular] = useState<Extracurricular | null>(null);
    const [confirmDeleteExtracurricular, setConfirmDeleteExtracurricular] = useState<Extracurricular | null>(null);

    // External Students Modals State
    const [isAddStudentModalOpen, setIsAddStudentModalOpen] = useState(false);
    const [newStudentRows, setNewStudentRows] = useState<NewStudentRow[]>([
        { name: '', gender: 'Laki-laki', class_name: '' },
    ]);
    const [bulkClassName, setBulkClassName] = useState('');
    const [editingExtraStudent, setEditingExtraStudent] = useState<ExtracurricularStudent | null>(null);
    const [confirmDeleteExtraStudent, setConfirmDeleteExtraStudent] = useState<ExtracurricularStudent | null>(null);

    // Bulk Attendance Status Confirmation
    const [confirmMarkAllStatus, setConfirmMarkAllStatus] = useState<string | null>(null);

    // Export Attendance Modal State (1 Bulan, Bulan - Bulan, Semester)
    const [attendanceExportModalOpen, setAttendanceExportModalOpen] = useState(false);
    const [attendanceExportFormat, setAttendanceExportFormat] = useState<'pdf' | 'excel'>('pdf');

    // Extracurricular Form Data
    const [formData, setFormData] = useState<ExtracurricularFormData>({
        name: '',
        category: '',
        description: '',
        schedule_day: '',
        schedule_time: '',
        coach_name: '',
        max_participants: 30,
        is_active: true,
    });

    // ==================== HOOKS ====================
    const {
        loadingExtracurriculars,
        loadingAllExtraStudents,
        extracurriculars,
        selectedExtracurricularData,
        classes,
        participants,
        allExtracurricularStudents,
        enrollments,
        enrollmentCountsByEkskul,
        activeSemester,
        enrolledParticipantIds,
        attendanceMap,
        gradesMap,
        uniqueExtraStudentClasses,
        queryClient,
    } = useExtracurricularData({
        selectedExtracurricular: selectedExtracurricularId,
        selectedClassId,
        selectedDate,
    });

    const isSemesterLocked = activeSemester ? isLocked(activeSemester.id) : false;

    const mutations = useExtracurricularMutations({
        selectedExtracurricular: selectedExtracurricularId,
        selectedDate,
        editingExtracurricular,
        isSemesterLocked,
        onModalClose: () => {
            setIsModalOpen(false);
            setEditingExtracurricular(null);
        },
        onAddStudentModalClose: () => {
            setIsAddStudentModalOpen(false);
            setNewStudentRows([{ name: '', gender: 'Laki-laki', class_name: '' }]);
            setBulkClassName('');
        },
    });

    const confirmDiscardUnsavedChanges = useCallback(() => {
        const dirtyAttendanceCount = Object.keys(localAttendance).length;
        const hasDirtyGrades = Object.entries(gradeDrafts).some(([key, draft]) =>
            isGradeDraftDirty(draft, gradesMap[key])
        );
        if (dirtyAttendanceCount === 0 && !hasDirtyGrades) return true;

        const parts: string[] = [];
        if (dirtyAttendanceCount > 0) {
            parts.push(`${dirtyAttendanceCount} perubahan presensi`);
        }
        if (hasDirtyGrades) {
            parts.push('perubahan nilai');
        }
        return window.confirm(
            `Terdapat ${parts.join(' dan ')} yang belum disimpan. Buang perubahan dan lanjutkan?`
        );
    }, [localAttendance, gradeDrafts, gradesMap]);

    const handleSelectExtracurricular = useCallback(
        (id: string) => {
            if (id === selectedExtracurricularId) return;
            if (!confirmDiscardUnsavedChanges()) return;
            setSelectedExtracurricularId(id);
            setLocalAttendance({});
            setGradeDrafts({});
        },
        [selectedExtracurricularId, confirmDiscardUnsavedChanges]
    );

    const handleBackFromDetail = useCallback(() => {
        if (!confirmDiscardUnsavedChanges()) return;
        setSelectedExtracurricularId('');
        setLocalAttendance({});
        setGradeDrafts({});
    }, [confirmDiscardUnsavedChanges]);

    // ==================== DERIVED COUNTS FOR DETAIL HEADER ====================
    const attendanceFilledCount = useMemo(() => {
        const merged = { ...attendanceMap, ...localAttendance };
        return enrollments.reduce((count, e) => {
            const key = `${e.participantType}:${e.participantId}`;
            return merged[key] ? count + 1 : count;
        }, 0);
    }, [enrollments, attendanceMap, localAttendance]);

    const gradedCount = useMemo(() => {
        return enrollments.reduce((count, e) => {
            const key = `${e.participantType}:${e.participantId}`;
            const saved = gradesMap[key];
            const draft = gradeDrafts[key];
            const hasVal = Boolean(
                (draft?.grade ?? saved?.grade) ||
                    (draft?.score ?? (saved?.score == null ? '' : String(saved.score))).trim() !==
                        '' ||
                    (draft?.description ?? saved?.description ?? '').trim() !== ''
            );
            return hasVal ? count + 1 : count;
        }, 0);
    }, [enrollments, gradesMap, gradeDrafts]);

    const semesterLabel = useMemo(() => {
        if (!activeSemester) return undefined;
        return `${activeSemester.name} • Semester ${activeSemester.semester_number}`;
    }, [activeSemester]);

    const openExtracurricularModal = useCallback((extracurricular?: Extracurricular) => {
        if (extracurricular) {
            setEditingExtracurricular(extracurricular);
            setFormData({
                name: extracurricular.name,
                category: extracurricular.category || '',
                description: extracurricular.description || '',
                schedule_day: extracurricular.schedule_day || '',
                schedule_time: extracurricular.schedule_time || '',
                coach_name: extracurricular.coach_name || '',
                max_participants: extracurricular.max_participants ?? 30,
                is_active: extracurricular.is_active ?? true,
            });
        } else {
            setEditingExtracurricular(null);
            setFormData({
                name: '',
                category: '',
                description: '',
                schedule_day: '',
                schedule_time: '',
                coach_name: '',
                max_participants: 30,
                is_active: true,
            });
        }
        setIsModalOpen(true);
    }, []);

    // ==================== ATTENDANCE HANDLERS ====================
    const handleToggleAutoSave = useCallback(
        (enabled: boolean) => {
            if (isSemesterLocked) return;
            if (enabled && !autoSaveAttendance && Object.keys(localAttendance).length > 0) {
                const count = Object.keys(localAttendance).length;
                const shouldFlush = window.confirm(
                    `Terdapat ${count} perubahan presensi yang belum disimpan.\n\nKlik OK untuk menyimpan semua perubahan lalu beralih ke mode Otomatis, atau Batal untuk tetap di mode Manual.`
                );
                if (!shouldFlush) return;

                const items = Object.entries(localAttendance).map(([key, status]) => {
                    const [type, id] = key.split(':');
                    return {
                        studentId: id,
                        studentType: (type === 'student'
                            ? 'student'
                            : 'extracurricular_student') as 'student' | 'extracurricular_student',
                        status,
                    };
                });
                mutations.bulkAttendanceMutation.mutate(items, {
                    onSuccess: () => {
                        setLocalAttendance({});
                        setAutoSaveAttendance(true);
                    },
                });
                return;
            }
            setAutoSaveAttendance(enabled);
        },
        [isSemesterLocked, autoSaveAttendance, localAttendance, mutations.bulkAttendanceMutation]
    );

    const handleAttendanceClick = (
        studentId: string,
        studentType: 'student' | 'extracurricular_student',
        status: string
    ) => {
        if (isSemesterLocked) return;
        const key =
            studentType === 'student'
                ? `student:${studentId}`
                : `extracurricular_student:${studentId}`;
        if (autoSaveAttendance) {
            mutations.attendanceMutation.mutate(
                { studentId, studentType, status },
                {
                    onSuccess: () => {
                        setLocalAttendance((prev) => {
                            if (!(key in prev)) return prev;
                            const next = { ...prev };
                            delete next[key];
                            return next;
                        });
                    },
                }
            );
        } else {
            setLocalAttendance((prev) => ({ ...prev, [key]: status }));
        }
    };

    const handleSaveAttendance = useCallback(() => {
        if (isSemesterLocked) return;
        const items = Object.entries(localAttendance).map(([key, status]) => {
            const [type, id] = key.split(':');
            return {
                studentId: id,
                studentType: (type === 'student' ? 'student' : 'extracurricular_student') as 'student' | 'extracurricular_student',
                status,
            };
        });
        if (items.length === 0) return;
        mutations.bulkAttendanceMutation.mutate(items, {
            onSuccess: () => setLocalAttendance({}),
        });
    }, [isSemesterLocked, localAttendance, mutations.bulkAttendanceMutation]);

    const executeMarkAll = useCallback(() => {
        if (!confirmMarkAllStatus || isSemesterLocked) {
            setConfirmMarkAllStatus(null);
            return;
        }
        if (autoSaveAttendance) {
            const items = enrollments.map((e) => ({
                studentId: e.participantId,
                studentType: e.participantType,
                status: confirmMarkAllStatus,
            }));
            mutations.bulkAttendanceMutation.mutate(items, {
                onSuccess: () => setLocalAttendance({}),
            });
        } else {
            const newLocal = { ...localAttendance };
            enrollments.forEach((e) => {
                const key =
                    e.participantType === 'student'
                        ? `student:${e.participantId}`
                        : `extracurricular_student:${e.participantId}`;
                newLocal[key] = confirmMarkAllStatus;
            });
            setLocalAttendance(newLocal);
            toast.success(`Semua ditandai ${confirmMarkAllStatus} (Belum disimpan)`);
        }
        setConfirmMarkAllStatus(null);
    }, [
        confirmMarkAllStatus,
        isSemesterLocked,
        autoSaveAttendance,
        enrollments,
        localAttendance,
        mutations.bulkAttendanceMutation,
        toast,
    ]);

    // ==================== GRADES HANDLERS ====================
    const updateGradeDraft = useCallback(
        (key: string, patch: Partial<GradeDraft>) => {
            setGradeDrafts((prev) => {
                const current = prev[key] || gradeDraftFromSaved(gradesMap[key]);
                return { ...prev, [key]: { ...current, ...patch } };
            });
        },
        [gradesMap]
    );

    const saveGradeEntry = useCallback(
        (enrollment: EnrollmentView, patch?: Partial<GradeDraft>) => {
            if (isSemesterLocked) return;
            const key = `${enrollment.participantType}:${enrollment.participantId}`;
            const savedGrade = gradesMap[key];
            const current = gradeDrafts[key] || gradeDraftFromSaved(savedGrade);
            const next = { ...current, ...patch };
            const scoreText = next.score.trim();
            const description = next.description.trim();
            let normalizedScore: number | null = null;

            if (scoreText !== '') {
                const parsed = Number(scoreText);
                if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
                    toast.warning('Nilai harus berupa angka antara 0 hingga 100');
                    return;
                }
                normalizedScore = parsed;
            }

            const resolvedGrade =
                patch?.grade !== undefined
                    ? patch.grade
                    : normalizedScore !== null
                        ? (next.grade ?? getGradeFromScore(normalizedScore))
                        : scoreText === ''
                            ? (patch?.grade !== undefined ? patch.grade : next.grade)
                            : next.grade;

            setGradeDrafts((prev) => ({
                ...prev,
                [key]: { grade: resolvedGrade, score: scoreText, description },
            }));

            mutations.gradeMutation.mutate({
                studentId: enrollment.participantId,
                studentType: enrollment.participantType,
                grade: resolvedGrade,
                score: normalizedScore,
                description: description || null,
            });
        },
        [isSemesterLocked, gradeDrafts, gradesMap, mutations.gradeMutation, toast]
    );

    const handleAutoFillDescriptions = useCallback(() => {
        if (isSemesterLocked) return;
        const batchItems: Array<{
            studentId: string;
            studentType: 'student' | 'extracurricular_student';
            grade: string | null;
            score: number | null;
            description: string | null;
        }> = [];

        const nextDrafts = { ...gradeDrafts };

        enrollments.forEach((enrollment) => {
            const key = `${enrollment.participantType}:${enrollment.participantId}`;
            const saved = gradesMap[key];
            const current = nextDrafts[key] || gradeDraftFromSaved(saved);
            const scoreText = current.score.trim();
            const rawParsed = scoreText !== '' ? Number(scoreText) : null;
            const parsedScore =
                rawParsed !== null && Number.isFinite(rawParsed) && rawParsed >= 0 && rawParsed <= 100
                    ? rawParsed
                    : null;
            const resolvedGrade =
                current.grade ?? (parsedScore !== null ? getGradeFromScore(parsedScore) : null);

            if (resolvedGrade && !current.description.trim()) {
                const autoDesc = DEFAULT_GRADE_DESCRIPTIONS[resolvedGrade] || '';
                if (autoDesc) {
                    nextDrafts[key] = {
                        grade: resolvedGrade,
                        score: scoreText,
                        description: autoDesc,
                    };
                    batchItems.push({
                        studentId: enrollment.participantId,
                        studentType: enrollment.participantType,
                        grade: resolvedGrade,
                        score: parsedScore,
                        description: autoDesc,
                    });
                }
            }
        });

        if (batchItems.length === 0) {
            toast.info('Semua siswa yang memiliki predikat sudah memiliki deskripsi.');
            return;
        }

        setGradeDrafts(nextDrafts);
        mutations.bulkGradeMutation.mutate(batchItems);
    }, [isSemesterLocked, enrollments, gradeDrafts, gradesMap, mutations.bulkGradeMutation, toast]);

    // ==================== EXPORT HANDLERS ====================
    const handleOpenAttendanceExportModal = useCallback((format: 'pdf' | 'excel') => {
        setAttendanceExportFormat(format);
        setAttendanceExportModalOpen(true);
    }, []);

    const handleExecuteAttendanceExport = useCallback(
        async (config: AttendanceExportPeriodConfig, format: 'pdf' | 'excel') => {
            if (!selectedExtracurricularData) return;
            try {
                const exportService = await import('./extracurricular/services/extracurricularExportService');
                if (format === 'pdf') {
                    await exportService.exportAttendancePDF({
                        selectedExtracurricular: selectedExtracurricularData,
                        enrollments,
                        queryClient,
                        ...config,
                    });
                    toast.success('Download PDF Presensi berhasil');
                } else {
                    await exportService.exportAttendanceExcel({
                        selectedExtracurricular: selectedExtracurricularData,
                        enrollments,
                        queryClient,
                        ...config,
                    });
                    toast.success('Download Excel Presensi berhasil');
                }
            } catch (err: unknown) {
                toast.error(
                    `Gagal export ${format.toUpperCase()}: ${
                        err instanceof Error ? err.message : String(err)
                    }`
                );
            }
        },
        [enrollments, queryClient, selectedExtracurricularData, toast]
    );

    const handleExportAttendancePDF = useCallback(() => {
        handleOpenAttendanceExportModal('pdf');
    }, [handleOpenAttendanceExportModal]);

    const handleExportAttendanceExcel = useCallback(() => {
        handleOpenAttendanceExportModal('excel');
    }, [handleOpenAttendanceExportModal]);

    const handleExportGradesPDF = useCallback(async () => {
        if (!selectedExtracurricularData) return;
        try {
            const { exportGradesPDF } = await import('./extracurricular/services/extracurricularExportService');
            await exportGradesPDF({
                selectedExtracurricular: selectedExtracurricularData,
                activeSemester,
                enrollments,
                gradesMap,
                gradeDrafts,
            });
            toast.success('Download PDF Nilai berhasil');
        } catch (err: unknown) {
            toast.error(`Gagal export PDF: ${err instanceof Error ? err.message : String(err)}`);
        }
    }, [activeSemester, enrollments, gradeDrafts, gradesMap, selectedExtracurricularData, toast]);

    const handleExportGradesExcel = useCallback(async () => {
        if (!selectedExtracurricularData) return;
        try {
            const { exportGradesExcel } = await import('./extracurricular/services/extracurricularExportService');
            await exportGradesExcel({
                selectedExtracurricular: selectedExtracurricularData,
                activeSemester,
                enrollments,
                gradesMap,
                gradeDrafts,
            });
            toast.success('Download Excel Nilai berhasil');
        } catch (err: unknown) {
            toast.error(`Gagal export Excel: ${err instanceof Error ? err.message : String(err)}`);
        }
    }, [activeSemester, enrollments, gradeDrafts, gradesMap, selectedExtracurricularData, toast]);

    return (
        <div className="flex flex-col pb-[calc(6rem+env(safe-area-inset-bottom,0px))] lg:pb-8 sm:px-2 md:px-4">
            {/* Top Navigation Bar / Context Switcher */}
            {!selectedExtracurricularId && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-4 sm:mb-6 border-b border-slate-200 dark:border-slate-800 pb-3.5 sm:pb-4">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-500/20 shrink-0">
                            <Trophy className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-slate-800 dark:text-white leading-tight">
                                    Ekstrakurikuler
                                </h1>
                                {semesterLabel && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xxs sm:text-xs font-semibold bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300">
                                        <Sparkles className="w-3 h-3" />
                                        {semesterLabel}
                                    </span>
                                )}
                            </div>
                            <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm mt-0.5 line-clamp-2 sm:line-clamp-none">
                                Kelola kegiatan ekstrakurikuler, anggota, presensi pertemuan, dan rekap nilai siswa
                            </p>
                        </div>
                    </div>

                    {canAdd && (
                        <div className={`grid ${isExternalStudentsView ? 'grid-cols-1' : 'grid-cols-2'} sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto`}>
                            <button
                                type="button"
                                aria-pressed={isExternalStudentsView}
                                onClick={() =>
                                    setIsExternalStudentsView(!isExternalStudentsView)
                                }
                                className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 min-h-[44px] py-2 text-xs sm:text-sm font-semibold rounded-xl border transition-all active:scale-[0.98] ${
                                    isExternalStudentsView
                                        ? 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700/60'
                                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                                }`}
                            >
                                <UserCog className="w-4 h-4 text-amber-500 shrink-0" />
                                <span className="truncate">
                                    <span className="sm:hidden">Siswa Eksternal</span>
                                    <span className="hidden sm:inline">Menu Siswa Eksternal</span>
                                </span>
                                {allExtracurricularStudents.length > 0 && (
                                    <span className="px-1.5 sm:px-2 py-0.5 rounded-full text-xxs sm:text-xs font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0">
                                        {allExtracurricularStudents.length}
                                    </span>
                                )}
                            </button>

                            {!isExternalStudentsView && (
                                <button
                                    type="button"
                                    disabled={isSemesterLocked}
                                    title={isSemesterLocked ? 'Semester dikunci' : undefined}
                                    onClick={() => openExtracurricularModal()}
                                    className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 min-h-[44px] py-2 text-xs sm:text-sm font-bold rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white shadow-md shadow-amber-500/20 hover:shadow-lg active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    <Plus className="w-4 h-4 shrink-0" />
                                    <span className="truncate">Tambah Ekskul</span>
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* View Router */}
            {isExternalStudentsView && !selectedExtracurricularId ? (
                <Suspense fallback={<ExtracurricularViewFallback />}>
                    <ExternalStudentsManager
                        students={allExtracurricularStudents}
                        loading={loadingAllExtraStudents}
                        uniqueClasses={uniqueExtraStudentClasses}
                        onAddStudent={() => setIsAddStudentModalOpen(true)}
                        onEditStudent={(s) => setEditingExtraStudent(s)}
                        onDeleteStudent={(s) => setConfirmDeleteExtraStudent(s)}
                        onBack={() => setIsExternalStudentsView(false)}
                        canEdit={canAdd}
                        isSemesterLocked={isSemesterLocked}
                    />
                </Suspense>
            ) : selectedExtracurricularId && selectedExtracurricularData ? (
                <Suspense fallback={<ExtracurricularViewFallback />}>
                    <ExtracurricularDetailView
                        extracurricular={selectedExtracurricularData}
                        onBack={handleBackFromDetail}
                        onEdit={(e) => openExtracurricularModal(e)}
                        canEdit={canAdd}
                        isSemesterLocked={isSemesterLocked}
                        enrolledCount={enrollments.length}
                        attendanceFilledCount={attendanceFilledCount}
                        gradedCount={gradedCount}
                        semesterLabel={semesterLabel}
                    >
                        {(activeTab) => (
                            <Suspense fallback={<ExtracurricularViewFallback />}>
                                {activeTab === 'members' && (
                                    <MembersTab
                                        extracurricularId={selectedExtracurricularId}
                                        enrollments={enrollments}
                                        participants={participants}
                                        enrolledParticipantIds={enrolledParticipantIds}
                                        classes={classes}
                                        selectedClassId={selectedClassId}
                                        onClassIdChange={setSelectedClassId}
                                        onEnrollmentChange={(id, type, action) =>
                                            mutations.enrollmentMutation.mutate({
                                                studentId: id,
                                                studentType: type,
                                                action,
                                            })
                                        }
                                        onBulkEnroll={(items) =>
                                            mutations.bulkEnrollmentMutation.mutate(items)
                                        }
                                        isEnrolling={mutations.bulkEnrollmentMutation.isPending}
                                        maxParticipants={selectedExtracurricularData.max_participants}
                                        canEdit={canAdd}
                                        isSemesterLocked={isSemesterLocked}
                                        onAddExternalStudent={() => setIsAddStudentModalOpen(true)}
                                        onEditExternalStudent={(id) => {
                                            const found = allExtracurricularStudents.find((s) => s.id === id);
                                            if (found) setEditingExtraStudent(found);
                                        }}
                                    />
                                )}
                                {activeTab === 'attendance' && (
                                    <AttendanceTab
                                        extracurricularId={selectedExtracurricularId}
                                        scheduleDay={selectedExtracurricularData.schedule_day}
                                        enrollments={enrollments}
                                        selectedDate={selectedDate}
                                        onDateChange={setSelectedDate}
                                        attendanceMap={attendanceMap}
                                        localAttendance={localAttendance}
                                        autoSaveAttendance={autoSaveAttendance}
                                        onToggleAutoSave={handleToggleAutoSave}
                                        onAttendanceClick={handleAttendanceClick}
                                        onMarkAll={setConfirmMarkAllStatus}
                                        onSaveManual={handleSaveAttendance}
                                        onDiscardManual={() => setLocalAttendance({})}
                                        isSaving={mutations.bulkAttendanceMutation.isPending}
                                        canEdit={canAdd}
                                        isSemesterLocked={isSemesterLocked}
                                        onExportPDF={handleExportAttendancePDF}
                                        onExportExcel={handleExportAttendanceExcel}
                                        onOpenExportModal={handleOpenAttendanceExportModal}
                                    />
                                )}
                                {activeTab === 'grades' && (
                                    <GradesTab
                                        extracurricularId={selectedExtracurricularId}
                                        enrollments={enrollments}
                                        gradesMap={gradesMap}
                                        gradeDrafts={gradeDrafts}
                                        onUpdateDraft={updateGradeDraft}
                                        onSaveGrade={saveGradeEntry}
                                        onAutoFillDescriptions={handleAutoFillDescriptions}
                                        isSavingBulk={mutations.bulkGradeMutation.isPending}
                                        canEdit={canAdd}
                                        isSemesterLocked={isSemesterLocked}
                                        onExportPDF={handleExportGradesPDF}
                                        onExportExcel={handleExportGradesExcel}
                                    />
                                )}
                            </Suspense>
                        )}
                    </ExtracurricularDetailView>
                </Suspense>
            ) : (
                <ExtracurricularMasterView
                    extracurriculars={extracurriculars}
                    enrollmentCountsByEkskul={enrollmentCountsByEkskul}
                    loading={loadingExtracurriculars}
                    onSelectExtracurricular={handleSelectExtracurricular}
                    onOpenModal={openExtracurricularModal}
                    onDeleteExtracurricular={setConfirmDeleteExtracurricular}
                    canAdd={canAdd}
                    isSemesterLocked={isSemesterLocked}
                />
            )}

            {/* Modal Add / Edit Extracurricular */}
            {isModalOpen && (
                <Suspense fallback={null}>
                    <ExtracurricularFormModal
                        isOpen={isModalOpen}
                        editingExtracurricular={editingExtracurricular}
                        formData={formData}
                        onChangeFormData={setFormData}
                        onClose={() => {
                            if (mutations.extracurricularMutation.isPending) return;
                            setIsModalOpen(false);
                            setEditingExtracurricular(null);
                        }}
                        isSubmitting={mutations.extracurricularMutation.isPending}
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (isSemesterLocked) return;
                            if (!formData.schedule_day) {
                                toast.warning('Pilih minimal satu hari untuk jadwal ekstrakurikuler!');
                                return;
                            }
                            mutations.extracurricularMutation.mutate(formData);
                        }}
                    />
                </Suspense>
            )}

            {/* Modal Delete Extracurricular */}
            {confirmDeleteExtracurricular && (
                <Suspense fallback={null}>
                    <DeleteExtracurricularDialog
                        extracurricular={confirmDeleteExtracurricular}
                        onClose={() => {
                            if (mutations.deleteExtracurricularMutation.isPending) return;
                            setConfirmDeleteExtracurricular(null);
                        }}
                        isDeleting={mutations.deleteExtracurricularMutation.isPending}
                        onConfirm={(id) => {
                            if (isSemesterLocked) return;
                            mutations.deleteExtracurricularMutation.mutate(id, {
                                onSuccess: () => setConfirmDeleteExtracurricular(null),
                            });
                        }}
                    />
                </Suspense>
            )}

            {/* Modal Add External Students */}
            {isAddStudentModalOpen && (
                <Suspense fallback={null}>
                    <AddExternalStudentModal
                        isOpen={isAddStudentModalOpen}
                        extracurricularName={selectedExtracurricularData?.name}
                        newStudentRows={newStudentRows}
                        setNewStudentRows={setNewStudentRows}
                        bulkClassName={bulkClassName}
                        setBulkClassName={setBulkClassName}
                        onClose={() => {
                            if (mutations.createStudentsMutation.isPending) return;
                            setIsAddStudentModalOpen(false);
                            setNewStudentRows([{ name: '', gender: 'Laki-laki', class_name: '' }]);
                            setBulkClassName('');
                        }}
                        isSubmitting={mutations.createStudentsMutation.isPending}
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (isSemesterLocked) return;
                            mutations.createStudentsMutation.mutate({
                                rows: newStudentRows,
                                bulkClassName,
                            });
                        }}
                    />
                </Suspense>
            )}

            {/* Modal Edit External Student */}
            {editingExtraStudent && (
                <Suspense fallback={null}>
                    <EditExternalStudentModal
                        student={editingExtraStudent}
                        onChangeStudent={setEditingExtraStudent}
                        onClose={() => {
                            if (mutations.updateExtraStudentMutation.isPending) return;
                            setEditingExtraStudent(null);
                        }}
                        isSubmitting={mutations.updateExtraStudentMutation.isPending}
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (isSemesterLocked || !editingExtraStudent) return;
                            const normalizedGender: 'Laki-laki' | 'Perempuan' =
                                editingExtraStudent.gender === 'Perempuan' ? 'Perempuan' : 'Laki-laki';
                            mutations.updateExtraStudentMutation.mutate(
                                {
                                    id: editingExtraStudent.id,
                                    name: editingExtraStudent.name,
                                    gender: normalizedGender,
                                    class_name: editingExtraStudent.class_name || '',
                                },
                                {
                                    onSuccess: () => setEditingExtraStudent(null),
                                }
                            );
                        }}
                    />
                </Suspense>
            )}

            {/* Modal Delete External Student */}
            {confirmDeleteExtraStudent && (
                <Suspense fallback={null}>
                    <DeleteExternalStudentDialog
                        student={confirmDeleteExtraStudent}
                        onClose={() => {
                            if (mutations.deleteExtraStudentMutation.isPending) return;
                            setConfirmDeleteExtraStudent(null);
                        }}
                        isDeleting={mutations.deleteExtraStudentMutation.isPending}
                        onConfirm={(id) => {
                            if (isSemesterLocked) return;
                            mutations.deleteExtraStudentMutation.mutate(id, {
                                onSuccess: () => setConfirmDeleteExtraStudent(null),
                            });
                        }}
                    />
                </Suspense>
            )}

            {/* Modal Confirm Mark All Attendance */}
            {confirmMarkAllStatus && (
                <Suspense fallback={null}>
                    <ConfirmMarkAllDialog
                        status={confirmMarkAllStatus}
                        count={enrollments.length}
                        isPending={mutations.bulkAttendanceMutation.isPending}
                        onClose={() => {
                            if (!mutations.bulkAttendanceMutation.isPending) {
                                setConfirmMarkAllStatus(null);
                            }
                        }}
                        onConfirm={executeMarkAll}
                    />
                </Suspense>
            )}

            {/* Modal Export Attendance (1 Bulan, Bulan - Bulan, Semester) */}
            {attendanceExportModalOpen && selectedExtracurricularData && (
                <Suspense fallback={null}>
                    <ExtracurricularAttendanceExportModal
                        isOpen={attendanceExportModalOpen}
                        onClose={() => setAttendanceExportModalOpen(false)}
                        extracurricular={selectedExtracurricularData}
                        enrollments={enrollments}
                        activeSemester={activeSemester}
                        selectedDate={selectedDate}
                        initialFormat={attendanceExportFormat}
                        onExport={handleExecuteAttendanceExport}
                    />
                </Suspense>
            )}
        </div>
    );
};

export default ExtracurricularPage;
