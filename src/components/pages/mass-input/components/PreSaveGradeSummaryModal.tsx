import React, { useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, Users, BarChart3 } from 'lucide-react';
import { Modal } from '../../../ui/Modal';
import { Button } from '../../../ui/Button';
import { GradeDistributionMini } from '../../../ui/GradeDistributionChart';
import { calculateGradeStats } from '../../../../utils/gradeValidator';
import type { StudentRow } from '../types';

import { setSkipGradeSaveSummary } from '../utils/gradeSaveSummaryPref';

export interface PreSaveGradeSummaryModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirmSave: () => void;
    students: Pick<StudentRow, 'id' | 'name'>[];
    scores: Record<string, string>;
    kkm: number;
    subject: string;
    assessmentName: string;
    className?: string;
    isSubmitting?: boolean;
    isOnline?: boolean;
}

export const PreSaveGradeSummaryModal: React.FC<PreSaveGradeSummaryModalProps> = ({
    isOpen,
    onClose,
    onConfirmSave,
    students,
    scores,
    kkm,
    subject,
    assessmentName,
    className,
    isSubmitting = false,
    isOnline = true,
}) => {
    const [dontShowAgain, setDontShowAgain] = useState(false);

    const { stats, unfilledStudents } = useMemo(() => {
        const entries = students.map((student) => ({
            studentId: student.id,
            studentName: student.name,
            score: scores[student.id] ?? '',
        }));
        const computedStats = calculateGradeStats(entries, kkm);
        const missing = students.filter((student) => {
            const raw = scores[student.id];
            return raw === undefined || raw.trim() === '' || Number.isNaN(Number(raw));
        });
        return { stats: computedStats, unfilledStudents: missing };
    }, [students, scores, kkm]);

    const handleConfirm = () => {
        if (dontShowAgain) {
            setSkipGradeSaveSummary(true);
        }
        onConfirmSave();
    };

    const previewMissingNames = unfilledStudents.slice(0, 5).map((s) => s.name);
    const remainingMissingCount = Math.max(0, unfilledStudents.length - previewMissingNames.length);

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title="Ringkasan Sebelum Simpan"
            maxWidth="max-w-lg"
        >
            <div className="space-y-4">
                {/* Context chips */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                    {className && (
                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold">
                            {className}
                        </span>
                    )}
                    {subject && (
                        <span className="px-2.5 py-1 rounded-lg bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 font-semibold">
                            {subject}
                        </span>
                    )}
                    {assessmentName && (
                        <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-semibold">
                            {assessmentName}
                        </span>
                    )}
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">
                        KKM {kkm}
                    </span>
                </div>

                {/* 4 Visual Metric Tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            <Users className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Dinilai</span>
                        </div>
                        <p className="mt-1 text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                            {stats.count}
                            <span className="text-xs font-medium text-slate-400">/{students.length}</span>
                        </p>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Rata-rata</span>
                        </div>
                        <p className="mt-1 text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                            {stats.count > 0 ? stats.average : '-'}
                        </p>
                    </div>

                    <div className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Tuntas</span>
                        </div>
                        <p className="mt-1 text-lg font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                            {stats.aboveKkmCount}
                        </p>
                    </div>

                    <div className="p-3 rounded-xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-800/60">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>&lt; KKM</span>
                        </div>
                        <p className="mt-1 text-lg font-extrabold text-rose-700 dark:text-rose-300 tabular-nums">
                            {stats.belowKkmCount}
                        </p>
                    </div>
                </div>

                {/* Mini Distribution Bar */}
                {stats.count > 0 && (
                    <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60">
                        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-2">
                            <span>Sebaran Nilai</span>
                            <span className="tabular-nums">
                                Min {stats.min} · Maks {stats.max}
                            </span>
                        </div>
                        <GradeDistributionMini scores={scores} kkm={kkm} />
                    </div>
                )}

                {/* Unfilled students alert */}
                {unfilledStudents.length > 0 && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200">
                        <p className="font-semibold">
                            {unfilledStudents.length} siswa belum diisi nilainya
                        </p>
                        <p className="mt-1 text-amber-800/90 dark:text-amber-300/90">
                            {previewMissingNames.join(', ')}
                            {remainingMissingCount > 0 ? `, dan ${remainingMissingCount} lainnya` : ''}
                        </p>
                    </div>
                )}

                {/* Preference toggle */}
                <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none pt-1">
                    <input
                        type="checkbox"
                        checked={dontShowAgain}
                        onChange={(e) => setDontShowAgain(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-brand-600 focus:ring-brand-500"
                    />
                    <span>Jangan tampilkan ringkasan ini lagi di perangkat ini</span>
                </label>

                {/* Actions */}
                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-700/80">
                    <Button
                        type="button"
                        variant="ghost"
                        onClick={onClose}
                        disabled={isSubmitting}
                    >
                        Kembali Mengisi
                    </Button>
                    <Button
                        type="button"
                        onClick={handleConfirm}
                        disabled={isSubmitting || stats.count === 0}
                    >
                        {isSubmitting
                            ? 'Menyimpan...'
                            : isOnline
                                ? `Simpan Sekarang (${stats.count})`
                                : `Simpan ke Antrean Offline (${stats.count})`}
                    </Button>
                </div>
            </div>
        </Modal>
    );
};
