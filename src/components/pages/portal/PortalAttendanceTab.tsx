import React, { useEffect, useMemo, useState } from 'react';
import {
    AlertTriangleIcon,
    BrainCircuitIcon,
    CalendarIcon,
    CheckCircleIcon,
    ClockIcon,
    SparklesIcon,
} from '../../Icons';
import { AttendanceCalendar } from '../../attendance/AttendanceCalendar';
import { AttendanceStatus } from '../../../types';
import type { AttendanceSummary, PortalAttendance } from './types';
import {
    formatPortalDate,
    formatPortalMonth,
    normalizeAttendanceStatus,
    parsePortalDate,
    type NormalizedAttendanceStatus,
} from './portalSelectors';

interface PortalAttendanceTabProps {
    attendance: PortalAttendance[];
    summary: AttendanceSummary;
}

interface AttendanceInsight {
    id: string;
    title: string;
    description: string;
    action: string;
    tone: 'good' | 'watch' | 'alert';
}

const LONG_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
};

const COMPACT_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
};

const statusToneMap: Record<NormalizedAttendanceStatus, string> = {
    Hadir: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
    Izin: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
    Sakit: 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300',
    Alpha: 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300',
    Lainnya: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const getStatusTone = (status?: string | null): string => (
    statusToneMap[normalizeAttendanceStatus(status)] ?? statusToneMap.Lainnya
);

const sortAttendanceDesc = (records: PortalAttendance[]) => (
    [...records].sort((left, right) => (
        (parsePortalDate(right.date)?.getTime() ?? 0) - (parsePortalDate(left.date)?.getTime() ?? 0)
    ))
);

const getAttendanceInsights = (
    attendance: PortalAttendance[],
    summary: AttendanceSummary
): AttendanceInsight[] => {
    if (attendance.length === 0) {
        return [{
            id: 'attendance-empty',
            title: 'Belum ada data kehadiran',
            description: 'Presensi semester ini masih kosong.',
            action: 'Cek kembali setelah presensi tercatat.',
            tone: 'watch',
        }];
    }

    const totalRecorded = summary.present + summary.permission + summary.sick + summary.absent;
    const presentRate = totalRecorded > 0 ? Math.round((summary.present / totalRecorded) * 100) : 0;
    const sortedRecords = sortAttendanceDesc(attendance);
    const recentRecords = sortedRecords.slice(0, 6);
    const recentNonPresent = recentRecords.filter((record) => normalizeAttendanceStatus(record.status) !== 'Hadir').length;
    const recentAbsent = recentRecords.filter((record) => normalizeAttendanceStatus(record.status) === 'Alpha').length;
    const latestNonPresent = sortedRecords.find((record) => normalizeAttendanceStatus(record.status) !== 'Hadir');

    const insights: AttendanceInsight[] = [];

    if (presentRate >= 90 && summary.absent === 0) {
        insights.push({
            id: 'attendance-strong',
            title: 'Kehadiran sangat baik',
            description: `Hadir ${presentRate}% dengan 0 alpha.`,
            action: 'Pertahankan rutinitas belajar & istirahat.',
            tone: 'good',
        });
    }

    if (summary.absent >= 2 || recentAbsent >= 1) {
        insights.push({
            id: 'attendance-alert-absent',
            title: 'Perlu perhatian: catatan alpha',
            description: summary.absent >= 2
                ? `${summary.absent}x alpha tercatat semester ini.`
                : 'Ada catatan alpha pada riwayat terbaru.',
            action: 'Konfirmasi penyebabnya dengan siswa & wali kelas.',
            tone: 'alert',
        });
    }

    if (summary.sick >= 3) {
        insights.push({
            id: 'attendance-watch-sick',
            title: 'Frekuensi sakit meningkat',
            description: `${summary.sick}x sakit tercatat semester ini.`,
            action: 'Pantau kesehatan & bantu kejar materi tertinggal.',
            tone: 'watch',
        });
    }

    if (summary.permission >= 3) {
        insights.push({
            id: 'attendance-watch-permission',
            title: 'Izin cukup sering',
            description: `${summary.permission}x izin tercatat semester ini.`,
            action: 'Cek tugas & materi yang terlewat setelah izin.',
            tone: 'watch',
        });
    }

    if (recentNonPresent >= 3) {
        insights.push({
            id: 'attendance-recent-pattern',
            title: 'Kehadiran terbaru menurun',
            description: `${recentNonPresent} dari ${recentRecords.length} presensi terakhir non-hadir.`,
            action: 'Pantau kehadiran harian hingga kembali stabil.',
            tone: 'alert',
        });
    }

    if (insights.length === 0) {
        insights.push({
            id: 'attendance-stable',
            title: 'Kehadiran relatif stabil',
            description: latestNonPresent
                ? `Non-hadir terakhir: ${normalizeAttendanceStatus(latestNonPresent.status)} (${formatPortalDate(latestNonPresent.date, COMPACT_DATE_OPTIONS)}).`
                : 'Pola hadir konsisten sepanjang semester.',
            action: 'Cek kalender presensi secara berkala.',
            tone: 'good',
        });
    }

    return insights.slice(0, 3);
};

export const PortalAttendanceTab: React.FC<PortalAttendanceTabProps> = ({ attendance, summary }) => {
    const sortedAttendance = useMemo(() => sortAttendanceDesc(attendance), [attendance]);
    const defaultSelectedDate = sortedAttendance[0]?.date ?? null;
    const [selectedDate, setSelectedDate] = useState<string | undefined>(defaultSelectedDate ?? undefined);
    const [visibleMonth, setVisibleMonth] = useState<Date>(() => (
        parsePortalDate(defaultSelectedDate) ?? new Date()
    ));

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setSelectedDate(defaultSelectedDate ?? undefined);
            const parsed = parsePortalDate(defaultSelectedDate);
            if (parsed) {
                setVisibleMonth(parsed);
            }
        }, 0);

        return () => window.clearTimeout(timer);
    }, [defaultSelectedDate]);

    const selectedRecord = useMemo(
        () => attendance.find((record) => record.date === selectedDate) ?? null,
        [attendance, selectedDate]
    );

    const currentMonthRecords = useMemo(() => (
        attendance.filter((record) => {
            const recordDate = parsePortalDate(record.date);
            if (!recordDate) return false;
            return (
                recordDate.getMonth() === visibleMonth.getMonth() &&
                recordDate.getFullYear() === visibleMonth.getFullYear()
            );
        })
    ), [attendance, visibleMonth]);

    const currentMonthSummary = useMemo(() => ({
        present: currentMonthRecords.filter((record) => normalizeAttendanceStatus(record.status) === 'Hadir').length,
        permission: currentMonthRecords.filter((record) => normalizeAttendanceStatus(record.status) === 'Izin').length,
        sick: currentMonthRecords.filter((record) => normalizeAttendanceStatus(record.status) === 'Sakit').length,
        absent: currentMonthRecords.filter((record) => normalizeAttendanceStatus(record.status) === 'Alpha').length,
    }), [currentMonthRecords]);

    const totalAttendanceCount = summary.present + summary.permission + summary.sick + summary.absent;
    const attendanceRate = useMemo(() => (
        totalAttendanceCount > 0 ? Math.round((summary.present / totalAttendanceCount) * 100) : 0
    ), [summary.present, totalAttendanceCount]);

    const proportionSegments = useMemo(() => {
        if (totalAttendanceCount === 0) return [];
        return [
            { label: 'Hadir', count: summary.present, pct: Math.round((summary.present / totalAttendanceCount) * 100), barClass: 'bg-emerald-500', dotClass: 'bg-emerald-500' },
            { label: 'Izin', count: summary.permission, pct: Math.round((summary.permission / totalAttendanceCount) * 100), barClass: 'bg-amber-400', dotClass: 'bg-amber-400' },
            { label: 'Sakit', count: summary.sick, pct: Math.round((summary.sick / totalAttendanceCount) * 100), barClass: 'bg-sky-500', dotClass: 'bg-sky-500' },
            { label: 'Alpha', count: summary.absent, pct: Math.round((summary.absent / totalAttendanceCount) * 100), barClass: 'bg-rose-500', dotClass: 'bg-rose-500' },
        ];
    }, [summary, totalAttendanceCount]);

    const attendanceInsights = useMemo(
        () => getAttendanceInsights(attendance, summary),
        [attendance, summary]
    );

    return (
        <div className="space-y-6 p-4 sm:p-6">
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <ClockIcon className="h-5 w-5 text-brand-500" />
                        <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Kehadiran</h3>
                    </div>
                    {totalAttendanceCount > 0 && (
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {totalAttendanceCount} hari tercatat
                        </span>
                    )}
                </div>
                <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="rounded-2xl border border-brand-200 bg-brand-50 p-4 dark:border-brand-900/30 dark:bg-brand-950/20">
                        <p className="text-xs font-bold uppercase text-brand-600 dark:text-brand-300">Tingkat Hadir</p>
                        <p className="mt-2 text-2xl font-bold text-brand-700 dark:text-brand-200">{attendanceRate}%</p>
                    </div>
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/30 dark:bg-emerald-950/30">
                        <p className="text-xs font-bold uppercase text-emerald-600 dark:text-emerald-300">Hadir</p>
                        <p className="mt-2 text-2xl font-bold text-emerald-700 dark:text-emerald-200">{summary.present}</p>
                    </div>
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/30 dark:bg-amber-950/30">
                        <p className="text-xs font-bold uppercase text-amber-600 dark:text-amber-300">Izin</p>
                        <p className="mt-2 text-2xl font-bold text-amber-700 dark:text-amber-200">{summary.permission}</p>
                    </div>
                    <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-900/30 dark:bg-sky-950/30">
                        <p className="text-xs font-bold uppercase text-sky-600 dark:text-sky-300">Sakit</p>
                        <p className="mt-2 text-2xl font-bold text-sky-700 dark:text-sky-200">{summary.sick}</p>
                    </div>
                    <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900/30 dark:bg-rose-950/30">
                        <p className="text-xs font-bold uppercase text-rose-600 dark:text-rose-300">Alpha</p>
                        <p className="mt-2 text-2xl font-bold text-rose-700 dark:text-rose-200">{summary.absent}</p>
                    </div>
                </div>
                {proportionSegments.length > 0 && (
                    <div className="mt-4 space-y-2">
                        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-label="Proporsi kehadiran">
                            {proportionSegments.filter((seg) => seg.count > 0).map((seg) => (
                                <div
                                    key={seg.label}
                                    className={`h-full transition-all duration-300 ${seg.barClass}`}
                                    style={{ width: `${(seg.count / totalAttendanceCount) * 100}%` }}
                                    title={`${seg.label}: ${seg.count} (${seg.pct}%)`}
                                />
                            ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            {proportionSegments.map((seg) => (
                                <span key={seg.label} className="inline-flex items-center gap-1.5">
                                    <span className={`h-2 w-2 rounded-full ${seg.dotClass}`} />
                                    <span className="font-medium text-slate-700 dark:text-slate-300">{seg.label}</span>
                                    <span>{seg.pct}%</span>
                                </span>
                            ))}
                        </div>
                    </div>
                )}
            </section>

            <section className="grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <h4 className="text-lg font-semibold text-slate-900 dark:text-white">Kalender Kehadiran</h4>
                        <span className="inline-flex w-fit rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {formatPortalMonth(visibleMonth.toISOString())}
                        </span>
                    </div>
                    <div className="mt-5">
                        <AttendanceCalendar
                            records={attendance.map((record) => ({
                                date: record.date,
                                status: normalizeAttendanceStatus(record.status) as AttendanceStatus,
                            }))}
                            selectedDate={selectedDate}
                            onDateClick={setSelectedDate}
                            onMonthChange={setVisibleMonth}
                        />
                    </div>
                </div>

                <div className="space-y-6">
                    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
                        <div className="flex items-center gap-2">
                            <CalendarIcon className="h-5 w-5 text-brand-500" />
                            <h4 className="text-lg font-semibold text-slate-900 dark:text-white">Detail Tanggal Dipilih</h4>
                        </div>
                        <div className="mt-5 space-y-4">
                            {selectedRecord ? (
                                <>
                                    <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/70">
                                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Tanggal</p>
                                        <p className="mt-2 text-base font-semibold text-slate-900 dark:text-white">
                                            {formatPortalDate(selectedRecord.date, LONG_DATE_OPTIONS)}
                                        </p>
                                    </div>
                                    <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/70">
                                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Status</p>
                                        <span className={`mt-2 inline-flex rounded-full px-3 py-1 text-sm font-semibold ${getStatusTone(selectedRecord.status)}`}>
                                            {normalizeAttendanceStatus(selectedRecord.status)}
                                        </span>
                                    </div>
                                    <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/70">
                                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Catatan</p>
                                        <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                                            {selectedRecord.notes || 'Tanpa catatan.'}
                                        </p>
                                    </div>
                                </>
                            ) : (
                                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-400">
                                    Ketuk tanggal di kalender untuk melihat detail.
                                </div>
                            )}
                        </div>
                    </section>

                    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
                        <div className="flex items-center gap-2">
                            <CheckCircleIcon className="h-5 w-5 text-emerald-500" />
                            <h4 className="text-lg font-semibold text-slate-900 dark:text-white">Ringkasan Bulan Ini</h4>
                        </div>
                        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/30 dark:bg-emerald-950/30">
                                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-300">Hadir</p>
                                <p className="mt-2 text-2xl font-bold text-emerald-700 dark:text-emerald-200">{currentMonthSummary.present}</p>
                            </div>
                            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/30 dark:bg-amber-950/30">
                                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-600 dark:text-amber-300">Izin / Sakit</p>
                                <p className="mt-2 text-2xl font-bold text-amber-700 dark:text-amber-200">{currentMonthSummary.permission + currentMonthSummary.sick}</p>
                            </div>
                            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900/30 dark:bg-rose-950/30">
                                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-rose-600 dark:text-rose-300">Alpha</p>
                                <p className="mt-2 text-2xl font-bold text-rose-700 dark:text-rose-200">{currentMonthSummary.absent}</p>
                            </div>
                        </div>
                    </section>
                </div>
            </section>

            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
                <div className="flex items-center gap-2">
                    <BrainCircuitIcon className="h-5 w-5 text-brand-500" />
                    <h4 className="text-lg font-semibold text-slate-900 dark:text-white">Saran AI Kehadiran</h4>
                </div>

                <div className="mt-5 grid gap-4 lg:grid-cols-3">
                    {attendanceInsights.map((insight) => {
                        const toneClass = insight.tone === 'good'
                            ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900/30 dark:bg-emerald-950/30'
                            : insight.tone === 'watch'
                                ? 'border-amber-200 bg-amber-50 dark:border-amber-900/30 dark:bg-amber-950/30'
                                : 'border-rose-200 bg-rose-50 dark:border-rose-900/30 dark:bg-rose-950/30';

                        const icon = insight.tone === 'good'
                            ? <SparklesIcon className="h-5 w-5 text-emerald-600 dark:text-emerald-300" />
                            : insight.tone === 'watch'
                                ? <ClockIcon className="h-5 w-5 text-amber-600 dark:text-amber-300" />
                                : <AlertTriangleIcon className="h-5 w-5 text-rose-600 dark:text-rose-300" />;

                        return (
                            <div key={insight.id} className={`rounded-3xl border p-4 ${toneClass}`}>
                                <div className="flex items-start gap-3">
                                    <div className="mt-0.5">{icon}</div>
                                    <div>
                                        <p className="font-semibold text-slate-900 dark:text-white">{insight.title}</p>
                                        <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{insight.description}</p>
                                        <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                                            Saran: {insight.action}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </section>

            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
                <h4 className="text-lg font-semibold text-slate-900 dark:text-white">Riwayat Terbaru</h4>
                <div className="mt-5 space-y-3">
                    {sortedAttendance.length === 0 ? (
                        <p className="text-sm text-slate-500 dark:text-slate-400">Belum ada data kehadiran untuk semester ini.</p>
                    ) : sortedAttendance.slice(0, 8).map((record) => {
                        const statusLabel = normalizeAttendanceStatus(record.status);
                        return (
                            <button
                                key={record.id}
                                type="button"
                                onClick={() => setSelectedDate(record.date)}
                                className="flex w-full items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:border-slate-300 hover:bg-white dark:border-slate-700 dark:bg-slate-800/70 dark:hover:border-slate-600 dark:hover:bg-slate-800"
                            >
                                <div className="min-w-0 flex-1">
                                    <p className="font-medium text-slate-900 dark:text-white">{formatPortalDate(record.date, LONG_DATE_OPTIONS)}</p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">{record.notes || 'Tidak ada catatan tambahan.'}</p>
                                </div>
                                <span className={`rounded-full px-3 py-1 text-xs font-bold ${getStatusTone(record.status)}`}>{statusLabel}</span>
                            </button>
                        );
                    })}
                </div>
            </section>
        </div>
    );
};
