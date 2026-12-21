import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Circle, ChevronRight, Sparkles, X } from 'lucide-react';
import type { DashboardQueryData } from '../../types';

interface SetupProgressCardProps {
    data: DashboardQueryData;
    userId: string | null | undefined;
}

interface SetupStep {
    id: string;
    label: string;
    completed: boolean;
    href: string;
    ctaLabel: string;
}

const DISMISS_PREFIX = 'guru_cerdas_setup_progress_dismissed';

const isDismissedInStorage = (userId: string | null | undefined): boolean => {
    if (!userId) return false;
    try {
        return localStorage.getItem(`${DISMISS_PREFIX}:${userId}`) === '1';
    } catch {
        return false;
    }
};

export const SetupProgressCard: React.FC<SetupProgressCardProps> = ({ data, userId }) => {
    const navigate = useNavigate();
    const [dismissed, setDismissed] = useState<boolean>(() => isDismissedInStorage(userId));

    useEffect(() => {
        setDismissed(isDismissedInStorage(userId));
    }, [userId]);

    const steps = useMemo<SetupStep[]>(() => {
        const hasClasses = data.classes.length > 0;
        const hasStudents = data.students.length > 0;
        const hasSchedule = data.hasAnySchedule ?? data.schedule.length > 0;
        const hasAttendance =
            data.todayAttendanceRecords.length > 0 ||
            data.dailyAttendanceSummary.present > 0 ||
            data.weeklyAttendance.some((d) => d.present_percentage > 0);
        const hasGrades = data.academicRecords.length > 0;

        return [
            { id: 'classes', label: 'Tambah kelas', completed: hasClasses, href: '/siswa?tab=kelas', ctaLabel: 'Atur Kelas' },
            { id: 'students', label: 'Tambah data siswa', completed: hasStudents, href: '/siswa?tab=siswa&action=add', ctaLabel: 'Tambah Siswa' },
            { id: 'schedule', label: 'Atur jadwal mengajar', completed: hasSchedule, href: '/jadwal', ctaLabel: 'Buat Jadwal' },
            { id: 'attendance', label: 'Lakukan absensi pertama', completed: hasAttendance, href: '/absensi', ctaLabel: 'Isi Absensi' },
            { id: 'grades', label: 'Input nilai pertama', completed: hasGrades, href: '/input-massal', ctaLabel: 'Input Nilai' },
        ];
    }, [data]);

    const completedCount = steps.filter((s) => s.completed).length;
    const totalCount = steps.length;
    const progressPercent = Math.round((completedCount / totalCount) * 100);

    // Auto-hide once setup is 100% complete or user dismissed the tracker
    if (dismissed || completedCount >= totalCount) {
        return null;
    }

    const handleDismiss = () => {
        setDismissed(true);
        if (userId) {
            try {
                localStorage.setItem(`${DISMISS_PREFIX}:${userId}`, '1');
            } catch {
                // Ignore storage write errors
            }
        }
    };

    return (
        <section
            aria-label="Panduan persiapan awal Portal Guru"
            className="rounded-2xl border border-brand-200/80 dark:border-brand-800/60 bg-white dark:bg-slate-900 p-4 shadow-xs"
        >
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-brand-50 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                        <h2 className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                            Lengkapi Persiapan Awal ({completedCount}/{totalCount})
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Selesaikan langkah berikut agar analitik dan pengingat berjalan optimal.
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={handleDismiss}
                    aria-label="Sembunyikan panduan persiapan awal"
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 -mr-1.5 -mt-1.5"
                >
                    <X className="w-4 h-4" aria-hidden="true" />
                </button>
            </div>

            {/* Progress bar */}
            <div className="mt-3 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                    role="progressbar"
                    aria-valuenow={progressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuetext={`${completedCount} dari ${totalCount} langkah selesai (${progressPercent}%)`}
                    aria-label="Progres persiapan awal"
                    className="h-full rounded-full bg-brand-600 dark:bg-brand-500 transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                />
            </div>

            {/* Compact checklist grid */}
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                {steps.map((step) => (
                    <button
                        key={step.id}
                        type="button"
                        onClick={() => navigate(step.href)}
                        aria-label={`${step.label} — ${step.completed ? 'Sudah selesai' : `Belum selesai, ${step.ctaLabel}`}`}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl border text-left transition-all cursor-pointer active:scale-[0.99] ${
                            step.completed
                                ? 'border-emerald-200/80 dark:border-emerald-800/50 bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-200'
                                : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-800 dark:text-slate-200 hover:border-brand-300 dark:hover:border-brand-700 hover:bg-white dark:hover:bg-slate-800'
                        }`}
                    >
                        <span className="flex items-center gap-2 min-w-0">
                            {step.completed ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                            ) : (
                                <Circle className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                            )}
                            <span className={`text-xs font-semibold truncate ${step.completed ? 'line-through opacity-80' : ''}`}>
                                {step.label}
                            </span>
                        </span>
                        {!step.completed && (
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        )}
                    </button>
                ))}
            </div>
        </section>
    );
};

export default SetupProgressCard;
