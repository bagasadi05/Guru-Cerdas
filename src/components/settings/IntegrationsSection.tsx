import React from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { useOfflineStatus } from '../../hooks/useOfflineStatus';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../services/supabase';
import { CardContent, CardHeader, CardTitle, CardDescription } from '../ui/Card';
import { Button } from '../ui/Button';
import { AlertTriangleIcon, DownloadCloudIcon, RefreshCwIcon } from '../Icons';
import * as ics from 'ics';
import { SettingsCard } from './SettingsCard';

const SCHEDULE_PAGE_SIZE = 1000;

type ScheduleWithClass = {
    id: string;
    day: string;
    subject: string;
    class_id: string | null;
    className?: string;
    start_time: string | null;
    end_time: string | null;
    room?: string | null;
};

const parseTimeParts = (time: string | null | undefined): [number, number] | null => {
    if (!time || typeof time !== 'string') return null;
    const match = /^(\d{1,2}):(\d{2})/.exec(time.trim());
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return [hour, minute];
};

const IntegrationsSection: React.FC = () => {
    const { user } = useAuth();
    const toast = useToast();
    const isOnline = useOfflineStatus();

    const { data: scheduleData, isLoading, isError, error, refetch } = useQuery<ScheduleWithClass[]>({
        queryKey: ['scheduleForICS', user?.id],
        queryFn: async () => {
            const allSchedules: Array<{
                id: string;
                day: string;
                subject: string;
                class_id: string | null;
                start_time: string | null;
                end_time: string | null;
                room?: string | null;
            }> = [];

            let from = 0;
            while (true) {
                const { data, error: pageError } = await supabase
                    .from('schedules')
                    .select('id, day, subject, class_id, start_time, end_time, room')
                    .eq('user_id', user!.id)
                    .is('deleted_at', null)
                    .order('id', { ascending: true })
                    .range(from, from + SCHEDULE_PAGE_SIZE - 1);

                if (pageError) throw pageError;
                if (!data || data.length === 0) break;
                allSchedules.push(...data);
                if (data.length < SCHEDULE_PAGE_SIZE) break;
                from += SCHEDULE_PAGE_SIZE;
            }

            const { data: classes, error: classesError } = await supabase
                .from('classes')
                .select('id, name')
                .eq('user_id', user!.id)
                .is('deleted_at', null);

            if (classesError) throw classesError;

            const classMap = new Map((classes ?? []).map((c) => [c.id, c.name]));

            return allSchedules.map((item) => ({
                ...item,
                className: item.class_id ? (classMap.get(item.class_id) ?? undefined) : undefined,
            }));
        },
        enabled: !!user,
    });

    const handleExport = () => {
        if (!scheduleData || scheduleData.length === 0) {
            toast.warning("Tidak ada jadwal untuk diekspor.");
            return;
        }

        const dayToICalDay: Record<string, 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA' | 'SU'> = {
            'Senin': 'MO',
            'Selasa': 'TU',
            'Rabu': 'WE',
            'Kamis': 'TH',
            'Jumat': 'FR',
            'Sabtu': 'SA',
            'Minggu': 'SU',
        };
        const dayNameToIndex: Record<string, number> = {
            'Minggu': 0,
            'Senin': 1,
            'Selasa': 2,
            'Rabu': 3,
            'Kamis': 4,
            'Jumat': 5,
            'Sabtu': 6,
        };

        let skippedInvalidDays = 0;
        let skippedInvalidTimes = 0;
        const now = new Date();

        const events: ics.EventAttributes[] = [];
        for (const item of scheduleData) {
            const icalDay = dayToICalDay[item.day];
            const targetDayIndex = dayNameToIndex[item.day];
            if (!icalDay || targetDayIndex === undefined) {
                skippedInvalidDays += 1;
                continue;
            }

            const startParts = parseTimeParts(item.start_time);
            const endParts = parseTimeParts(item.end_time);
            if (!startParts || !endParts) {
                skippedInvalidTimes += 1;
                continue;
            }

            const [startHour, startMinute] = startParts;
            const [endHour, endMinute] = endParts;
            if (endHour * 60 + endMinute <= startHour * 60 + startMinute) {
                skippedInvalidTimes += 1;
                continue;
            }

            const currentDayIndex = now.getDay();
            let dayDifference = targetDayIndex - currentDayIndex;
            if (
                dayDifference < 0 ||
                (dayDifference === 0 &&
                    (now.getHours() > startHour || (now.getHours() === startHour && now.getMinutes() > startMinute)))
            ) {
                dayDifference += 7;
            }

            const eventDate = new Date(now);
            eventDate.setDate(now.getDate() + dayDifference);

            const year = eventDate.getFullYear();
            const month = eventDate.getMonth() + 1;
            const day = eventDate.getDate();

            const classLabel = item.className || (item.class_id ? 'Kelas Tidak Diketahui' : 'Umum');
            const recurrenceRule = `FREQ=WEEKLY;BYDAY=${icalDay}`;

            events.push({
                uid: `guru-pwa-${item.id}@myapp.com`,
                title: `${item.subject} (${classLabel})`,
                start: [year, month, day, startHour, startMinute],
                end: [year, month, day, endHour, endMinute],
                recurrenceRule,
                description: `Jadwal mengajar untuk ${classLabel}`,
                location: item.room || 'Sekolah',
                startOutputType: 'local',
                endOutputType: 'local',
            });
        }

        if (skippedInvalidDays > 0) {
            toast.warning(`Beberapa jadwal punya hari tidak dikenal dan diabaikan (${skippedInvalidDays}).`);
        }
        if (skippedInvalidTimes > 0) {
            toast.warning(`Beberapa jadwal punya waktu tidak valid dan diabaikan (${skippedInvalidTimes}).`);
        }

        if (events.length === 0) {
            toast.warning("Tidak ada jadwal valid untuk diekspor.");
            return;
        }

        ics.createEvents(events, (icsError, value) => {
            if (icsError) {
                toast.error("Gagal membuat file kalender.");
                console.error(icsError);
                return;
            }
            const blob = new Blob([value], { type: 'text/calendar;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'jadwal_mengajar.ics';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            toast.success("File kalender berhasil diunduh!");
        });
    };

    const hasCachedData = !!scheduleData && scheduleData.length > 0;
    const canExport = !isLoading && hasCachedData;

    return (
        <SettingsCard className="overflow-hidden">
            <CardHeader className="border-b border-slate-200/60 dark:border-slate-700/50 pb-6">
                <CardTitle className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-emerald-700 to-emerald-800 dark:from-green-400 dark:to-emerald-400">Integrasi Eksternal</CardTitle>
                <CardDescription className="text-base">Hubungkan dan sinkronkan data Anda dengan layanan lain.</CardDescription>
            </CardHeader>
            <CardContent className="pt-8 space-y-4">
                {isError && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-200">
                        <div className="flex items-start gap-2 text-sm">
                            <AlertTriangleIcon className="w-5 h-5 flex-shrink-0 mt-0.5" />
                            <div>
                                <p className="font-semibold">Gagal memuat jadwal untuk ekspor.</p>
                                <p className="text-xs opacity-90">{error instanceof Error ? error.message : 'Terjadi kesalahan saat mengambil data.'}</p>
                            </div>
                        </div>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void refetch()}
                            className="min-h-[44px] border-rose-300 text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:text-rose-200 dark:hover:bg-rose-900/40"
                        >
                            <RefreshCwIcon className="w-4 h-4 mr-2" />
                            Coba Lagi
                        </Button>
                    </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-700 hover:border-green-200 dark:hover:border-green-800 transition-colors">
                    <div className="flex items-center gap-4">
                        <div className="p-3 rounded-xl bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400">
                            <DownloadCloudIcon className="w-6 h-6" />
                        </div>
                        <div>
                            <p className="font-bold text-lg text-slate-900 dark:text-white">Ekspor ke iCalendar (.ics)</p>
                            <p className="text-sm text-slate-600 dark:text-slate-400">
                                Unduh jadwal Anda untuk Google Calendar, Apple Calendar, atau Outlook.
                            </p>
                            {!isOnline && hasCachedData && (
                                <p className="text-xs text-sky-700 dark:text-sky-300 mt-1">
                                    Mode offline: ekspor menggunakan data jadwal yang tersimpan di cache ({scheduleData.length} jadwal).
                                </p>
                            )}
                            {!isOnline && !hasCachedData && (
                                <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
                                    Mode offline dan belum ada jadwal tersimpan di cache.
                                </p>
                            )}
                        </div>
                    </div>
                    <Button
                        onClick={handleExport}
                        variant="outline"
                        disabled={!canExport}
                        className="px-6 min-h-[44px] border-slate-200 hover:bg-white hover:text-green-600 transition-colors"
                    >
                        <DownloadCloudIcon className="w-4 h-4 mr-2" />
                        {isLoading ? 'Memuat...' : 'Ekspor'}
                    </Button>
                </div>
            </CardContent>
        </SettingsCard>
    );
};

export default IntegrationsSection;
