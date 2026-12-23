import type React from 'react';
import type {
    InputMode,
    Step,
    StudentFilter,
    StudentRow,
    AcademicRecordRow,
    ClassRow,
    ViolationRow,
    AttitudeRecordRow,
    QuizPointRow,
} from '../types';

export interface SubjectGradeDraftPayload {
    selectedClass: string;
    subjectGradeInfo: { subject: string; assessment_name: string; notes: string; semester: string };
    scores: Record<string, string>;
    selectedStudentIds: string[];
}

export interface MassInputPageViewProps {
    step: Step;
    mode: InputMode | null;
    handleModeSelect: (mode: InputMode) => void;
    handleBack: () => void;
    pendingClearAction: { kind: 'scores' | 'selection' | 'back' | 'switch_config'; count: number } | null;
    confirmPendingAction: () => void;
    dismissPendingAction: () => void;
    requestClear: () => void;
    undoSnapshot: { kind: 'scores' | 'selection'; count: number } | null;
    handleUndoClear: () => void;
    currentCard: { title: string; description: string } | undefined;
    isConfigOpen: boolean;
    setIsConfigOpen: (v: boolean) => void;
    selectedClass: string;
    setSelectedClass: (v: string) => void;
    classes: ClassRow[] | undefined;
    isLoadingClasses: boolean;
    quizInfo: { name: string; category?: string; subject: string; date: string; points: number; max_points: number };
    setQuizInfo: React.Dispatch<React.SetStateAction<{ name: string; category?: string; subject: string; date: string; points: number; max_points: number }>>;
    subjectGradeInfo: { subject: string; assessment_name: string; notes: string; semester: string };
    setSubjectGradeInfo: React.Dispatch<React.SetStateAction<{ subject: string; assessment_name: string; notes: string; semester: string }>>;
    kkm: number;
    setKkm: (v: number) => void;
    academicPrintCategory?: 'ph' | 'sas';
    setAcademicPrintCategory?: (cat: 'ph' | 'sas') => void;
    academicPrintAssessment?: string;
    setAcademicPrintAssessment?: (name: string) => void;
    availableAcademicAssessments?: string[];
    resolvedKatrolAssessment?: string;
    academicKatrolScores?: Record<string, string>;
    academicKatrolScoresByAssessment?: Record<string, Record<string, string>>;
    handleGoToAcademicPrint?: () => void;
    handleApplyKatrolToDatabase?: (finalScores: Record<string, string>) => Promise<void>;
    handleApplyMultiKatrolToDatabase?: (finalScoresByAssessment: Record<string, Record<string, string>>) => Promise<void>;
    subjectAllGrades?: AcademicRecordRow[];
    attitudeDate?: string;
    setAttitudeDate?: (v: string) => void;
    attitudeCategory?: string;
    setAttitudeCategory?: (cat: string) => void;
    attitudeName?: string;
    setAttitudeName?: (name: string) => void;
    attitudePoints?: number;
    setAttitudePoints?: (pts: number) => void;
    attitudeNotes?: string;
    setAttitudeNotes?: (notes: string) => void;
    attitudePredicates: Record<string, { spiritual: string; social: string }>;
    setAttitudePredicates: React.Dispatch<React.SetStateAction<Record<string, { spiritual: string; social: string }>>>;
    handleAttitudePredicateChange?: (studentId: string, field: 'spiritual' | 'social', value: string) => void;
    handleQuickFillAttitude?: (studentIds: string[], predicate: string, target?: 'both' | 'spiritual' | 'social') => void;
    attitudeFilledCount?: number;
    existingAttitudeRecords?: AttitudeRecordRow[];
    existingQuizPoints?: QuizPointRow[];
    isLoadingQuizPoints?: boolean;
    isCustomSubject: boolean;
    setIsCustomSubject: (v: boolean) => void;
    uniqueSubjects: string[] | undefined;
    selectedViolationCode: string;
    setSelectedViolationCode: (v: string) => void;
    violationDate: string;
    setViolationDate: (v: string) => void;
    violationNotes: string;
    setViolationNotes: (v: string) => void;
    noteMethod: 'ai' | 'template';
    setNoteMethod: (v: 'ai' | 'template') => void;
    templateNote: string;
    setTemplateNote: (v: string) => void;
    assessmentNames: string[] | undefined;
    pasteData: string;
    setPasteData: (v: string) => void;
    isParsing: boolean;
    handleAiParse: () => void;
    isOnline: boolean;
    showImportModal: boolean;
    setShowImportModal: (v: boolean) => void;
    searchTerm: string;
    setSearchTerm: (v: string) => void;
    filterOptions: { value: StudentFilter; label: string }[];
    studentFilter: StudentFilter;
    setStudentFilter: (v: StudentFilter) => void;
    isLoadingStudents: boolean;
    studentsError?: Error | null;
    students: StudentRow[];
    isAllSelected: boolean;
    handleSelectAllStudents: (checked: boolean) => void;
    selectedStudentIds: Set<string>;
    handleStudentSelect: (id: string) => void;
    scores: Record<string, string>;
    handleScoreChange: (studentId: string, value: string) => void;
    handleBatchScoreChange?: (newScores: Record<string, string>) => void;
    onScoreFieldFocus: (studentId: string | null) => void;
    validationErrors: Record<string, string>;
    existingGrades: AcademicRecordRow[] | undefined;
    filteredExistingGrades: AcademicRecordRow[];
    summaryText: string;
    gradedCount: number;
    setScores: React.Dispatch<React.SetStateAction<Record<string, string>>>;
    setSelectedStudentIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    isExporting: boolean;
    exportProgress: string;
    handleSubmit: (overrideBypassGuard?: boolean) => void;
    isSubmitDisabled: boolean;
    submitButtonTooltip: string;
    isSubmitting: boolean;
    isDeleting: boolean;
    studentsData: StudentRow[] | undefined;
    existingViolations: ViolationRow[] | undefined;
    isLoadingViolations: boolean;
    showChartModal: boolean;
    setShowChartModal: (v: boolean) => void;
    confirmDeleteModal: { isOpen: boolean; count: number };
    setConfirmDeleteModal: (v: { isOpen: boolean; count: number }) => void;
    confirmDeleteText: string;
    setConfirmDeleteText: (v: string) => void;
    handleDeleteConfirmClick: () => void;
    handleImport: (data: Record<string, unknown>[]) => void;
    handleImportConfirm: (mappedScores: Record<string, string>) => void;
    pendingImportData: Record<string, unknown>[] | null;
    setPendingImportData: (v: Record<string, unknown>[] | null) => void;
    bypassDuplicateGuard: boolean;
    setBypassDuplicateGuard: (v: boolean) => void;
    onDeleteSelected?: () => void;
    isSelectedSemesterLocked?: boolean;
    duplicateList: { student_id: string; student_name: string; recorded_by_name: string | null; description: string; date: string; points: number }[];
    showDuplicateDialog: boolean;
    setShowDuplicateDialog: (v: boolean) => void;
    onHandleSubmit: () => void;
    isCheckingDuplicates?: boolean;
    isScoresDirty?: boolean | React.MutableRefObject<boolean>;
    setIsScoresDirty?: (v: boolean) => void;
    saveSubjectGradeDraft?: (draft: SubjectGradeDraftPayload) => void;
    restoredDraft?: { savedAt: string | null; count: number; mode?: InputMode; label?: string } | null;
    discardRestoredDraft?: () => void;
    configResetKey?: number;
    gradeConflicts?: { student_id: string; serverScore: number | null; localScore: number }[] | null;
    dismissGradeConflicts?: () => void;
    overwriteGradeConflicts?: () => void;
    acceptServerGrades?: () => void;
    offlineSaveState?: 'queued' | 'review' | null;
    offlineSaveMessage?: string | null;
    isQueuedSaveCurrent?: boolean;
}
