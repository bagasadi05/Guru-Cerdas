/**
 * @fileoverview Custom hook for fetching and managing dashboard data
 * 
 * This hook encapsulates data fetching logic for the main dashboard,
 * decomposing queries into granular domains with tiered cache stale times:
 * - Core (Students, Classes): 10-minute cache
 * - Agenda (Tasks, Schedules): 3-minute cache
 * - Attendance (Daily, Weekly trend): 2-minute cache
 * - Academic (Grades, Violations, Achievements): 10-minute cache (heavy query, up to 3000 rows)
 * - Communications (Unread parent messages): 2-minute cache
 * 
 * @module hooks/useDashboardData
 */

import { useMemo, useCallback, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from './useAuth';
import { useOptionalSemester } from '../contexts/SemesterContext';
import { queryKeys } from '../lib/queryKeys';
import type { DashboardQueryData } from '../types';
import {
    readDashboardOfflineCache,
    writeDashboardOfflineCache,
} from '../utils/dashboardOfflineCache';

import {
    formatLocalDate,
    getLastNDays,
    getTodayDayName,
    calculateWeeklyAttendance,
    INDONESIAN_DAY_NAMES,
} from './dashboard/dashboardHelpers';
import { fetchDashboardCore } from './dashboard/fetchDashboardCore';
import { fetchDashboardAgenda } from './dashboard/fetchDashboardAgenda';
import { fetchDashboardAttendance, type DashboardAttendanceRow } from './dashboard/fetchDashboardAttendance';
import { fetchDashboardAcademic } from './dashboard/fetchDashboardAcademic';
import { fetchDashboardCommunications } from './dashboard/fetchDashboardCommunications';

// Re-export helpers for backward compatibility & tests
export {
    formatLocalDate,
    getLastNDays,
    getTodayDayName,
    calculateWeeklyAttendance,
    INDONESIAN_DAY_NAMES,
};

export interface DashboardPartialErrors {
    attendance: Error | null;
    academic: Error | null;
    communications: Error | null;
}

// TYPES
export interface UseDashboardDataReturn {
    /** Dashboard data when loaded successfully or hydrated from offline cache */
    data: DashboardQueryData | undefined;
    /** Whether the primary data is currently loading */
    isLoading: boolean;
    /** Error object if the core query failed */
    error: Error | null;
    /** Whether the core/agenda query encountered an error */
    isError: boolean;
    /** Non-core domain errors surfaced instead of being silently swallowed */
    partialErrors: DashboardPartialErrors;
    /** True when any secondary domain query (attendance, academic, communications) failed */
    hasPartialError: boolean;
    /** True when the attendance query has loaded successfully */
    isAttendanceLoaded: boolean;
    /** Active-student 5-day attendance rows for gamification calculations */
    attendanceRecords: DashboardAttendanceRow[];
    /** Per-student attendance rate (0-100) computed from fetched attendance rows */
    studentAttendanceRates: Record<string, number>;
    /** Function to refetch all dashboard data */
    refetch: () => void;
    /** Whether a refetch is in progress */
    isRefetching: boolean;
    /** True when displaying the device-local read-only snapshot because live data is unavailable */
    isUsingOfflineCache: boolean;
    /** ISO timestamp of the cached snapshot when `isUsingOfflineCache` is true */
    cachedAt: string | null;
}

/**
 * Fetches all dashboard data from Supabase aggregating granular domain queries.
 * Maintained for standalone batch-fetch usage and backward compatibility.
 * 
 * @param userId - The authenticated user's ID
 * @param userRole - The authenticated user's role
 * @param semesterId - Optional active semester ID for scoping semester-bound tables
 * @returns Promise resolving to complete dashboard data
 */
export const fetchDashboardData = async (
    userId: string,
    userRole: string,
    semesterId?: string | null
): Promise<DashboardQueryData> => {
    const today = formatLocalDate(new Date());
    const last5Days = getLastNDays(5);

    const core = await fetchDashboardCore(userId, userRole);
    const [agenda, attendance, academic, communications] = await Promise.all([
        fetchDashboardAgenda(userId),
        fetchDashboardAttendance(today, last5Days, core.activeStudentIds, core.students.length, semesterId),
        fetchDashboardAcademic(core.activeStudentIds, semesterId),
        fetchDashboardCommunications(core.activeStudentIds),
    ]);

    return {
        students: core.students,
        classes: core.classes,
        tasks: agenda.tasks,
        schedule: agenda.schedule,
        recentTasks: agenda.recentTasks,
        dailyAttendanceSummary: attendance.dailyAttendanceSummary,
        weeklyAttendance: attendance.weeklyAttendance,
        todayAttendanceRecords: attendance.todayAttendanceRecords,
        academicRecords: academic.academicRecords,
        violations: academic.violations,
        achievements: academic.achievements,
        unreadParentMessages: communications.unreadParentMessages,
        hasAnySchedule: agenda.hasAnySchedule,
    };
};

/**
 * Custom hook for fetching and managing dashboard data.
 * 
 * Employs domain-level query decoupling and tiered stale times:
 * - Core (Students, Classes): 10 min cache
 * - Agenda (Tasks, Schedules): 3 min cache
 * - Attendance: 2 min cache
 * - Academic (Grades, Violations, Achievements): 10 min cache
 * - Communications: 2 min cache
 * 
 * @returns Dashboard data, loading state, error, refetch function, and offline cache metadata
 */
export function useDashboardData(): UseDashboardDataReturn {
    const { user, userRole, loading: authLoading } = useAuth();
    const semesterContext = useOptionalSemester();
    const semesterId = semesterContext?.currentSemesterId ?? null;
    const isAuthReady = !!user && !authLoading && userRole !== null && userRole !== undefined;

    const cachedSnapshot = useMemo(
        () => (isAuthReady ? readDashboardOfflineCache(user?.id, userRole) : null),
        [isAuthReady, user?.id, userRole],
    );

    const today = formatLocalDate(new Date());
    const last5Days = useMemo(() => getLastNDays(5), [today]);

    // 1. Core Query (Classes & Students) — 10 min cache
    const coreQuery = useQuery({
        queryKey: queryKeys.dashboard.core(user?.id ?? '', userRole),
        queryFn: () => fetchDashboardCore(user!.id, userRole ?? ''),
        enabled: isAuthReady,
        staleTime: 10 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    // 2. Agenda Query (Schedules & Tasks) — 3 min cache
    const agendaQuery = useQuery({
        queryKey: queryKeys.dashboard.agenda(user?.id ?? '', today),
        queryFn: () => fetchDashboardAgenda(user!.id),
        enabled: isAuthReady,
        staleTime: 3 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    // 3. Attendance Query (Daily & Weekly Attendance) — 2 min cache
    const activeStudentIds = coreQuery.data?.activeStudentIds;
    const totalStudents = coreQuery.data?.students.length ?? 0;

    const attendanceQuery = useQuery({
        queryKey: queryKeys.dashboard.attendance(user?.id ?? '', today, semesterId),
        queryFn: () => fetchDashboardAttendance(today, last5Days, activeStudentIds!, totalStudents, semesterId),
        enabled: isAuthReady && !!activeStudentIds,
        staleTime: 2 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    // 4. Academic Query (Grades, Violations, Achievements) — 10 min cache
    const academicQuery = useQuery({
        queryKey: queryKeys.dashboard.academic(user?.id ?? '', semesterId),
        queryFn: () => fetchDashboardAcademic(activeStudentIds!, semesterId),
        enabled: isAuthReady && !!activeStudentIds,
        staleTime: 10 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    // 5. Communications Query (Unread parent messages) — 2 min cache
    const communicationsQuery = useQuery({
        queryKey: queryKeys.dashboard.communications(user?.id ?? ''),
        queryFn: () => fetchDashboardCommunications(activeStudentIds!),
        enabled: isAuthReady && !!activeStudentIds,
        staleTime: 2 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    // Assemble live unified DashboardQueryData
    const liveData: DashboardQueryData | undefined = useMemo(() => {
        if (!coreQuery.data) return undefined;

        return {
            students: coreQuery.data.students,
            classes: coreQuery.data.classes,
            tasks: agendaQuery.data?.tasks ?? [],
            schedule: agendaQuery.data?.schedule ?? [],
            recentTasks: agendaQuery.data?.recentTasks ?? [],
            dailyAttendanceSummary: attendanceQuery.data?.dailyAttendanceSummary ?? { present: 0, total: 0 },
            weeklyAttendance: attendanceQuery.data?.weeklyAttendance ?? [],
            todayAttendanceRecords: attendanceQuery.data?.todayAttendanceRecords ?? [],
            academicRecords: academicQuery.data?.academicRecords ?? [],
            violations: academicQuery.data?.violations ?? [],
            achievements: academicQuery.data?.achievements ?? [],
            unreadParentMessages: communicationsQuery.data?.unreadParentMessages ?? [],
            hasAnySchedule: agendaQuery.data?.hasAnySchedule,
        };
    }, [
        coreQuery.data,
        agendaQuery.data,
        attendanceQuery.data,
        academicQuery.data,
        communicationsQuery.data,
    ]);

    const allQueriesSucceeded =
        coreQuery.isSuccess
        && agendaQuery.isSuccess
        && attendanceQuery.isSuccess
        && academicQuery.isSuccess
        && communicationsQuery.isSuccess;

    // Persist live snapshot ONLY when all 5 domain queries have succeeded (never cache partial/errored data)
    useEffect(() => {
        if (!user?.id || !liveData || !allQueriesSucceeded) return;
        writeDashboardOfflineCache(user.id, userRole, liveData);
    }, [user?.id, userRole, liveData, allQueriesSucceeded]);

    const isUsingOfflineCache = !liveData && Boolean(cachedSnapshot);
    const data = liveData ?? cachedSnapshot?.data;

    const isLoading = (coreQuery.isLoading || agendaQuery.isLoading) && !data;
    const coreError = coreQuery.error || agendaQuery.error;
    const isError = coreQuery.isError || agendaQuery.isError;
    const partialErrors: DashboardPartialErrors = useMemo(() => ({
        attendance: (attendanceQuery.error as Error) || null,
        academic: (academicQuery.error as Error) || null,
        communications: (communicationsQuery.error as Error) || null,
    }), [attendanceQuery.error, academicQuery.error, communicationsQuery.error]);
    const hasPartialError = Boolean(
        partialErrors.attendance || partialErrors.academic || partialErrors.communications
    );
    const isRefetching = coreQuery.isRefetching || agendaQuery.isRefetching || attendanceQuery.isRefetching || academicQuery.isRefetching || communicationsQuery.isRefetching;

    const refetch = useCallback(() => {
        coreQuery.refetch();
        agendaQuery.refetch();
        attendanceQuery.refetch();
        academicQuery.refetch();
        communicationsQuery.refetch();
    }, [coreQuery, agendaQuery, attendanceQuery, academicQuery, communicationsQuery]);

    return {
        data,
        isLoading,
        error: (coreError as Error) || null,
        isError,
        partialErrors,
        hasPartialError,
        isAttendanceLoaded: attendanceQuery.isSuccess,
        attendanceRecords: attendanceQuery.data?.attendanceRecords ?? [],
        studentAttendanceRates: attendanceQuery.data?.studentAttendanceRates ?? {},
        refetch,
        isRefetching,
        isUsingOfflineCache,
        cachedAt: isUsingOfflineCache ? (cachedSnapshot?.savedAt ?? null) : null,
    };
}

export default useDashboardData;
