import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Clock, KeyRound, MonitorCheck } from 'lucide-react';
import { supabase } from '../../services/supabase';
import { useAuth } from '../../hooks/useAuth';
import { formatLocalDate } from '../../hooks/dashboard/dashboardHelpers';

interface CbtExamRow {
  id: string;
  title: string;
  subject: string;
  token: string;
  exam_date: string;
  start_time: string;
  end_time: string;
  status: string;
  duration_minutes: number;
}

export interface TodayCbtWidgetProps {
  currentTime?: Date;
}

const formatTimeRange = (start: string, end: string): string => {
  const s = start ? start.slice(0, 5) : '--:--';
  const e = end ? end.slice(0, 5) : '--:--';
  return `${s} - ${e}`;
};

export const TodayCbtWidget: React.FC<TodayCbtWidgetProps> = ({ currentTime }) => {
  const { user } = useAuth();
  const todayStr = formatLocalDate(currentTime ?? new Date());

  const { data: exams = [] } = useQuery<CbtExamRow[]>({
    queryKey: ['dashboard-today-cbt-exams', user?.id, todayStr],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data, error } = await supabase
        .from('cbt_exams')
        .select('id, title, subject, token, exam_date, start_time, end_time, status, duration_minutes')
        .is('deleted_at', null)
        .eq('user_id', user.id)
        .in('status', ['Aktif', 'Draft'])
        .order('exam_date', { ascending: true })
        .order('start_time', { ascending: true });

      if (error) {
        console.warn('[TodayCbtWidget] Query error:', error.message);
        return [];
      }

      return (data || []) as CbtExamRow[];
    },
    enabled: !!user?.id,
    staleTime: 2 * 60 * 1000,
  });

  const relevantExams = useMemo(
    () => exams.filter((exam) => exam.status === 'Aktif' || exam.exam_date === todayStr),
    [exams, todayStr]
  );

  // Zero clutter on non-exam days
  if (relevantExams.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Ujian CBT Aktif dan Hari Ini"
      className="overflow-hidden rounded-2xl border border-emerald-200/80 bg-white shadow-sm dark:border-emerald-800/50 dark:bg-slate-900"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 bg-emerald-50/50 p-4 dark:border-slate-800/80 dark:bg-emerald-950/20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm shadow-emerald-500/25">
            <MonitorCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold leading-tight text-slate-900 dark:text-white">
                CBT Aktif / Hari Ini
              </h3>
              <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                {relevantExams.length} Ujian
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Pantau pelaksanaan ujian dan bagikan token ke siswa
            </p>
          </div>
        </div>

        <Link
          to="/cbt"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 min-h-[40px] text-xs font-bold text-white shadow-xs transition-colors shrink-0 active:scale-95"
        >
          <span>Buka Monitoring CBT</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
        {relevantExams.map((exam) => {
          const isActive = exam.status === 'Aktif';
          return (
            <div
              key={exam.id}
              className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 flex flex-col justify-between gap-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${
                      isActive
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300'
                    }`}
                  >
                    {exam.status}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 text-[11px] font-mono font-bold tracking-wider text-indigo-700 dark:text-indigo-300">
                    <KeyRound className="h-3 w-3" aria-hidden="true" />
                    {exam.token}
                  </span>
                </div>
                <h4 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white truncate">
                  {exam.title}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {exam.subject}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-700/60 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatTimeRange(exam.start_time, exam.end_time)}
                </span>
                <span>{exam.duration_minutes} menit</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default TodayCbtWidget;
