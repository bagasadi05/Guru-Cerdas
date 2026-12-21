import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../../../hooks/useToast';
import { useAuth } from '../../../../hooks/useAuth';
import { useSemester } from '../../../../contexts/SemesterContext';
import { queryKeys } from '../../../../lib/queryKeys';
import {
    analyzePromotionPlanCoverage,
    computeGrade4LiveCounters,
    deriveGraduationYear,
    generateBalancedGrade4Draft,
    RETAINED_TARGET,
    resolveDefaultPromotionPeriod,
    validatePromotionPeriodSelection,
    type PromotionAcademicYearOption,
    type PromotionPlanCoverageResult,
} from '../../../../utils/gradePromotionEngine';
import {
    fetchGradePromotionWorkspace,
    saveDeliberationDraft,
    buildPlannedStudentMoves,
    executeGradePromotion,
    rollbackGradePromotion,
    checkPromotionRollbackImpact,
    exportClassPromotionToExcel,
    DEFAULT_PROMOTION_DRAFT,
    type GradePromotionWorkspaceData,
    type PromotionBatchRecord,
    type PromotionDraftState,
    type PromotionRollbackImpact,
} from '../../../../services/gradePromotionService';

export type StepNumber = 1 | 2 | 3 | 4;

export interface ClassTransitionSummaryRow {
    fromClassId: string;
    fromClassName: string;
    targetLabel: string;
    movingCount: number;
    retainedCount: number;
    isUnmapped?: boolean;
}

export interface GradePromotionStepMeta {
    id: StepNumber;
    label: string;
    countText: string;
}

interface UseGradePromotionWizardParams {
    isOpen: boolean;
    academicYears?: PromotionAcademicYearOption[];
}

const PROMOTION_INVALIDATION_KEYS: readonly (readonly unknown[])[] = [
    queryKeys.students.all,
    ['studentsForAttendance'],
    ['studentsForMassInput'],
    ['studentsPageData'],
    ['studentProfile'],
    ['studentStats'],
    ['studentDetails'],
    queryKeys.classes.all,
    ['classStudentCounts'],
    ['analytics_allowed_classes'],
    ['class_comparison'],
    ['teacher_class_assignments'],
    ['teacher-assignments-ph'],
    ['grade-promotion'],
    queryKeys.dashboard.all,
    ['dashboard_data'],
    ['analyticsData'],
];

const EMPTY_PLAN_COVERAGE: PromotionPlanCoverageResult = {
    unmappedRegularClasses: [],
    unmappedRegularStudentCount: 0,
    unrecognizedClasses: [],
    unrecognizedStudentCount: 0,
    unassignedGrade3Count: 0,
    emptyTargetClasses: [],
    invalidGradeTargets: [],
    hasBlockingIssues: false,
};

/**
 * Headless state and mutation orchestration hook for the 4-step Grade Promotion wizard.
 */
export function useGradePromotionWizard({
    isOpen,
    academicYears,
}: UseGradePromotionWizardParams) {
    const { isAdmin } = useAuth();
    const { activeSemester, activeAcademicYear, semesters } = useSemester();
    const queryClient = useQueryClient();
    const toast = useToast();

    const [step, setStep] = useState<StepNumber>(1);
    const [loading, setLoading] = useState<boolean>(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [savingDraft, setSavingDraft] = useState<boolean>(false);
    const [executing, setExecuting] = useState<boolean>(false);
    const [rollingBack, setRollingBack] = useState<boolean>(false);
    const [confirmExecute, setConfirmExecute] = useState<boolean>(false);

    // Race-condition sequence counter & synchronous double-submit mutexes
    const loadSeqRef = useRef<number>(0);
    const isSavingDraftRef = useRef<boolean>(false);
    const isExecutingRef = useRef<boolean>(false);
    const isRollingBackRef = useRef<boolean>(false);

    // Rollback confirmation + impact inspection state (Decision D4)
    const [rollbackConfirmOpen, setRollbackConfirmOpen] = useState<boolean>(false);
    const [checkingRollbackImpact, setCheckingRollbackImpact] = useState<boolean>(false);
    const [rollbackImpact, setRollbackImpact] = useState<PromotionRollbackImpact | null>(null);

    // Explicit source -> target academic period selection
    const [fromAcademicYearId, setFromAcademicYearId] = useState<string>('');
    const [fromSemesterId, setFromSemesterId] = useState<string>('');
    const [toAcademicYearId, setToAcademicYearId] = useState<string>('');
    const [toSemesterId, setToSemesterId] = useState<string>('');

    const [workspace, setWorkspace] = useState<GradePromotionWorkspaceData | null>(null);
    const [draft, setDraft] = useState<PromotionDraftState>(DEFAULT_PROMOTION_DRAFT);
    const [expandedClassId, setExpandedClassId] = useState<string | null>(null);

    // Filter states for Step 1 (Grade 6 graduation)
    const [grade6Search, setGrade6Search] = useState<string>('');
    const [grade6ClassFilter, setGrade6ClassFilter] = useState<string>('ALL');

    // Filter states for Step 3 (Grade 4 rolling deliberation)
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [sourceClassFilter, setSourceClassFilter] = useState<string>('ALL');
    const [placementFilter, setPlacementFilter] = useState<'ALL' | 'UNASSIGNED' | 'ASSIGNED'>('ALL');

    const availableAcademicYears = useMemo<PromotionAcademicYearOption[]>(() => {
        if (academicYears && academicYears.length > 0) {
            return [...academicYears].sort((a, b) => a.start_date.localeCompare(b.start_date));
        }

        const grouped = new Map<string, PromotionAcademicYearOption>();
        for (const sem of semesters) {
            const yr = sem.academic_years;
            if (!yr) continue;
            const existing = grouped.get(yr.id);
            const semOpt = {
                id: sem.id,
                academic_year_id: sem.academic_year_id,
                name: sem.name,
                semester_number: sem.semester_number,
                start_date: sem.start_date,
                end_date: sem.end_date,
                is_active: sem.is_active,
                is_locked: sem.is_locked,
            };
            if (existing) {
                existing.semesters.push(semOpt);
            } else {
                grouped.set(yr.id, {
                    id: yr.id,
                    name: yr.name,
                    start_date: yr.start_date,
                    end_date: yr.end_date,
                    is_active: yr.is_active,
                    semesters: [semOpt],
                });
            }
        }

        return Array.from(grouped.values())
            .map(y => ({
                ...y,
                semesters: [...y.semesters].sort((a, b) => a.semester_number - b.semester_number),
            }))
            .sort((a, b) => a.start_date.localeCompare(b.start_date));
    }, [academicYears, semesters]);

    // Initialize explicit source -> target selection whenever modal opens
    useEffect(() => {
        if (!isOpen) return;
        const defaults = resolveDefaultPromotionPeriod(
            availableAcademicYears,
            activeAcademicYear?.id,
            activeSemester?.id
        );
        setFromAcademicYearId(defaults.fromAcademicYearId);
        setFromSemesterId(defaults.fromSemesterId);
        setToAcademicYearId(defaults.toAcademicYearId);
        setToSemesterId(defaults.toSemesterId);
        setConfirmExecute(false);
        setRollbackConfirmOpen(false);
        setRollbackImpact(null);
    }, [isOpen, availableAcademicYears, activeAcademicYear?.id, activeSemester?.id]);

    const fromAcademicYear = useMemo(
        () => availableAcademicYears.find(y => y.id === fromAcademicYearId) || null,
        [availableAcademicYears, fromAcademicYearId]
    );

    const toAcademicYear = useMemo(
        () => availableAcademicYears.find(y => y.id === toAcademicYearId) || null,
        [availableAcademicYears, toAcademicYearId]
    );

    const fromSemesters = useMemo(
        () => [...(fromAcademicYear?.semesters || [])].sort((a, b) => a.semester_number - b.semester_number),
        [fromAcademicYear]
    );

    const toSemesters = useMemo(
        () => [...(toAcademicYear?.semesters || [])].sort((a, b) => a.semester_number - b.semester_number),
        [toAcademicYear]
    );

    const periodValidation = useMemo(
        () =>
            validatePromotionPeriodSelection({
                academicYears: availableAcademicYears,
                fromAcademicYearId,
                fromSemesterId,
                toAcademicYearId,
                toSemesterId,
                copyTeacherAssignments: draft.copyTeacherAssignments,
            }),
        [
            availableAcademicYears,
            fromAcademicYearId,
            fromSemesterId,
            toAcademicYearId,
            toSemesterId,
            draft.copyTeacherAssignments,
        ]
    );

    const hasLockedSemester = Boolean(
        periodValidation.isSourceSemesterLocked || periodValidation.isTargetSemesterLocked
    );

    const graduationYear = useMemo(
        () => deriveGraduationYear(fromAcademicYear || activeAcademicYear),
        [fromAcademicYear, activeAcademicYear]
    );

    const effectiveYearName =
        toAcademicYear?.name ||
        periodValidation.suggestedNextYear?.name ||
        activeAcademicYear?.name ||
        'Tahun Ajaran Baru';

    const handleChangeFromAcademicYear = useCallback(
        (nextYearId: string) => {
            setFromAcademicYearId(nextYearId);
            setConfirmExecute(false);

            const nextFromYear = availableAcademicYears.find(y => y.id === nextYearId) || null;
            const nextFromSems = [...(nextFromYear?.semesters || [])].sort(
                (a, b) => a.semester_number - b.semester_number
            );
            const preferredFromSem =
                nextFromSems.find(s => s.is_active) || nextFromSems[nextFromSems.length - 1] || null;
            setFromSemesterId(preferredFromSem?.id || '');

            if (nextFromYear) {
                const currentTarget = availableAcademicYears.find(y => y.id === toAcademicYearId);
                const isTargetStillNewer =
                    currentTarget &&
                    currentTarget.id !== nextFromYear.id &&
                    currentTarget.start_date > nextFromYear.start_date;

                if (!isTargetStillNewer) {
                    const nextTarget =
                        availableAcademicYears.find(
                            y => y.id !== nextFromYear.id && y.start_date > nextFromYear.start_date
                        ) || null;
                    setToAcademicYearId(nextTarget?.id || '');
                    const nextTargetSems = [...(nextTarget?.semesters || [])].sort(
                        (a, b) => a.semester_number - b.semester_number
                    );
                    const preferredTargetSem =
                        nextTargetSems.find(s => s.semester_number === 1) || nextTargetSems[0] || null;
                    setToSemesterId(preferredTargetSem?.id || '');
                }
            }
        },
        [availableAcademicYears, toAcademicYearId]
    );

    const handleChangeFromSemester = useCallback((nextSemId: string) => {
        setFromSemesterId(nextSemId);
        setConfirmExecute(false);
    }, []);

    const handleChangeToAcademicYear = useCallback(
        (nextYearId: string) => {
            setToAcademicYearId(nextYearId);
            setConfirmExecute(false);
            setRollbackConfirmOpen(false);
            setRollbackImpact(null);

            const nextToYear = availableAcademicYears.find(y => y.id === nextYearId) || null;
            const nextToSems = [...(nextToYear?.semesters || [])].sort(
                (a, b) => a.semester_number - b.semester_number
            );
            const preferredToSem =
                nextToSems.find(s => s.semester_number === 1) || nextToSems[0] || null;
            setToSemesterId(preferredToSem?.id || '');
        },
        [availableAcademicYears]
    );

    const handleChangeToSemester = useCallback((nextSemId: string) => {
        setToSemesterId(nextSemId);
        setConfirmExecute(false);
    }, []);

    const invalidatePromotionQueries = useCallback(async () => {
        await Promise.all(
            PROMOTION_INVALIDATION_KEYS.map(queryKey =>
                queryClient.invalidateQueries({ queryKey })
            )
        );
    }, [queryClient]);

    const loadWorkspace = useCallback(async () => {
        if (!isOpen) return;
        const seq = ++loadSeqRef.current;
        setLoading(true);
        setLoadError(null);
        try {
            const data = await fetchGradePromotionWorkspace(
                fromSemesterId || activeSemester?.id || null,
                toAcademicYearId || null
            );
            if (seq !== loadSeqRef.current) return;
            setWorkspace(data);
            setDraft(data.activeDraft);
        } catch (err) {
            if (seq !== loadSeqRef.current) return;
            const msg = err instanceof Error ? err.message : 'Gagal memuat data kenaikan kelas.';
            setLoadError(msg);
            toast.error(msg);
        } finally {
            if (seq === loadSeqRef.current) {
                setLoading(false);
            }
        }
    }, [isOpen, fromSemesterId, activeSemester?.id, toAcademicYearId, toast]);

    useEffect(() => {
        if (isOpen) {
            loadWorkspace();
        }
    }, [isOpen, loadWorkspace]);

    const grade6Students = useMemo(() => {
        if (!workspace) return [];
        const grade6ClassIds = new Set(workspace.autoMap.grade6GraduationClasses.map(c => c.id));
        return workspace.students.filter(s => grade6ClassIds.has(s.class_id));
    }, [workspace]);

    const filteredGrade6Students = useMemo(() => {
        return grade6Students.filter(student => {
            if (grade6ClassFilter !== 'ALL' && student.class_id !== grade6ClassFilter) {
                return false;
            }
            if (grade6Search.trim()) {
                const q = grade6Search.toLowerCase();
                return (
                    student.name.toLowerCase().includes(q) ||
                    (student.nis || '').toLowerCase().includes(q)
                );
            }
            return true;
        });
    }, [grade6Students, grade6ClassFilter, grade6Search]);

    const regularSourceClasses = useMemo(() => {
        if (!workspace) return [];
        const { classesByGrade } = workspace.autoMap;
        return [
            ...classesByGrade[1],
            ...classesByGrade[2],
            ...classesByGrade[4],
            ...classesByGrade[5],
        ];
    }, [workspace]);

    const groupedRegularClasses = useMemo(() => {
        if (!workspace) return [];
        const groups: { grade: number; label: string; classes: typeof regularSourceClasses }[] = [
            { grade: 1, label: 'Kelas 1 ke Kelas 2', classes: workspace.autoMap.classesByGrade[1] || [] },
            { grade: 2, label: 'Kelas 2 ke Kelas 3', classes: workspace.autoMap.classesByGrade[2] || [] },
            { grade: 4, label: 'Kelas 4 ke Kelas 5', classes: workspace.autoMap.classesByGrade[4] || [] },
            { grade: 5, label: 'Kelas 5 ke Kelas 6', classes: workspace.autoMap.classesByGrade[5] || [] },
        ];
        return groups.filter(g => g.classes.length > 0);
    }, [workspace]);

    const grade4Counters = useMemo(() => {
        if (!workspace) {
            return {
                byClassId: {},
                unassignedCount: 0,
                retainedCount: 0,
                totalGrade3Students: 0,
            };
        }
        return computeGrade4LiveCounters(
            workspace.grade3DeliberationStudents,
            draft.grade3Allocations,
            workspace.autoMap.grade4TargetClasses
        );
    }, [workspace, draft.grade3Allocations]);

    const filteredGrade3Students = useMemo(() => {
        if (!workspace) return [];
        return workspace.grade3DeliberationStudents.filter(student => {
            if (sourceClassFilter !== 'ALL' && student.fromClassId !== sourceClassFilter) {
                return false;
            }
            const assignedTarget = draft.grade3Allocations[student.id];
            if (placementFilter === 'UNASSIGNED' && assignedTarget) {
                return false;
            }
            if (placementFilter === 'ASSIGNED' && !assignedTarget) {
                return false;
            }
            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase();
                return (
                    student.name.toLowerCase().includes(q) ||
                    (student.nis || '').toLowerCase().includes(q)
                );
            }
            return true;
        });
    }, [workspace, sourceClassFilter, placementFilter, searchQuery, draft.grade3Allocations]);

    const plannedMoves = useMemo(() => {
        if (!workspace) return [];
        return buildPlannedStudentMoves(
            workspace.classes,
            workspace.students,
            workspace.autoMap,
            draft
        );
    }, [workspace, draft]);

    const planCoverage = useMemo<PromotionPlanCoverageResult>(() => {
        if (!workspace) return EMPTY_PLAN_COVERAGE;
        return analyzePromotionPlanCoverage(
            workspace.classes,
            workspace.students,
            workspace.autoMap,
            draft
        );
    }, [workspace, draft]);

    const canExecute =
        periodValidation.isValid &&
        !planCoverage.hasBlockingIssues &&
        plannedMoves.length > 0;

    const moveSummary = useMemo(() => {
        let graduated = 0;
        let promoted = 0;
        let rolled = 0;
        let retained = 0;
        for (const m of plannedMoves) {
            if (m.action_type === 'graduated') graduated++;
            else if (m.action_type === 'promoted') promoted++;
            else if (m.action_type === 'rolled') rolled++;
            else if (m.action_type === 'retained') retained++;
        }
        return { graduated, promoted, rolled, retained, total: plannedMoves.length };
    }, [plannedMoves]);

    const classById = useMemo(() => {
        return new Map((workspace?.classes || []).map(c => [c.id, c]));
    }, [workspace?.classes]);

    const classTransitionSummary = useMemo<ClassTransitionSummaryRow[]>(() => {
        if (!workspace) return [];
        const unmappedClassIds = new Set(planCoverage.unmappedRegularClasses.map(c => c.classId));
        const rows: ClassTransitionSummaryRow[] = [];

        for (const cls of workspace.autoMap.grade6GraduationClasses) {
            const clsMoves = plannedMoves.filter(m => m.from_class_id === cls.id);
            rows.push({
                fromClassId: cls.id,
                fromClassName: cls.name,
                targetLabel: `Lulus (Alumni ${graduationYear})`,
                movingCount: clsMoves.filter(m => m.action_type === 'graduated').length,
                retainedCount: clsMoves.filter(m => m.action_type === 'retained').length,
            });
        }

        for (const cls of regularSourceClasses) {
            const clsMoves = plannedMoves.filter(m => m.from_class_id === cls.id);
            const defaultTargetId = workspace.autoMap.classMapping[cls.id]?.toClassId ?? '';
            const targetId = draft.classTargetOverrides[cls.id] ?? defaultTargetId;
            rows.push({
                fromClassId: cls.id,
                fromClassName: cls.name,
                targetLabel: classById.get(targetId)?.name || 'Belum dipilih',
                movingCount: clsMoves.filter(m => m.action_type === 'promoted').length,
                retainedCount: clsMoves.filter(m => m.action_type === 'retained').length,
                isUnmapped: unmappedClassIds.has(cls.id),
            });
        }

        for (const cls of workspace.autoMap.grade3SourceClasses) {
            const clsMoves = plannedMoves.filter(m => m.from_class_id === cls.id);
            rows.push({
                fromClassId: cls.id,
                fromClassName: cls.name,
                targetLabel: 'Pembagian Kelas 4',
                movingCount: clsMoves.filter(m => m.action_type === 'rolled').length,
                retainedCount: clsMoves.filter(m => m.action_type === 'retained').length,
            });
        }

        return rows;
    }, [
        workspace,
        plannedMoves,
        regularSourceClasses,
        draft.classTargetOverrides,
        classById,
        planCoverage.unmappedRegularClasses,
        graduationYear,
    ]);

    const handleToggleGraduateStudent = useCallback((studentId: string) => {
        setDraft(prev => {
            const set = new Set(prev.excludedGraduationStudentIds);
            if (set.has(studentId)) {
                set.delete(studentId);
            } else {
                set.add(studentId);
            }
            return { ...prev, excludedGraduationStudentIds: Array.from(set) };
        });
    }, []);

    const handleGraduateAllGrade6 = useCallback(() => {
        setDraft(prev => ({ ...prev, excludedGraduationStudentIds: [] }));
    }, []);

    const handleSetClassTargetOverride = useCallback((classId: string, targetClassId: string) => {
        setDraft(prev => ({
            ...prev,
            classTargetOverrides: {
                ...prev.classTargetOverrides,
                [classId]: targetClassId,
            },
        }));
    }, []);

    const handleToggleRetainedRegular = useCallback((studentId: string, isCurrentlyRetained: boolean) => {
        setDraft(prev => {
            const next = { ...prev.regularOverrides };
            if (isCurrentlyRetained) {
                delete next[studentId];
            } else {
                next[studentId] = RETAINED_TARGET;
            }
            return { ...prev, regularOverrides: next };
        });
    }, []);

    const handleAssignGrade3Student = useCallback((studentId: string, targetClassId: string) => {
        setDraft(prev => {
            const current = prev.grade3Allocations[studentId];
            const nextAllocations = { ...prev.grade3Allocations };
            if (current === targetClassId) {
                delete nextAllocations[studentId];
            } else {
                nextAllocations[studentId] = targetClassId;
            }
            return { ...prev, grade3Allocations: nextAllocations };
        });
    }, []);

    const handleSetCopyTeacherAssignments = useCallback((checked: boolean) => {
        setDraft(prev => ({ ...prev, copyTeacherAssignments: checked }));
    }, []);

    const handleGenerateBalancedDraft = useCallback(() => {
        if (!workspace) return;
        const { grade4TargetClasses } = workspace.autoMap;
        if (grade4TargetClasses.length === 0) {
            toast.warning('Belum ada kelas tingkat 4 yang terdaftar di Data Kelas.');
            return;
        }
        const generated = generateBalancedGrade4Draft(
            workspace.grade3DeliberationStudents,
            grade4TargetClasses
        );
        setDraft(prev => ({ ...prev, grade3Allocations: generated }));
        toast.success('Pembagian rata siswa Kelas 4 berhasil disusun.');
    }, [workspace, toast]);

    const handleSaveDraft = useCallback(async () => {
        if (isSavingDraftRef.current) return;
        isSavingDraftRef.current = true;
        setSavingDraft(true);
        try {
            await saveDeliberationDraft({
                fromAcademicYearId: fromAcademicYearId || null,
                toAcademicYearId: toAcademicYearId || null,
                fromSemesterId: fromSemesterId || null,
                toSemesterId: toSemesterId || null,
                draft,
            });
            toast.success('Draf berhasil disimpan.');
        } catch (err) {
            toast.error(
                err instanceof Error
                    ? `${err.message} (salinan lokal tetap tersimpan di perangkat ini).`
                    : 'Gagal menyimpan draf ke server (salinan lokal tetap tersimpan).'
            );
        } finally {
            isSavingDraftRef.current = false;
            setSavingDraft(false);
        }
    }, [fromAcademicYearId, toAcademicYearId, fromSemesterId, toSemesterId, draft, toast]);

    const handleExportExcel = useCallback(async () => {
        if (!workspace) return;
        try {
            await exportClassPromotionToExcel({
                academicYearName: effectiveYearName,
                moves: plannedMoves,
                grade3Students: workspace.grade3DeliberationStudents,
                grade3Allocations: draft.grade3Allocations,
                grade4Classes: workspace.autoMap.grade4TargetClasses,
            });
            toast.success('File Excel daftar pembagian kelas berhasil diunduh.');
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Gagal mengunduh Excel.');
        }
    }, [workspace, effectiveYearName, plannedMoves, draft.grade3Allocations, toast]);

    const handleExecutePromotion = useCallback(async () => {
        if (isExecutingRef.current) return;
        if (!isAdmin) {
            toast.error('Hanya Admin yang dapat menyimpan kenaikan kelas.');
            return;
        }
        if (hasLockedSemester) {
            toast.error('Semester sumber atau tujuan sedang dikunci. Buka kunci semester terlebih dahulu.');
            return;
        }
        if (!periodValidation.isValid) {
            toast.warning(periodValidation.errors[0] || 'Periode sumber dan tujuan belum valid.');
            return;
        }
        if (planCoverage.unmappedRegularStudentCount > 0) {
            toast.warning(
                `Masih ada ${planCoverage.unmappedRegularStudentCount} siswa reguler yang belum memiliki kelas tujuan.`
            );
            setStep(2);
            return;
        }
        if (planCoverage.unassignedGrade3Count > 0) {
            toast.warning(
                `Masih ada ${planCoverage.unassignedGrade3Count} siswa Kelas 3 yang belum dipilih kelas 4 tujuannya.`
            );
            setStep(3);
            return;
        }
        if (planCoverage.unrecognizedStudentCount > 0) {
            toast.warning(
                `Masih ada ${planCoverage.unrecognizedStudentCount} siswa di kelas tanpa tingkat (grade_level).`
            );
            return;
        }

        isExecutingRef.current = true;
        setExecuting(true);
        try {
            const result = await executeGradePromotion({
                fromAcademicYearId,
                toAcademicYearId,
                fromSemesterId,
                toSemesterId,
                graduationYear,
                moves: plannedMoves,
                copyTeacherAssignments: draft.copyTeacherAssignments,
            });

            const assignmentNote = draft.copyTeacherAssignments
                ? `, ${result.copied_assignments_count} penugasan guru disalin${
                      result.skipped_assignments_count
                          ? ` (${result.skipped_assignments_count} sudah ada dilewati)`
                          : ''
                  }`
                : '';

            toast.success(
                `Kenaikan kelas selesai (${result.promoted_count} naik kelas, ${result.rolled_count} masuk kelas 4, ${result.graduated_count} lulus${assignmentNote}).`
            );
            await invalidatePromotionQueries();
            await loadWorkspace();
            setConfirmExecute(false);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Gagal menyimpan kenaikan kelas.');
        } finally {
            isExecutingRef.current = false;
            setExecuting(false);
        }
    }, [
        isAdmin,
        hasLockedSemester,
        periodValidation,
        planCoverage,
        fromAcademicYearId,
        toAcademicYearId,
        fromSemesterId,
        toSemesterId,
        graduationYear,
        plannedMoves,
        draft.copyTeacherAssignments,
        toast,
        invalidatePromotionQueries,
        loadWorkspace,
    ]);

    const handleRequestRollback = useCallback(
        async (batch: PromotionBatchRecord) => {
            if (!isAdmin) return;
            if (hasLockedSemester) {
                toast.error('Tidak dapat membatalkan kenaikan kelas karena semester sumber atau tujuan sedang dikunci.');
                return;
            }
            setRollbackConfirmOpen(true);
            setCheckingRollbackImpact(true);
            setRollbackImpact(null);
            try {
                const impact = await checkPromotionRollbackImpact(batch);
                setRollbackImpact(impact);
            } catch (err) {
                toast.error(
                    err instanceof Error
                        ? err.message
                        : 'Gagal memeriksa dampak pembatalan kenaikan kelas.'
                );
            } finally {
                setCheckingRollbackImpact(false);
            }
        },
        [isAdmin, hasLockedSemester, toast]
    );

    const handleCancelRollback = useCallback(() => {
        setRollbackConfirmOpen(false);
        setRollbackImpact(null);
    }, []);

    const handleConfirmRollback = useCallback(
        async (batchId: string) => {
            if (isRollingBackRef.current) return;
            if (!isAdmin) return;
            if (hasLockedSemester) {
                toast.error('Tidak dapat membatalkan kenaikan kelas karena semester sumber atau tujuan sedang dikunci.');
                return;
            }
            if (rollbackImpact?.hasNewerAppliedBatch) {
                toast.error(
                    'Tidak dapat membatalkan batch ini karena sudah ada kenaikan kelas yang lebih baru.'
                );
                return;
            }
            isRollingBackRef.current = true;
            setRollingBack(true);
            try {
                const res = await rollbackGradePromotion(batchId);
                const assignmentText = res.deleted_assignments_count
                    ? `, ${res.deleted_assignments_count} penugasan guru salinan dihapus`
                    : '';
                toast.success(
                    `Kenaikan kelas dibatalkan (${res.restored_count} siswa dikembalikan ke kelas semula${assignmentText}).`
                );
                setRollbackConfirmOpen(false);
                setRollbackImpact(null);
                await invalidatePromotionQueries();
                await loadWorkspace();
            } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Gagal membatalkan kenaikan kelas.');
            } finally {
                isRollingBackRef.current = false;
                setRollingBack(false);
            }
        },
        [isAdmin, hasLockedSemester, rollbackImpact?.hasNewerAppliedBatch, toast, invalidatePromotionQueries, loadWorkspace]
    );

    const grade6IdSet = useMemo(() => new Set(grade6Students.map(s => s.id)), [grade6Students]);
    const validExcludedGradCount = useMemo(
        () => draft.excludedGraduationStudentIds.filter(id => grade6IdSet.has(id)).length,
        [draft.excludedGraduationStudentIds, grade6IdSet]
    );

    const steps = useMemo<GradePromotionStepMeta[]>(
        () => [
            {
                id: 1,
                label: '1. Kelulusan Kelas 6',
                countText: `${Math.max(0, grade6Students.length - validExcludedGradCount)}/${grade6Students.length}`,
            },
            {
                id: 2,
                label: '2. Kenaikan Kelas 1, 2, 4, 5',
                countText:
                    planCoverage.unmappedRegularStudentCount > 0
                        ? `${planCoverage.unmappedRegularStudentCount} belum`
                        : `${regularSourceClasses.length} kelas`,
            },
            {
                id: 3,
                label: '3. Pembagian Kelas 4',
                countText:
                    grade4Counters.unassignedCount === 0
                        ? 'Lengkap'
                        : `${grade4Counters.unassignedCount} belum`,
            },
            {
                id: 4,
                label: '4. Ringkasan & Simpan',
                countText: `${moveSummary.total} siswa`,
            },
        ],
        [
            grade6Students.length,
            validExcludedGradCount,
            planCoverage.unmappedRegularStudentCount,
            regularSourceClasses.length,
            grade4Counters.unassignedCount,
            moveSummary.total,
        ]
    );

    return {
        isAdmin,
        step,
        setStep,
        steps,
        loading,
        loadError,
        savingDraft,
        executing,
        rollingBack,
        confirmExecute,
        setConfirmExecute,
        rollbackConfirmOpen,
        checkingRollbackImpact,
        rollbackImpact,
        availableAcademicYears,
        fromAcademicYearId,
        fromSemesterId,
        toAcademicYearId,
        toSemesterId,
        fromAcademicYear,
        toAcademicYear,
        fromSemesters,
        toSemesters,
        periodValidation,
        hasLockedSemester,
        graduationYear,
        planCoverage,
        canExecute,
        workspace,
        draft,
        expandedClassId,
        setExpandedClassId,
        grade6Search,
        setGrade6Search,
        grade6ClassFilter,
        setGrade6ClassFilter,
        searchQuery,
        setSearchQuery,
        sourceClassFilter,
        setSourceClassFilter,
        placementFilter,
        setPlacementFilter,
        effectiveYearName,
        grade6Students,
        filteredGrade6Students,
        groupedRegularClasses,
        grade4Counters,
        filteredGrade3Students,
        plannedMoves,
        moveSummary,
        classById,
        classTransitionSummary,
        loadWorkspace,
        handleChangeFromAcademicYear,
        handleChangeFromSemester,
        handleChangeToAcademicYear,
        handleChangeToSemester,
        handleToggleGraduateStudent,
        handleGraduateAllGrade6,
        handleSetClassTargetOverride,
        handleToggleRetainedRegular,
        handleAssignGrade3Student,
        handleSetCopyTeacherAssignments,
        handleGenerateBalancedDraft,
        handleSaveDraft,
        handleExportExcel,
        handleExecutePromotion,
        handleRequestRollback,
        handleCancelRollback,
        handleConfirmRollback,
    };
}
