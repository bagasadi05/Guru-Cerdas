import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../ui/Button';
import {
    ArrowLeft,
    ArrowRight,
    Save,
    FileSpreadsheet,
    RotateCcw,
    AlertTriangle,
    PlusCircle,
    X,
} from 'lucide-react';
import {
    useGradePromotionWizard,
    type StepNumber,
} from './grade-promotion/useGradePromotionWizard';
import { Step1Graduation } from './grade-promotion/Step1Graduation';
import { Step2RegularPromotion } from './grade-promotion/Step2RegularPromotion';
import { Step3Grade4Allocation } from './grade-promotion/Step3Grade4Allocation';
import { Step4SummaryExecute } from './grade-promotion/Step4SummaryExecute';
import type {
    PromotionAcademicYearOption,
    SuggestedAcademicYear,
} from '../../../utils/gradePromotionEngine';

interface GradePromotionModalProps {
    isOpen: boolean;
    onClose: () => void;
    academicYears?: PromotionAcademicYearOption[];
    onRequestCreateAcademicYear?: (suggested: SuggestedAcademicYear | null) => void;
}

const FOCUSABLE_SELECTOR =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Full-screen wizard modal for annual grade promotion, Grade 3->4 deliberation, Excel export, and batch rollback.
 */
export const GradePromotionModal: React.FC<GradePromotionModalProps> = ({
    isOpen,
    onClose,
    academicYears,
    onRequestCreateAcademicYear,
}) => {
    const wizard = useGradePromotionWizard({
        isOpen,
        academicYears,
    });

    const dialogRef = useRef<HTMLDivElement>(null);
    const previousFocusRef = useRef<HTMLElement | null>(null);
    const isBusy = wizard.executing || wizard.savingDraft || wizard.rollingBack;

    useEffect(() => {
        if (!isOpen) return;
        previousFocusRef.current = document.activeElement as HTMLElement | null;
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const focusTimer = window.setTimeout(() => {
            dialogRef.current?.focus();
        }, 0);

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (isBusy) {
                    e.preventDefault();
                    return;
                }
                onClose();
                return;
            }

            if (e.key === 'Tab' && dialogRef.current) {
                const focusables = Array.from(
                    dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
                ).filter(el => el.offsetParent !== null);

                if (focusables.length === 0) {
                    e.preventDefault();
                    dialogRef.current.focus();
                    return;
                }

                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                const active = document.activeElement as HTMLElement | null;

                if (e.shiftKey) {
                    if (!active || active === first || !dialogRef.current.contains(active)) {
                        e.preventDefault();
                        last.focus();
                    }
                } else {
                    if (!active || active === last || !dialogRef.current.contains(active)) {
                        e.preventDefault();
                        first.focus();
                    }
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => {
            window.clearTimeout(focusTimer);
            document.body.style.overflow = prevOverflow;
            window.removeEventListener('keydown', handleKeyDown);
            previousFocusRef.current?.focus?.();
        };
    }, [isOpen, onClose, isBusy]);

    if (!isOpen) return null;

    const fromSemesterObj = wizard.fromSemesters.find(s => s.id === wizard.fromSemesterId) || null;
    const toSemesterObj = wizard.toSemesters.find(s => s.id === wizard.toSemesterId) || null;
    const fromPeriodLabel = wizard.fromAcademicYear
        ? `${wizard.fromAcademicYear.name}${fromSemesterObj ? ` • Sem ${fromSemesterObj.semester_number} (${fromSemesterObj.name})` : ''}`
        : 'Belum dipilih';
    const toPeriodLabel = wizard.toAcademicYear
        ? `${wizard.toAcademicYear.name}${toSemesterObj ? ` • Sem ${toSemesterObj.semester_number} (${toSemesterObj.name})` : ''}`
        : 'Belum dipilih';

    const hasTargetUsageWarning =
        (wizard.rollbackImpact?.academicRecordsCount ?? 0) > 0 ||
        (wizard.rollbackImpact?.attendanceCount ?? 0) > 0;

    return createPortal(
        <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="grade-promotion-modal-title"
            className="fixed inset-0 z-50 flex flex-col bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 overflow-hidden focus:outline-none"
        >
            {/* Top Bar */}
            <header className="shrink-0 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isBusy}
                        className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                    >
                        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                        <span>Kembali</span>
                    </button>

                    <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" />

                    <div className="min-w-0">
                        <h1
                            id="grade-promotion-modal-title"
                            className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white truncate"
                        >
                            Kenaikan Kelas &amp; Pembagian Rombel — {wizard.effectiveYearName}
                        </h1>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={wizard.handleExportExcel}
                        disabled={wizard.loading || wizard.plannedMoves.length === 0}
                        className="hidden sm:inline-flex"
                    >
                        <FileSpreadsheet className="w-4 h-4 mr-1.5" aria-hidden="true" />
                        Unduh Excel
                    </Button>

                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={wizard.handleSaveDraft}
                        disabled={wizard.savingDraft || wizard.loading}
                        className="hidden sm:inline-flex"
                    >
                        <Save className="w-4 h-4 mr-1.5" aria-hidden="true" />
                        {wizard.savingDraft ? 'Menyimpan...' : 'Simpan Draf'}
                    </Button>

                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isBusy}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                        title="Tutup (Esc)"
                        aria-label="Tutup"
                    >
                        <X className="w-5 h-5" aria-hidden="true" />
                    </button>
                </div>
            </header>

            {/* Horizontal Step Tabs */}
            <nav
                aria-label="Tahapan kenaikan kelas"
                className="shrink-0 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 px-4 sm:px-6 overflow-x-auto"
            >
                <div className="max-w-7xl mx-auto flex items-center gap-1 sm:gap-6 min-w-max">
                    {wizard.steps.map(s => {
                        const isActive = wizard.step === s.id;
                        return (
                            <button
                                key={s.id}
                                type="button"
                                aria-current={isActive ? 'step' : undefined}
                                onClick={() => wizard.setStep(s.id)}
                                className={`py-3.5 px-2 border-b-2 text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-inset ${
                                    isActive
                                        ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400 font-semibold'
                                        : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                                }`}
                            >
                                <span>{s.label}</span>
                                <span
                                    className={`text-xs px-2 py-0.5 rounded tabular-nums ${
                                        isActive
                                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                            : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                    }`}
                                >
                                    {s.countText}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </nav>

            {/* Main Content */}
            <main className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
                <div className="max-w-7xl mx-auto space-y-5">
                    {/* Explicit Source -> Target Academic Period Picker */}
                    <section
                        aria-label="Pemilihan periode kenaikan kelas"
                        className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3"
                    >
                        <div className="flex flex-col lg:flex-row lg:items-end gap-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
                                <div>
                                    <label
                                        htmlFor="promotion-from-year"
                                        className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                                    >
                                        Tahun Ajaran Sumber
                                    </label>
                                    <select
                                        id="promotion-from-year"
                                        value={wizard.fromAcademicYearId}
                                        onChange={e => wizard.handleChangeFromAcademicYear(e.target.value)}
                                        className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                                    >
                                        <option value="">Pilih tahun sumber</option>
                                        {wizard.availableAcademicYears.map(y => (
                                            <option key={y.id} value={y.id}>
                                                {y.name}
                                                {y.is_active ? ' (Aktif)' : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label
                                        htmlFor="promotion-from-semester"
                                        className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                                    >
                                        Semester Sumber
                                    </label>
                                    <select
                                        id="promotion-from-semester"
                                        value={wizard.fromSemesterId}
                                        onChange={e => wizard.handleChangeFromSemester(e.target.value)}
                                        disabled={wizard.fromSemesters.length === 0}
                                        className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                                    >
                                        <option value="">Pilih semester sumber</option>
                                        {wizard.fromSemesters.map(s => (
                                            <option key={s.id} value={s.id}>
                                                Semester {s.semester_number} ({s.name})
                                                {s.is_active ? ' • Aktif' : ''}
                                                {s.is_locked ? ' • Terkunci' : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="hidden lg:flex items-center justify-center pb-2.5 text-slate-400">
                                <ArrowRight className="w-5 h-5" aria-hidden="true" />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
                                <div>
                                    <label
                                        htmlFor="promotion-to-year"
                                        className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                                    >
                                        Tahun Ajaran Tujuan
                                    </label>
                                    <select
                                        id="promotion-to-year"
                                        value={wizard.toAcademicYearId}
                                        onChange={e => wizard.handleChangeToAcademicYear(e.target.value)}
                                        className={`w-full min-h-[44px] sm:min-h-[40px] px-3 py-1.5 text-sm rounded-lg border bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                                            !wizard.periodValidation.isValid
                                                ? 'border-amber-400 dark:border-amber-600'
                                                : 'border-slate-200 dark:border-slate-700'
                                        }`}
                                    >
                                        <option value="">
                                            {wizard.periodValidation.needsNewTargetYear
                                                ? 'Belum ada tahun ajaran baru'
                                                : 'Pilih tahun tujuan'}
                                        </option>
                                        {wizard.availableAcademicYears.map(y => (
                                            <option key={y.id} value={y.id}>
                                                {y.name}
                                                {y.is_active ? ' (Aktif)' : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label
                                        htmlFor="promotion-to-semester"
                                        className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                                    >
                                        Semester Tujuan
                                    </label>
                                    <select
                                        id="promotion-to-semester"
                                        value={wizard.toSemesterId}
                                        onChange={e => wizard.handleChangeToSemester(e.target.value)}
                                        disabled={wizard.toSemesters.length === 0}
                                        className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                                    >
                                        <option value="">Pilih semester tujuan</option>
                                        {wizard.toSemesters.map(s => (
                                            <option key={s.id} value={s.id}>
                                                Semester {s.semester_number} ({s.name})
                                                {s.is_locked ? ' • Terkunci' : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span>
                                Tahun kelulusan Kelas 6: <strong className="text-slate-700 dark:text-slate-200">{wizard.graduationYear}</strong> • Riwayat kelas lama dicatat pada tahun sumber.
                            </span>
                        </div>

                        {!wizard.periodValidation.isValid && (
                            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                                    <div className="space-y-0.5">
                                        {wizard.periodValidation.errors.map((err, idx) => (
                                            <p key={idx}>{err}</p>
                                        ))}
                                    </div>
                                </div>
                                {wizard.periodValidation.needsNewTargetYear && onRequestCreateAcademicYear && (
                                    <Button
                                        type="button"
                                        variant="primary"
                                        size="sm"
                                        onClick={() =>
                                            onRequestCreateAcademicYear(wizard.periodValidation.suggestedNextYear)
                                        }
                                        className="shrink-0"
                                    >
                                        <PlusCircle className="w-4 h-4 mr-1.5" aria-hidden="true" />
                                        Buat Tahun Ajaran {wizard.periodValidation.suggestedNextYear?.name || 'Baru'}
                                    </Button>
                                )}
                            </div>
                        )}
                    </section>

                    {wizard.loading ? (
                        <div className="py-20 text-center space-y-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                            <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
                            <p className="text-sm text-slate-600 dark:text-slate-400">
                                Memuat data kelas dan nilai siswa...
                            </p>
                        </div>
                    ) : wizard.loadError ? (
                        <div className="p-8 text-center space-y-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 max-w-lg mx-auto">
                            <AlertTriangle className="w-8 h-8 text-rose-600 mx-auto" aria-hidden="true" />
                            <div className="space-y-1">
                                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                                    Gagal Memuat Data
                                </h2>
                                <p className="text-sm text-slate-600 dark:text-slate-400">{wizard.loadError}</p>
                            </div>
                            <Button variant="primary" onClick={wizard.loadWorkspace}>
                                Muat Ulang
                            </Button>
                        </div>
                    ) : (
                        <>
                            {wizard.workspace?.appliedBatch && (
                                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-3">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                        <div className="flex items-start gap-3">
                                            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                                            <div className="text-sm text-amber-900 dark:text-amber-200">
                                                <p className="font-semibold">
                                                    Kenaikan kelas periode {wizard.effectiveYearName} sudah diterapkan pada{' '}
                                                    {wizard.workspace.appliedBatch.executed_at
                                                        ? new Date(wizard.workspace.appliedBatch.executed_at).toLocaleString('id-ID')
                                                        : '-'}
                                                </p>
                                                <p className="text-amber-800 dark:text-amber-300 mt-0.5 text-xs">
                                                    Jika ada kesalahan pembagian rombel, Anda dapat membatalkan perubahan ini untuk mengembalikan siswa ke kelas semula dan menghapus penugasan guru hasil salinan.
                                                </p>
                                                {wizard.hasLockedSemester && (
                                                    <p className="text-rose-700 dark:text-rose-300 mt-1 text-xs font-medium">
                                                        Rollback dinonaktifkan karena semester sumber atau tujuan sedang dikunci.
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        {wizard.isAdmin && !wizard.rollbackConfirmOpen && (
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() =>
                                                    wizard.handleRequestRollback(wizard.workspace!.appliedBatch!)
                                                }
                                                disabled={wizard.rollingBack || wizard.hasLockedSemester}
                                                className="shrink-0"
                                            >
                                                <RotateCcw className="w-4 h-4 mr-1.5" aria-hidden="true" />
                                                Batalkan Kenaikan Kelas
                                            </Button>
                                        )}
                                    </div>

                                    {wizard.isAdmin && wizard.rollbackConfirmOpen && (
                                        <div className="p-3.5 rounded-lg bg-white dark:bg-slate-900/70 border border-rose-200 dark:border-rose-800/70 space-y-3">
                                            {wizard.checkingRollbackImpact ? (
                                                <p className="text-xs text-slate-600 dark:text-slate-300">
                                                    Memeriksa dampak pembatalan pada semester tujuan...
                                                </p>
                                            ) : wizard.rollbackImpact?.hasNewerAppliedBatch ? (
                                                <div className="space-y-2">
                                                    <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                                                        Rollback diblokir: sudah ada batch kenaikan kelas yang lebih baru. Batalkan batch terbaru terlebih dahulu.
                                                    </p>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={wizard.handleCancelRollback}
                                                    >
                                                        Tutup
                                                    </Button>
                                                </div>
                                            ) : (
                                                <div className="space-y-2.5">
                                                    <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                                                        Konfirmasi Pembatalan Kenaikan Kelas ({wizard.effectiveYearName})
                                                    </p>
                                                    {hasTargetUsageWarning && (
                                                        <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-900 dark:text-rose-200">
                                                            <strong>Peringatan:</strong> Semester tujuan sudah memiliki{' '}
                                                            <strong>{wizard.rollbackImpact?.academicRecordsCount ?? 0} catatan nilai</strong> dan{' '}
                                                            <strong>{wizard.rollbackImpact?.attendanceCount ?? 0} catatan absensi</strong>. Pembatalan tidak menghapus nilai/absensi tersebut, tetapi mengembalikan kelas siswa ke posisi sebelum kenaikan.
                                                        </div>
                                                    )}
                                                    <p className="text-xs text-slate-600 dark:text-slate-300">
                                                        Siswa akan dikembalikan ke kelas, status, dan `last_class_name` semula, serta penugasan guru hasil salinan batch ini akan dihapus.
                                                    </p>
                                                    <div className="flex items-center gap-2">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={wizard.handleCancelRollback}
                                                            disabled={wizard.rollingBack}
                                                        >
                                                            Batal
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="primary"
                                                            size="sm"
                                                            onClick={() =>
                                                                wizard.handleConfirmRollback(
                                                                    wizard.workspace!.appliedBatch!.id
                                                                )
                                                            }
                                                            disabled={wizard.rollingBack || wizard.hasLockedSemester}
                                                            className="bg-rose-600 hover:bg-rose-700 text-white"
                                                        >
                                                            {wizard.rollingBack
                                                                ? 'Membatalkan...'
                                                                : hasTargetUsageWarning
                                                                    ? 'Ya, Tetap Batalkan Kenaikan Kelas'
                                                                    : 'Ya, Batalkan Sekarang'}
                                                        </Button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {wizard.step === 1 && (
                                <Step1Graduation
                                    workspace={wizard.workspace}
                                    draft={wizard.draft}
                                    grade6Students={wizard.grade6Students}
                                    filteredGrade6Students={wizard.filteredGrade6Students}
                                    classById={wizard.classById}
                                    grade6Search={wizard.grade6Search}
                                    onSearchChange={wizard.setGrade6Search}
                                    grade6ClassFilter={wizard.grade6ClassFilter}
                                    onClassFilterChange={wizard.setGrade6ClassFilter}
                                    onToggleGraduateStudent={wizard.handleToggleGraduateStudent}
                                    onGraduateAll={wizard.handleGraduateAllGrade6}
                                />
                            )}

                            {wizard.step === 2 && (
                                <Step2RegularPromotion
                                    workspace={wizard.workspace}
                                    draft={wizard.draft}
                                    groupedRegularClasses={wizard.groupedRegularClasses}
                                    planCoverage={wizard.planCoverage}
                                    expandedClassId={wizard.expandedClassId}
                                    onToggleExpandClass={wizard.setExpandedClassId}
                                    onSetClassTargetOverride={wizard.handleSetClassTargetOverride}
                                    onToggleRetainedStudent={wizard.handleToggleRetainedRegular}
                                />
                            )}

                            {wizard.step === 3 && (
                                <Step3Grade4Allocation
                                    workspace={wizard.workspace}
                                    draft={wizard.draft}
                                    grade4Counters={wizard.grade4Counters}
                                    filteredGrade3Students={wizard.filteredGrade3Students}
                                    searchQuery={wizard.searchQuery}
                                    onSearchQueryChange={wizard.setSearchQuery}
                                    sourceClassFilter={wizard.sourceClassFilter}
                                    onSourceClassFilterChange={wizard.setSourceClassFilter}
                                    placementFilter={wizard.placementFilter}
                                    onPlacementFilterChange={wizard.setPlacementFilter}
                                    onGenerateBalancedDraft={wizard.handleGenerateBalancedDraft}
                                    onAssignStudent={wizard.handleAssignGrade3Student}
                                />
                            )}

                            {wizard.step === 4 && (
                                <Step4SummaryExecute
                                    effectiveYearName={wizard.effectiveYearName}
                                    fromPeriodLabel={fromPeriodLabel}
                                    toPeriodLabel={toPeriodLabel}
                                    graduationYear={wizard.graduationYear}
                                    periodValidation={wizard.periodValidation}
                                    planCoverage={wizard.planCoverage}
                                    onGoToStep2={() => wizard.setStep(2)}
                                    onGoToStep3={() => wizard.setStep(3)}
                                    onRequestCreateAcademicYear={onRequestCreateAcademicYear}
                                    moveSummary={wizard.moveSummary}
                                    classTransitionSummary={wizard.classTransitionSummary}
                                    copyTeacherAssignments={wizard.draft.copyTeacherAssignments}
                                    onToggleCopyTeacherAssignments={wizard.handleSetCopyTeacherAssignments}
                                    confirmExecute={wizard.confirmExecute}
                                />
                            )}
                        </>
                    )}
                </div>
            </main>

            {/* Bottom Action Bar */}
            <footer
                className="shrink-0 bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 px-4 sm:px-6 py-3"
                style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}
            >
                <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                    <div className="flex items-center gap-2">
                        {wizard.step > 1 ? (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => wizard.setStep((wizard.step - 1) as StepNumber)}
                            >
                                Sebelumnya
                            </Button>
                        ) : (
                            <Button type="button" variant="ghost" onClick={onClose} disabled={isBusy}>
                                Tutup
                            </Button>
                        )}

                        <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            onClick={wizard.handleExportExcel}
                            disabled={wizard.loading || wizard.plannedMoves.length === 0}
                            className="sm:hidden min-h-[44px] min-w-[44px]"
                            title="Unduh Excel"
                            aria-label="Unduh Excel"
                        >
                            <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                        </Button>

                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={wizard.handleSaveDraft}
                            disabled={wizard.savingDraft || wizard.loading}
                            className="sm:hidden min-h-[44px]"
                        >
                            <Save className="w-4 h-4 mr-1" aria-hidden="true" />
                            {wizard.savingDraft ? 'Menyimpan...' : 'Draf'}
                        </Button>
                    </div>

                    <div className="flex items-center gap-2 ml-auto">
                        {wizard.step < 4 ? (
                            <Button
                                type="button"
                                variant="primary"
                                onClick={() => wizard.setStep((wizard.step + 1) as StepNumber)}
                            >
                                Lanjut
                            </Button>
                        ) : (
                            wizard.isAdmin && !wizard.workspace?.appliedBatch && (
                                !wizard.confirmExecute ? (
                                    <Button
                                        type="button"
                                        variant="primary"
                                        onClick={() => wizard.setConfirmExecute(true)}
                                        disabled={wizard.executing || !wizard.canExecute}
                                    >
                                        Simpan Kenaikan Kelas
                                    </Button>
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            onClick={() => wizard.setConfirmExecute(false)}
                                            disabled={wizard.executing}
                                        >
                                            Batal
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="primary"
                                            onClick={wizard.handleExecutePromotion}
                                            disabled={wizard.executing || !wizard.canExecute}
                                            className="bg-rose-600 hover:bg-rose-700 text-white"
                                        >
                                            {wizard.executing ? 'Menyimpan...' : 'Ya, Simpan Sekarang'}
                                        </Button>
                                    </div>
                                )
                            )
                        )}
                    </div>
                </div>
            </footer>
        </div>,
        document.body
    );
};

export default GradePromotionModal;
