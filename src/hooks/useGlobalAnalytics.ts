import { useState, useEffect } from 'react';
import { supabase } from '../services/supabase';
import { useSemester } from '../contexts/SemesterContext';
import { schoolDate } from '../utils/reminderDates';
import { fetchAllPages } from '../utils/fetchAllPages';
import { logger } from '../services/logger';

const STUDENT_ID_BATCH = 100;

const chunkIds = (ids: string[]): string[][] =>
    Array.from({ length: Math.ceil(ids.length / STUDENT_ID_BATCH) }, (_, i) =>
        ids.slice(i * STUDENT_ID_BATCH, (i + 1) * STUDENT_ID_BATCH));

interface RecentViolation {
    studentName: string;
    className: string;
    points: number;
    date: string;
}

interface GlobalStudentRow {
    id: string;
    name: string;
    class_id: string | null;
    classes: { name: string; deleted_at?: string | null } | null;
}

interface GlobalViolationRow {
    id?: string;
    student_id: string;
    points: number;
    created_at: string;
}

interface GlobalAttendanceRow {
    id?: string;
    status: string;
}

export interface GlobalAnalyticsData {
    totalStudentsWithViolations: number;
    criticalStudentsCount: number;
    recentViolations: RecentViolation[];
    violationsByClass: { className: string; totalPoints: number }[];
    todayAttendance: {
        present: number;
        sick: number;
        permission: number;
        absent: number;
        total: number;
    };
}

export const useGlobalAnalytics = () => {
    const [data, setData] = useState<GlobalAnalyticsData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const { activeSemester } = useSemester();

    useEffect(() => {
        if (!activeSemester) {
            setData(null);
            setError(null);
            setLoading(false);
            return;
        }

        let cancelled = false;

        const fetchGlobalData = async () => {
            setLoading(true);
            setError(null);
            try {
                const today = schoolDate();

                const [studentsData, attendanceData] = await Promise.all([
                    fetchAllPages<GlobalStudentRow>((from, to) => supabase
                        .from('students')
                        .select('id, name, class_id, classes (name, deleted_at)')
                        .is('deleted_at', null)
                        .eq('status', 'active')
                        .order('id')
                        .range(from, to)),
                    fetchAllPages<GlobalAttendanceRow>((from, to) => supabase
                        .from('attendance')
                        .select('id, status')
                        .eq('date', today)
                        .is('deleted_at', null)
                        .order('id')
                        .range(from, to)),
                ]);

                if (cancelled) return;

                const activeStudents = studentsData.filter(
                    (student) => student.classes && student.classes.deleted_at === null,
                );

                const violationsByStudent = new Map<string, GlobalViolationRow[]>();
                if (activeStudents.length > 0) {
                    const studentIds = activeStudents.map((s) => s.id);
                    for (const ids of chunkIds(studentIds)) {
                        const batchViolations = await fetchAllPages<GlobalViolationRow>((from, to) => supabase
                            .from('violations')
                            .select('id, student_id, points, created_at')
                            .in('student_id', ids)
                            .is('deleted_at', null)
                            .eq('semester_id', activeSemester.id)
                            .order('id')
                            .range(from, to));

                        if (cancelled) return;

                        for (const v of batchViolations) {
                            const list = violationsByStudent.get(v.student_id) ?? [];
                            list.push(v);
                            violationsByStudent.set(v.student_id, list);
                        }
                    }
                }

                let totalWithViolations = 0;
                let criticalCount = 0;
                const classPointsMap: Record<string, number> = {};
                const allRecentViolations: RecentViolation[] = [];

                for (const student of activeStudents) {
                    const activeViolations = violationsByStudent.get(student.id) ?? [];
                    if (activeViolations.length === 0) continue;

                    const totalPoints = activeViolations.reduce((sum, v) => sum + (Number(v.points) || 0), 0);
                    if (totalPoints > 0) totalWithViolations++;
                    if (totalPoints >= 50) criticalCount++;

                    const className = student.classes?.name || 'Unknown Class';
                    classPointsMap[className] = (classPointsMap[className] ?? 0) + totalPoints;

                    for (const v of activeViolations) {
                        allRecentViolations.push({
                            studentName: student.name,
                            className,
                            points: v.points,
                            date: v.created_at,
                        });
                    }
                }

                allRecentViolations.sort((a, b) => {
                    const ta = new Date(a.date).getTime();
                    const tb = new Date(b.date).getTime();
                    return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
                });

                const violationsByClass = Object.entries(classPointsMap)
                    .map(([className, totalPoints]) => ({ className, totalPoints }))
                    .sort((a, b) => b.totalPoints - a.totalPoints);

                let presentCount = 0;
                let sickCount = 0;
                let permCount = 0;
                let absentCount = 0;

                for (const a of attendanceData) {
                    if (a.status === 'Hadir') presentCount++;
                    else if (a.status === 'Sakit') sickCount++;
                    else if (a.status === 'Izin') permCount++;
                    else if (a.status === 'Alpha') absentCount++;
                }

                if (!cancelled) {
                    setData({
                        totalStudentsWithViolations: totalWithViolations,
                        criticalStudentsCount: criticalCount,
                        recentViolations: allRecentViolations.slice(0, 10),
                        violationsByClass,
                        todayAttendance: {
                            present: presentCount,
                            sick: sickCount,
                            permission: permCount,
                            absent: absentCount,
                            total: attendanceData.length,
                        },
                    });
                }
            } catch (err) {
                if (!cancelled) {
                    const message = err instanceof Error ? err.message : 'Gagal memuat data analitik global.';
                    setError(message);
                    logger.error('Failed to fetch global analytics', err instanceof Error ? err : 'useGlobalAnalytics', err);
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        void fetchGlobalData();

        return () => {
            cancelled = true;
        };
    }, [activeSemester]);

    return { data, loading, error };
};
