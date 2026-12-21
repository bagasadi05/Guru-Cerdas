import React, { useEffect, useRef, useState } from 'react';
import {
    Sparkles,
    ShieldAlert,
    ChevronDown,
    Eye,
    PlusCircle,
    Download,
    Printer,
    FileSpreadsheet,
    Zap,
    RotateCcw,
    Send,
    BookOpen,
} from 'lucide-react';
import { Button } from '../../../ui/Button';
import type { UseBintangEvaluationReturn } from '../hooks/useBintangEvaluation';
import type { AspectPointsSummary } from '../../../../services/bintangService';

interface BintangActionBarProps {
    isWalas: boolean;
    studentsCount: number;
    isLoading: boolean;
    loadError: string | null;
    isSemesterLocked?: boolean;
    evalHook: UseBintangEvaluationReturn;
    getAspectSummary: (studentId: string) => AspectPointsSummary;
    onOpenAddKeaktifan: () => void;
    onOpenAddViolation: () => void;
    onOpenObservation: () => void;
    onOpenMentoring: () => void;
    onOpenBulkExport: () => void;
    onOpenRapotanGuide?: () => void;
    selectedPrintDate?: string;
}

export const BintangActionBar: React.FC<BintangActionBarProps> = ({
    isWalas,
    studentsCount,
    isLoading,
    loadError,
    isSemesterLocked = false,
    evalHook,
    getAspectSummary,
    onOpenAddKeaktifan,
    onOpenAddViolation,
    onOpenObservation,
    onOpenMentoring,
    onOpenBulkExport,
    onOpenRapotanGuide,
    selectedPrintDate,
}) => {
    const [showMoreActions, setShowMoreActions] = useState(false);
    const moreMenuRef = useRef<HTMLDivElement>(null);

    const mutateDisabledReason = isSemesterLocked
        ? 'Semester sedang terkunci — data tidak dapat diubah.'
        : loadError
        ? 'Gagal memuat data. Muat ulang halaman sebelum mengubah data.'
        : null;

    const generateDisabled =
        isSemesterLocked ||
        evalHook.isGenerating ||
        studentsCount === 0 ||
        isLoading ||
        Boolean(loadError);

    const generateDisabledReason = isSemesterLocked
        ? 'Semester sedang terkunci — tidak dapat men-generate rapor.'
        : loadError
        ? 'Gagal memuat data.'
        : studentsCount === 0
        ? 'Pilih kelas yang memiliki siswa terlebih dahulu.'
        : null;

    const publishDisabled =
        isSemesterLocked ||
        evalHook.evalStats.filled === 0 ||
        evalHook.isPublishing ||
        isLoading ||
        Boolean(loadError);

    const publishDisabledReason = isSemesterLocked
        ? 'Semester sedang terkunci — tidak dapat mempublikasikan rapor.'
        : evalHook.evalStats.filled === 0
        ? 'Belum ada rapor terisi untuk dipublikasikan.'
        : loadError
        ? 'Gagal memuat data.'
        : null;

    useEffect(() => {
        if (!showMoreActions) return;
        const handleOutside = (event: MouseEvent) => {
            if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
                setShowMoreActions(false);
            }
        };
        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setShowMoreActions(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        document.addEventListener('keydown', handleEscape);
        return () => {
            document.removeEventListener('mousedown', handleOutside);
            document.removeEventListener('keydown', handleEscape);
        };
    }, [showMoreActions]);

    return (
        <div className="bg-white dark:bg-slate-900 p-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Kiri: Aksi Input Utama */}
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        onClick={onOpenAddKeaktifan}
                        disabled={isSemesterLocked}
                        aria-describedby={isSemesterLocked ? 'bintang-action-locked-note' : undefined}
                        title={isSemesterLocked ? 'Semester sedang terkunci' : 'Tambah poin keaktifan siswa'}
                        className="flex items-center gap-1.5 text-sm h-10 px-4 font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm shadow-emerald-600/20 cursor-pointer active:scale-95 duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <Sparkles size={15} aria-hidden="true" />
                        <span>+ Poin Keaktifan</span>
                    </Button>
                    <Button
                        onClick={onOpenAddViolation}
                        disabled={isSemesterLocked}
                        aria-describedby={isSemesterLocked ? 'bintang-action-locked-note' : undefined}
                        title={isSemesterLocked ? 'Semester sedang terkunci' : 'Catat pelanggaran siswa'}
                        className="flex items-center gap-1.5 text-sm h-10 px-4 font-medium bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-sm shadow-rose-600/20 cursor-pointer active:scale-95 duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <ShieldAlert size={15} aria-hidden="true" />
                        <span>+ Pelanggaran</span>
                    </Button>

                    {/* Tombol sekunder (toggle) */}
                    <div className="relative" ref={moreMenuRef}>
                        <Button
                            variant="outline"
                            aria-expanded={showMoreActions}
                            aria-haspopup="menu"
                            aria-controls="bintang-more-actions-menu"
                            onClick={() => setShowMoreActions((v) => !v)}
                            className="flex items-center gap-1.5 text-sm h-10 px-3 font-medium rounded-xl border-slate-200 dark:border-slate-700 cursor-pointer active:scale-95 duration-150"
                            title="Aksi lainnya"
                        >
                            <span className="text-slate-600 dark:text-slate-300">Lainnya</span>
                            <ChevronDown
                                size={14}
                                aria-hidden="true"
                                className={`text-slate-400 transition-transform duration-200 ${
                                    showMoreActions ? 'rotate-180' : ''
                                }`}
                            />
                        </Button>
                        {showMoreActions && (
                            <div
                                id="bintang-more-actions-menu"
                                role="menu"
                                aria-label="Aksi lainnya"
                                className="absolute left-0 top-full mt-1.5 z-20 min-w-[180px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1"
                            >
                                <button
                                    type="button"
                                    role="menuitem"
                                    disabled={isSemesterLocked}
                                    title={isSemesterLocked ? 'Semester sedang terkunci' : undefined}
                                    onClick={() => {
                                        onOpenObservation();
                                        setShowMoreActions(false);
                                    }}
                                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer active:scale-[0.98] transition-transform focus:outline-none focus-visible:bg-slate-100 dark:focus-visible:bg-slate-800"
                                >
                                    <Eye size={15} className="text-slate-400" aria-hidden="true" /> Observasi Harian
                                </button>
                                {isWalas && (
                                    <button
                                        type="button"
                                        role="menuitem"
                                        disabled={isSemesterLocked}
                                        title={isSemesterLocked ? 'Semester sedang terkunci' : undefined}
                                        onClick={() => {
                                            onOpenMentoring();
                                            setShowMoreActions(false);
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer active:scale-[0.98] transition-transform focus:outline-none focus-visible:bg-slate-100 dark:focus-visible:bg-slate-800"
                                    >
                                        <PlusCircle size={15} className="text-slate-400" aria-hidden="true" /> Catat Pembinaan
                                    </button>
                                )}
                                {isWalas && <div className="my-1 h-px bg-slate-100 dark:bg-slate-800" />}
                                {isWalas && (
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            onOpenBulkExport();
                                            setShowMoreActions(false);
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-brand-600 dark:text-brand-400 font-medium hover:bg-brand-50 dark:hover:bg-brand-900/20 cursor-pointer active:scale-[0.98] transition-transform focus:outline-none focus-visible:bg-brand-50 dark:focus-visible:bg-brand-900/20"
                                    >
                                        <Download size={15} aria-hidden="true" /> Export Bulk...
                                    </button>
                                )}
                                {isWalas && (
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            evalHook.handleDownloadClassPdf(selectedPrintDate);
                                            setShowMoreActions(false);
                                        }}
                                        disabled={evalHook.isDownloadingClass || evalHook.isDownloadingBulk}
                                        className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer active:scale-[0.98] transition-transform focus:outline-none focus-visible:bg-slate-100 dark:focus-visible:bg-slate-800"
                                    >
                                        <Printer size={15} className="text-slate-400" aria-hidden="true" />{' '}
                                        {evalHook.isDownloadingClass ? 'Proses...' : 'Cetak Rapor Kelas'}
                                    </button>
                                )}
                                {isWalas && (
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            evalHook.handleExportExcel();
                                            setShowMoreActions(false);
                                        }}
                                        disabled={evalHook.isExportingExcel || studentsCount === 0}
                                        className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer active:scale-[0.98] transition-transform focus:outline-none focus-visible:bg-slate-100 dark:focus-visible:bg-slate-800"
                                    >
                                        <FileSpreadsheet size={15} className="text-slate-400" aria-hidden="true" />{' '}
                                        {evalHook.isExportingExcel ? 'Proses...' : 'Export Rekap Excel'}
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    {isWalas && onOpenRapotanGuide && (
                        <Button
                            variant="outline"
                            onClick={onOpenRapotanGuide}
                            disabled={studentsCount === 0 || isLoading || Boolean(loadError)}
                            className="flex items-center gap-1.5 text-sm h-10 px-3.5 font-medium rounded-xl border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 bg-amber-50/60 dark:bg-amber-950/20 hover:bg-amber-100 dark:hover:bg-amber-950/40 cursor-pointer active:scale-95 duration-150 disabled:opacity-50"
                            title="Buka panduan penyampaian rapotan per siswa untuk wali murid (bisa dicetak & salin WA)"
                        >
                            <BookOpen size={15} aria-hidden="true" />
                            <span>Pegangan Rapotan</span>
                        </Button>
                    )}
                </div>

                {/* Kanan: Evaluasi Bulanan (Walas only) */}
                {isWalas && (
                    <div className="flex items-center gap-2">
                        <Button
                            onClick={() => evalHook.handleGenerateAll(getAspectSummary)}
                            disabled={generateDisabled}
                            aria-label="Generate evaluasi bulanan otomatis untuk semua siswa"
                            aria-describedby={generateDisabled && generateDisabledReason ? 'bintang-generate-hint' : undefined}
                            title={generateDisabledReason || 'Generate evaluasi bulanan otomatis untuk semua siswa'}
                            variant="outline"
                            className="flex items-center gap-1.5 text-sm h-10 px-3 sm:px-4 font-medium border-brand-200 dark:border-brand-800/60 text-brand-600 dark:text-brand-400 bg-brand-50/50 dark:bg-brand-900/20 hover:bg-brand-100 dark:hover:bg-brand-900/40 rounded-xl cursor-pointer active:scale-95 duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <Zap size={16} aria-hidden="true" />
                            <span className="hidden sm:inline">
                                {evalHook.isGenerating ? 'Proses...' : 'Generate'}
                            </span>
                            <span className="sm:hidden">
                                {evalHook.isGenerating ? '...' : 'Gen'}
                            </span>
                        </Button>
                        {evalHook.evalStats.published > 0 && (
                            <Button
                                onClick={evalHook.handleUnpublish}
                                disabled={isSemesterLocked || evalHook.isUnpublishing}
                                aria-label="Batal publikasi semua rapor terbit ke Draft"
                                aria-describedby={isSemesterLocked ? 'bintang-action-locked-note' : undefined}
                                variant="outline"
                                className="flex items-center gap-1.5 text-sm h-10 px-3.5 font-medium border-amber-300 dark:border-amber-700/60 text-amber-700 dark:text-amber-400 bg-amber-50/70 dark:bg-amber-950/20 hover:bg-amber-100 dark:hover:bg-amber-950/40 rounded-xl shadow-sm cursor-pointer active:scale-95 duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
                                title={isSemesterLocked ? 'Semester sedang terkunci' : 'Kembalikan semua rapor terbit ke status Draft agar bisa diedit kembali'}
                            >
                                <RotateCcw size={15} aria-hidden="true" />
                                <span className="hidden sm:inline">
                                    {evalHook.isUnpublishing ? 'Membatalkan...' : 'Batal Publikasi'}
                                </span>
                                <span className="sm:hidden">Batal</span>
                            </Button>
                        )}
                        <Button
                            onClick={evalHook.handlePublish}
                            disabled={publishDisabled}
                            aria-label="Publikasi rapor bulanan"
                            aria-describedby={publishDisabled && publishDisabledReason ? 'bintang-publish-hint' : undefined}
                            title={publishDisabledReason || 'Publikasi rapor bulanan ke wali murid'}
                            className="bg-brand-600 hover:bg-brand-700 text-white flex items-center gap-1.5 text-sm h-10 px-4 font-medium rounded-xl shadow-sm shadow-brand-600/20 cursor-pointer active:scale-95 duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <Send size={16} aria-hidden="true" />
                            <span>Publikasi</span>
                        </Button>
                    </div>
                )}
            </div>

            {(mutateDisabledReason || (isWalas && (generateDisabled && generateDisabledReason) || (publishDisabled && publishDisabledReason))) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {mutateDisabledReason && (
                        <span id="bintang-action-locked-note" role="status">
                            {mutateDisabledReason}
                        </span>
                    )}
                    {!mutateDisabledReason && isWalas && generateDisabled && generateDisabledReason && (
                        <span id="bintang-generate-hint">{generateDisabledReason}</span>
                    )}
                    {!mutateDisabledReason && isWalas && publishDisabled && publishDisabledReason && (
                        <span id="bintang-publish-hint">{publishDisabledReason}</span>
                    )}
                </div>
            )}
        </div>
    );
};
