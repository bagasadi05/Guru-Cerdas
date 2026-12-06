import { useState, useEffect, useCallback, useRef } from 'react';
import { useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { useOfflineStatus } from './useOfflineStatus';
import {
    getPendingCount,
    processQueue as processOfflineQueue,
    type QueuedMutation,
} from '../services/offlineQueue';
import { supabase } from '../services/supabase';
import { invalidateDashboardOfflineCache } from '../utils/dashboardOfflineCache';
import { queryKeys } from '../lib/queryKeys';
import { useToast } from './useToast';
import { logger } from '../services/logger';

/**
 * Maps each synced Supabase table to the TanStack Query key prefixes that depend on it.
 * Combines centralized `queryKeys` factory roots with feature-specific query key prefixes.
 */
const DASHBOARD_CORE_KEY = [...queryKeys.dashboard.all, 'core'] as const;
const DASHBOARD_AGENDA_KEY = [...queryKeys.dashboard.all, 'agenda'] as const;
const DASHBOARD_ATTENDANCE_KEY = [...queryKeys.dashboard.all, 'attendance'] as const;
const DASHBOARD_ACADEMIC_KEY = [...queryKeys.dashboard.all, 'academic'] as const;
const DASHBOARD_COMMUNICATIONS_KEY = [...queryKeys.dashboard.all, 'communications'] as const;

const TABLE_INVALIDATION_KEYS: Readonly<Record<string, readonly QueryKey[]>> = {
    students: [
        queryKeys.students.all,
        ['studentsForAttendance'],
        ['studentsForMassInput'],
        ['studentsPageData'],
        ['studentProfile'],
        ['studentStats'],
        ['studentDetails'],
        ['classStudentCounts'],
        DASHBOARD_CORE_KEY,
        ['dashboard_data'],
        ['analyticsData'],
    ],
    classes: [
        queryKeys.classes.all,
        ['classStudentCounts'],
        ['analytics_allowed_classes'],
        ['class_comparison'],
        DASHBOARD_CORE_KEY,
        ['dashboard_data'],
        ['analyticsData'],
    ],
    attendance: [
        queryKeys.attendance.all,
        ['attendanceData'],
        ['attendanceCalendar'],
        ['attendanceHistory'],
        ['attendance-stats'],
        ['attendance-stats-yesterday'],
        ['class-analytics-rpc-attendance'],
        ['class-analytics-fallback-attendance'],
        DASHBOARD_ATTENDANCE_KEY,
        queryKeys.dashboard.attendanceWidget(),
        ['dashboardData'],
        ['analyticsData'],
    ],
    schedules: [
        queryKeys.schedules.all,
        ['schedule'],
        ['scheduleForICS'],
        ['scheduleWithClasses'],
        DASHBOARD_AGENDA_KEY,
    ],
    ph_schedules: [
        ['ph-schedules'],
        ['ph-report-preview'],
        ['dashboard-ph-schedules'],
        ['today-ph-schedules'],
        DASHBOARD_AGENDA_KEY,
    ],
    tasks: [
        queryKeys.tasks.all,
        DASHBOARD_AGENDA_KEY,
    ],
    academic_records: [
        queryKeys.academicRecords.all,
        ['existingGrades'],
        ['assessmentNames'],
        ['distinctSubjects'],
        ['studentGrades'],
        ['studentDetails'],
        ['studentStats'],
        ['ph-academic-records'],
        DASHBOARD_ACADEMIC_KEY,
        ['analyticsData'],
    ],
    violations: [
        queryKeys.violations.all,
        ['existingViolations'],
        ['studentDetails'],
        ['studentStats'],
        DASHBOARD_ACADEMIC_KEY,
        ['analyticsData'],
    ],
    quiz_points: [
        ['quiz_points'],
        ['existingQuizPointsForMassInput'],
        ['studentQuizzes'],
        ['studentDetails'],
        ['studentStats'],
        DASHBOARD_ACADEMIC_KEY,
    ],
    attitude_records: [
        ['existingAttitudeRecords'],
        ['studentDetails'],
        ['studentStats'],
        DASHBOARD_ACADEMIC_KEY,
    ],
    reports: [
        queryKeys.reports.all,
        ['studentReports'],
        ['reportData'],
    ],
    student_achievements: [
        queryKeys.achievements.all,
        ['studentDetails'],
        ['studentStats'],
        DASHBOARD_ACADEMIC_KEY,
    ],
    teaching_journals: [
        queryKeys.teachingJournals.all,
        DASHBOARD_AGENDA_KEY,
    ],
    communications: [
        queryKeys.communications.all,
        ['studentComms'],
        ['studentCommsUnreadCount'],
        ['parentMessages'],
        ['portalData'],
        DASHBOARD_COMMUNICATIONS_KEY,
    ],
    extracurriculars: [
        ['extracurriculars'],
        ['student_extracurriculars_counts'],
    ],
    student_extracurriculars: [
        ['student_extracurriculars'],
        ['student_extracurriculars_counts'],
        ['extracurricular_students'],
        ['all_extracurricular_students'],
        ['studentExtra'],
    ],
    extracurricular_students: [
        ['extracurricular_students'],
        ['all_extracurricular_students'],
        ['student_extracurriculars'],
        ['student_extracurriculars_counts'],
        ['studentExtra'],
    ],
    extracurricular_attendance: [
        ['extracurricular_attendance'],
    ],
    extracurricular_grades: [
        ['extracurricular_grades'],
    ],
    bintang_daily_observations: [
        ['bintangEvaluations'],
        ['bintangDashboard'],
    ],
    bintang_mentoring_logs: [
        ['bintangEvaluations'],
        ['bintangDashboard'],
    ],
    bintang_monthly_evaluations: [
        ['bintangEvaluations'],
        ['bintangDashboard'],
    ],
    teacher_class_assignments: [
        ['teacherClassAssignments'],
        ['teacher_assignments'],
        ['teacher-assignments-ph'],
        ['attendanceAssignments'],
        queryKeys.classes.all,
        DASHBOARD_CORE_KEY,
        DASHBOARD_AGENDA_KEY,
    ],
    user_settings: [
        queryKeys.user.all,
        ['userSettings'],
    ],
    action_history: [
        ['action-history'],
    ],
    student_class_histories: [
        queryKeys.students.all,
        queryKeys.classes.all,
    ],
};

/**
 * Invalidates only the query keys affected by the tables synced in a batch.
 * Falls back to full cache invalidation only if an unmapped table was synced.
 */
const invalidateSyncedTables = async (
    queryClient: QueryClient,
    syncedTables: ReadonlySet<QueuedMutation['table']>
): Promise<void> => {
    const uniqueKeys = new Map<string, QueryKey>();

    for (const table of syncedTables) {
        const keys = Object.prototype.hasOwnProperty.call(TABLE_INVALIDATION_KEYS, table)
            ? TABLE_INVALIDATION_KEYS[table]
            : undefined;

        if (!keys) {
            logger.warn(
                `Unmapped synced table "${table}", falling back to full query invalidation`,
                'SyncQueue'
            );
            await queryClient.invalidateQueries();
            return;
        }

        for (const key of keys) {
            uniqueKeys.set(JSON.stringify(key), key);
        }
    }

    if (uniqueKeys.size === 0) {
        return;
    }

    await Promise.all(
        Array.from(uniqueKeys.values()).map((queryKey) =>
            queryClient.invalidateQueries({ queryKey })
        )
    );
};

/**
 * Custom hook for managing offline data synchronization queue
 *
 * Delegates synchronization exclusively to `functionalQueue.processQueue()` so
 * there is a single concurrency-safe, auth-guarded execution path across the app.
 */
export const useSyncQueue = () => {
    const queryClient = useQueryClient();
    const isOnline = useOfflineStatus();
    const toast = useToast();
    const [pendingCount, setPendingCount] = useState(0);
    const [isSyncing, setIsSyncing] = useState(false);
    const isSyncingRef = useRef(false);
    const prevOnlineRef = useRef(isOnline);

    const getCurrentUserId = useCallback(async (): Promise<string | undefined> => {
        try {
            const { data } = await supabase.auth.getSession();
            return data?.session?.user?.id;
        } catch {
            return undefined;
        }
    }, []);

    const updatePendingCount = useCallback(async () => {
        try {
            const userId = await getCurrentUserId();
            const validCount = await getPendingCount(userId);
            setPendingCount(validCount);
        } catch (err) {
            logger.warn('Failed to update pending sync count', 'SyncQueue', err);
        }
    }, [getCurrentUserId]);

    // Initialize pending count on mount
    useEffect(() => {
        updatePendingCount();
    }, [updatePendingCount]);

    // Listen for changes in localStorage/storage event to update count across components/tabs
    useEffect(() => {
        const handleStorageChange = () => {
            updatePendingCount();
        };
        window.addEventListener('storage', handleStorageChange);
        return () => window.removeEventListener('storage', handleStorageChange);
    }, [updatePendingCount]);

    const processQueue = useCallback(async () => {
        if (!isOnline || isSyncingRef.current) return;
        isSyncingRef.current = true;
        setIsSyncing(true);

        try {
            const userId = await getCurrentUserId();
            const initialPending = await getPendingCount(userId);

            if (initialPending > 0) {
                toast.info(`Menyinkronkan ${initialPending} perubahan offline...`);
            }

            const result = await processOfflineQueue();

            if (result.succeeded > 0) {
                toast.success(`${result.succeeded} data offline berhasil disinkronkan!`);
                if (result.syncedTables.size > 0) {
                    await invalidateSyncedTables(queryClient, result.syncedTables);
                }
                invalidateDashboardOfflineCache(userId);
            }

            if (result.failed > 0 && result.succeeded === 0 && result.firstError) {
                toast.error(`Gagal sinkronisasi: ${result.firstError}`);
            }
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            logger.error('Offline queue synchronization failed', undefined, err, 'SyncQueue');
            toast.error(`Gagal sinkronisasi: ${message}`);
        } finally {
            setIsSyncing(false);
            isSyncingRef.current = false;
            await updatePendingCount();
        }
    }, [getCurrentUserId, isOnline, queryClient, toast, updatePendingCount]);

    useEffect(() => {
        const wasOffline = !prevOnlineRef.current;
        prevOnlineRef.current = isOnline;

        // Process queue when connection is restored, or upon coming online with pending items
        if (isOnline && (wasOffline || pendingCount > 0) && !isSyncingRef.current) {
            processQueue();
        }
        // Intentionally dependent only on isOnline to prevent infinite re-render loops on sync failures
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOnline]);

    return { pendingCount, isSyncing, processQueue };
};

export default useSyncQueue;
