import React from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card, CardContent } from '../ui/Card';
import {
  useBrankasData,
  BrankasHeader,
  BrankasClassGrid,
  BrankasStudentDetailViewer,
  BrankasModals,
} from './brankas';

const BrankasPage: React.FC = () => {
  const {
    activeTab,
    searchQuery,
    setSearchQuery,
    confirmArchiveClass,
    setConfirmArchiveClass,
    confirmRestoreClass,
    setConfirmRestoreClass,
    confirmText,
    setConfirmText,
    detailClass,
    setDetailClass,
    selectedStudent,
    setSelectedStudent,
    studentSearchQuery,
    setStudentSearchQuery,
    loadingClasses,
    classesError,
    refetchClasses,
    studentCountMap,
    activeClasses,
    archivedClasses,
    totalArchivedStudents,
    displayedClasses,
    handleTabSwitch,
    classStudents,
    loadingStudents,
    studentsError,
    refetchStudents,
    displayedStudents,
    studentHistory,
    loadingStudentHistory,
    historyError,
    refetchHistory,
    studentStats,
    archiveMutation,
    restoreMutation,
    handleArchive,
    handleRestore,
    getAcademicYearLabel,
  } = useBrankasData();

  if (loadingClasses) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="h-full flex items-center justify-center bg-slate-50 dark:bg-slate-950/20"
      >
        <div className="text-center">
          <Loader2 className="w-10 h-10 text-emerald-700 dark:text-emerald-400 animate-spin motion-reduce:animate-none mx-auto" aria-hidden="true" />
          <span className="sr-only">Memuat data Brankas Kelas</span>
          <p className="mt-4 text-slate-600 dark:text-slate-400 font-medium">Memuat Brankas Kelas...</p>
        </div>
      </div>
    );
  }

  if (classesError) {
    return (
      <div className="w-full min-h-full pb-20 lg:pb-6 font-sans">
        <BrankasHeader
          activeCount={0}
          archivedCount={0}
          totalArchivedStudents={0}
        />
        <Card
          role="alert"
          className="max-w-lg mx-auto my-10 border-rose-200 dark:border-rose-500/30 shadow-sm"
        >
          <CardContent className="p-6 sm:p-8 text-center flex flex-col items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-500/20 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6 text-rose-600 dark:text-rose-400" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Gagal Memuat Data Brankas
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Terjadi kesalahan saat mengambil daftar kelas. Silakan coba lagi.
              </p>
            </div>
            <Button
              type="button"
              onClick={() => { void refetchClasses(); }}
              className="min-h-[44px] bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
            >
              <RefreshCw className="w-4 h-4 mr-2" aria-hidden="true" />
              Coba Lagi
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="w-full min-h-full pb-20 lg:pb-6 font-sans">
      {/* Header Panel */}
      <BrankasHeader
        activeCount={activeClasses.length}
        archivedCount={archivedClasses.length}
        totalArchivedStudents={totalArchivedStudents}
      />

      {/* Main Content: Either Detail Mode (Historical Student Viewer) or Class Grid */}
      {detailClass ? (
        <BrankasStudentDetailViewer
          detailClass={detailClass}
          academicYearLabel={getAcademicYearLabel(detailClass)}
          onBack={() => {
            setDetailClass(null);
            setSelectedStudent(null);
            setStudentSearchQuery('');
          }}
          studentSearchQuery={studentSearchQuery}
          onStudentSearchChange={setStudentSearchQuery}
          classStudents={classStudents}
          displayedStudents={displayedStudents}
          loadingStudents={loadingStudents}
          studentsError={studentsError}
          onRetryStudents={() => { void refetchStudents(); }}
          selectedStudent={selectedStudent}
          onSelectStudent={setSelectedStudent}
          studentHistory={studentHistory ?? null}
          loadingStudentHistory={loadingStudentHistory}
          historyError={historyError}
          onRetryHistory={() => { void refetchHistory(); }}
          studentStats={studentStats}
        />
      ) : (
        <BrankasClassGrid
          activeTab={activeTab}
          onTabSwitch={handleTabSwitch}
          activeCount={activeClasses.length}
          archivedCount={archivedClasses.length}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          displayedClasses={displayedClasses}
          studentCountMap={studentCountMap}
          getAcademicYearLabel={getAcademicYearLabel}
          onOpenDetail={(cls) => {
            setDetailClass(cls);
            setSelectedStudent(null);
            setStudentSearchQuery('');
          }}
          onConfirmRestore={setConfirmRestoreClass}
          onConfirmArchive={setConfirmArchiveClass}
        />
      )}

      {/* Confirmation Modals for Archive and Restore */}
      <BrankasModals
        confirmArchiveClass={confirmArchiveClass}
        onCloseArchiveModal={() => {
          if (archiveMutation.isPending) return;
          setConfirmArchiveClass(null);
          setConfirmText('');
        }}
        confirmText={confirmText}
        onConfirmTextChange={setConfirmText}
        onArchive={handleArchive}
        isArchivePending={archiveMutation.isPending}
        confirmRestoreClass={confirmRestoreClass}
        onCloseRestoreModal={() => {
          if (restoreMutation.isPending) return;
          setConfirmRestoreClass(null);
        }}
        onRestore={handleRestore}
        isRestorePending={restoreMutation.isPending}
      />
    </div>
  );
};

export default BrankasPage;
