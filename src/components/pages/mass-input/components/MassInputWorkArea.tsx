import React, { Suspense, lazy } from 'react';
import { Step2_Configuration } from './Step2_Configuration';
import { Step2_StudentList } from './Step2_StudentList';
import { Step2_Footer } from './Step2_Footer';
import type { MassInputPageViewProps } from '../types/massInputViewTypes';
import type { StudentViolationStatus } from '../violationInsights';
import type { ViolationItem } from '../../../../services/violations.data';

const LazyViolationExportPanel = lazy(() =>
    import('./ViolationExportPanel').then((m) => ({ default: m.ViolationExportPanel }))
);

interface MassInputWorkAreaProps {
    viewProps: MassInputPageViewProps;
    frequentViolations: ViolationItem[];
    violationStatusMap?: Map<string, StudentViolationStatus>;
    onShowAdjustment: () => void;
}

export const MassInputWorkArea: React.FC<MassInputWorkAreaProps> = ({
    viewProps,
    frequentViolations,
    violationStatusMap,
    onShowAdjustment,
}) => {
    const {
        mode,
        isConfigOpen,
        setIsConfigOpen,
        selectedClass,
        setSelectedClass,
        classes,
        isLoadingClasses,
        quizInfo,
        setQuizInfo,
        subjectGradeInfo,
        setSubjectGradeInfo,
        isCustomSubject,
        setIsCustomSubject,
        uniqueSubjects,
        selectedViolationCode,
        setSelectedViolationCode,
        violationDate,
        setViolationDate,
        violationNotes,
        setViolationNotes,
        noteMethod,
        setNoteMethod,
        templateNote,
        setTemplateNote,
        assessmentNames,
        pasteData,
        setPasteData,
        isParsing,
        handleAiParse,
        isOnline,
        bypassDuplicateGuard,
        setBypassDuplicateGuard,
        kkm,
        setKkm,
        academicPrintCategory,
        setAcademicPrintCategory,
        academicPrintAssessment,
        setAcademicPrintAssessment,
        attitudeDate,
        setAttitudeDate,
        attitudeCategory,
        setAttitudeCategory,
        attitudeName,
        setAttitudeName,
        attitudePoints,
        setAttitudePoints,
        attitudeNotes,
        setAttitudeNotes,
        setShowImportModal,
        configResetKey,
        isSelectedSemesterLocked,
        searchTerm,
        setSearchTerm,
        filterOptions,
        studentFilter,
        setStudentFilter,
        isLoadingStudents,
        studentsError,
        students,
        isAllSelected,
        handleSelectAllStudents,
        selectedStudentIds,
        handleStudentSelect,
        scores,
        handleScoreChange,
        handleBatchScoreChange,
        onScoreFieldFocus,
        validationErrors,
        existingGrades,
        subjectAllGrades,
        existingAttitudeRecords,
        existingQuizPoints,
        requestClear,
        summaryText,
        gradedCount,
        isExporting,
        exportProgress,
        studentsData,
        existingViolations,
        isLoadingViolations,
        setShowChartModal,
        handleGoToAcademicPrint,
        handleSubmit,
        onDeleteSelected,
    } = viewProps;

    return (
        <>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 flex-grow">
                {mode === 'violation_export' ? (
                    <Suspense
                        fallback={
                            <div className="lg:col-span-3 space-y-4 py-6 animate-pulse">
                                <div className="h-24 rounded-2xl bg-slate-200/80 dark:bg-slate-800" />
                                <div className="h-64 rounded-2xl bg-slate-200/60 dark:bg-slate-800/70" />
                            </div>
                        }
                    >
                        <LazyViolationExportPanel
                            classes={classes}
                            selectedClass={selectedClass}
                            setSelectedClass={setSelectedClass}
                            isLoadingClasses={isLoadingClasses}
                            existingViolations={existingViolations}
                            studentsData={studentsData}
                            isLoadingViolations={isLoadingViolations}
                        />
                    </Suspense>
                ) : (
                    <>
                        <div className={`${isConfigOpen ? 'lg:col-span-1 block' : 'hidden'} transition-all duration-300`}>
                            <Step2_Configuration
                                mode={mode}
                                isConfigOpen={isConfigOpen}
                                setIsConfigOpen={setIsConfigOpen}
                                selectedClass={selectedClass}
                                setSelectedClass={setSelectedClass}
                                classes={classes}
                                isLoadingClasses={isLoadingClasses}
                                quizInfo={quizInfo}
                                setQuizInfo={setQuizInfo}
                                subjectGradeInfo={subjectGradeInfo}
                                setSubjectGradeInfo={setSubjectGradeInfo}
                                isCustomSubject={isCustomSubject}
                                setIsCustomSubject={setIsCustomSubject}
                                uniqueSubjects={uniqueSubjects}
                                selectedViolationCode={selectedViolationCode}
                                setSelectedViolationCode={setSelectedViolationCode}
                                violationDate={violationDate}
                                setViolationDate={setViolationDate}
                                violationNotes={violationNotes}
                                setViolationNotes={setViolationNotes}
                                noteMethod={noteMethod}
                                setNoteMethod={setNoteMethod}
                                templateNote={templateNote}
                                setTemplateNote={setTemplateNote}
                                assessmentNames={assessmentNames}
                                pasteData={pasteData}
                                setPasteData={setPasteData}
                                isParsing={isParsing}
                                handleAiParse={handleAiParse}
                                isOnline={isOnline}
                                bypassDuplicateGuard={bypassDuplicateGuard}
                                setBypassDuplicateGuard={setBypassDuplicateGuard}
                                kkm={kkm}
                                setKkm={setKkm}
                                academicPrintCategory={academicPrintCategory}
                                setAcademicPrintCategory={setAcademicPrintCategory}
                                academicPrintAssessment={academicPrintAssessment}
                                setAcademicPrintAssessment={setAcademicPrintAssessment}
                                attitudeDate={attitudeDate}
                                setAttitudeDate={setAttitudeDate}
                                attitudeCategory={attitudeCategory}
                                setAttitudeCategory={setAttitudeCategory}
                                attitudeName={attitudeName}
                                setAttitudeName={setAttitudeName}
                                attitudePoints={attitudePoints}
                                setAttitudePoints={setAttitudePoints}
                                attitudeNotes={attitudeNotes}
                                setAttitudeNotes={setAttitudeNotes}
                                frequentViolations={frequentViolations}
                                onOpenImport={mode === 'subject_grade' ? () => setShowImportModal(true) : undefined}
                                configResetKey={configResetKey}
                                isLocked={isSelectedSemesterLocked}
                            />
                        </div>
                        <div className={`${isConfigOpen ? 'lg:col-span-2' : 'lg:col-span-3'} transition-all duration-300`}>
                            <Step2_StudentList
                                mode={mode}
                                searchTerm={searchTerm}
                                setSearchTerm={setSearchTerm}
                                filterOptions={filterOptions}
                                studentFilter={studentFilter}
                                setStudentFilter={setStudentFilter}
                                isLoadingStudents={isLoadingStudents}
                                studentsError={studentsError}
                                students={students}
                                isAllSelected={isAllSelected}
                                handleSelectAllStudents={handleSelectAllStudents}
                                selectedStudentIds={selectedStudentIds}
                                handleStudentSelect={handleStudentSelect}
                                scores={scores}
                                handleScoreChange={handleScoreChange}
                                handleBatchScoreChange={handleBatchScoreChange}
                                onScoreFieldFocus={onScoreFieldFocus}
                                validationErrors={validationErrors}
                                existingGrades={existingGrades}
                                subjectAllGrades={subjectAllGrades}
                                academicPrintCategory={academicPrintCategory}
                                academicPrintAssessment={academicPrintAssessment}
                                existingAttitudeRecords={existingAttitudeRecords}
                                attitudePoints={attitudePoints}
                                attitudeCategory={attitudeCategory}
                                attitudeDate={attitudeDate}
                                existingQuizPoints={existingQuizPoints}
                                quizInfo={quizInfo}
                                classes={classes}
                                selectedClass={selectedClass}
                                kkm={kkm}
                                onClearRequest={requestClear}
                                violationStatusMap={violationStatusMap}
                                isLocked={isSelectedSemesterLocked}
                            />
                        </div>
                    </>
                )}
            </div>

            {mode !== 'violation_export' && (
                <Step2_Footer
                    summaryText={summaryText}
                    mode={mode}
                    selectedStudentIds={selectedStudentIds}
                    gradedCount={gradedCount}
                    onClearRequest={requestClear}
                    isExporting={isExporting}
                    exportProgress={exportProgress}
                    scores={scores}
                    students={studentsData}
                    subjectGradeInfo={subjectGradeInfo}
                    className={classes?.find(c => c.id === selectedClass)?.name}
                    kkm={kkm}
                    existingViolations={existingViolations}
                    onShowChart={() => setShowChartModal(true)}
                    onShowAdjustment={onShowAdjustment}
                    onGoToAcademicPrint={handleGoToAcademicPrint}
                    onPrintGrades={() => handleSubmit()}
                    onDeleteSelected={onDeleteSelected}
                    isSelectedSemesterLocked={isSelectedSemesterLocked}
                    isLocked={isSelectedSemesterLocked}
                />
            )}
        </>
    );
};
