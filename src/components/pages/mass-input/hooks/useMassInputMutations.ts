import React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../../../services/supabase';
import { useAuth } from '../../../../hooks/useAuth';
import { useToast } from '../../../../hooks/useToast';
import { useSemester } from '../../../../contexts/SemesterContext';
import { useOfflineStatus } from '../../../../hooks/useOfflineStatus';
import { violationList } from '../../../../services/violations.data';
import { InputMode, ClassRow, StudentRow, AcademicRecordRow } from '../types';
import { triggerStarsConfetti } from '../../../../utils/confetti';

import { useDuplicateGuard, DUPLICATE_GUARD_WINDOW_MINUTES, getDuplicateGuardWindowIso } from './mutations/useDuplicateGuard';
import { executeSubjectGradeMutation, GradeConflict, GradeConflictError } from './mutations/useSubjectGradeMutation';
import { executeAttitudeMutation, MutationWarning } from './mutations/useAttitudeMutation';
import { isNetworkError } from '../../../../services/queuedGradeSync';
import { executeQuizPointsMutation } from './mutations/useQuizPointsMutation';
import { executeViolationMutation } from './mutations/useViolationMutation';
import { findSemesterForDate } from '../../../../utils/semesterUtils';
import { useGradeDeletionMutation } from './mutations/useGradeDeletionMutation';
import { useMassInputExport } from './mutations/useMassInputExport';
import { useMassInputAiParse, findStudentMatch } from './mutations/useMassInputAiParse';

export { findStudentMatch, DUPLICATE_GUARD_WINDOW_MINUTES };

export interface UseMassInputMutationsParams {
    mode: InputMode | null;
    selectedClass: string;
    quizInfo: { name: string; category?: string; subject: string; date: string; points: number; max_points: number };
    subjectGradeInfo: { subject: string; assessment_name: string; notes: string; semester: string };
    academicPrintCategory?: 'ph' | 'sas';
    academicPrintAssessment?: string;
    attitudeDate?: string;
    attitudeCategory?: string;
    attitudeName?: string;
    attitudePoints?: number;
    attitudeNotes?: string;
    scores: Record<string, string>;
    kkm?: number;
    validationErrors: Record<string, string>;
    existingGrades: AcademicRecordRow[] | undefined;
    selectedStudentIds: Set<string>;
    selectedViolationCode: string;
    violationDate: string;
    violationNotes: string;
    studentsData: StudentRow[] | undefined;
    noteMethod: 'ai' | 'template';
    templateNote: string;
    pasteData: string;
    gradedCount: number;
    filteredExistingGrades: AcademicRecordRow[];
    classes: ClassRow[] | undefined;
    setScores: React.Dispatch<React.SetStateAction<Record<string, string>>>;
    setSelectedStudentIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    bypassDuplicateGuard: boolean;
    isScoresDirtyRef: React.MutableRefObject<boolean>;
    setIsScoresDirty?: (isDirty: boolean) => void;
    clearSubjectGradeDraft: () => void;
    clearModeDraft?: () => void;
    saveSubjectGradeDraft?: (draft: any) => void;
    /** Server scores the grade form started from (see executeSubjectGradeMutation). */
    scoreBaseline?: Record<string, string> | null;
    setScoreBaseline?: React.Dispatch<React.SetStateAction<Record<string, string> | null>>;
    /** Called when a grade save fails for lack of connection, to queue it instead. */
    onSubjectGradeOffline?: () => void;
}

interface SubmitOptions {
    bypassGuard?: boolean;
    overwriteConflicts?: boolean;
}

export function useMassInputMutations(params: UseMassInputMutationsParams) {
    const {
        mode, selectedClass, quizInfo, subjectGradeInfo, academicPrintCategory, academicPrintAssessment, scores, kkm, validationErrors,
        existingGrades, selectedStudentIds, selectedViolationCode, violationDate, violationNotes,
        attitudeDate, attitudeCategory, attitudeName, attitudeNotes,
        studentsData, noteMethod, templateNote, pasteData,
        gradedCount, classes,
        setScores, setSelectedStudentIds, bypassDuplicateGuard, isScoresDirtyRef, setIsScoresDirty, clearSubjectGradeDraft,
        clearModeDraft, saveSubjectGradeDraft, scoreBaseline, setScoreBaseline, onSubjectGradeOffline,
    } = params;

    const { user } = useAuth();
    const queryClient = useQueryClient();
    const { activeSemester, activeAcademicYear, semesters } = useSemester();
    // A back-dated violation belongs to the semester its date falls in, which
    // after a semester switch is no longer the active one.
    const violationSemester = findSemesterForDate(semesters, violationDate) ?? activeSemester;
    // Same rule for back-dated activity and attitude points.
    const quizSemester = findSemesterForDate(semesters, quizInfo.date) ?? activeSemester;
    const attitudeSemester = findSemesterForDate(semesters, attitudeDate) ?? activeSemester;

    const isSemesterIdLocked = (semesterId?: string | null): boolean => {
        if (!semesterId) return false;
        const found = (semesters || []).find(s => s.id === semesterId);
        return Boolean((found as { is_locked?: boolean } | undefined)?.is_locked);
    };
    const isSubjectGradeSemesterLocked = isSemesterIdLocked(subjectGradeInfo.semester || activeSemester?.id);
    const isQuizSemesterLocked = Boolean((quizSemester as { is_locked?: boolean } | null | undefined)?.is_locked) || isSemesterIdLocked(quizSemester?.id);
    const isViolationSemesterLocked = Boolean((violationSemester as { is_locked?: boolean } | null | undefined)?.is_locked) || isSemesterIdLocked(violationSemester?.id);
    const isAttitudeSemesterLocked = Boolean((attitudeSemester as { is_locked?: boolean } | null | undefined)?.is_locked) || isSemesterIdLocked(attitudeSemester?.id);

    const toast = useToast();
    const isOnline = useOfflineStatus();

    const selectedViolation = violationList.find(v => v.code === selectedViolationCode) || null;

    // Sub-hook: Duplicate guard checking
    const {
        duplicateList,
        showDuplicateDialog,
        setShowDuplicateDialog,
        checkDuplicates,
        isCheckingDuplicates,
        duplicateCheckError,
    } = useDuplicateGuard({
        mode,
        user,
        selectedStudentIds,
        selectedViolation,
        violationDate,
        quizInfo,
        attitudeName,
        attitudeCategory,
        attitudeDate,
        subjectGradeInfo,
        activeSemester,
        violationSemester,
        quizSemester: quizSemester ?? null,
        attitudeSemester: attitudeSemester ?? null,
        studentsData,
    });

    // Sub-hook: Grade deletion
    const {
        deleteGrades,
        deleteGradesAsync,
        isDeleting,
        confirmDeleteModal,
        setConfirmDeleteModal,
        confirmDeleteText,
        setConfirmDeleteText,
        handleConfirmDelete,
        handleDeleteSelected,
    } = useGradeDeletionMutation({
        user,
        subjectGradeInfo,
        existingGrades,
        selectedStudentIds,
        setScores,
        scoreBaseline,
        setScoreBaseline,
        setSelectedStudentIds,
        isScoresDirtyRef,
        setIsScoresDirty,
        queryClient,
        toast,
        isSemesterLocked: isSubjectGradeSemesterLocked,
    });

    // Sub-hook: Exports (PDF Report & Grades)
    const {
        handlePrintBulkReports,
        handlePrintGrades,
        isExporting,
        exportProgress,
    } = useMassInputExport({
        selectedClass,
        subjectGradeInfo,
        academicPrintCategory,
        academicPrintAssessment,
        selectedStudentIds,
        studentsData,
        classes,
        noteMethod,
        templateNote,
        activeSemester,
        activeAcademicYear,
        user,
        toast,
    });

    // Sub-hook: AI table paste parser
    const {
        handleAiParse,
        isParsing,
    } = useMassInputAiParse({
        studentsData,
        pasteData,
        selectedClass,
        subjectGradeInfo,
        selectedStudentIds,
        scores,
        kkm,
        validationErrors,
        setScores,
        isScoresDirtyRef,
        setIsScoresDirty,
        saveSubjectGradeDraft,
        toast,
    });

    // Scores a grade save is about to write, kept so the baseline can follow
    // them once the save succeeds (the form may change while it is in flight).
    const submittedScoresRef = React.useRef<Record<string, string> | null>(null);
    const [gradeConflicts, setGradeConflicts] = React.useState<GradeConflict[] | null>(null);

    // Core Mutation: Submit data across modes
    const { mutate: submitData, isPending: isSubmitting } = useMutation({
        mutationFn: async (options?: SubmitOptions | boolean | void): Promise<string | MutationWarning> => {
            if (!mode || !user) throw new Error('Mode atau pengguna tidak diatur');
            const opts: SubmitOptions = typeof options === 'boolean' ? { bypassGuard: options } : (options || {});
            const shouldBypassGuard = opts.bypassGuard ?? bypassDuplicateGuard;

            switch (mode) {
                case 'quiz':
                    return executeQuizPointsMutation({
                        user,
                        quizInfo,
                        selectedStudentIds,
                        activeSemester: quizSemester,
                        shouldBypassGuard,
                        getDuplicateGuardWindowIso,
                        isSemesterLocked: isQuizSemesterLocked,
                    });

                case 'subject_grade':
                    submittedScoresRef.current = { ...scores };
                    return executeSubjectGradeMutation({
                        user,
                        subjectGradeInfo,
                        scores,
                        validationErrors,
                        gradedCount,
                        existingGrades,
                        baselineScores: scoreBaseline,
                        overwriteConflicts: opts.overwriteConflicts,
                        isSemesterLocked: isSubjectGradeSemesterLocked,
                    });

                case 'violation':
                    return executeViolationMutation({
                        user,
                        selectedViolation,
                        selectedStudentIds,
                        violationDate,
                        violationNotes,
                        activeSemester: violationSemester,
                        shouldBypassGuard,
                        isSemesterLocked: isViolationSemesterLocked,
                    });

                case 'attitude':
                    return executeAttitudeMutation({
                        user,
                        selectedStudentIds,
                        attitudeName,
                        attitudeCategory,
                        attitudeDate,
                        attitudeNotes,
                        subjectGradeInfo,
                        activeSemester,
                        attitudeSemester: attitudeSemester ?? null,
                        shouldBypassGuard,
                        getDuplicateGuardWindowIso,
                        isSemesterLocked: isAttitudeSemesterLocked,
                    });

                default:
                    throw new Error(`Mode "${mode}" tidak mendukung penyimpanan data.`);
            }
        },
        onSuccess: async (result: string | MutationWarning) => {
            const resultMessage = typeof result === 'object' ? result.message : (result || 'Data berhasil disimpan!');
            if (typeof result === 'object') toast.warning(result.message);
            else toast.success(result || 'Data berhasil disimpan!');
            const submittedSnapshot = submittedScoresRef.current;
            if (mode === 'subject_grade' && submittedSnapshot) {
                // The saved values are now the server state; later edits are
                // compared to them, not to what the form originally loaded.
                const saved = submittedSnapshot;
                setScoreBaseline?.(prev => {
                    const next = { ...(prev || {}) };
                    Object.entries(saved).forEach(([studentId, value]) => {
                        if (value && value.trim() !== '') next[studentId] = value;
                    });
                    return next;
                });
                submittedScoresRef.current = null;
            }
            setGradeConflicts(null);
            if (mode === 'quiz' || mode === 'attitude') {
                triggerStarsConfetti();
            }
            queryClient.invalidateQueries({ queryKey: ['existingGrades'] });
            queryClient.invalidateQueries({ queryKey: ['existingAttitudeRecords'] });
            queryClient.invalidateQueries({ queryKey: ['studentDetails'] });
            queryClient.invalidateQueries({ queryKey: ['studentStats'] });
            queryClient.invalidateQueries({ queryKey: ['existingViolations'] });
            queryClient.invalidateQueries({ queryKey: ['quiz_points'] });
            queryClient.invalidateQueries({ queryKey: ['existingQuizPointsForMassInput'] });
            queryClient.invalidateQueries({ queryKey: ['bintangEvaluations'] });
            queryClient.invalidateQueries({ queryKey: ['bintangDashboard'] });
            isScoresDirtyRef.current = false;
            setIsScoresDirty?.(false);
            clearSubjectGradeDraft();
            clearModeDraft?.();

            // Clear student selections after successful submission to prevent accidental duplicate submission
            if (mode === 'quiz' || mode === 'attitude' || mode === 'violation') {
                setSelectedStudentIds(new Set());
            }

            // Fire-and-forget: log input untuk ringkasan aktivitas harian
            if (mode != null && isOnline) {
                try {
                    const classObj = classes?.find(c => c.id === selectedClass);
                    const isQueuedResult = /^Offline:/i.test(resultMessage);
                    const details: Record<string, string> = {
                        syncStatus: isQueuedResult ? 'queued' : 'online',
                    };
                    const savedMatch = resultMessage.match(/untuk\s+(\d+)\s+siswa/i);
                    const parsedSavedCount = savedMatch ? Number(savedMatch[1]) : null;
                    let savedCount = parsedSavedCount ?? selectedStudentIds.size;
                    if (mode === 'quiz') {
                        details.quizName = quizInfo.name;
                        details.subject = quizInfo.subject;
                    } else if (mode === 'subject_grade') {
                        details.subject = subjectGradeInfo.subject;
                        details.assessmentName = subjectGradeInfo.assessment_name;
                        savedCount = parsedSavedCount ?? (submittedSnapshot
                            ? Object.values(submittedSnapshot).filter(v => v && v.trim() !== '').length
                            : gradedCount);
                    } else if (mode === 'violation') {
                        details.violationDesc = selectedViolation?.description || '';
                    } else if (mode === 'attitude') {
                        details.attitudeCategory = attitudeCategory || 'Adab & Akhlak';
                        details.attitudeName = attitudeName || 'Sikap';
                        details.attitudeDate = attitudeDate || '';
                        if (attitudeNotes) details.attitudeNotes = attitudeNotes;
                    }

                    await supabase.from('daily_input_log').insert({
                        mode: mode!,
                        teacher_name: user?.name || 'Guru',
                        teacher_id: user!.id,
                        class_name: classObj?.name || '',
                        student_count: savedCount,
                        details,
                    });
                } catch {
                    // silent fail for daily input logging
                }
            }
        },
        onError: (err: Error) => {
            submittedScoresRef.current = null;
            if (mode === 'subject_grade' && onSubjectGradeOffline && isNetworkError(err)) {
                onSubjectGradeOffline();
                return;
            }
            if (err instanceof GradeConflictError) {
                setGradeConflicts(err.conflicts);
                return;
            }
            toast.error(`Gagal menyimpan: ${err.message}`);
        },
    });

    const handleSubmit = (overrideBypassGuard?: boolean) => {
        if (mode === 'bulk_report') handlePrintBulkReports();
        else if (mode === 'academic_print') handlePrintGrades();
        else submitData(overrideBypassGuard);
    };

    /** Keep the teacher's scores and overwrite the newer server values. */
    const overwriteGradeConflicts = () => {
        setGradeConflicts(null);
        submitData({ overwriteConflicts: true });
    };

    /** Take the server values for the conflicting students; other edits stay. */
    const acceptServerGrades = () => {
        const conflicts = gradeConflicts;
        setGradeConflicts(null);
        if (!conflicts) return;
        const serverValues: Record<string, string> = {};
        conflicts.forEach(c => { serverValues[c.student_id] = c.serverScore === null ? '' : String(c.serverScore); });
        setScores(prev => ({ ...prev, ...serverValues }));
        setScoreBaseline?.(prev => ({ ...(prev || {}), ...serverValues }));
        toast.info('Nilai yang tersimpan dipakai untuk siswa tersebut. Periksa, lalu simpan lagi bila perlu.');
    };

    return {
        submitData, isSubmitting, isCheckingDuplicates, duplicateCheckError,
        deleteGrades, deleteGradesAsync, isDeleting,
        handleAiParse, isParsing,
        handlePrintBulkReports, handlePrintGrades,
        isExporting, exportProgress,
        confirmDeleteModal, setConfirmDeleteModal,
        confirmDeleteText, setConfirmDeleteText,
        handleConfirmDelete, handleDeleteSelected, handleSubmit,
        duplicateList, showDuplicateDialog,
        setShowDuplicateDialog, checkDuplicates,
        isOnline,
        gradeConflicts,
        dismissGradeConflicts: () => setGradeConflicts(null),
        overwriteGradeConflicts,
        acceptServerGrades,
    };
}
