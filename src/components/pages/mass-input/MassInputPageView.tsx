import React, { useMemo, useState, Suspense, lazy } from 'react';
import { Lock } from 'lucide-react';
import { useSemester } from '../../../contexts/SemesterContext';
import { Step1_ModeSelection } from './components/Step1_ModeSelection';
import { MassInputHeader } from './components/MassInputHeader';
import { MassInputBreadcrumbBar } from './components/MassInputBreadcrumbBar';
import { MassInputDraftBanner } from './components/MassInputDraftBanner';
import { MassInputModals } from './components/MassInputModals';
import { MassInputFloatingBars } from './components/MassInputFloatingBars';
import { MassInputWorkArea } from './components/MassInputWorkArea';
import { shouldSkipGradeSaveSummary } from './utils/gradeSaveSummaryPref';
import { violationList } from '../../../services/violations.data';
import { getFrequentViolations, buildViolationStatusMap } from './violationInsights';
import { findSemesterForDate } from '../../../utils/semesterUtils';
import { actionCards } from './constants';
import type { MassInputPageViewProps } from './types/massInputViewTypes';

export type { MassInputPageViewProps };

const LazyPreSaveGradeSummaryModal = lazy(() =>
    import('./components/PreSaveGradeSummaryModal').then((m) => ({ default: m.PreSaveGradeSummaryModal }))
);

export const MassInputPageView: React.FC<MassInputPageViewProps> = (props) => {
    const { semesters, activeSemester } = useSemester();
    const [showAdjustmentModal, setShowAdjustmentModal] = useState(false);
    const [showSaveSummaryModal, setShowSaveSummaryModal] = useState(false);

    const {
        step, mode, handleModeSelect, handleBack, currentCard,
        pendingClearAction, confirmPendingAction, dismissPendingAction, requestClear,
        undoSnapshot, handleUndoClear, isConfigOpen, setIsConfigOpen,
        selectedClass, classes, quizInfo, subjectGradeInfo, kkm,
        academicPrintCategory, academicPrintAssessment, setAcademicPrintAssessment,
        availableAcademicAssessments, resolvedKatrolAssessment, academicKatrolScores,
        academicKatrolScoresByAssessment, handleApplyKatrolToDatabase, handleApplyMultiKatrolToDatabase,
        attitudeCategory, attitudePoints, selectedViolationCode, violationDate,
        isOnline, showImportModal, setShowImportModal, students, selectedStudentIds, scores,
        gradedCount, setScores, isExporting, handleSubmit, isSubmitDisabled, submitButtonTooltip,
        isSubmitting, isDeleting, studentsData, existingViolations, showChartModal, setShowChartModal,
        confirmDeleteModal, setConfirmDeleteModal, confirmDeleteText, setConfirmDeleteText,
        handleDeleteConfirmClick, handleImport, handleImportConfirm, pendingImportData, setPendingImportData,
        setBypassDuplicateGuard, isSelectedSemesterLocked, duplicateList, showDuplicateDialog,
        setShowDuplicateDialog, onHandleSubmit, isCheckingDuplicates, isScoresDirty, setIsScoresDirty,
        saveSubjectGradeDraft, restoredDraft, discardRestoredDraft,
        gradeConflicts, dismissGradeConflicts, overwriteGradeConflicts, acceptServerGrades,
        offlineSaveState, offlineSaveMessage, isQueuedSaveCurrent,
    } = props;

    const studentNameById = useMemo(
        () => new Map((studentsData || []).map(s => [s.id, s.name])),
        [studentsData],
    );

    const frequentViolations = useMemo(
        () => (mode === 'violation' ? getFrequentViolations(existingViolations) : []),
        [mode, existingViolations],
    );
    const selectedViolationDescription = violationList.find(v => v.code === selectedViolationCode)?.description;
    const violationSemesterId = (findSemesterForDate(semesters, violationDate) ?? activeSemester)?.id ?? null;
    const violationStatusMap = useMemo(
        () => mode === 'violation'
            ? buildViolationStatusMap(existingViolations, {
                description: selectedViolationDescription,
                date: violationDate,
                semesterId: violationSemesterId,
            })
            : undefined,
        [mode, existingViolations, selectedViolationDescription, violationDate, violationSemesterId],
    );

    const isDirty = typeof isScoresDirty === 'object' && isScoresDirty !== null && 'current' in isScoresDirty
        ? Boolean((isScoresDirty as React.MutableRefObject<boolean>).current)
        : Boolean(isScoresDirty ?? true);

    const activeModeConfig = useMemo(
        () => actionCards.find(c => c.mode === mode),
        [mode],
    );

    const activeClassName = classes?.find(c => c.id === selectedClass)?.name || '';
    const resolvedAssessmentName = mode === 'academic_print'
        ? (resolvedKatrolAssessment || subjectGradeInfo.assessment_name)
        : subjectGradeInfo.assessment_name;

    const handleFloatingSubmit = () => {
        if (mode === 'subject_grade' && !shouldSkipGradeSaveSummary()) {
            setShowSaveSummaryModal(true);
            return;
        }
        onHandleSubmit();
    };

    if (step === 1) {
        return <Step1_ModeSelection handleModeSelect={handleModeSelect} />;
    }

    return (
        <div className="w-full min-h-full py-2 sm:p-5 md:p-6 pb-56 lg:pb-28 flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white">
            <div className="w-full max-w-7xl mx-auto flex flex-col flex-grow">
                <MassInputHeader
                    handleBack={handleBack}
                    currentCard={currentCard}
                    activeModeConfig={activeModeConfig}
                    mode={mode}
                    selectedClass={selectedClass}
                    classes={classes}
                    onShowAdjustment={mode === 'academic_print' ? () => setShowAdjustmentModal(true) : undefined}
                    onPrintGrades={mode === 'academic_print' ? () => handleSubmit() : undefined}
                    isExporting={isExporting}
                    selectedStudentCount={selectedStudentIds.size}
                    hasSubject={Boolean(subjectGradeInfo.subject)}
                    katrolScopeLabel={
                        mode === 'academic_print'
                            ? (resolvedKatrolAssessment === '__ALL__'
                                ? `${availableAcademicAssessments?.length || 0} ${academicPrintCategory === 'sas' ? 'SAS' : 'PH'}`
                                : resolvedKatrolAssessment)
                            : undefined
                    }
                />

                <MassInputBreadcrumbBar
                    mode={mode}
                    isConfigOpen={isConfigOpen}
                    onOpenConfig={() => setIsConfigOpen(true)}
                    selectedClass={selectedClass}
                    classes={classes}
                    subjectGradeInfo={subjectGradeInfo}
                    quizInfo={quizInfo}
                    selectedViolationCode={selectedViolationCode}
                    attitudeCategory={attitudeCategory}
                    academicPrintCategory={academicPrintCategory}
                    academicPrintAssessment={academicPrintAssessment}
                />

                <MassInputDraftBanner
                    mode={mode}
                    offlineSaveState={offlineSaveState}
                    offlineSaveMessage={offlineSaveMessage}
                    isQueuedSaveCurrent={isQueuedSaveCurrent}
                    restoredDraft={restoredDraft}
                    isDirty={isDirty}
                    assessmentName={resolvedAssessmentName}
                    onDiscardRestoredDraft={discardRestoredDraft}
                />

                {isSelectedSemesterLocked && (
                    <div
                        role="alert"
                        className="mb-4 rounded-2xl border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 flex items-start gap-3 text-amber-900 dark:text-amber-100 shadow-sm"
                    >
                        <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/50 border border-amber-200 dark:border-amber-700/60 flex items-center justify-center shrink-0">
                            <Lock className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-sm font-bold text-amber-900 dark:text-amber-200">Semester Dikunci</p>
                            <p className="text-xs text-amber-800/90 dark:text-amber-300/90 mt-0.5 leading-relaxed">
                                Semester yang dipilih telah dikunci. Input nilai, impor Excel, penyimpanan, dan penghapusan data dinonaktifkan untuk menjaga integritas arsip.
                            </p>
                        </div>
                    </div>
                )}

                <MassInputWorkArea
                    viewProps={props}
                    frequentViolations={frequentViolations}
                    violationStatusMap={violationStatusMap}
                    onShowAdjustment={() => setShowAdjustmentModal(true)}
                />

                <MassInputModals
                    mode={mode}
                    confirmDeleteModal={confirmDeleteModal}
                    onCloseConfirmDelete={() => {
                        setConfirmDeleteModal({ isOpen: false, count: 0 });
                        setConfirmDeleteText('');
                    }}
                    assessmentName={resolvedAssessmentName}
                    confirmDeleteText={confirmDeleteText}
                    onConfirmDeleteTextChange={setConfirmDeleteText}
                    onDeleteConfirmClick={handleDeleteConfirmClick}
                    isDeleting={isDeleting}
                    showImportModal={showImportModal}
                    onCloseImportModal={() => setShowImportModal(false)}
                    onImport={handleImport}
                    studentsData={studentsData}
                    pendingImportData={pendingImportData}
                    onCloseImportPreview={() => setPendingImportData(null)}
                    onImportConfirm={handleImportConfirm}
                    showChartModal={showChartModal}
                    onCloseChartModal={() => setShowChartModal(false)}
                    scores={mode === 'academic_print' ? (academicKatrolScores || {}) : scores}
                    kkm={kkm}
                    showAdjustmentModal={showAdjustmentModal}
                    onCloseAdjustmentModal={() => setShowAdjustmentModal(false)}
                    onApplyAdjustment={async (finalScores) => {
                        if (mode === 'academic_print' && handleApplyKatrolToDatabase) {
                            await handleApplyKatrolToDatabase(finalScores);
                            return;
                        }
                        setScores(finalScores);
                        setIsScoresDirty?.(true);
                        saveSubjectGradeDraft?.({
                            selectedClass,
                            subjectGradeInfo,
                            scores: finalScores,
                            selectedStudentIds: Array.from(selectedStudentIds),
                        });
                    }}
                    availableAssessments={mode === 'academic_print' ? availableAcademicAssessments : undefined}
                    onAssessmentChange={mode === 'academic_print' ? setAcademicPrintAssessment : undefined}
                    multiAssessmentScores={mode === 'academic_print' ? academicKatrolScoresByAssessment : undefined}
                    onApplyMultiAdjustment={mode === 'academic_print' ? handleApplyMultiKatrolToDatabase : undefined}
                    academicCategory={academicPrintCategory}
                    subjectGradeInfo={subjectGradeInfo}
                    className={activeClassName}
                    semesters={semesters}
                    showDuplicateDialog={showDuplicateDialog}
                    onCloseDuplicateDialog={() => setShowDuplicateDialog(false)}
                    duplicateList={duplicateList}
                    selectedStudentCount={selectedStudentIds.size}
                    onSubmitDuplicate={(bypass) => {
                        setShowDuplicateDialog(false);
                        if (bypass) setBypassDuplicateGuard(true);
                        handleSubmit(bypass);
                    }}
                    pendingClearAction={pendingClearAction}
                    onDismissPendingAction={dismissPendingAction}
                    onConfirmPendingAction={confirmPendingAction}
                    gradeConflicts={gradeConflicts}
                    studentNameById={studentNameById}
                    onDismissGradeConflicts={dismissGradeConflicts}
                    onAcceptServerGrades={acceptServerGrades}
                    onOverwriteGradeConflicts={overwriteGradeConflicts}
                />

                {mode === 'subject_grade' && showSaveSummaryModal && (
                    <Suspense fallback={null}>
                        <LazyPreSaveGradeSummaryModal
                            isOpen={showSaveSummaryModal}
                            onClose={() => setShowSaveSummaryModal(false)}
                            onConfirmSave={() => {
                                setShowSaveSummaryModal(false);
                                onHandleSubmit();
                            }}
                            students={studentsData || students}
                            scores={scores}
                            kkm={kkm}
                            subject={subjectGradeInfo.subject}
                            assessmentName={subjectGradeInfo.assessment_name}
                            className={activeClassName}
                            isSubmitting={isSubmitting}
                            isOnline={isOnline}
                        />
                    </Suspense>
                )}

                <MassInputFloatingBars
                    step={step}
                    mode={mode}
                    gradedCount={gradedCount}
                    selectedStudentCount={selectedStudentIds.size}
                    undoSnapshot={undoSnapshot}
                    onUndoClear={handleUndoClear}
                    onRequestClear={requestClear}
                    isDirty={isDirty}
                    attitudePoints={attitudePoints}
                    isSubmitDisabled={isSubmitDisabled}
                    submitButtonTooltip={submitButtonTooltip}
                    onSubmit={handleFloatingSubmit}
                    isSubmitting={isSubmitting}
                    isCheckingDuplicates={isCheckingDuplicates}
                    offlineSaveState={offlineSaveState}
                    isQueuedSaveCurrent={isQueuedSaveCurrent}
                    isOnline={isOnline}
                    isLocked={isSelectedSemesterLocked}
                />
            </div>
        </div>
    );
};
