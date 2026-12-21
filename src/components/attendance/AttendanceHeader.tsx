import React from 'react';
import { FileSpreadsheet, MoreHorizontal } from 'lucide-react';
import { BrainCircuitIcon, DownloadCloudIcon } from '../Icons';
import { DropdownMenu, DropdownTrigger, DropdownContent, DropdownItem } from '../ui/DropdownMenu';
import { useI18n } from '../../utils/i18n';
import { attendanceCopy } from '../../locales/attendance';

interface AttendanceHeaderProps {
    onAnalyze: () => void;
    onExport: () => void;
    isOnline: boolean;
}

export const AttendanceHeader: React.FC<AttendanceHeaderProps> = ({ onAnalyze, onExport, isOnline }) => {
    const { language } = useI18n();
    return (
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3 sm:mb-4">
            <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight font-serif text-slate-900 dark:text-white">
                    Absensi
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-2xl">
                    {attendanceCopy[language].guidance}
                </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
                <button
                    type="button"
                    onClick={onExport}
                    title="Unduh atau cetak rekap data absensi (PDF / Excel)"
                    className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl text-sm font-semibold transition-all duration-200 bg-emerald-50 hover:bg-emerald-100 active:scale-[0.98] text-emerald-800 border border-emerald-200/90 shadow-sm dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 dark:text-emerald-300 dark:border-emerald-500/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 flex-1 sm:flex-initial"
                >
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                    <span>Rekap Absensi</span>
                    <span className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md bg-emerald-600/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-200">
                        PDF / Excel
                    </span>
                </button>
                <DropdownMenu>
                    <DropdownTrigger aria-label="Pilihan lain absensi" className="!min-h-11 !min-w-11 !h-11 !w-11 !p-0 !rounded-xl shrink-0">
                        <MoreHorizontal className="h-5 w-5" />
                    </DropdownTrigger>
                    <DropdownContent align="right">
                        <DropdownItem className="min-h-11" icon={<BrainCircuitIcon className="w-4 h-4" />} onClick={onAnalyze} disabled={!isOnline}>
                            <span className="flex flex-col text-left">
                                <span>Analisis kehadiran dengan AI</span>
                                {!isOnline && (
                                    <span className="text-[11px] font-normal text-slate-600 dark:text-slate-300">
                                        Memerlukan koneksi internet
                                    </span>
                                )}
                            </span>
                        </DropdownItem>
                        <DropdownItem className="min-h-11" icon={<DownloadCloudIcon className="w-4 h-4" />} onClick={onExport}>
                            Ekspor Data
                        </DropdownItem>
                    </DropdownContent>
                </DropdownMenu>
            </div>
        </header>
    );
};
