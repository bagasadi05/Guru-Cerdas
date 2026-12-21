import React, { lazy, Suspense } from 'react';
import { CalendarIcon, InfoIcon, AlertTriangle, RotateCcw } from 'lucide-react';
import { Modal } from '../ui/Modal';
import BottomSheet from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { AiAnalysis } from '../../types';
import { attendanceCopy } from '../../locales/attendance';
import { useI18n } from '../../utils/i18n';

const AttendanceExportModal = lazy(() =>
    import('./AttendanceExportModal').then(module => ({ default: module.AttendanceExportModal }))
);
const AiAnalysisModal = lazy(() =>
    import('./AiAnalysisModal').then(module => ({ default: module.AiAnalysisModal }))
);

export interface AttendanceModalsProps {
    // Saving Overlay
    isSaving: boolean;

    // AI Analysis Modal
    isAiModalOpen: boolean;
    setIsAiModalOpen: (open: boolean) => void;
    isAiLoading: boolean;
    aiAnalysisResult: AiAnalysis | null;
    aiError?: string | null;

    // Note Modal
    isNoteModalOpen: boolean;
    setIsNoteModalOpen: (open: boolean) => void;
    noteText: string;
    setNoteText: (text: string) => void;
    handleSaveNote: () => void;

    // Export Modal
    isExportModalOpen: boolean;
    setIsExportModalOpen: (open: boolean) => void;
    handleExport: (format: 'pdf' | 'excel') => void;
    isExporting: boolean;
    exportMonth: string;
    setExportMonth: (month: string) => void;
    attendanceClasses: Array<{ id: string; name: string }>;
    selectedExportClasses: string[];
    setSelectedExportClasses: (classes: string[]) => void;
    exportPeriod: 'monthly' | 'semester';
    setExportPeriod: (period: 'monthly' | 'semester') => void;
    exportSemesterId: string | null;
    setExportSemesterId: (id: string | null) => void;

    // DatePicker BottomSheet
    isDatePickerOpen: boolean;
    setDatePickerOpen: (open: boolean) => void;
    selectedDate: string;
    setSelectedDate: (date: string) => void;
    today: string;
    yesterday: string;
    selectedSemester?: { start_date?: string; end_date?: string } | null;

    // Save Confirmation Modal
    isSaveConfirmOpen: boolean;
    setIsSaveConfirmOpen: (open: boolean) => void;
    unmarkedStudentsCount: number;
    performSave: () => Promise<unknown> | void;
    cancelSave?: () => void;

    // Reset Attendance Modal
    isResetModalOpen: boolean;
    setIsResetModalOpen: (open: boolean) => void;
    selectedClassName?: string;
    confirmResetAttendance: () => Promise<void> | void;
    isResetting: boolean;
}

const ModalLoadingFallback = () => (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40 flex items-center justify-center">
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 px-6 py-4 flex items-center gap-3">
            <div className="w-5 h-5 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">Memuat...</span>
        </div>
    </div>
);

export const AttendanceModals: React.FC<AttendanceModalsProps> = ({
    isSaving,
    isAiModalOpen,
    setIsAiModalOpen,
    isAiLoading,
    aiAnalysisResult,
    aiError = null,
    isNoteModalOpen,
    setIsNoteModalOpen,
    noteText,
    setNoteText,
    handleSaveNote,
    isExportModalOpen,
    setIsExportModalOpen,
    handleExport,
    isExporting,
    exportMonth,
    setExportMonth,
    attendanceClasses,
    selectedExportClasses,
    setSelectedExportClasses,
    exportPeriod,
    setExportPeriod,
    exportSemesterId,
    setExportSemesterId,
    isDatePickerOpen,
    setDatePickerOpen,
    selectedDate,
    setSelectedDate,
    today,
    yesterday,
    selectedSemester,
    isSaveConfirmOpen,
    setIsSaveConfirmOpen,
    unmarkedStudentsCount,
    performSave,
    cancelSave,
    isResetModalOpen,
    setIsResetModalOpen,
    selectedClassName,
    confirmResetAttendance,
    isResetting,
}) => {
    const { language } = useI18n();
    const copy = attendanceCopy[language];
    const cancelConfirmation = () => { if (cancelSave) cancelSave(); else setIsSaveConfirmOpen(false); };

    const isDateWithinSemester = (dateStr: string) => {
        if (!selectedSemester?.start_date && !selectedSemester?.end_date) return true;
        if (selectedSemester.start_date && dateStr < selectedSemester.start_date) return false;
        if (selectedSemester.end_date && dateStr > selectedSemester.end_date) return false;
        return true;
    };

    const isTodayInSemester = isDateWithinSemester(today);
    const isYesterdayInSemester = isDateWithinSemester(yesterday);
    const parsedSelectedDate = selectedDate ? new Date(`${selectedDate}T00:00:00`) : new Date();

    return (
        <>
            {isSaving && (
                <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40 flex items-center justify-center">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 text-center p-6">
                        <div className="w-12 h-12 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">Menyimpan Absensi</h3>
                        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Mohon tunggu sebentar...</p>
                    </div>
                </div>
            )}

            {isAiModalOpen && (
                !isAiLoading && aiError ? (
                    <Modal
                        title="Analisis Kehadiran AI"
                        isOpen={isAiModalOpen}
                        onClose={() => setIsAiModalOpen(false)}
                    >
                        <div
                            role="alert"
                            className="p-4 bg-rose-50 dark:bg-rose-900/20 rounded-xl border border-rose-200 dark:border-rose-800 flex items-start gap-3"
                        >
                            <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
                            <div className="space-y-1">
                                <h4 className="font-bold text-rose-900 dark:text-rose-200 text-sm">Analisis Gagal</h4>
                                <p className="text-sm text-rose-800 dark:text-rose-300">{aiError}</p>
                            </div>
                        </div>
                        <div className="flex justify-end mt-4">
                            <Button variant="outline" onClick={() => setIsAiModalOpen(false)}>Tutup</Button>
                        </div>
                    </Modal>
                ) : (
                    <Suspense fallback={<ModalLoadingFallback />}>
                        <AiAnalysisModal
                            isOpen={isAiModalOpen}
                            onClose={() => setIsAiModalOpen(false)}
                            isLoading={isAiLoading}
                            result={aiAnalysisResult}
                        />
                    </Suspense>
                )
            )}

            <Modal title="Catatan Absensi" isOpen={isNoteModalOpen} onClose={() => setIsNoteModalOpen(false)}>
                <div className="space-y-4">
                    <p className="text-sm text-slate-500">Tambahkan catatan untuk siswa yang dipilih.</p>
                    <textarea
                        value={noteText}
                        onChange={(e) => setNoteText(e.target.value)}
                        className="w-full h-32 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:ring-2 focus:ring-emerald-500 focus:border-transparent resize-none"
                        placeholder="Contoh: Pulang cepat karena urusan keluarga..."
                        aria-label="Catatan absensi siswa"
                    />
                    <div className="flex justify-end gap-2">
                        <Button variant="ghost" onClick={() => setIsNoteModalOpen(false)}>Batal</Button>
                        <Button onClick={handleSaveNote}>{copy.noteApply}</Button>
                    </div>
                </div>
            </Modal>

            {isExportModalOpen && (
                <Suspense fallback={<ModalLoadingFallback />}>
                    <AttendanceExportModal
                        isOpen={isExportModalOpen}
                        onClose={() => setIsExportModalOpen(false)}
                        onExport={handleExport}
                        isExporting={isExporting}
                        exportMonth={exportMonth}
                        setExportMonth={setExportMonth}
                        classes={attendanceClasses}
                        selectedExportClasses={selectedExportClasses}
                        setSelectedExportClasses={setSelectedExportClasses}
                        exportPeriod={exportPeriod}
                        setExportPeriod={setExportPeriod}
                        exportSemesterId={exportSemesterId}
                        setExportSemesterId={setExportSemesterId}
                    />
                </Suspense>
            )}

            <BottomSheet isOpen={isDatePickerOpen} onClose={() => setDatePickerOpen(false)} title="Pilih Tanggal Absensi">
                <div className="space-y-6 pb-6">
                    <div className="bg-emerald-50 dark:bg-emerald-950/30 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/50 flex items-start gap-3">
                        <InfoIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                        <p className="text-sm text-emerald-900 dark:text-emerald-200">
                            Anda sedang melihat data absensi untuk tanggal <span className="font-bold">{parsedSelectedDate.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</span>.
                        </p>
                    </div>

                    <div>
                        <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-3">Aksi Cepat</label>
                        <div className="grid grid-cols-2 gap-3">
                            <button
                                type="button"
                                disabled={!isTodayInSemester}
                                onClick={() => {
                                    if (!isTodayInSemester) return;
                                    setSelectedDate(today);
                                    setDatePickerOpen(false);
                                }}
                                className={`flex items-center justify-center gap-2 p-4 min-h-[44px] rounded-xl border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed ${selectedDate === today
                                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm cursor-pointer active:scale-95'
                                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-emerald-400 dark:hover:border-emerald-500 text-slate-700 dark:text-slate-200 cursor-pointer active:scale-95'
                                    }`}
                            >
                                <CalendarIcon className="w-5 h-5" />
                                <span className="font-bold">Hari Ini</span>
                            </button>
                            <button
                                type="button"
                                disabled={!isYesterdayInSemester}
                                onClick={() => {
                                    if (!isYesterdayInSemester) return;
                                    setSelectedDate(yesterday);
                                    setDatePickerOpen(false);
                                }}
                                className={`flex items-center justify-center gap-2 p-4 min-h-[44px] rounded-xl border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed ${selectedDate === yesterday
                                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm cursor-pointer active:scale-95'
                                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-emerald-400 dark:hover:border-emerald-500 text-slate-700 dark:text-slate-200 cursor-pointer active:scale-95'
                                    }`}
                            >
                                <span className="font-bold">Kemarin</span>
                            </button>
                        </div>
                        {(!isTodayInSemester || !isYesterdayInSemester) && (
                            <p className="text-xs text-amber-700 dark:text-amber-300 mt-2">
                                Beberapa tombol cepat dinonaktifkan karena tanggal berada di luar rentang semester aktif.
                            </p>
                        )}
                    </div>

                    <div>
                        <label htmlFor="manual-attendance-date" className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-3">Pilih Tanggal Manual</label>
                        <Input
                            id="manual-attendance-date"
                            type="date"
                            value={selectedDate}
                            onChange={(e) => {
                                const nextDate = e.target.value;
                                if (!nextDate || !isDateWithinSemester(nextDate)) return;
                                setSelectedDate(nextDate);
                                setDatePickerOpen(false);
                            }}
                            min={selectedSemester?.start_date}
                            max={selectedSemester?.end_date}
                            className="w-full h-12 text-lg"
                            aria-label="Pilih tanggal manual"
                        />
                    </div>
                </div>
            </BottomSheet>

            {/* Save Confirmation Modal */}
            <Modal
                isOpen={isSaveConfirmOpen}
                onClose={cancelConfirmation}
                title="Konfirmasi Simpan"
            >
                <div className="space-y-4">
                    <div className="flex items-start gap-3 p-4 bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-800">
                        <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                        <div>
                            <h4 className="font-bold text-amber-900 dark:text-amber-200">Siswa Belum Diabsen</h4>
                            <p className="text-sm text-amber-800 dark:text-amber-300 mt-1">
                                Masih ada <strong>{unmarkedStudentsCount} siswa</strong> yang belum diabsen.
                            </p>
                            <p className="text-sm text-amber-800 dark:text-amber-300 mt-2">
                                Mereka akan otomatis ditandai <strong>"Hadir"</strong> saat disimpan.
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                        <Button
                            onClick={cancelConfirmation}
                            variant="outline"
                            className="flex-1 min-h-[44px]"
                            disabled={isSaving}
                        >
                            Batal
                        </Button>
                        <Button
                            onClick={() => {
                                if (isSaving) return;
                                setIsSaveConfirmOpen(false);
                                void performSave();
                            }}
                            className="flex-1 bg-brand-700 hover:bg-brand-800 text-white min-h-[44px]"
                            disabled={isSaving}
                        >
                            {isSaving ? 'Menyimpan...' : 'Simpan & Tandai Hadir'}
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* Reset Attendance Confirmation Modal */}
            <Modal
                isOpen={isResetModalOpen}
                onClose={() => { if (!isResetting) setIsResetModalOpen(false); }}
                title="Reset Absensi"
            >
                <div className="space-y-4">
                    <div className="flex items-start gap-3 p-4 bg-orange-50 dark:bg-orange-950/30 rounded-xl border border-orange-200 dark:border-orange-800">
                        <AlertTriangle className="w-6 h-6 text-orange-600 dark:text-orange-400 flex-shrink-0 mt-0.5" />
                        <div>
                            <h4 className="font-bold text-orange-900 dark:text-orange-200">Peringatan</h4>
                            <p className="text-sm text-orange-800 dark:text-orange-300 mt-1">
                                Anda akan menghapus <strong>semua data absensi</strong> untuk kelas <strong>{selectedClassName}</strong> pada tanggal <strong>{parsedSelectedDate.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</strong>.
                            </p>
                            <p className="text-sm text-orange-800 dark:text-orange-300 mt-2">
                                Tindakan ini tidak dapat dibatalkan!
                            </p>
                        </div>
                    </div>

                    <div className="flex gap-3 pt-2">
                        <Button
                            onClick={() => { if (!isResetting) setIsResetModalOpen(false); }}
                            variant="outline"
                            className="flex-1 min-h-[44px]"
                            disabled={isResetting}
                        >
                            Batal
                        </Button>
                        <Button
                            onClick={confirmResetAttendance}
                            variant="destructive"
                            className="flex-1 min-h-[44px]"
                            disabled={isResetting}
                        >
                            {isResetting ? (
                                <>
                                    <RotateCcw className="w-4 h-4 mr-2 animate-spin" />
                                    Mereset...
                                </>
                            ) : (
                                <>
                                    <RotateCcw className="w-4 h-4 mr-2" />
                                    Ya, Reset Absensi
                                </>
                            )}
                        </Button>
                    </div>
                </div>
            </Modal>
        </>
    );
};
