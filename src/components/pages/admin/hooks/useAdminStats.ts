import { useState, useCallback } from 'react';
import { supabase } from '../../../../services/supabase';
import type { SystemStats } from '../types';

export const useAdminStats = () => {
    const [stats, setStats] = useState<SystemStats>({
        totalUsers: 0,
        totalClasses: 0,
        totalStudents: 0,
        totalAttendance: 0,
        totalGrades: 0,
        totalTasks: 0,
        admins: 0,
        teachers: 0,
        students: 0,
    });
    const [statsLoading, setStatsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const fetchStats = useCallback(async () => {
        setStatsLoading(true);
        setError(null);
        try {
            const [
                usersRes,
                classesRes,
                studentsRes,
                attendanceRes,
                gradesRes,
                tasksRes,
                adminsRes,
                teachersRes,
                studentRolesRes,
            ] = await Promise.all([
                supabase.from('user_roles').select('*', { count: 'exact', head: true }).is('deleted_at', null),
                supabase.from('classes').select('*', { count: 'exact', head: true }).is('deleted_at', null).eq('is_archived', false),
                supabase.from('students').select('*', { count: 'exact', head: true }).is('deleted_at', null).eq('status', 'active'),
                supabase.from('attendance').select('*', { count: 'exact', head: true }).is('deleted_at', null),
                supabase.from('academic_records').select('*', { count: 'exact', head: true }).is('deleted_at', null),
                supabase.from('tasks').select('*', { count: 'exact', head: true }).is('deleted_at', null),
                supabase.from('user_roles').select('*', { count: 'exact', head: true }).is('deleted_at', null).eq('role', 'admin'),
                supabase.from('user_roles').select('*', { count: 'exact', head: true }).is('deleted_at', null).eq('role', 'teacher'),
                supabase.from('user_roles').select('*', { count: 'exact', head: true }).is('deleted_at', null).eq('role', 'student'),
            ]);

            const firstError =
                usersRes.error ||
                classesRes.error ||
                studentsRes.error ||
                attendanceRes.error ||
                gradesRes.error ||
                tasksRes.error ||
                adminsRes.error ||
                teachersRes.error ||
                studentRolesRes.error;

            if (firstError) {
                throw firstError;
            }

            setStats({
                totalUsers: usersRes.count ?? 0,
                totalClasses: classesRes.count ?? 0,
                totalStudents: studentsRes.count ?? 0,
                totalAttendance: attendanceRes.count ?? 0,
                totalGrades: gradesRes.count ?? 0,
                totalTasks: tasksRes.count ?? 0,
                admins: adminsRes.count ?? 0,
                teachers: teachersRes.count ?? 0,
                students: studentRolesRes.count ?? 0,
            });
        } catch (err: unknown) {
            const msg = (err as Error)?.message || 'Gagal memuat statistik sistem.';
            console.error('Error fetching stats:', err);
            setError(msg);
        } finally {
            setStatsLoading(false);
        }
    }, []);

    return {
        stats,
        statsLoading,
        error,
        fetchStats,
    };
};
