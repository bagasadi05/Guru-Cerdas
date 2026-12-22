import React from 'react';
import { AlertTriangle, Info, PlusCircle } from 'lucide-react';
import { Button } from '../../../ui/Button';
import type { ClassTransitionSummaryRow } from './useGradePromotionWizard';
import type {
    PromotionPeriodValidationResult,
    PromotionPlanCoverageResult,
    SuggestedAcademicYear,
} from '../../../../utils/gradePromotionEngine';

interface Step4SummaryExecuteProps {
    effectiveYearName: string;
    fromPeriodLabel: string;
    toPeriodLabel: string;
    graduationYear: string;
    periodValidation: PromotionPeriodValidationResult;
    planCoverage: PromotionPlanCoverageResult;
    onGoToStep2: () => void;
    onGoToStep3: () => void;
    onRequestCreateAcademicYear?: (suggested: SuggestedAcademicYear | null) => void;
    moveSummary: {
        graduated: number;
        promoted: number;
        rolled: number;
        retained: number;
        total: number;
    };
    classTransitionSummary: ClassTransitionSummaryRow[];
    copyTeacherAssignments: boolean;
    onToggleCopyTeacherAssignments: (checked: boolean) => void;
    confirmExecute: boolean;
}

/**
 * Step 4: Per-class transition summary, coverage & period guards, teacher assignment copy toggle, and final execute confirmation.
 */
export const Step4SummaryExecute: React.FC<Step4SummaryExecuteProps> = ({
    effectiveYearName,
    fromPeriodLabel,
    toPeriodLabel,
    graduationYear,
    periodValidation,
    planCoverage,
    onGoToStep2,
    onGoToStep3,
    onRequestCreateAcademicYear,
    moveSummary,
    classTransitionSummary,
    copyTeacherAssignments,
    onToggleCopyTeacherAssignments,
    confirmExecute,
}) => {
    return (
        <div className="space-y-5">
            {(periodValidation.isSourceSemesterLocked || periodValidation.isTargetSemesterLocked) && (
                <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-700/70 flex items-start gap-2.5 text-sm text-rose-900 dark:text-rose-200">
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-0.5">
                        <p className="font-semibold">Semester sedang dikunci</p>
                        <p className="text-xs text-rose-800 dark:text-rose-300">
                            {periodValidation.isSourceSemesterLocked && periodValidation.isTargetSemesterLocked
                                ? 'Semester sumber dan semester tujuan sedang dikunci.'
                                : periodValidation.isSourceSemesterLocked
                                    ? 'Semester sumber sedang dikunci.'
                                    : 'Semester tujuan sedang dikunci.'}{' '}
                            Buka kunci semester terlebih dahulu untuk mengeksekusi atau membatalkan kenaikan kelas.
                        </p>
                    </div>
                </div>
            )}

            {!periodValidation.isValid && (
                <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-sm text-rose-900 dark:text-rose-200">
                        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="space-y-1">
                            <p className="font-semibold">Periode kenaikan kelas belum valid</p>
                            <ul className="list-disc pl-4 text-xs text-rose-800 dark:text-rose-300 space-y-0.5">
                                {periodValidation.errors.map((err, i) => (
                                    <li key={i}>{err}</li>
                                ))}
                            </ul>
                        </div>
                    </div>
                    {periodValidation.needsNewTargetYear && onRequestCreateAcademicYear && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onRequestCreateAcademicYear(periodValidation.suggestedNextYear)}
                            className="shrink-0"
                        >
                            <PlusCircle className="w-4 h-4 mr-1.5" aria-hidden="true" />
                            Buat Tahun Ajaran {periodValidation.suggestedNextYear?.name || 'Baru'}
                        </Button>
                    )}
                </div>
            )}

            {planCoverage.invalidGradeTargets.length > 0 && (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-sm text-amber-900 dark:text-amber-200">
                        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="space-y-0.5">
                            <p className="font-semibold">Peringatan tingkat kelas tujuan tidak sesuai</p>
                            <p className="text-xs text-amber-800 dark:text-amber-300">
                                {planCoverage.invalidGradeTargets
                                    .map(
                                        item =>
                                            `${item.className} → ${item.targetClassName} (seharusnya Kelas ${item.expectedGrade})`
                                    )
                                    .join(', ')}
                                .
                            </p>
                        </div>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onGoToStep2}
                        className="shrink-0"
                    >
                        Periksa Kelas
                    </Button>
                </div>
            )}

            {planCoverage.unmappedRegularStudentCount > 0 && (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-sm text-amber-900 dark:text-amber-200">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                            Masih ada <strong>{planCoverage.unmappedRegularStudentCount} siswa reguler</strong> tanpa kelas tujuan (
                            {planCoverage.unmappedRegularClasses.map(c => c.className).join(', ')}).
                        </span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onGoToStep2}
                        className="shrink-0"
                    >
                        Atur Kelas Reguler
                    </Button>
                </div>
            )}

            {planCoverage.unassignedGrade3Count > 0 && (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-sm text-amber-900 dark:text-amber-200">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                        <span>
                            Masih ada <strong>{planCoverage.unassignedGrade3Count} siswa Kelas 3</strong> yang belum dipilih kelas 4 tujuannya.
                        </span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onGoToStep3}
                        className="shrink-0"
                    >
                        Buka Pembagian Kelas 4
                    </Button>
                </div>
            )}

            {planCoverage.unrecognizedClasses.length > 0 && (
                <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 flex items-start gap-2.5 text-sm text-rose-900 dark:text-rose-200">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                        Ada <strong>{planCoverage.unrecognizedStudentCount} siswa</strong> di kelas tanpa tingkat yang dikenali (
                        {planCoverage.unrecognizedClasses.map(c => c.className).join(', ')}). Lengkapi tingkat kelas terlebih dahulu di Data Kelas.
                    </span>
                </div>
            )}

            {planCoverage.emptyTargetClasses.length > 0 && (
                <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 flex items-start gap-2.5 text-xs text-sky-900 dark:text-sky-200">
                    <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <p>
                        <strong>Info:</strong> Rombel{' '}
                        <strong>{planCoverage.emptyTargetClasses.map(c => c.name).join(', ')}</strong> tidak menerima siswa dari kenaikan otomatis ini (0 siswa masuk).
                    </p>
                </div>
            )}

            {/* Summary Table by Class */}
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                            Ringkasan Perpindahan Kelas
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            <strong>{fromPeriodLabel}</strong> &rarr; <strong>{toPeriodLabel}</strong> • Lulusan {graduationYear}
                        </p>
                    </div>
                    <div className="text-xs tabular-nums flex flex-wrap items-center gap-1.5">
                        <span className="px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-semibold">
                            Lulus {moveSummary.graduated}
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold">
                            Naik {moveSummary.promoted}
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-semibold">
                            Kls 4 {moveSummary.rolled}
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 font-semibold">
                            Tinggal {moveSummary.retained}
                        </span>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                        <thead className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-700">
                            <tr>
                                <th className="py-3 px-4 font-medium">Pemetaan Rombel</th>
                                <th className="py-3 px-4 font-medium text-right">Naik / Lulus</th>
                                <th className="py-3 px-4 font-medium text-right">Tinggal</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-700 tabular-nums">
                            {classTransitionSummary.map(row => (
                                <tr
                                    key={row.fromClassId}
                                    className={
                                        row.isUnmapped
                                            ? 'bg-amber-50/70 dark:bg-amber-950/20'
                                            : 'hover:bg-slate-50 dark:hover:bg-slate-700/40'
                                    }
                                >
                                    <td className="py-3 px-4">
                                        <div className="inline-flex flex-wrap items-center gap-1.5">
                                            <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-700 font-semibold text-slate-900 dark:text-white text-xs">
                                                {row.fromClassName}
                                            </span>
                                            <span className="text-emerald-600 dark:text-emerald-400 font-bold text-xs" aria-hidden="true">&rarr;</span>
                                            <span
                                                className={`px-2.5 py-0.5 rounded-lg text-xs font-semibold ${
                                                    row.isUnmapped
                                                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                                }`}
                                            >
                                                {row.targetLabel}
                                            </span>
                                        </div>
                                    </td>
                                    <td className="py-3 px-4 text-right font-semibold text-slate-900 dark:text-white">
                                        {row.movingCount}
                                    </td>
                                    <td className="py-3 px-4 text-right text-slate-600 dark:text-slate-400">
                                        {row.retainedCount > 0 ? (
                                            <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                                {row.retainedCount}
                                            </span>
                                        ) : (
                                            '-'
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Teacher Assignment Copy Option */}
            <label className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-start gap-3 cursor-pointer">
                <input
                    type="checkbox"
                    checked={copyTeacherAssignments}
                    onChange={e => onToggleCopyTeacherAssignments(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-600 cursor-pointer"
                />
                <div className="text-sm">
                    <p className="font-medium text-slate-900 dark:text-white">
                        Salin penugasan Wali Kelas & Guru Mapel ke semester tujuan
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Penugasan yang sudah ada tidak ditimpa dan bisa diubah kapan saja.
                    </p>
                </div>
            </label>

            {confirmExecute && (
                <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 space-y-1">
                    <p className="font-semibold text-sm text-rose-900 dark:text-rose-200">
                        Konfirmasi Kenaikan Kelas ({effectiveYearName})
                    </p>
                    <p className="text-xs text-rose-800 dark:text-rose-300">
                        <strong>{moveSummary.total} siswa</strong> dipindahkan ({fromPeriodLabel} &rarr; {toPeriodLabel}). Riwayat tersimpan dan tetap bisa dibatalkan.
                    </p>
                </div>
            )}
        </div>
    );
};
