import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSemester } from '../../../../contexts/SemesterContext';
import { useAuth } from '../../../../hooks/useAuth';
import { InputMode, Step, StudentFilter } from '../types';
import { schoolDate } from '../../../../utils/reminderDates';
import {
    SubjectGradeDraft,
    getSubjectGradeContextKey,
    readLatestSubjectGradeDraft,
    readSubjectGradeDraft,
    removeSubjectGradeDraft,
    writeSubjectGradeDraft,
} from '../../../../utils/subjectGradeDraftStorage';
import {
    DraftableMassInputMode,
    MassInputModeDraft,
    hasMeaningfulModeDraft,
    isDraftableMassInputMode,
    readLatestMassInputModeDraft,
    readMassInputModeDraft,
    removeMassInputModeDraft,
    writeMassInputModeDraft,
} from '../../../../utils/massInputModeDraftStorage';

export type { SubjectGradeDraft };

/** A draft put back into the form, shown so the teacher can keep or discard it. */
export interface RestoredDraftInfo {
    savedAt: string | null;
    count: number;
    mode?: InputMode;
    label?: string;
}

const countFilledScores = (scores: Record<string, string>) =>
    Object.values(scores).filter(score => score && score.trim() !== '').length;

const buildModeRestoredDraftInfo = (draft: MassInputModeDraft): RestoredDraftInfo => {
    if (draft.mode === 'quiz') {
        const label = [draft.quizInfo.name, draft.quizInfo.subject].filter(Boolean).join(' • ');
        return { savedAt: draft.savedAt ?? null, count: draft.selectedStudentIds.length, mode: 'quiz', label };
    }
    if (draft.mode === 'attitude') {
        return {
            savedAt: draft.savedAt ?? null,
            count: draft.selectedStudentIds.length,
            mode: 'attitude',
            label: draft.attitudeName || draft.attitudeCategory,
        };
    }
    return {
        savedAt: draft.savedAt ?? null,
        count: draft.selectedStudentIds.length,
        mode: 'violation',
        label: draft.selectedViolationCode || undefined,
    };
};

type InitialDraftResolution =
    | { kind: 'subject_grade'; draft: SubjectGradeDraft }
    | { kind: 'mode'; draft: MassInputModeDraft }
    | null;

const resolveInitialDraft = (
    userId: string | null,
    activeSemesterId?: string | null,
): InitialDraftResolution => {
    const rawGrade = readLatestSubjectGradeDraft(userId);
    const gradeMatchesSemester = !activeSemesterId
        || !rawGrade?.subjectGradeInfo.semester
        || rawGrade.subjectGradeInfo.semester === activeSemesterId;
    const gradeDraft = rawGrade && gradeMatchesSemester && countFilledScores(rawGrade.scores) > 0
        ? rawGrade
        : null;
    const modeDraft = readLatestMassInputModeDraft(userId);

    if (gradeDraft && modeDraft) {
        const gradeTime = Date.parse(gradeDraft.savedAt || '0') || 0;
        const modeTime = Date.parse(modeDraft.savedAt || '0') || 0;
        return modeTime > gradeTime
            ? { kind: 'mode', draft: modeDraft }
            : { kind: 'subject_grade', draft: gradeDraft };
    }
    if (gradeDraft) return { kind: 'subject_grade', draft: gradeDraft };
    if (modeDraft) return { kind: 'mode', draft: modeDraft };
    return null;
};

export function useMassInputState() {
    const { activeSemester } = useSemester();
    const { user } = useAuth();
    const userId = user?.id ?? null;
    const location = useLocation();
    const navigate = useNavigate();
    const [initialResolution] = useState<InitialDraftResolution>(() => resolveInitialDraft(userId, activeSemester?.id));
    const initialDraft = initialResolution?.kind === 'subject_grade' ? initialResolution.draft : null;
    const initialModeDraft = initialResolution?.kind === 'mode' ? initialResolution.draft : null;

    const [isScoresDirty, setIsScoresDirtyState] = useState<boolean>(() => Boolean(initialDraft));
    const isScoresDirtyRef = useRef(isScoresDirty);
    // Render-phase context resets only update state; keep the ref in step so
    // the server sync never treats a restored draft as clean.
    useEffect(() => {
        isScoresDirtyRef.current = isScoresDirty;
    }, [isScoresDirty]);

    /** Server scores the form started from; null until they are known. */
    const [scoreBaseline, setScoreBaseline] = useState<Record<string, string> | null>(() => initialDraft?.baseline ?? null);
    const scoreBaselineRef = useRef(scoreBaseline);
    useEffect(() => {
        scoreBaselineRef.current = scoreBaseline;
    }, [scoreBaseline]);
    const [restoredDraft, setRestoredDraft] = useState<RestoredDraftInfo | null>(() => {
        if (initialDraft) {
            return { savedAt: initialDraft.savedAt ?? null, count: countFilledScores(initialDraft.scores), mode: 'subject_grade' };
        }
        if (initialModeDraft) {
            return buildModeRestoredDraftInfo(initialModeDraft);
        }
        return null;
    });

    const [step, setStep] = useState<Step>(() => (initialDraft || initialModeDraft) ? 2 : 1);
    const [mode, setMode] = useState<InputMode | null>(() => {
        if (initialDraft) return 'subject_grade';
        if (initialModeDraft) return initialModeDraft.mode;
        return null;
    });
    const [selectedClass, setSelectedClass] = useState(() => initialDraft?.selectedClass || initialModeDraft?.selectedClass || '');
    const [prevClass, setPrevClass] = useState(selectedClass);
    const [prevMode, setPrevMode] = useState(mode);
    const [quizInfo, setQuizInfo] = useState<{ name: string; category?: string; subject: string; date: string; points: number; max_points: number }>(() =>
        initialModeDraft?.mode === 'quiz'
            ? initialModeDraft.quizInfo
            : {
                name: 'Aktif bertanya di kelas',
                category: 'bertanya',
                subject: '',
                date: schoolDate(),
                points: 1,
                max_points: 1,
            }
    );
    const [subjectGradeInfo, setSubjectGradeInfo] = useState(() => initialDraft?.subjectGradeInfo || { subject: '', assessment_name: '', notes: '', semester: '' });
    const [prevAssessmentKey, setPrevAssessmentKey] = useState(() =>
        getSubjectGradeContextKey(initialDraft?.selectedClass || '', initialDraft?.subjectGradeInfo || { subject: '', assessment_name: '', notes: '', semester: '' })
    );
    const [kkm, setKkm] = useState(75);
    const [attitudeDate, setAttitudeDate] = useState(() => initialModeDraft?.mode === 'attitude' ? initialModeDraft.attitudeDate : schoolDate());
    const [attitudeCategory, setAttitudeCategory] = useState(() => initialModeDraft?.mode === 'attitude' ? initialModeDraft.attitudeCategory : 'Adab & Akhlak');
    const [attitudeName, setAttitudeName] = useState(() => initialModeDraft?.mode === 'attitude' ? initialModeDraft.attitudeName : 'Adab & Kesantunan');
    const [attitudePoints, setAttitudePoints] = useState(() => initialModeDraft?.mode === 'attitude' ? initialModeDraft.attitudePoints : 1);
    const [attitudeNotes, setAttitudeNotes] = useState(() => initialModeDraft?.mode === 'attitude' ? initialModeDraft.attitudeNotes : '');
    const [attitudePredicates, setAttitudePredicates] = useState<Record<string, { spiritual: string; social: string }>>(() => ({}));
    const [scores, setScores] = useState<Record<string, string>>(() => initialDraft?.scores || {});
    const [pasteData, setPasteData] = useState('');
    const [selectedViolationCode, setSelectedViolationCode] = useState(() => initialModeDraft?.mode === 'violation' ? initialModeDraft.selectedViolationCode : '');
    const [violationDate, setViolationDate] = useState(() => initialModeDraft?.mode === 'violation' ? initialModeDraft.violationDate : schoolDate());
    const [violationNotes, setViolationNotes] = useState(() => initialModeDraft?.mode === 'violation' ? initialModeDraft.violationNotes : '');
    const [selectedStudentIds, setSelectedStudentIds] = useState(() => new Set<string>(initialDraft?.selectedStudentIds || initialModeDraft?.selectedStudentIds || []));
    const [searchTerm, setSearchTerm] = useState('');
    const [studentFilter, setStudentFilter] = useState<StudentFilter>('all');
    const [noteMethod, setNoteMethod] = useState<'ai' | 'template'>('ai');
    const [templateNote, setTemplateNote] = useState('Ananda [Nama Siswa] menunjukkan perkembangan yang baik semester ini. Terus tingkatkan semangat belajar dan jangan ragu bertanya jika ada kesulitan.');
    const [validationErrors, setValidationErrors] = useState<Record<string, string>>(() => initialDraft?.validationErrors || {});
    const [isConfigOpen, setIsConfigOpen] = useState(true);
    const [isCustomSubject, setIsCustomSubject] = useState(false);
    const [academicPrintCategory, setAcademicPrintCategory] = useState<'ph' | 'sas'>('ph');
    const [academicPrintAssessment, setAcademicPrintAssessment] = useState<string>('__ALL__');
    const [showImportModal, setShowImportModal] = useState(false);
    const [showChartModal, setShowChartModal] = useState(false);
    const [bypassDuplicateGuard, setBypassDuplicateGuard] = useState(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [pendingImportData, setPendingImportData] = useState<any[] | null>(null);

    const hasUnsavedModeDraft = isDraftableMassInputMode(mode) && (
        selectedStudentIds.size > 0 ||
        (mode === 'attitude' && Boolean(selectedClass) && attitudeNotes.trim().length > 0) ||
        (mode === 'violation' && Boolean(selectedClass) && (violationNotes.trim().length > 0 || selectedViolationCode.trim().length > 0))
    );
    const hasUnsavedModeDraftRef = useRef(hasUnsavedModeDraft);
    useEffect(() => {
        hasUnsavedModeDraftRef.current = hasUnsavedModeDraft;
    }, [hasUnsavedModeDraft]);

    // Warn before unload if there are unsaved changes
    useEffect(() => {
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            if (isScoresDirtyRef.current || hasUnsavedModeDraftRef.current) {
                e.preventDefault();
                e.returnValue = 'Anda memiliki data yang belum disimpan. Apakah Anda yakin ingin keluar?';
                return e.returnValue;
            }
        };

        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, []);

    // Set default semester when active semester loads
    useEffect(() => {
        if (activeSemester && !subjectGradeInfo.semester) {
            const timer = setTimeout(() => setSubjectGradeInfo(prev => ({ ...prev, semester: activeSemester.id })), 0);
            return () => clearTimeout(timer);
        }
    }, [activeSemester, subjectGradeInfo.semester]);

    // Prefill from router navigation state
    useEffect(() => {
        const prefill = location.state?.prefill;
        if (prefill) {
            const { mode: preMode, classId, subject, assessment_name, notes, semester } = prefill;
            const timer = setTimeout(() => {
                if (preMode) { setMode(preMode === 'form' ? 'subject_grade' : preMode); setStep(2); }
                if (classId) setSelectedClass(classId);
                if (subject || assessment_name || notes || semester) {
                    setSubjectGradeInfo(prev => ({
                        ...prev,
                        subject: subject || prev.subject,
                        assessment_name: assessment_name || prev.assessment_name, notes: notes ?? prev.notes, semester: semester || prev.semester,
                    }));
                }
                navigate(location.pathname, { replace: true, state: {} });
            }, 0);
            return () => clearTimeout(timer);
        }
    }, [location.state?.prefill, navigate, location.pathname]);

    // Reset student selection / scores when class changes.
    // Adjusted during render rather than in an effect: React re-renders with
    // the corrected state before painting, so the stale selection is never
    // shown and no extra commit is wasted.
    if (prevClass !== selectedClass) {
        setPrevClass(selectedClass);
        setSelectedStudentIds(new Set());
        setScores({});
        setAttitudePredicates({});
        setSearchTerm('');
        setStudentFilter('all');
        setBypassDuplicateGuard(false);
        setIsScoresDirtyState(false);
        setRestoredDraft(null);
    }

    // When the assessment context changes in subject_grade mode, bring back the
    // draft saved for that context, or start empty so the server sync fills it.
    // Exception: if the key changed solely because an empty semester was auto-filled
    // with activeSemester.id and no draft exists yet for the filled key, keep the
    // just-restored or typed scores instead of wiping them.
    const currentAssessmentKey = getSubjectGradeContextKey(selectedClass, subjectGradeInfo);
    if (prevAssessmentKey !== currentAssessmentKey) {
        const [prevCls = '', prevSubj = '', prevAssess = '', prevSem = ''] = prevAssessmentKey.split('::');
        const isOnlySemesterAutoFill =
            prevCls === selectedClass &&
            prevSubj === subjectGradeInfo.subject &&
            prevAssess === subjectGradeInfo.assessment_name &&
            prevSem === '' &&
            subjectGradeInfo.semester !== '';
        setPrevAssessmentKey(currentAssessmentKey);
        if (mode === 'subject_grade') {
            const draft = readSubjectGradeDraft(userId, currentAssessmentKey);
            const filled = draft ? countFilledScores(draft.scores) : 0;
            if (draft && filled > 0) {
                setScores(draft.scores);
                setValidationErrors(draft.validationErrors || {});
                setScoreBaseline(draft.baseline ?? null);
                setIsScoresDirtyState(true);
                setRestoredDraft({ savedAt: draft.savedAt ?? null, count: filled, mode: 'subject_grade' });
            } else if (!isOnlySemesterAutoFill) {
                setScores({});
                setValidationErrors({});
                setScoreBaseline(null);
                setIsScoresDirtyState(false);
                setRestoredDraft(null);
            }
        }
    }

    // Reset filter when mode changes
    if (prevMode !== mode) {
        setPrevMode(mode);
        setAttitudePredicates({});
        setStudentFilter('all');
        setBypassDuplicateGuard(false);
    }

    /** Removes the draft of the current (or given) context, e.g. after it was saved. */
    const clearSubjectGradeDraft = useCallback((contextKey?: string) => {
        removeSubjectGradeDraft(userId, contextKey ?? currentAssessmentKey);
        setRestoredDraft(null);
    }, [userId, currentAssessmentKey]);

    /** Removes the device-local draft for quiz, attitude, or violation mode. */
    const clearModeDraft = useCallback((targetMode?: DraftableMassInputMode) => {
        const resolved = targetMode ?? (isDraftableMassInputMode(mode) ? mode : undefined);
        if (!resolved) return;
        removeMassInputModeDraft(userId, resolved);
        setRestoredDraft(prev => (prev?.mode === resolved ? null : prev));
    }, [userId, mode]);

    const saveSubjectGradeDraft = useCallback((draft: Omit<SubjectGradeDraft, 'baseline' | 'savedAt'>) => {
        writeSubjectGradeDraft(userId, { ...draft, baseline: scoreBaselineRef.current });
    }, [userId]);

    /**
     * Offline Simpan: stores the current scores as a pending save on this
     * context's draft. useQueuedGradeSync sends it once the device is online.
     */
    const queueSubjectGradeDraft = useCallback((label: string) => {
        writeSubjectGradeDraft(userId, {
            selectedClass,
            subjectGradeInfo,
            kkm,
            scores,
            baseline: scoreBaseline,
            selectedStudentIds: Array.from(selectedStudentIds),
            validationErrors,
            queued: { at: new Date().toISOString(), scores: { ...scores }, label },
            needsReview: undefined,
        });
    }, [userId, selectedClass, subjectGradeInfo, kkm, scores, scoreBaseline, selectedStudentIds, validationErrors]);

    // Auto-save draft when values change in subject_grade mode
    useEffect(() => {
        if (mode !== 'subject_grade' || !isScoresDirty) return;
        // Every typed score was cleared: an old draft must not bring them back.
        if (countFilledScores(scores) === 0) {
            removeSubjectGradeDraft(userId, getSubjectGradeContextKey(selectedClass, subjectGradeInfo));
            return;
        }

        writeSubjectGradeDraft(userId, {
            selectedClass,
            subjectGradeInfo,
            kkm,
            scores,
            baseline: scoreBaseline,
            selectedStudentIds: Array.from(selectedStudentIds),
            validationErrors,
        });
    }, [userId, mode, isScoresDirty, selectedClass, subjectGradeInfo, kkm, scores, scoreBaseline, selectedStudentIds, validationErrors]);

    // Auto-save draft for quiz, attitude, and violation modes
    useEffect(() => {
        if (!isDraftableMassInputMode(mode)) return;
        const selectedIds = Array.from(selectedStudentIds);
        let draft: MassInputModeDraft;
        if (mode === 'quiz') {
            draft = {
                mode: 'quiz',
                selectedClass,
                quizInfo,
                selectedStudentIds: selectedIds,
            };
        } else if (mode === 'attitude') {
            draft = {
                mode: 'attitude',
                selectedClass,
                attitudeDate,
                attitudeCategory,
                attitudeName,
                attitudePoints,
                attitudeNotes,
                selectedStudentIds: selectedIds,
            };
        } else {
            draft = {
                mode: 'violation',
                selectedClass,
                selectedViolationCode,
                violationDate,
                violationNotes,
                selectedStudentIds: selectedIds,
            };
        }

        if (!hasMeaningfulModeDraft(draft)) {
            removeMassInputModeDraft(userId, mode);
            return;
        }
        writeMassInputModeDraft(userId, draft);
    }, [
        userId,
        mode,
        selectedClass,
        selectedStudentIds,
        quizInfo,
        attitudeDate,
        attitudeCategory,
        attitudeName,
        attitudePoints,
        attitudeNotes,
        selectedViolationCode,
        violationDate,
        violationNotes,
    ]);

    const activeSemesterId = activeSemester?.id;
    const handleModeSelect = useCallback((selectedMode: InputMode) => {
        if (selectedMode === 'subject_grade') {
            const draft = readLatestSubjectGradeDraft(userId);
            const draftMatchesSemester = !activeSemesterId
                || !draft?.subjectGradeInfo.semester
                || draft.subjectGradeInfo.semester === activeSemesterId;
            const filled = draft && draftMatchesSemester ? countFilledScores(draft.scores) : 0;
            if (draft && filled > 0) {
                setSelectedClass(draft.selectedClass);
                setPrevClass(draft.selectedClass);
                setSubjectGradeInfo(draft.subjectGradeInfo);
                setPrevAssessmentKey(getSubjectGradeContextKey(draft.selectedClass, draft.subjectGradeInfo));
                setKkm(draft.kkm || 75);
                setScores(draft.scores);
                setScoreBaseline(draft.baseline ?? null);
                setValidationErrors(draft.validationErrors || {});
                setRestoredDraft({ savedAt: draft.savedAt ?? null, count: filled, mode: 'subject_grade' });
                setMode('subject_grade');
                setPrevMode('subject_grade');
                setStep(2);
                isScoresDirtyRef.current = true;
                setIsScoresDirtyState(true);
                return;
            }
        }
        if (isDraftableMassInputMode(selectedMode)) {
            const modeDraft = readMassInputModeDraft(userId, selectedMode);
            if (modeDraft && hasMeaningfulModeDraft(modeDraft)) {
                setSelectedClass(modeDraft.selectedClass);
                setPrevClass(modeDraft.selectedClass);
                setSelectedStudentIds(new Set(modeDraft.selectedStudentIds));
                if (modeDraft.mode === 'quiz') {
                    setQuizInfo(modeDraft.quizInfo);
                } else if (modeDraft.mode === 'attitude') {
                    setAttitudeDate(modeDraft.attitudeDate);
                    setAttitudeCategory(modeDraft.attitudeCategory);
                    setAttitudeName(modeDraft.attitudeName);
                    setAttitudePoints(modeDraft.attitudePoints);
                    setAttitudeNotes(modeDraft.attitudeNotes);
                } else {
                    setSelectedViolationCode(modeDraft.selectedViolationCode);
                    setViolationDate(modeDraft.violationDate);
                    setViolationNotes(modeDraft.violationNotes);
                }
                setRestoredDraft(buildModeRestoredDraftInfo(modeDraft));
                setMode(selectedMode);
                setPrevMode(selectedMode);
                setStep(2);
                setIsCustomSubject(false);
                return;
            }
        }
        setRestoredDraft(null);
        setMode(selectedMode);
        setStep(2);
        setIsCustomSubject(false);
    }, [userId, activeSemesterId]);

    const handleBack = useCallback(() => {
        // Leaving was confirmed, so the typed scores/selections of this context are discarded.
        // Drafts of other assessments/modes stay available.
        if (mode === 'subject_grade') clearSubjectGradeDraft();
        if (isDraftableMassInputMode(mode)) clearModeDraft(mode);
        setScoreBaseline(null);
        setRestoredDraft(null);
        setStep(1);
        setMode(null);
        setSelectedClass('');
        setScores({});
        setQuizInfo({ name: 'Aktif bertanya di kelas', category: 'bertanya', subject: '', date: schoolDate(), points: 1, max_points: 1 });
        setSubjectGradeInfo({ subject: '', assessment_name: '', notes: '', semester: '' });
        setKkm(75);
        setAttitudeDate(schoolDate());
        setAttitudeCategory('Adab & Akhlak');
        setAttitudeName('Adab & Kesantunan');
        setAttitudePoints(1);
        setAttitudeNotes('');
        setAttitudePredicates({});
        setPasteData('');
        setSelectedViolationCode('');
        setViolationDate(schoolDate());
        setViolationNotes('');
        setSelectedStudentIds(new Set()); setSearchTerm(''); setStudentFilter('all');
        setValidationErrors({}); setNoteMethod('ai');
        setTemplateNote('Ananda [Nama Siswa] menunjukkan perkembangan yang baik semester ini. Terus tingkatkan semangat belajar dan jangan ragu bertanya jika ada kesulitan.');
        setShowImportModal(false); setShowChartModal(false);
        setBypassDuplicateGuard(false);
        isScoresDirtyRef.current = false;
        setIsScoresDirtyState(false);
    }, [mode, clearSubjectGradeDraft, clearModeDraft]);

    const handleScoreChange = useCallback((studentId: string, value: string) => {
        isScoresDirtyRef.current = true;
        setIsScoresDirtyState(true);
        const normalized = value.trim().replace(',', '.');
        const numValue = Number(normalized);
        setValidationErrors(prev => {
            const next = { ...prev };
            if (value.trim() !== '' && (isNaN(numValue) || numValue < 0 || numValue > 100)) {
                next[studentId] = 'Nilai harus antara 0-100';
            } else {
                delete next[studentId];
            }
            return next;
        });
        setScores(prev => ({ ...prev, [studentId]: value }));
    }, []);

    const handleBatchScoreChange = useCallback((newScores: Record<string, string>) => {
        isScoresDirtyRef.current = true;
        setIsScoresDirtyState(true);
        setValidationErrors(prev => {
            const next = { ...prev };
            Object.entries(newScores).forEach(([studentId, value]) => {
                const normalized = value.trim().replace(',', '.');
                const numValue = Number(normalized);
                if (value.trim() !== '' && (isNaN(numValue) || numValue < 0 || numValue > 100)) {
                    next[studentId] = 'Nilai harus antara 0-100';
                } else {
                    delete next[studentId];
                }
            });
            return next;
        });
        setScores(prev => ({ ...prev, ...newScores }));
    }, []);

    const handleAttitudePredicateChange = useCallback((
        studentId: string,
        field: 'spiritual' | 'social',
        value: string
    ) => {
        isScoresDirtyRef.current = true;
        setIsScoresDirtyState(true);
        setAttitudePredicates(prev => {
            const current = prev[studentId] || { spiritual: '', social: '' };
            const nextVal = current[field] === value ? '' : value;
            return {
                ...prev,
                [studentId]: {
                    ...current,
                    [field]: nextVal,
                },
            };
        });
    }, []);

    const handleQuickFillAttitude = useCallback((
        studentIds: string[],
        predicate: string,
        target: 'both' | 'spiritual' | 'social' = 'both'
    ) => {
        if (!studentIds.length || !predicate) return;
        isScoresDirtyRef.current = true;
        setIsScoresDirtyState(true);
        setAttitudePredicates(prev => {
            const next = { ...prev };
            studentIds.forEach(id => {
                const current = next[id] || { spiritual: '', social: '' };
                next[id] = {
                    spiritual: target === 'social' ? current.spiritual : predicate,
                    social: target === 'spiritual' ? current.social : predicate,
                };
            });
            return next;
        });
    }, []);

    const handleStudentSelect = useCallback((studentId: string) => {
        setSelectedStudentIds(prev => {
            const newSet = new Set(prev);
            if (newSet.has(studentId)) { newSet.delete(studentId); } else { newSet.add(studentId); }
            return newSet;
        });
    }, []);

    const setIsScoresDirty = useCallback((val: boolean) => {
        isScoresDirtyRef.current = val;
        setIsScoresDirtyState(val);
    }, []);

    return {
        step, setStep,
        mode, setMode,
        selectedClass, setSelectedClass,
        scoreBaseline, setScoreBaseline,
        restoredDraft,
        userId,
        currentAssessmentKey,
        queueSubjectGradeDraft,
        quizInfo, setQuizInfo,
        subjectGradeInfo, setSubjectGradeInfo,
        kkm, setKkm,
        attitudeDate, setAttitudeDate,
        attitudeCategory, setAttitudeCategory,
        attitudeName, setAttitudeName,
        attitudePoints, setAttitudePoints,
        attitudeNotes, setAttitudeNotes,
        attitudePredicates, setAttitudePredicates,
        scores, setScores,
        pasteData, setPasteData,
        selectedViolationCode,
        setSelectedViolationCode,
        violationDate,
        setViolationDate,
        violationNotes,
        setViolationNotes,
        selectedStudentIds, setSelectedStudentIds,
        searchTerm, setSearchTerm,
        studentFilter, setStudentFilter,
        noteMethod, setNoteMethod,
        templateNote, setTemplateNote,
        validationErrors, setValidationErrors,
        isConfigOpen, setIsConfigOpen,
        isCustomSubject, setIsCustomSubject,
        academicPrintCategory, setAcademicPrintCategory,
        academicPrintAssessment, setAcademicPrintAssessment,
        showImportModal, setShowImportModal,
        showChartModal, setShowChartModal,
        isScoresDirty,
        isScoresDirtyRef,
        hasUnsavedModeDraft,
        setIsScoresDirty,
        clearSubjectGradeDraft,
        clearModeDraft,
        saveSubjectGradeDraft,
        bypassDuplicateGuard, setBypassDuplicateGuard,
        pendingImportData, setPendingImportData,
        handleModeSelect, handleBack, handleScoreChange, handleBatchScoreChange,
        handleAttitudePredicateChange, handleQuickFillAttitude,
        handleStudentSelect,
    };
}
