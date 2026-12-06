import { useState, useEffect } from 'react';
import { supabase } from '../services/supabase';
import { useSemester } from '../contexts/SemesterContext';
import { schoolDate } from '../utils/reminderDates';
import { logger } from '../services/logger';

interface RecentViolation {
    studentName: string;
    className: string;
    points: number;
    date: string;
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
    const { activeSemester } = useSemester();

    useEffect(() => {
        if (!activeSemester) return;

        let cancelled = false;

        const fetchGlobalData = async () => {
            setLoading(true);
            try {
                const today = schoolDate();

                // Fetch students+violations and today's active attendance in parallel
                const [studentsRes, attendanceRes] = await Promise.all([
                    supabase
                        .from('students')
                        .select(`
                            id, 
                            name, 
                            class_id,
                            classes (name, deleted_at),
                            violations (points, created_at, deleted_at, semester_id)
                        `)
                        .is('deleted_at', null)
                        .eq('status', 'active'),
                    supabase
                        .from('attendance')
                        .select('status')
                        .eq('date', today)
                        .is('deleted_at', null),
                ]);

                if (cancelled) return;

                const { data: studentsData, error: studentsError } = studentsRes;
                const { data: attendanceData, error: attendanceError } = attendanceRes;

                if (attendanceError) {
                    logger.warn('Failed to fetch global attendance analytics', 'useGlobalAnalytics', attendanceError);
                }

                if (!studentsError && studentsData) {
                    let totalWithViolations = 0;
                    let criticalCount = 0;
                    const classPointsMap: Record<string, number> = {};
                    const allRecentViolations: RecentViolation[] = [];

                    studentsData.forEach((student: {
                        name: string;
                        classes: { name: string; deleted_at?: string | null } | null;
                        violations: { points: number; created_at: string; deleted_at: string | null; semester_id: string | null }[];
                    }) => {
                        // Skip if class is deleted (archived)
                        if (!student.classes || student.classes.deleted_at !== null) return;

                        const activeViolations = (student.violations || []).filter((v) =>
                            v.deleted_at === null && v.semester_id === activeSemester.id
                        );
                        if (activeViolations.length > 0) {
                            const totalPoints = activeViolations.reduce((sum: number, v: { points: number }) => sum + v.points, 0);
                            if (totalPoints > 0) totalWithViolations++;
                            if (totalPoints >= 50) criticalCount++;

                            const className = (student.classes as { name?: string })?.name || 'Unknown Class';
                            if (!classPointsMap[className]) {
                                classPointsMap[className] = 0;
                            }
                            classPointsMap[className] += totalPoints;

                            activeViolations.forEach((v: { points: number; created_at: string }) => {
                                allRecentViolations.push({
                                    studentName: student.name,
                                    className,
                                    points: v.points,
                                    date: v.created_at
                                });
                            });
                        }
                    });

                    allRecentViolations.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

                    const violationsByClass = Object.entries(classPointsMap)
                        .map(([className, totalPoints]) => ({ className, totalPoints }))
                        .sort((a, b) => b.totalPoints - a.totalPoints);

                    let presentCount = 0;
                    let sickCount = 0;
                    let permCount = 0;
                    let absentCount = 0;

                    attendanceData?.forEach((a: { status: string }) => {
                        if (a.status === 'Hadir') presentCount++;
                        else if (a.status === 'Sakit') sickCount++;
                        else if (a.status === 'Izin') permCount++;
                        else if (a.status === 'Alpha') absentCount++;
                    });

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
                                total: attendanceData ? attendanceData.length : 0
                            }
                        });
                    }
                }
            } catch (error) {
                if (!cancelled) {
                    logger.error('Failed to fetch global analytics', error instanceof Error ? error : 'useGlobalAnalytics', error);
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

    return { data, loading };
};
