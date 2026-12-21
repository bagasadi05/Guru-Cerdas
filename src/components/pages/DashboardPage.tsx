import React, { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { useDashboardData, formatLocalDate } from '../../hooks/useDashboardData';
import { useClock } from '../../hooks/useClock';
import { useDashboardActivities } from '../../hooks/useDashboardActivities';
import { useTodayJournalStatus } from '../../hooks/useTodayJournalStatus';
import { resolveClassName } from '../../utils/scheduleUtils';
import { queryKeys } from '../../lib/queryKeys';
import { completeTaskWithOfflineFallback } from '../../services/taskService';
import { Link, useNavigate } from 'react-router-dom';
import {
  BrainCircuitIcon,
  PlusIcon,
  BarChart3Icon,
  UsersIcon,
} from '../Icons';
import { AlertTriangle, ShieldAlert, Star, WifiOff } from 'lucide-react';
import { Button } from '../ui/Button';
import { WelcomeEmptyState } from '../EmptyStates';
import { AIInsightWidget } from '../dashboard/AIInsightWidget';
import StatsGrid from '../dashboard/StatsGrid';
import DashboardPageSkeleton from '../skeletons/DashboardPageSkeleton';
import { CardSkeleton } from '../skeletons';
import DashboardGreeting from '../dashboard/DashboardGreeting';
import SemesterTransitionBanner from '../dashboard/SemesterTransitionBanner';
import GradeAuditWidget from '../dashboard/GradeAuditWidget';
import FloatingActionButton from '../ui/FloatingActionButton';

import TodayActionPanel from '../dashboard/TodayActionPanel';
import TodayAgendaCard from '../dashboard/TodayAgendaCard';
import TodayCbtWidget from '../dashboard/TodayCbtWidget';
import TodayJournalWidget from '../dashboard/TodayJournalWidget';
import SetupProgressCard from '../dashboard/SetupProgressCard';
import { DashboardSummaryCards } from '../dashboard';
import { DashboardAlertStack } from '../dashboard/DashboardAlertStack';
import { DashboardSection } from '../dashboard/DashboardSection';
import WidgetErrorBoundary from '../dashboard/WidgetErrorBoundary';
import {
  LazyAttendanceStatsWidget,
  LazyLeaderboardCard,
  LazyClassAnalyticsSection,
  LazyActivityFeedWidget,
  LazyParentMessagesWidget,
  LazySchoolStatsGrid,
  LazySmartInsightsPanel,
  LazyWallOfFameWidget,
} from '../dashboard/LazyWidgets';
import { transformToGameData } from '../../services/gamificationService';
import { ErrorState } from '../ui/ErrorState';

const formatOfflineSnapshotTime = (iso: string | null): string => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const sameDay = date.toDateString() === new Date().toDateString();
  return date.toLocaleString(
    'id-ID',
    sameDay
      ? { hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' },
  );
};

// ==========================================
// DASHBOARD PAGE
// ==========================================

const DashboardPage: React.FC = () => {
  const { user, userRole } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isLeadershipOnly = userRole === 'waka_kesiswaan' || userRole === 'waka_kurikulum' || userRole === 'kepala_madrasah';
  const isGlobalRole = isLeadershipOnly || userRole === 'admin';
  const navigate = useNavigate();
  // Minute resolution is enough for schedule/overdue checks; the seconds
  // display lives in DashboardGreeting so the whole page doesn't re-render every second.
  const currentTime = useClock(60_000);
  const todayStr = useMemo(() => formatLocalDate(currentTime), [currentTime]);
  const { data: journalStatus } = useTodayJournalStatus(todayStr);
  const [isFabOpen, setIsFabOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [completedTaskIds, setCompletedTaskIds] = useState<Set<string>>(() => new Set());
  const [completingTaskIds, setCompletingTaskIds] = useState<Set<string>>(() => new Set());
  const [isCompactMobile, setIsCompactMobile] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mediaQuery = window.matchMedia('(max-width: 767px)');
    const handleChange = (e?: MediaQueryListEvent) => {
      setIsCompactMobile(e ? e.matches : mediaQuery.matches);
    };
    handleChange();
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(handleChange);
    }
    const handleResize = () => handleChange();
    window.addEventListener('resize', handleResize);
    return () => {
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleChange);
      } else if (typeof mediaQuery.removeListener === 'function') {
        mediaQuery.removeListener(handleChange);
      }
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!isFabOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFabOpen(false);
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isFabOpen]);

  const {
    data: rawData,
    isLoading,
    isError,
    error,
    hasPartialError,
    isAttendanceLoaded,
    attendanceRecords,
    refetch,
    isRefetching: isFetching,
    isUsingOfflineCache,
    cachedAt,
  } = useDashboardData();

  // Apply optimistic task completions immediately in the dashboard view
  const data = useMemo(() => {
    if (!rawData || completedTaskIds.size === 0) return rawData;
    return {
      ...rawData,
      tasks: rawData.tasks.filter((task) => !completedTaskIds.has(task.id)),
    };
  }, [rawData, completedTaskIds]);

  const handleCompleteTask = useCallback(async (taskId: string) => {
    if (!user?.id) return;
    setCompletingTaskIds((prev) => new Set(prev).add(taskId));
    try {
      const result = await completeTaskWithOfflineFallback(taskId, user.id);
      setCompletedTaskIds((prev) => new Set(prev).add(taskId));
      if (result.queuedOffline) {
        toast.info('Offline: Tugas ditandai selesai dan diantrekan untuk sinkronisasi otomatis saat online.');
      } else {
        toast.success('Tugas ditandai selesai.');
        queryClient.invalidateQueries({ queryKey: ['tasks'] });
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.agenda(user.id) });
      }
    } catch {
      toast.error('Gagal menandai tugas selesai. Silakan coba lagi.');
    } finally {
      setCompletingTaskIds((prev) => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
    }
  }, [user?.id, toast, queryClient]);

  const dashboardErrorMessage =
    error instanceof Error ? error.message : 'Gagal memuat data dashboard. Silakan coba lagi.';

  const students = data?.students ?? [];
  const schedule = data?.schedule ?? [];
  const classes = data?.classes ?? [];
  const weeklyAttendance = data?.weeklyAttendance ?? [];

  const activitiesInput = useMemo(() => {
    if (!data) return null;
    return {
      students: data.students ?? [],
      tasks: data.tasks ?? [],
      recentTasks: data.recentTasks ?? [],
      academicRecords: data.academicRecords ?? [],
      dailyAttendanceSummary: data.dailyAttendanceSummary ?? { present: 0, total: 0 },
      todayAttendanceRecords: data.todayAttendanceRecords ?? [],
      isAttendanceLoaded,
    };
  }, [data, isAttendanceLoaded]);

  const { activeReminders, activities: recentActivities, dismissReminder: handleDismissReminder } =
    useDashboardActivities(activitiesInput);

  const classNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of classes) {
      map.set(c.id, c.name);
    }
    return map;
  }, [classes]);

  const todaySchedule = useMemo(
    () =>
      schedule.map((item) => ({
        ...item,
        className: resolveClassName(classNameMap.get(item.class_id ?? ''), item.class_id),
      })),
    [schedule, classNameMap],
  );

  const todayAttendance = useMemo(
    () =>
      attendanceRecords
        .filter((row) => row.date === todayStr)
        .map(({ student_id, status }) => ({ student_id, status })),
    [attendanceRecords, todayStr],
  );

  const studentsData = useMemo(() => {
    if (!data || data.students.length === 0) return [];
    return data.students.map((s) => {
      const className = (s.class_id && classNameMap.get(s.class_id)) || 'N/A';
      return transformToGameData(
        s,
        className,
        data.academicRecords,
        attendanceRecords,
        [],
        data.violations,
      );
    });
  }, [data, classNameMap, attendanceRecords]);

  if (isLoading) return <DashboardPageSkeleton />;

  if (isError && !data) {
    return (
      <div className="w-full min-h-full p-4 md:p-6 lg:p-8 flex flex-col space-y-6 bg-transparent max-w-7xl mx-auto pb-40 lg:pb-8">
        <ErrorState message={dashboardErrorMessage} onRetry={() => refetch()} fullWidth />
      </div>
    );
  }

  // Show welcome state for new users with no data (exempt leadership/admin roles who manage the whole madrasah)
  if (!isLoading && data && !isGlobalRole && students.length === 0 && classes.length === 0) {
    return (
      <div className="w-full min-h-full p-4 lg:p-8 flex items-center justify-center">
        <WelcomeEmptyState
          userName={user?.name}
          onGetStarted={() => navigate('/siswa')}
          onViewTutorial={() => window.open('https://docs.portal-guru.com/tutorial', '_blank')}
        />
      </div>
    );
  }

  const cachedAtLabel = formatOfflineSnapshotTime(cachedAt);

  return (
    <div className="w-full min-h-full py-2 sm:p-4 md:p-5 lg:p-6 flex flex-col space-y-3 sm:space-y-4 bg-transparent max-w-7xl mx-auto pb-40 lg:pb-8">
      {/* Offline Read-Only Snapshot Banner */}
      {isUsingOfflineCache && (
        <div
          role="status"
          className="rounded-xl border border-amber-200/80 dark:border-amber-700/50 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-3 shadow-xs flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-2.5 text-sm text-amber-900 dark:text-amber-200">
            <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span>
              <span className="font-bold">Mode baca offline.</span>{' '}
              Menampilkan data dashboard terakhir tersimpan
              {cachedAtLabel ? ` (${cachedAtLabel})` : ''}.
            </span>
          </div>
          <Button
            onClick={() => refetch()}
            disabled={!isOnline || isFetching}
            variant="outline"
            size="sm"
            className="rounded-xl border-amber-300 dark:border-amber-700 bg-white dark:bg-amber-900/40 text-amber-900 dark:text-amber-100 cursor-pointer active:scale-95 duration-150 shrink-0"
          >
            {isFetching ? 'Memuat...' : 'Muat Ulang'}
          </Button>
        </div>
      )}

      {/* Error Banner (suppressed while calmly displaying offline snapshot without internet) */}
      {isError && !(isUsingOfflineCache && !isOnline) && (
        <div className="rounded-xl border border-red-200/60 dark:border-red-500/30 bg-red-50/60 dark:bg-red-500/10 px-4 py-3 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-semibold text-red-700 dark:text-red-300">
              {dashboardErrorMessage}
            </p>
            <Button onClick={() => refetch()} disabled={isFetching} variant="destructive" size="sm" className="rounded-xl cursor-pointer active:scale-95 duration-150">
              {isFetching ? 'Memuat...' : 'Coba Lagi'}
            </Button>
          </div>
        </div>
      )}

      {/* Partial Domain Error Banner */}
      {hasPartialError && !(isUsingOfflineCache && !isOnline) && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200/80 dark:border-amber-700/50 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-3 shadow-xs flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-2.5 text-sm text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span>
              Sebagian bagian dashboard gagal dimuat. Data yang tersedia tetap ditampilkan.
            </span>
          </div>
          <Button
            onClick={() => refetch()}
            disabled={isFetching}
            variant="outline"
            size="sm"
            className="rounded-xl border-amber-300 dark:border-amber-700 bg-white dark:bg-amber-900/40 text-amber-900 dark:text-amber-100 cursor-pointer active:scale-95 duration-150 shrink-0"
          >
            {isFetching ? 'Memuat...' : 'Muat Ulang'}
          </Button>
        </div>
      )}

      {/* Semester Transition */}
      <SemesterTransitionBanner />

      {/* Dynamic Alert Stack */}
      <DashboardAlertStack data={data} journalStatus={journalStatus} />

      {/* Onboarding Progress Tracker for teachers whose initial setup is incomplete */}
      {!isGlobalRole && data && <SetupProgressCard data={data} userId={user?.id} />}

      {/* Greeting */}
      <DashboardGreeting
        userName={user?.name}
        isOnline={isOnline}
      />

      {/* ============================================ */}
      {/* SECTION 1: Hari Ini                          */}
      {/* ============================================ */}
      <DashboardSection title="Hari Ini" dataTutorial="dashboard-stats">
        {/* KPI Cards */}
        {isGlobalRole ? (
          <WidgetErrorBoundary title="Statistik Sekolah">
            <Suspense fallback={<CardSkeleton />}>
              <LazySchoolStatsGrid />
            </Suspense>
          </WidgetErrorBoundary>
        ) : (
          data && <StatsGrid data={data} currentTime={currentTime} />
        )}

        {/* Active / Today CBT Exams (renders null on non-exam days) */}
        <WidgetErrorBoundary title="CBT Hari Ini">
          <TodayCbtWidget currentTime={currentTime} />
        </WidgetErrorBoundary>

        {/* Unified 2-Column Command Center: Agenda & Jurnal (Left 5/12) + Prioritas & Tugas (Right 7/12) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mt-4 items-stretch">
          {/* Kolom Kiri (5/12): Agenda Hari Ini + Jurnal Mengajar */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <div className="flex-1 flex flex-col">
              <TodayAgendaCard
                schedule={todaySchedule}
                currentTime={currentTime}
                classes={classes}
              />
            </div>
            <TodayJournalWidget status={journalStatus} />
          </div>

          {/* Kolom Kanan (7/12): Prioritas Guru, Pintasan Aksi, & Tenggat Tugas */}
          <div className="lg:col-span-7 flex flex-col">
            <TodayActionPanel
              data={data}
              isLoading={isLoading}
              currentTime={currentTime}
              onCompleteTask={handleCompleteTask}
              completingTaskIds={completingTaskIds}
            />
          </div>
        </div>

        {/* Full-Width Smart Insights Bento Grid for Management / Admin Roles */}
        {isGlobalRole && (
          <div className="mt-4">
            <WidgetErrorBoundary title="Smart Insights">
              <Suspense fallback={<CardSkeleton />}>
                <LazySmartInsightsPanel />
              </Suspense>
            </WidgetErrorBoundary>
          </div>
        )}
      </DashboardSection>

      {/* ============================================ */}
      {/* SECTION 2: Wawasan & Analisis                */}
      {/* ============================================ */}
      <DashboardSection
        title="Wawasan & Analisis"
        subtitle={isCompactMobile ? 'Analisis AI harian & audit nilai' : undefined}
        icon={<BrainCircuitIcon className="w-5 h-5 text-brand-600 dark:text-brand-400" />}
        dataTutorial="ai-insight"
        collapsible
        defaultOpen={!isCompactMobile}
      >
        <div className={`grid grid-cols-1 ${isLeadershipOnly ? 'lg:grid-cols-1' : 'lg:grid-cols-2'} gap-4 items-stretch`}>
          {/* AI Insight */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col h-full w-full">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/50 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-brand-600/20">
                <BrainCircuitIcon className="w-4.5 h-4.5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white leading-tight">
                  Analisis Cerdas Harian
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Ringkasan otomatis kondisi akademik dan kehadiran siswa
                </p>
              </div>
            </div>
            <div className="p-4 flex-1">
              <AIInsightWidget dashboardData={data || null} userId={user?.id} />
            </div>
          </div>

          {/* Grade Audit (guru/admin) */}
          {!isLeadershipOnly && <GradeAuditWidget data={data} classes={classes} />}
        </div>
      </DashboardSection>

      {/* ============================================ */}
      {/* SECTION 3: Performa                          */}
      {/* ============================================ */}
      <DashboardSection
        title="Performa Kelas & Siswa"
        subtitle={isCompactMobile ? 'Grafik kehadiran, analitik kelas & peringkat' : undefined}
        icon={<BarChart3Icon className="w-5 h-5 text-emerald-500" />}
        collapsible
        defaultOpen={!isCompactMobile}
      >
        <div className={`grid grid-cols-1 ${data && data.classes.length > 0 ? 'lg:grid-cols-2' : 'lg:grid-cols-1'} gap-4 items-stretch`}>
          {/* Attendance Chart */}
          <WidgetErrorBoundary title="Statistik Kehadiran">
            <Suspense fallback={<CardSkeleton />}>
              <LazyAttendanceStatsWidget
                selectedDate={todayStr}
                weeklyData={weeklyAttendance}
                classes={classes}
                students={students}
                todayAttendance={todayAttendance}
              />
            </Suspense>
          </WidgetErrorBoundary>

          {/* Class Analytics */}
          {data && data.classes.length > 0 && (
            <WidgetErrorBoundary title="Analitik Kelas">
              <Suspense fallback={<CardSkeleton />}>
                <LazyClassAnalyticsSection
                  classes={data.classes}
                  students={data.students}
                  academicRecords={data.academicRecords}
                  defaultOpen={true}
                />
              </Suspense>
            </WidgetErrorBoundary>
          )}
        </div>

        {/* Leaderboard + Summary Cards */}
        {data && data.students.length > 0 && (
          <div className={`grid grid-cols-1 ${isLeadershipOnly ? 'lg:grid-cols-1' : 'lg:grid-cols-2'} gap-4 mt-4 items-stretch`}>
            <div className="h-full w-full">
              <WidgetErrorBoundary title="Peringkat Siswa">
                <Suspense fallback={<CardSkeleton />}>
                  <LazyLeaderboardCard
                    studentsData={studentsData}
                    classes={data.classes}
                  />
                </Suspense>
              </WidgetErrorBoundary>
            </div>

            {!isLeadershipOnly && <DashboardSummaryCards data={data} />}
          </div>
        )}
      </DashboardSection>

      {/* ============================================ */}
      {/* SECTION 4: Lainnya (collapsible)             */}
      {/* ============================================ */}
      <DashboardSection
        title="Lainnya"
        subtitle={isCompactMobile ? 'Wall of Fame, pesan wali & aktivitas' : undefined}
        collapsible
        defaultOpen={false}
      >
        <div className={`grid grid-cols-1 md:grid-cols-2 ${isLeadershipOnly ? 'lg:grid-cols-2' : 'lg:grid-cols-3'} gap-4 items-stretch`}>
          {/* Wall of Fame */}
          <WidgetErrorBoundary title="Wall of Fame">
            <Suspense fallback={<CardSkeleton />}>
              <LazyWallOfFameWidget data={data} />
            </Suspense>
          </WidgetErrorBoundary>

          {/* Parent Messages */}
          <WidgetErrorBoundary title="Pesan Orang Tua">
            <Suspense fallback={<CardSkeleton />}>
              <LazyParentMessagesWidget />
            </Suspense>
          </WidgetErrorBoundary>

          {/* Activity Feed (teacher & admin) */}
          {!isLeadershipOnly && (
            <WidgetErrorBoundary title="Aktivitas Terbaru">
              <Suspense fallback={<CardSkeleton />}>
                <LazyActivityFeedWidget
                  reminders={activeReminders}
                  activities={recentActivities}
                  onDismissReminder={handleDismissReminder}
                />
              </Suspense>
            </WidgetErrorBoundary>
          )}
        </div>
      </DashboardSection>

      {/* Backdrop when Speed Dial FAB is open */}
      {isFabOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/20 backdrop-blur-[1px]"
          onClick={() => setIsFabOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Speed Dial FAB — high-value quick actions that don't duplicate bottom nav or header */}
      <nav className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] right-4 lg:bottom-10 lg:right-10 z-50 flex flex-col items-end gap-3.5 pointer-events-none" aria-label="Aksi cepat">
        <div
          role="menu"
          aria-hidden={!isFabOpen}
          className={`flex flex-col items-end gap-3 transition-all duration-300 ${isFabOpen ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 translate-y-10 pointer-events-none'}`}
        >
          {!isLeadershipOnly && (
            <button
              type="button"
              onClick={() => {
                setIsFabOpen(false);
                navigate('/input-massal', { state: { prefill: { mode: 'violation' } } });
              }}
              role="menuitem"
              tabIndex={isFabOpen ? 0 : -1}
              aria-label="Catat Pelanggaran"
              className="flex items-center gap-3 pr-1 group cursor-pointer active:scale-95 duration-150 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <span className="bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-3.5 py-2 rounded-xl shadow-lg text-sm font-bold border border-slate-100 dark:border-slate-700">
                Catat Pelanggaran
              </span>
              <div className="w-12 h-12 rounded-xl bg-white dark:bg-slate-800 text-rose-500 shadow-lg flex items-center justify-center hover:scale-110 active:scale-90 transition-transform border border-slate-100 dark:border-slate-700">
                <ShieldAlert className="w-6 h-6" />
              </div>
            </button>
          )}

          {!isLeadershipOnly && (
            <Link
              to="/siswa"
              onClick={() => setIsFabOpen(false)}
              role="menuitem"
              tabIndex={isFabOpen ? 0 : -1}
              aria-label="Buka Data Siswa"
              className="flex items-center gap-3 pr-1 group cursor-pointer active:scale-95 duration-150 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <span className="bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-3.5 py-2 rounded-xl shadow-lg text-sm font-bold border border-slate-100 dark:border-slate-700">
                Data Siswa
              </span>
              <div className="w-12 h-12 rounded-xl bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-lg flex items-center justify-center hover:scale-110 active:scale-90 transition-transform border border-slate-100 dark:border-slate-700">
                <UsersIcon className="w-6 h-6" />
              </div>
            </Link>
          )}

          <Link
            to="/bintang"
            onClick={() => setIsFabOpen(false)}
            role="menuitem"
            tabIndex={isFabOpen ? 0 : -1}
            aria-label="Buka Program Bintang"
            className="flex items-center gap-3 pr-1 group cursor-pointer active:scale-95 duration-150 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <span className="bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-3.5 py-2 rounded-xl shadow-lg text-sm font-bold border border-slate-100 dark:border-slate-700">
              Program Bintang
            </span>
            <div className="w-12 h-12 rounded-xl bg-white dark:bg-slate-800 text-amber-500 shadow-lg flex items-center justify-center hover:scale-110 active:scale-90 transition-transform border border-slate-100 dark:border-slate-700">
              <Star className="w-6 h-6" />
            </div>
          </Link>

          <button
            type="button"
            onClick={() => {
              setIsFabOpen(false);
              document.dispatchEvent(new CustomEvent('open-ai-chat'));
            }}
            role="menuitem"
            tabIndex={isFabOpen ? 0 : -1}
            aria-label="Buka AI Chat"
            className="flex items-center gap-3 pr-1 group cursor-pointer active:scale-95 duration-150 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <span className="bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-3.5 py-2 rounded-xl shadow-lg text-sm font-bold border border-slate-100 dark:border-slate-700">
              AI Chat
            </span>
            <div className="w-12 h-12 rounded-xl bg-white dark:bg-slate-800 text-brand-500 shadow-lg flex items-center justify-center hover:scale-110 active:scale-90 transition-transform border border-slate-100 dark:border-slate-700">
              <BrainCircuitIcon className="w-6 h-6" />
            </div>
          </button>
        </div>
        <FloatingActionButton
          onClick={() => setIsFabOpen(!isFabOpen)}
          aria-expanded={isFabOpen}
          aria-haspopup="menu"
          aria-label={isFabOpen ? 'Tutup menu aksi cepat' : 'Buka menu aksi cepat'}
          icon={
            isFabOpen ? (
              <PlusIcon className="w-7 h-7 rotate-45 transition-transform duration-300" />
            ) : (
              <PlusIcon className="w-7 h-7 transition-transform duration-300" />
            )
          }
          className={`pointer-events-auto transition-all duration-300 ${isFabOpen ? 'bg-red-500 hover:bg-red-600 dark:bg-red-600 shadow-red-500/30 rotate-90' : 'bg-brand-600 hover:bg-brand-700 shadow-brand-600/30'}`}
          inline
          size={64}
        />
      </nav>
    </div>
  );
};

export default DashboardPage;
