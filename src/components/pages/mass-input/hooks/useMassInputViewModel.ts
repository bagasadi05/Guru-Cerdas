import { useEffect, useMemo, useDeferredValue, useRef, useState } from 'react';
import { useToast } from '../../../../hooks/useToast';
import { useMassInputData } from './useMassInputData';
import { useMassInputState } from './useMassInputState';
import { useMassInputMutations } from './useMassInputMutations';
import { AcademicRecordRow, StudentFilter, StudentRow } from '../types';
import { actionCards } from '../constants';
import { useWarnUnsavedChanges } from '../../../../hooks/useWarnUnsavedChanges';
import { useUserSettings } from '../../../../hooks/useUserSettings';
import { useSemester } from '../../../../contexts/SemesterContext';
import { summarizeScoreChanges, executeSubjectGradeMutation, isSasAssessmentName } from './mutations/useSubjectGradeMutation';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../../hooks/useAuth';
import { dedupeAcademicRecords } from '../../../../utils/academicRecordUtils';
import { readSubjectGradeDraft } from '../../../../utils/subjectGradeDraftStorage';
import { QUEUED_GRADES_EVENT, QueuedGradesEventDetail } from '../../../../services/queuedGradeSync';

const sameFilledScores = (a: Record<string, string>, b: Record<string, string>) => {
    const filled = (scores: Record<string, string>) => Object.entries(scores).filter(([, v]) => v && v.trim() !== '');
    const left = filled(a);
    const right = Object.fromEntries(filled(b));
    return left.length === Object.keys(right).length && left.every(([k, v]) => right[k] === v);
};

type SubjectGradeInfo = { subject: string; assessment_name: string; notes: string; semester: string };

const sameAssessment = (a: SubjectGradeInfo, b: SubjectGradeInfo) =>
    a.subject === b.subject && a.assessment_name === b.assessment_name && a.semester === b.semester;

/** How long a cleared batch can still be restored from the undo bar. */
const UNDO_CLEAR_WINDOW_MS = 8000;

/** Debounce for persisting KKM so typing does not spam the settings row. */
const KKM_SAVE_DEBOUNCE_MS = 1000;

export function useMassInputViewModel() {
    const toast = useToast();
    const { user } = useAuth();
    const queryClient = useQueryClient();

    const state = useMassInputState();
    const { semesters } = useSemester();
    const isSubmittingOrCheckingRef = useRef(false);
    const isApplyingKatrolRef = useRef(false);
    const {
        settings: userSettings,
        isLoading: isLoadingUserSettings,
        updateSettings,
    } = useUserSettings();

    const activeAssessmentForQuery = state.mode === 'academic_print'
        ? (state.academicPrintAssessment !== '__ALL__' ? state.academicPrintAssessment : '')
        : state.subjectGradeInfo.assessment_name;

    const data = useMassInputData(
        state.selectedClass,
        state.subjectGradeInfo.subject,
        activeAssessmentForQuery,
        state.mode || undefined,
        state.subjectGradeInfo.semester || undefined,
    );

    // Auto-select first class when classes load
    useEffect(() => {
        if (data.classes && data.classes.length > 0 && !state.selectedClass) {
            state.setSelectedClass(data.classes[0].id);
        }
    }, [data.classes, state.selectedClass]); // eslint-disable-line react-hooks/exhaustive-deps

    // KKM is a per-teacher setting edited on the Settings page. Seed the input
    // screen from it once the settings query settles, otherwise every visit
    // silently falls back to 75 and the pass/fail boundary shown here (grouping,
    // mini chart, Excel export) disagrees with the teacher's own setting.
    const hasSeededKkm = useRef(false);
    const { kkm, setKkm } = state;
    useEffect(() => {
        // Wait for the settings query to actually resolve — `kkm` is the 75
        // fallback until then, and seeding from it would be a no-op we could
        // not retry.
        if (hasSeededKkm.current || isLoadingUserSettings || !userSettings) return;
        hasSeededKkm.current = true;
        const savedKkm = userSettings.kkm;
        if (typeof savedKkm === 'number' && savedKkm !== kkm) {
            setKkm(savedKkm);
        }
    }, [isLoadingUserSettings, userSettings, kkm, setKkm]);

    // KKM edits write back to the teacher's settings (debounced) so the value
    // survives the next visit instead of silently resetting to 75.
    const pendingKkmRef = useRef<number | null>(null);
    const kkmSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const handleKkmChange = (value: number) => {
        setKkm(value);
        // Before the stored value finished loading, persisting would overwrite
        // the teacher's own setting with this session's default.
        if (!hasSeededKkm.current) return;
        pendingKkmRef.current = value;
        if (kkmSaveTimerRef.current) clearTimeout(kkmSaveTimerRef.current);
        kkmSaveTimerRef.current = setTimeout(() => {
            if (pendingKkmRef.current === null) return;
            updateSettings({ kkm: pendingKkmRef.current });
            pendingKkmRef.current = null;
        }, KKM_SAVE_DEBOUNCE_MS);
    };

    // Flush a pending KKM edit when the page unmounts, otherwise the debounce
    // would swallow the last change.
    useEffect(() => () => {
        if (kkmSaveTimerRef.current) clearTimeout(kkmSaveTimerRef.current);
        if (pendingKkmRef.current !== null) {
            updateSettings({ kkm: pendingKkmRef.current });
            pendingKkmRef.current = null;
        }
    }, [updateSettings]);

    // --- Guard for destructive actions ---
    // Every path that throws away typed work goes through a confirmation, and
    // the discarded batch can still be restored from an undo bar.
    const [pendingClearAction, setPendingClearAction] = useState<{
        kind: 'scores' | 'selection' | 'back' | 'switch_config';
        count: number;
        nextInfo?: SubjectGradeInfo;
        nextClass?: string;
    } | null>(null);
    const [undoSnapshot, setUndoSnapshot] = useState<{
        kind: 'scores' | 'selection';
        count: number;
        scores: Record<string, string>;
        selectedStudentIds: string[];
    } | null>(null);

    useEffect(() => {
        if (!undoSnapshot) return;
        const timer = setTimeout(() => setUndoSnapshot(null), UNDO_CLEAR_WINDOW_MS);
        return () => clearTimeout(timer);
    }, [undoSnapshot]);

    // Warn before unload if there are unsaved changes across any input mode
    const hasUnsavedChanges =
        (state.mode === 'subject_grade' && state.isScoresDirty) ||
        state.hasUnsavedModeDraft;
    useWarnUnsavedChanges(
        hasUnsavedChanges,
        'Ada data yang belum disimpan. Yakin ingin keluar?'
    );

    // Sync scores from existing grades. A clean form takes the server values
    // as-is. A form with unsaved edits (typed, imported or a restored draft)
    // keeps them and only fills the fields that are still empty.
    const serverScores = useMemo(() => (data.existingGrades || []).reduce((acc: Record<string, string>, record: AcademicRecordRow) => {
        acc[record.student_id] = String(record.score);
        return acc;
    }, {} as Record<string, string>), [data.existingGrades]);

    useEffect(() => {
        if (state.mode === 'subject_grade' && data.existingGrades) {
            if (!state.isScoresDirtyRef.current) {
                state.setScores(serverScores);
                state.setScoreBaseline(serverScores);
            } else {
                const nextScores = { ...state.scores };
                const nextBaseline = { ...(state.scoreBaseline ?? serverScores) };
                let filledFromServer = false;
                Object.entries(serverScores).forEach(([studentId, value]) => {
                    if (!nextScores[studentId]?.trim()) {
                        nextScores[studentId] = value;
                        nextBaseline[studentId] = value;
                        filledFromServer = true;
                    }
                });
                if (filledFromServer) state.setScores(nextScores);
                if (filledFromServer || state.scoreBaseline === null) state.setScoreBaseline(nextBaseline);
            }
        } else if (state.mode !== 'subject_grade') {
            state.setScores(prev => Object.keys(prev).length === 0 ? prev : {});
            state.setIsScoresDirty(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        data.existingGrades,
        state.mode,
        state.selectedClass,
        state.subjectGradeInfo.subject,
        state.subjectGradeInfo.assessment_name,
        state.subjectGradeInfo.semester,
    ]);

    // --- Derived state ---

    const filteredExistingGrades = useMemo((): AcademicRecordRow[] => {
        if (!data.existingGrades) return [];
        if (!state.subjectGradeInfo.semester) return data.existingGrades;
        return data.existingGrades.filter(record => record.semester_id === state.subjectGradeInfo.semester);
    }, [data.existingGrades, state.subjectGradeInfo.semester]);

    const studentsWithInputScores = useMemo(() => {
        return new Set(Object.entries(state.scores)
            .filter(([, score]) => score.trim() !== '')
            .map(([studentId]) => studentId));
    }, [state.scores]);

    // The "Sudah/Belum Dinilai" filter must not re-order the list while the
    // teacher is still typing: the row would unmount mid-entry (losing focus and
    // the digits already typed). The row that currently owns the cursor is
    // pinned in place and only leaves the list once focus moves elsewhere.
    const [focusedStudentId, setFocusedStudentId] = useState<string | null>(null);

    const deferredSearchTerm = useDeferredValue(state.searchTerm);

    const students = useMemo((): StudentRow[] => {
        if (!data.studentsData) return [];
        let filtered = data.studentsData;
        if (state.mode === 'subject_grade') {
            if (state.studentFilter === 'graded') filtered = filtered.filter(s => studentsWithInputScores.has(s.id) || s.id === focusedStudentId);
            else if (state.studentFilter === 'ungraded') filtered = filtered.filter(s => !studentsWithInputScores.has(s.id) || s.id === focusedStudentId);
        } else if (state.mode) {
            if (state.studentFilter === 'selected') filtered = filtered.filter(s => state.selectedStudentIds.has(s.id));
            else if (state.studentFilter === 'unselected') filtered = filtered.filter(s => !state.selectedStudentIds.has(s.id));
        }
        if (deferredSearchTerm) {
            const term = deferredSearchTerm.toLowerCase().trim();
            filtered = filtered.filter(s => s.name.toLowerCase().includes(term));
        }
        return filtered;
    }, [data.studentsData, deferredSearchTerm, state.studentFilter, studentsWithInputScores, state.selectedStudentIds, state.mode, focusedStudentId]);

    const gradedCount = useMemo(() => Object.values(state.scores).filter((s: string) => s && s.trim() !== '').length, [state.scores]);

    /** New / edited / untouched scores relative to what the server holds. */
    const scoreChangeSummary = useMemo(
        () => summarizeScoreChanges(state.scores, state.scoreBaseline),
        [state.scores, state.scoreBaseline],
    );

    const isSelectedSemesterLocked = useMemo(() => {
        if (!state.subjectGradeInfo.semester) return false;
        return Boolean(semesters?.find(s => s.id === state.subjectGradeInfo.semester)?.is_locked);
    }, [semesters, state.subjectGradeInfo.semester]);

    const isAllSelected = useMemo(() => {
        if (students.length === 0) return false;
        return students.every(s => state.selectedStudentIds.has(s.id));
    }, [state.selectedStudentIds, students]);

    const filterOptions = useMemo((): { value: StudentFilter; label: string }[] => {
        if (state.mode === 'subject_grade')
            return [{ value: 'all', label: 'Semua' }, { value: 'graded', label: 'Sudah Dinilai' }, { value: 'ungraded', label: 'Belum Dinilai' }];
        if (['quiz', 'violation', 'bulk_report', 'academic_print', 'attitude'].includes(state.mode || ''))
            return [{ value: 'all', label: 'Semua' }, { value: 'selected', label: 'Terpilih' }, { value: 'unselected', label: 'Belum Dipilih' }];
        return [];
    }, [state.mode]);

    // --- Offline saves ---
    // Bumped whenever the stored draft of this context may have changed
    // (queued here, or sent / flagged by useQueuedGradeSync).
    const [draftStorageVersion, setDraftStorageVersion] = useState(0);
    const draftMeta = useMemo(() => {
        // Storage is not reactive: re-read after a queue event or a save (dirty flips).
        void draftStorageVersion;
        void state.isScoresDirty;
        const draft = readSubjectGradeDraft(state.userId, state.currentAssessmentKey);
        return draft ? { queued: draft.queued ?? null, needsReview: draft.needsReview ?? null } : null;
    }, [state.userId, state.currentAssessmentKey, draftStorageVersion, state.isScoresDirty]);
    const offlineSaveState: 'queued' | 'review' | null = draftMeta?.needsReview
        ? 'review'
        : draftMeta?.queued ? 'queued' : null;
    const isQueuedSaveCurrent = Boolean(draftMeta?.queued && sameFilledScores(state.scores, draftMeta.queued.scores));

    const queueOfflineSave = () => {
        const className = data.classes?.find(c => c.id === state.selectedClass)?.name;
        const name = [state.subjectGradeInfo.assessment_name, state.subjectGradeInfo.subject].filter(Boolean).join(' ');
        state.queueSubjectGradeDraft(className ? `${name} (${className})` : name);
        setDraftStorageVersion(v => v + 1);
        toast.info(`Belum ada koneksi. ${gradedCount} nilai disimpan di perangkat ini dan dikirim otomatis begitu online.`);
    };

    // A queued save sent in the background: the sent values are now the
    // server state. If the form still shows exactly those, it is clean.
    const latestScoresRef = useRef(state.scores);
    useEffect(() => { latestScoresRef.current = state.scores; }, [state.scores]);
    const { setScoreBaseline, setIsScoresDirty, clearSubjectGradeDraft, currentAssessmentKey } = state;
    useEffect(() => {
        const onQueuedGrades = (event: Event) => {
            const detail = (event as CustomEvent<QueuedGradesEventDetail>).detail;
            setDraftStorageVersion(v => v + 1);
            if (!detail || detail.contextKey !== currentAssessmentKey || detail.status !== 'saved' || !detail.savedScores) return;
            const saved = detail.savedScores;
            setScoreBaseline(prev => ({ ...(prev || {}), ...saved }));
            if (sameFilledScores(latestScoresRef.current, saved)) {
                setIsScoresDirty(false);
                clearSubjectGradeDraft();
            }
        };
        window.addEventListener(QUEUED_GRADES_EVENT, onQueuedGrades);
        return () => window.removeEventListener(QUEUED_GRADES_EVENT, onQueuedGrades);
    }, [currentAssessmentKey, setScoreBaseline, setIsScoresDirty, clearSubjectGradeDraft]);

    const mutations = useMassInputMutations({
        mode: state.mode,
        selectedClass: state.selectedClass,
        quizInfo: state.quizInfo,
        subjectGradeInfo: state.subjectGradeInfo,
        academicPrintCategory: state.academicPrintCategory,
        academicPrintAssessment: state.academicPrintAssessment,
        attitudeDate: state.attitudeDate,
        attitudeCategory: state.attitudeCategory,
        attitudeName: state.attitudeName,
        attitudePoints: state.attitudePoints,
        attitudeNotes: state.attitudeNotes,
        scores: state.scores,
        kkm: state.kkm,
        validationErrors: state.validationErrors,
        existingGrades: data.existingGrades,
        selectedStudentIds: state.selectedStudentIds,
        selectedViolationCode: state.selectedViolationCode,
        violationDate: state.violationDate,
        violationNotes: state.violationNotes,
        studentsData: data.studentsData,
        noteMethod: state.noteMethod,
        templateNote: state.templateNote,
        pasteData: state.pasteData,
        gradedCount,
        filteredExistingGrades,
        classes: data.classes,
        setScores: state.setScores,
        setSelectedStudentIds: state.setSelectedStudentIds,
        bypassDuplicateGuard: state.bypassDuplicateGuard,
        isScoresDirtyRef: state.isScoresDirtyRef,
        setIsScoresDirty: state.setIsScoresDirty,
        clearSubjectGradeDraft: state.clearSubjectGradeDraft,
        clearModeDraft: state.clearModeDraft,
        saveSubjectGradeDraft: state.saveSubjectGradeDraft,
        scoreBaseline: state.scoreBaseline,
        setScoreBaseline: state.setScoreBaseline,
        onSubjectGradeOffline: queueOfflineSave,
    });

    const attitudeFilledCount = useMemo(() => {
        return Object.values(state.attitudePredicates).filter(p => p && (p.spiritual?.trim() || p.social?.trim())).length;
    }, [state.attitudePredicates]);

    // Pre-fill attitude predicates from existing records
    const { setAttitudePredicates } = state;
    useEffect(() => {
        if (state.mode === 'attitude' && data.existingAttitudeRecords && data.existingAttitudeRecords.length > 0) {
            const map: Record<string, { spiritual: string; social: string }> = {};
            data.existingAttitudeRecords.forEach(rec => {
                map[rec.student_id] = {
                    spiritual: rec.spiritual_predicate || '',
                    social: rec.social_predicate || '',
                };
            });
            setAttitudePredicates(prev => {
                // If user has already made edits, keep them, otherwise use existing
                const hasEdits = Object.values(prev).some(p => p.spiritual || p.social);
                if (hasEdits) return { ...map, ...prev };
                return map;
            });
        }
    }, [state.mode, data.existingAttitudeRecords, setAttitudePredicates]);

    const summaryText = useMemo(() => {
        const totalStudents = data.studentsData?.length || 0;
        if (state.mode === 'subject_grade') {
            const { added, changed } = scoreChangeSummary;
            const base = `${gradedCount} dari ${totalStudents} siswa sudah punya nilai.`;
            if (!state.isScoresDirty || added + changed === 0) return base;
            const parts = [added > 0 ? `${added} baru` : '', changed > 0 ? `${changed} diubah` : ''].filter(Boolean);
            return `${base} Belum disimpan: ${parts.join(', ')}.`;
        }
        if (state.mode === 'attitude') return `${state.selectedStudentIds.size} dari ${totalStudents} siswa dipilih (+1 poin ${state.attitudeCategory}).`;
        return `${state.selectedStudentIds.size} dari ${totalStudents} siswa dipilih.`;
    }, [state.mode, gradedCount, scoreChangeSummary, state.isScoresDirty, state.attitudeCategory, state.selectedStudentIds.size, data.studentsData]);

    const submitButtonTooltip = useMemo(() => {
        // Grades, violations, quiz points, and attitude points can all be saved offline (queued); print/export modes need the server.
        const isOfflineCapableMode =
            state.mode === 'subject_grade' ||
            state.mode === 'violation' ||
            state.mode === 'quiz' ||
            state.mode === 'attitude';
        if (!mutations.isOnline && !isOfflineCapableMode) return 'Fitur ini memerlukan koneksi internet.';
        if (mutations.isSubmitting || mutations.isCheckingDuplicates || mutations.isExporting || mutations.isDeleting) return 'Sedang memproses...';
        if (!state.selectedClass) return 'Pilih kelas terlebih dahulu.';
        switch (state.mode) {
            case 'subject_grade': {
                if (!state.subjectGradeInfo.subject?.trim() || !state.subjectGradeInfo.assessment_name?.trim()) return 'Lengkapi mata pelajaran dan nama penilaian.';
                if (isSelectedSemesterLocked) return 'Semester ini sudah dikunci. Nilainya tidak bisa diubah lagi.';
                const invalidCount = Object.keys(state.validationErrors).length;
                if (invalidCount > 0) return `Perbaiki ${invalidCount} nilai yang tidak valid (harus 0-100) sebelum menyimpan.`;
                if (gradedCount === 0) return 'Masukkan setidaknya satu nilai siswa.'; break;
            }
            case 'attitude':
                if (!state.attitudeName?.trim()) return 'Isi nama aktivitas sikap terlebih dahulu.';
                if (state.selectedStudentIds.size === 0) return 'Pilih setidaknya satu siswa untuk diberi poin sikap.'; break;
            case 'quiz':
                if (!state.quizInfo.name?.trim() || !state.quizInfo.subject?.trim()) return 'Lengkapi nama dan mata pelajaran aktivitas.';
                if (state.selectedStudentIds.size === 0) return 'Pilih setidaknya satu siswa.'; break;
            case 'violation':
                if (!state.selectedViolationCode?.trim()) return 'Pilih jenis pelanggaran.';
                if (state.selectedStudentIds.size === 0) return 'Pilih setidaknya satu siswa.'; break;
            case 'bulk_report':
            case 'academic_print':
                if (state.selectedStudentIds.size === 0) return 'Pilih setidaknya satu siswa.';
                if (state.mode === 'academic_print' && !state.subjectGradeInfo.subject?.trim()) return 'Pilih mata pelajaran untuk dicetak.'; break;
        }
        return '';
    }, [mutations.isOnline, mutations.isSubmitting, mutations.isCheckingDuplicates, mutations.isExporting, mutations.isDeleting, state.selectedClass, state.mode, state.subjectGradeInfo, isSelectedSemesterLocked, state.validationErrors, gradedCount, state.attitudeName, state.selectedStudentIds, state.quizInfo, state.selectedViolationCode]);

    const isSubmitDisabled = !!submitButtonTooltip;

    const handleSelectAllStudents = (checked: boolean) => {
        const visibleStudentIds = students.map(s => s.id);

        state.setSelectedStudentIds(prev => {
            const next = new Set(prev);
            visibleStudentIds.forEach(id => {
                if (checked) next.add(id);
                else next.delete(id);
            });
            return next;
        });
    };

    const requestClear = () => {
        const kind = state.mode === 'subject_grade' ? 'scores' : 'selection';
        const count = kind === 'scores' ? gradedCount : state.selectedStudentIds.size;
        if (count === 0) return;
        setPendingClearAction({ kind, count });
    };

    const hasUnsavedWorkAcrossModes = () =>
        (state.mode === 'subject_grade' && gradedCount > 0 && (state.isScoresDirty || state.isScoresDirtyRef.current)) ||
        state.hasUnsavedModeDraft;

    const getUnsavedCount = () =>
        state.mode === 'subject_grade'
            ? gradedCount
            : Math.max(state.selectedStudentIds.size, 1);

    const handleBack = () => {
        if (hasUnsavedWorkAcrossModes()) {
            setPendingClearAction({ kind: 'back', count: getUnsavedCount() });
            return;
        }
        state.handleBack();
        if (typeof userSettings?.kkm === 'number') {
            state.setKkm(userSettings.kkm);
        } else {
            hasSeededKkm.current = false;
        }
    };

    // Unsaved scores belong to one assessment context (class, subject,
    // assessment, semester). Switching asks first; the typed scores stay as a
    // draft of the old context and come back when the teacher returns to it.
    const hasUnsavedScores = () => state.mode === 'subject_grade' && (state.isScoresDirty || state.isScoresDirtyRef.current) && gradedCount > 0;

    const handleSubjectGradeInfoChange = (updater: React.SetStateAction<SubjectGradeInfo>) => {
        const next = typeof updater === 'function' ? updater(state.subjectGradeInfo) : updater;
        if (!sameAssessment(next, state.subjectGradeInfo) && hasUnsavedScores()) {
            setPendingClearAction({ kind: 'switch_config', count: gradedCount, nextInfo: next });
            return;
        }
        state.setSubjectGradeInfo(next);
    };

    const handleSelectedClassChange = (classId: string) => {
        if (classId !== state.selectedClass && hasUnsavedWorkAcrossModes()) {
            setPendingClearAction({ kind: 'switch_config', count: getUnsavedCount(), nextClass: classId });
            return;
        }
        state.setSelectedClass(classId);
    };

    /** Drops the restored draft and resets the active mode's form state. */
    const discardRestoredDraft = () => {
        if (state.mode === 'quiz' || state.mode === 'attitude' || state.mode === 'violation') {
            state.clearModeDraft(state.mode);
            state.setSelectedStudentIds(new Set());
            if (state.mode === 'attitude') {
                state.setAttitudeNotes('');
            } else if (state.mode === 'violation') {
                state.setSelectedViolationCode('');
                state.setViolationNotes('');
            }
            toast.info('Draf dibuang.');
            return;
        }
        state.clearSubjectGradeDraft();
        state.setIsScoresDirty(false);
        state.setValidationErrors({});
        state.setScores(serverScores);
        state.setScoreBaseline(data.existingGrades ? serverScores : null);
        toast.info('Draf dibuang. Formulir kembali menampilkan nilai yang tersimpan.');
    };

    // Bumped when a context switch is cancelled, so name inputs that already
    // show the new text reset to the assessment that is still active.
    const [configResetKey, setConfigResetKey] = useState(0);
    const dismissPendingAction = () => {
        if (pendingClearAction?.kind === 'switch_config') setConfigResetKey(k => k + 1);
        setPendingClearAction(null);
    };

    const confirmPendingAction = () => {
        const action = pendingClearAction;
        setPendingClearAction(null);
        if (!action) return;

        if (action.kind === 'back') {
            state.handleBack();
            if (typeof userSettings?.kkm === 'number') {
                state.setKkm(userSettings.kkm);
            } else {
                hasSeededKkm.current = false;
            }
            return;
        }

        if (action.kind === 'switch_config') {
            // The draft of the current context is already stored; switching
            // loads the next context's own draft or its server values.
            if (action.nextClass !== undefined) state.setSelectedClass(action.nextClass);
            if (action.nextInfo) state.setSubjectGradeInfo(action.nextInfo);
            return;
        }

        // Snapshot before clearing so the undo bar can put everything back.
        setUndoSnapshot({
            kind: action.kind,
            count: action.count,
            scores: { ...state.scores },
            selectedStudentIds: Array.from(state.selectedStudentIds),
        });

        if (action.kind === 'scores') state.setScores({});
        else state.setSelectedStudentIds(new Set());
    };

    const handleUndoClear = () => {
        if (!undoSnapshot) return;
        state.setScores(undoSnapshot.scores);
        state.setSelectedStudentIds(new Set(undoSnapshot.selectedStudentIds));
        setUndoSnapshot(null);
        toast.info('Input dikembalikan. Jangan lupa simpan setelah selesai.');
    };

    const handleImport = (importedData: Record<string, unknown>[]) => {
        state.setPendingImportData(importedData.map(row => ({
            name: String(row.name || ''),
            score: row.score !== undefined && row.score !== null ? String(row.score) : ''
        })));
        state.setShowImportModal(false);
    };

    const handleImportConfirm = (mappedScores: Record<string, string>) => {
        const importedScores = { ...state.scores, ...mappedScores };

        // Persist synchronously before React updates state. A service-worker
        // controller change can remount this page immediately after this click.
        state.saveSubjectGradeDraft({
            selectedClass: state.selectedClass,
            subjectGradeInfo: state.subjectGradeInfo,
            scores: importedScores,
            selectedStudentIds: Array.from(state.selectedStudentIds),
        });
        // Route through handleBatchScoreChange so 0-100 validationErrors stay in sync
        // and dirty flag is set atomically.
        state.handleBatchScoreChange(mappedScores);
        state.setPendingImportData(null);

        const invalidCount = Object.values(mappedScores).filter((val) => {
            if (!val || val.trim() === '') return false;
            const num = Number(val.trim().replace(',', '.'));
            return Number.isNaN(num) || num < 0 || num > 100;
        }).length;

        if (invalidCount > 0) {
            toast.warning(`${Object.keys(mappedScores).length} nilai diterapkan, tetapi ${invalidCount} nilai tidak valid (harus 0-100). Perbaiki yang bertanda merah sebelum menyimpan.`);
        } else {
            toast.success(`Berhasil memproses dan menerapkan ${Object.keys(mappedScores).length} nilai siswa. Klik Simpan untuk menyimpannya ke database.`);
        }
    };

    const handleDeleteConfirmClick = () => {
        if (mutations.confirmDeleteText === 'HAPUS') {
            mutations.handleConfirmDelete();
            mutations.setConfirmDeleteText('');
        } else {
            toast.error('Konfirmasi tidak valid. Ketik HAPUS dengan benar.');
        }
    };

    const availableAcademicAssessments = useMemo(() => {
        return (data.assessmentNames || [])
            .filter(name => state.academicPrintCategory === 'sas' ? isSasAssessmentName(name) : !isSasAssessmentName(name))
            .sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));
    }, [data.assessmentNames, state.academicPrintCategory]);

    // When entering academic_print or changing class/subject/semester/category:
    // default to '__ALL__' when multiple PH/SAS assessments exist so all PH columns show at once,
    // or default to the single assessment when only 1 exists.
    const lastAutoSelectKeyRef = useRef<string>('');
    const { setAcademicPrintAssessment } = state;
    useEffect(() => {
        if (state.mode !== 'academic_print') return;
        const key = `${state.selectedClass}|${state.subjectGradeInfo.subject}|${state.subjectGradeInfo.semester}|${state.academicPrintCategory}`;
        if (availableAcademicAssessments.length === 0) return;

        const isCurrentValid =
            state.academicPrintAssessment === '__ALL__' ||
            availableAcademicAssessments.includes(state.academicPrintAssessment);

        if (lastAutoSelectKeyRef.current !== key || !isCurrentValid) {
            lastAutoSelectKeyRef.current = key;
            if (availableAcademicAssessments.length > 1) {
                if (state.academicPrintAssessment !== '__ALL__' && !availableAcademicAssessments.includes(state.academicPrintAssessment)) {
                    setAcademicPrintAssessment('__ALL__');
                }
            } else {
                if (state.academicPrintAssessment !== availableAcademicAssessments[0]) {
                    setAcademicPrintAssessment(availableAcademicAssessments[0]);
                }
            }
        }
    }, [
        state.mode,
        state.selectedClass,
        state.subjectGradeInfo.subject,
        state.subjectGradeInfo.semester,
        state.academicPrintCategory,
        state.academicPrintAssessment,
        setAcademicPrintAssessment,
        availableAcademicAssessments,
    ]);

    const resolvedKatrolAssessment = useMemo(() => {
        if (state.academicPrintAssessment === '__ALL__' && availableAcademicAssessments.length > 1) {
            return '__ALL__';
        }
        if (state.academicPrintAssessment && state.academicPrintAssessment !== '__ALL__') {
            return state.academicPrintAssessment;
        }
        return availableAcademicAssessments[0] || (state.academicPrintCategory === 'sas' ? 'SAS' : 'PH 1');
    }, [state.academicPrintAssessment, availableAcademicAssessments, state.academicPrintCategory]);

    const academicKatrolScoresByAssessment = useMemo(() => {
        const result: Record<string, Record<string, string>> = {};
        if (state.mode !== 'academic_print' || !data.subjectAllGrades) return result;
        availableAcademicAssessments.forEach(assessName => {
            const targetRows = dedupeAcademicRecords(
                data.subjectAllGrades!.filter(r => (r.assessment_name || '') === assessName)
            );
            const map: Record<string, string> = {};
            targetRows.forEach(r => {
                map[r.student_id] = String(r.score);
            });
            result[assessName] = map;
        });
        return result;
    }, [state.mode, data.subjectAllGrades, availableAcademicAssessments]);

    const academicKatrolScores = useMemo(() => {
        if (resolvedKatrolAssessment === '__ALL__') {
            const first = availableAcademicAssessments[0];
            return first ? (academicKatrolScoresByAssessment[first] || {}) : {};
        }
        return academicKatrolScoresByAssessment[resolvedKatrolAssessment] || {};
    }, [resolvedKatrolAssessment, availableAcademicAssessments, academicKatrolScoresByAssessment]);

    const handleGoToAcademicPrint = () => {
        if (state.subjectGradeInfo.assessment_name) {
            const isSas = isSasAssessmentName(state.subjectGradeInfo.assessment_name);
            state.setAcademicPrintCategory(isSas ? 'sas' : 'ph');
            state.setAcademicPrintAssessment(state.subjectGradeInfo.assessment_name);
        }
        state.setMode('academic_print');
        state.setStep(2);
    };

    const handleApplyKatrolToDatabase = async (finalScores: Record<string, string>) => {
        if (isApplyingKatrolRef.current) return;
        if (!user) {
            toast.error('Sesi login tidak ditemukan.');
            return;
        }
        if (isSelectedSemesterLocked) {
            toast.warning('Semester ini sudah dikunci. Nilai katrol tidak bisa disimpan.');
            return;
        }
        if (!state.subjectGradeInfo.subject?.trim() || !resolvedKatrolAssessment) {
            toast.warning('Pilih mata pelajaran dan penilaian terlebih dahulu.');
            return;
        }
        const filledCount = Object.values(finalScores).filter(v => v && v.trim() !== '').length;
        if (filledCount === 0) {
            toast.warning('Tidak ada nilai untuk disimpan.');
            return;
        }

        isApplyingKatrolRef.current = true;
        try {
            const existingForTarget = (data.subjectAllGrades || []).filter(
                r => (r.assessment_name || '') === resolvedKatrolAssessment
            );

            const message = await executeSubjectGradeMutation({
                user,
                subjectGradeInfo: {
                    subject: state.subjectGradeInfo.subject,
                    assessment_name: resolvedKatrolAssessment,
                    notes: state.subjectGradeInfo.notes || `Hasil Katrol (${resolvedKatrolAssessment})`,
                    semester: state.subjectGradeInfo.semester,
                },
                scores: finalScores,
                validationErrors: {},
                gradedCount: filledCount,
                existingGrades: existingForTarget,
                baselineScores: academicKatrolScores,
                overwriteConflicts: true,
            });

            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['existingGrades'] }),
                queryClient.invalidateQueries({ queryKey: ['subjectAllGrades'] }),
                queryClient.invalidateQueries({ queryKey: ['assessmentNames'] }),
            ]);
            toast.success(`${message} (${resolvedKatrolAssessment})`);
        } finally {
            isApplyingKatrolRef.current = false;
        }
    };

    const handleApplyMultiKatrolToDatabase = async (
        finalScoresByAssessment: Record<string, Record<string, string>>
    ) => {
        if (isApplyingKatrolRef.current) return;
        if (!user) {
            toast.error('Sesi login tidak ditemukan.');
            return;
        }
        if (isSelectedSemesterLocked) {
            toast.warning('Semester ini sudah dikunci. Nilai katrol tidak bisa disimpan.');
            return;
        }
        if (!state.subjectGradeInfo.subject?.trim()) {
            toast.warning('Pilih mata pelajaran terlebih dahulu.');
            return;
        }

        const entries = Object.entries(finalScoresByAssessment).filter(([, assessScores]) =>
            Object.values(assessScores || {}).some(v => v && v.trim() !== '')
        );
        if (entries.length === 0) {
            toast.warning('Tidak ada nilai untuk disimpan.');
            return;
        }

        isApplyingKatrolRef.current = true;
        try {
            const savedNames: string[] = [];
            for (const [assessName, assessScores] of entries) {
                const filledCount = Object.values(assessScores).filter(v => v && v.trim() !== '').length;
                if (filledCount === 0) continue;

                const existingForTarget = (data.subjectAllGrades || []).filter(
                    r => (r.assessment_name || '') === assessName
                );

                await executeSubjectGradeMutation({
                    user,
                    subjectGradeInfo: {
                        subject: state.subjectGradeInfo.subject,
                        assessment_name: assessName,
                        notes: state.subjectGradeInfo.notes || `Hasil Katrol (${assessName})`,
                        semester: state.subjectGradeInfo.semester,
                    },
                    scores: assessScores,
                    validationErrors: {},
                    gradedCount: filledCount,
                    existingGrades: existingForTarget,
                    baselineScores: academicKatrolScoresByAssessment[assessName],
                    overwriteConflicts: true,
                });
                savedNames.push(assessName);
            }

            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['existingGrades'] }),
                queryClient.invalidateQueries({ queryKey: ['subjectAllGrades'] }),
                queryClient.invalidateQueries({ queryKey: ['assessmentNames'] }),
            ]);

            if (savedNames.length > 0) {
                toast.success(`Berhasil menyimpan nilai katrol untuk ${savedNames.length} penilaian (${savedNames.join(', ')}).`);
            }
        } finally {
            isApplyingKatrolRef.current = false;
        }
    };

    const currentCard = actionCards.find(c => c.mode === state.mode);

    return {
        step: state.step,
        mode: state.mode,
        handleModeSelect: state.handleModeSelect,
        handleBack,
        currentCard,
        // config panel
        isConfigOpen: state.isConfigOpen,
        setIsConfigOpen: state.setIsConfigOpen,
        selectedClass: state.selectedClass,
        setSelectedClass: handleSelectedClassChange,
        classes: data.classes,
        isLoadingClasses: data.isLoadingClasses,
        quizInfo: state.quizInfo,
        setQuizInfo: state.setQuizInfo,
        subjectGradeInfo: state.subjectGradeInfo,
        setSubjectGradeInfo: handleSubjectGradeInfoChange,
        kkm: state.kkm,
        // Debounced setter that also persists KKM to the teacher's settings.
        setKkm: handleKkmChange,
        pendingClearAction,
        confirmPendingAction,
        dismissPendingAction,
        configResetKey,
        requestClear,
        undoSnapshot,
        handleUndoClear,
        attitudeDate: state.attitudeDate,
        setAttitudeDate: state.setAttitudeDate,
        attitudeCategory: state.attitudeCategory,
        setAttitudeCategory: state.setAttitudeCategory,
        attitudeName: state.attitudeName,
        setAttitudeName: state.setAttitudeName,
        attitudePoints: state.attitudePoints,
        setAttitudePoints: state.setAttitudePoints,
        attitudeNotes: state.attitudeNotes,
        setAttitudeNotes: state.setAttitudeNotes,
        attitudePredicates: state.attitudePredicates,
        setAttitudePredicates: state.setAttitudePredicates,
        handleAttitudePredicateChange: state.handleAttitudePredicateChange,
        handleQuickFillAttitude: state.handleQuickFillAttitude,
        attitudeFilledCount,
        existingAttitudeRecords: data.existingAttitudeRecords,
        isLoadingAttitude: data.isLoadingAttitude,
        isCustomSubject: state.isCustomSubject,
        setIsCustomSubject: state.setIsCustomSubject,
        academicPrintCategory: state.academicPrintCategory,
        setAcademicPrintCategory: state.setAcademicPrintCategory,
        academicPrintAssessment: state.academicPrintAssessment,
        setAcademicPrintAssessment: state.setAcademicPrintAssessment,
        availableAcademicAssessments,
        resolvedKatrolAssessment,
        academicKatrolScores,
        academicKatrolScoresByAssessment,
        handleGoToAcademicPrint,
        handleApplyKatrolToDatabase,
        handleApplyMultiKatrolToDatabase,
        subjectAllGrades: data.subjectAllGrades,
        uniqueSubjects: data.uniqueSubjects,
        selectedViolationCode: state.selectedViolationCode,
        setSelectedViolationCode: state.setSelectedViolationCode,
        violationDate: state.violationDate,
        setViolationDate: state.setViolationDate,
        violationNotes: state.violationNotes,
        setViolationNotes: state.setViolationNotes,
        noteMethod: state.noteMethod,
        setNoteMethod: state.setNoteMethod,
        templateNote: state.templateNote,
        setTemplateNote: state.setTemplateNote,
        assessmentNames: data.assessmentNames,
        pasteData: state.pasteData,
        setPasteData: state.setPasteData,
        isParsing: mutations.isParsing,
        handleAiParse: mutations.handleAiParse,
        isOnline: mutations.isOnline,
        showImportModal: state.showImportModal,
        setShowImportModal: state.setShowImportModal,
        // student list
        searchTerm: state.searchTerm,
        setSearchTerm: state.setSearchTerm,
        filterOptions,
        studentFilter: state.studentFilter,
        setStudentFilter: state.setStudentFilter,
        isLoadingStudents: data.isLoadingStudents,
        studentsError: data.studentsError,
        students,
        isAllSelected,
        handleSelectAllStudents,
        selectedStudentIds: state.selectedStudentIds,
        handleStudentSelect: state.handleStudentSelect,
        scores: state.scores,
        handleScoreChange: state.handleScoreChange,
        handleBatchScoreChange: state.handleBatchScoreChange,
        onScoreFieldFocus: setFocusedStudentId,
        existingGrades: data.existingGrades,
        filteredExistingGrades,
        // footer
        summaryText,
        gradedCount,
        setScores: state.setScores,
        setSelectedStudentIds: state.setSelectedStudentIds,
        isExporting: mutations.isExporting,
        exportProgress: mutations.exportProgress,
        handleSubmit: mutations.handleSubmit,
        isSubmitDisabled,
        submitButtonTooltip,
        isSubmitting: mutations.isSubmitting,
        isCheckingDuplicates: mutations.isCheckingDuplicates,
        isDeleting: mutations.isDeleting,
        onDeleteSelected: () => {
            if (isSelectedSemesterLocked) {
                toast.warning('Semester ini sudah dikunci. Nilai tidak bisa dihapus.');
                return;
            }
            mutations.handleDeleteSelected();
        },
        studentsData: data.studentsData,
        existingViolations: data.existingViolations,
        isLoadingViolations: data.isLoadingViolations,
        existingQuizPoints: data.existingQuizPoints,
        isLoadingQuizPoints: data.isLoadingQuizPoints,
        // chart modal
        showChartModal: state.showChartModal,
        setShowChartModal: state.setShowChartModal,
        // delete modal
        confirmDeleteModal: mutations.confirmDeleteModal,
        setConfirmDeleteModal: mutations.setConfirmDeleteModal,
        confirmDeleteText: mutations.confirmDeleteText,
        setConfirmDeleteText: mutations.setConfirmDeleteText,
        handleDeleteConfirmClick,
        // import modal
        handleImport,
        handleImportConfirm,
        pendingImportData: state.pendingImportData,
        setPendingImportData: state.setPendingImportData,
        validationErrors: state.validationErrors,
        bypassDuplicateGuard: state.bypassDuplicateGuard,
        setBypassDuplicateGuard: state.setBypassDuplicateGuard,
        // duplicate detection (violation / quiz / attitude)
        duplicateList: mutations.duplicateList,
        showDuplicateDialog: mutations.showDuplicateDialog,
        setShowDuplicateDialog: mutations.setShowDuplicateDialog,
        onHandleSubmit: async () => {
            if (state.mode === 'subject_grade' && !mutations.isOnline) {
                if (!isSubmitDisabled) queueOfflineSave();
                return;
            }
            // Guard against multi-clicks/double-taps while duplicate check or submission is in-flight
            if (isSubmittingOrCheckingRef.current || mutations.isSubmitting || mutations.isCheckingDuplicates) {
                return;
            }

            const needsDuplicatePreview =
                mutations.isOnline && (
                    (state.mode === 'violation' && !!state.selectedViolationCode?.trim()) ||
                    (state.mode === 'quiz' && !!state.quizInfo.name?.trim() && !!state.quizInfo.subject?.trim()) ||
                    (state.mode === 'attitude' && !!state.attitudeName?.trim())
                );

            isSubmittingOrCheckingRef.current = true;
            try {
                if (needsDuplicatePreview) {
                    await mutations.checkDuplicates(() => {
                        mutations.handleSubmit();
                    });
                } else {
                    await Promise.resolve(mutations.handleSubmit());
                }
            } finally {
                isSubmittingOrCheckingRef.current = false;
            }
        },
        isScoresDirty: state.isScoresDirty,
        setIsScoresDirty: state.setIsScoresDirty,
        restoredDraft: state.restoredDraft,
        discardRestoredDraft,
        scoreChangeSummary,
        isSelectedSemesterLocked,
        offlineSaveState,
        offlineSaveMessage: draftMeta?.needsReview?.reason === 'error' ? draftMeta.needsReview.message ?? null : null,
        isQueuedSaveCurrent,
        gradeConflicts: mutations.gradeConflicts,
        dismissGradeConflicts: mutations.dismissGradeConflicts,
        overwriteGradeConflicts: mutations.overwriteGradeConflicts,
        acceptServerGrades: mutations.acceptServerGrades,
        saveSubjectGradeDraft: state.saveSubjectGradeDraft,
        clearSubjectGradeDraft: state.clearSubjectGradeDraft,
    };
}
