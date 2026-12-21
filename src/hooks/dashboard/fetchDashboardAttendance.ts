/**
 * @fileoverview Attendance metrics data fetching for Dashboard
 * 
 * @module hooks/dashboard/fetchDashboardAttendance
 */

import { supabase } from '../../services/supabase';
import type { DashboardQueryData } from '../../types';
import { calculateWeeklyAttendance } from './dashboardHelpers';
import { chunkArray, fetchAllPages } from './fetchDashboardCore';

export interface DashboardAttendanceRow {
    student_id: string;
    date: string;
    status: string;
}

export interface DashboardAttendanceData {
    dailyAttendanceSummary: DashboardQueryData['dailyAttendanceSummary'];
    weeklyAttendance: DashboardQueryData['weeklyAttendance'];
    todayAttendanceRecords: DashboardQueryData['todayAttendanceRecords'];
    attendanceRecords: DashboardAttendanceRow[];
    studentAttendanceRates: Record<string, number>;
}

export const fetchDashboardAttendance = async (
    today: string,
    last5Days: string[],
    activeStudentIds: Set<string>,
    totalStudents: number,
    semesterId?: string | null
): Promise<DashboardAttendanceData> => {
    if (activeStudentIds.size === 0) {
        return {
            dailyAttendanceSummary: { present: 0, total: 0 },
            weeklyAttendance: calculateWeeklyAttendance([], last5Days, totalStudents),
            todayAttendanceRecords: [],
            attendanceRecords: [],
            studentAttendanceRates: {},
        };
    }

    const studentIdChunks = chunkArray(Array.from(activeStudentIds));

    const [dailyPages, weeklyPages, recentPages] = await Promise.all([
        Promise.all(
            studentIdChunks.map(chunk =>
                fetchAllPages<{ student_id: string; status: string }>((from, to) => {
                    let query = supabase
                        .from('attendance')
                        .select('student_id, status')
                        .eq('date', today)
                        .is('deleted_at', null)
                        .in('student_id', chunk);
                    if (semesterId) {
                        query = query.eq('semester_id', semesterId);
                    }
                    return query.order('id').range(from, to);
                })
            )
        ),
        Promise.all(
            studentIdChunks.map(chunk =>
                fetchAllPages<DashboardAttendanceRow>((from, to) => {
                    let query = supabase
                        .from('attendance')
                        .select('student_id, date, status')
                        .gte('date', last5Days[0])
                        .lte('date', last5Days[4])
                        .is('deleted_at', null)
                        .in('student_id', chunk);
                    if (semesterId) {
                        query = query.eq('semester_id', semesterId);
                    }
                    return query.order('id').range(from, to);
                })
            )
        ),
        Promise.all(
            studentIdChunks.map(async chunk => {
                let query = supabase
                    .from('attendance')
                    .select('student_id, created_at, status')
                    .eq('date', today)
                    .is('deleted_at', null)
                    .in('student_id', chunk);
                if (semesterId) {
                    query = query.eq('semester_id', semesterId);
                }
                const { data, error } = await query
                    .order('created_at', { ascending: false })
                    .order('id')
                    .limit(100);
                if (error) {
                    throw new Error(error.message || 'Gagal memuat riwayat absensi hari ini.');
                }
                return data || [];
            })
        ),
    ]);

    const dailyAttendanceForActive = dailyPages.flat();
    const presentCount = dailyAttendanceForActive.filter(a => a.status === 'Hadir').length;

    const weeklyAttendanceFiltered = weeklyPages.flat();
    const weeklyAttendance = calculateWeeklyAttendance(
        weeklyAttendanceFiltered,
        last5Days,
        totalStudents
    );

    const statsByStudent = new Map<string, { present: number; total: number }>();
    for (const row of weeklyAttendanceFiltered) {
        if (!row.student_id) continue;
        const entry = statsByStudent.get(row.student_id) || { present: 0, total: 0 };
        entry.total += 1;
        if (row.status === 'Hadir') {
            entry.present += 1;
        }
        statsByStudent.set(row.student_id, entry);
    }
    const studentAttendanceRates: Record<string, number> = {};
    statsByStudent.forEach((value, studentId) => {
        studentAttendanceRates[studentId] = value.total > 0
            ? Math.round((value.present / value.total) * 100)
            : 0;
    });

    const recentAttendanceForActive = recentPages
        .flat()
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

    const todayAttendanceRecords = recentAttendanceForActive.slice(0, 10).reduce(
        (acc: { created_at: string; status: string; count: number }[], record) => {
            const existing = acc.find(a => a.created_at === record.created_at && a.status === record.status);
            if (existing) {
                existing.count++;
            } else {
                acc.push({ created_at: record.created_at || '', status: record.status || '', count: 1 });
            }
            return acc;
        },
        []
    );

    return {
        dailyAttendanceSummary: {
            present: presentCount,
            total: dailyAttendanceForActive.length,
        },
        weeklyAttendance,
        todayAttendanceRecords,
        attendanceRecords: weeklyAttendanceFiltered,
        studentAttendanceRates,
    };
};
