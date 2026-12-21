import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../../../../services/supabase';
import type { AppUser } from '../../../../../hooks/useAuth';
import { fetchAllPages } from '../../../../../utils/fetchAllPages';
import { logger } from '../../../../../services/logger';
import { AcademicRecordRow, QuizPointRow, ReportRow, CommunicationRow } from '../../types';

const USER_ROLE_CHUNK_SIZE = 50;

const fetchRecorderNames = async (userIds: string[], contextLabel: string): Promise<Record<string, string>> => {
    const names: Record<string, string> = {};
    for (let i = 0; i < userIds.length; i += USER_ROLE_CHUNK_SIZE) {
        const chunk = userIds.slice(i, i + USER_ROLE_CHUNK_SIZE);
        const { data: roleRows, error: roleError } = await supabase
            .from('user_roles')
            .select('user_id, full_name, email')
            .in('user_id', chunk);
        if (roleError) {
            logger.warn(`Failed to load user_roles for ${contextLabel}`, 'useStudentTabQueries', roleError);
            continue;
        }
        for (const r of roleRows || []) {
            if (r.user_id) {
                names[r.user_id] = r.full_name?.trim() || (r.email ? r.email.split('@')[0] : '') || '';
            }
        }
    }
    return names;
};

interface UseStudentTabQueriesParams {
    studentId: string | undefined;
    user: AppUser | null;
    activeTab: string;
    activeSemesterId?: string | null;
}

export function useStudentTabQueries({ studentId, user, activeTab, activeSemesterId }: UseStudentTabQueriesParams) {
    const shouldLoadGrades = activeTab === 'grades' || activeTab === 'development';
    const { data: academicRecords = [] } = useQuery({
        queryKey: ['studentGrades', studentId],
        queryFn: async () => {
            const rawRecords = await fetchAllPages<AcademicRecordRow>((from, to) => {
                const q = supabase
                    .from('academic_records')
                    .select('id, student_id, user_id, subject, score, assessment_name, notes, semester_id, created_at, version')
                    .eq('student_id', studentId!)
                    .is('deleted_at', null);
                const ordered = typeof (q as { order?: unknown }).order === 'function'
                    ? q.order('id', { ascending: true })
                    : q;
                return typeof (ordered as { range?: unknown }).range === 'function'
                    ? ordered.range(from, to)
                    : ordered;
            });
            const recorderIds = Array.from(new Set(rawRecords.map(r => r.user_id).filter(Boolean)));
            const recorderNames = recorderIds.length > 0 ? await fetchRecorderNames(recorderIds, 'grades') : {};
            return rawRecords.map(r => ({
                ...r,
                recorded_by_name: recorderNames[r.user_id || ''] || null
            })) as AcademicRecordRow[];
        },
        enabled: !!studentId && !!user && shouldLoadGrades,
        staleTime: 5 * 60 * 1000
    });

    const shouldLoadActivity = activeTab === 'activity' || activeTab === 'development';
    const { data: quizPoints = [] } = useQuery({
        queryKey: ['studentQuizzes', studentId],
        queryFn: async () => {
            const rawQuizzes = await fetchAllPages<QuizPointRow>((from, to) => {
                const q = supabase
                    .from('quiz_points')
                    .select('id, student_id, user_id, quiz_date, quiz_name, subject, points, max_points, category, is_used, used_at, used_for_subject, semester_id, created_at')
                    .eq('student_id', studentId!)
                    .is('deleted_at', null);
                const ordered = typeof (q as { order?: unknown }).order === 'function'
                    ? q.order('id', { ascending: true })
                    : q;
                return typeof (ordered as { range?: unknown }).range === 'function'
                    ? ordered.range(from, to)
                    : ordered;
            });
            const recorderIds = Array.from(new Set(rawQuizzes.map(q => q.user_id).filter(Boolean)));
            const recorderNames = recorderIds.length > 0 ? await fetchRecorderNames(recorderIds, 'quiz_points') : {};
            return rawQuizzes.map(q => ({
                ...q,
                recorded_by_name: recorderNames[q.user_id || ''] || null
            })) as QuizPointRow[];
        },
        enabled: !!studentId && !!user && shouldLoadActivity
    });

    const shouldLoadReports = activeTab === 'reports' || activeTab === 'development';
    const { data: reports = [] } = useQuery({
        queryKey: ['studentReports', studentId],
        queryFn: async () => {
            const rows = await fetchAllPages<ReportRow>((from, to) => {
                const q = supabase
                    .from('reports')
                    .select('id, user_id, student_id, title, notes, date, category, attachment_url, tags, created_at')
                    .eq('student_id', studentId!)
                    .is('deleted_at', null);
                const ordered = typeof (q as { order?: unknown }).order === 'function'
                    ? q.order('created_at', { ascending: false }).order('id', { ascending: true })
                    : q;
                return typeof (ordered as { range?: unknown }).range === 'function'
                    ? ordered.range(from, to)
                    : ordered;
            });
            return rows;
        },
        enabled: !!studentId && !!user && shouldLoadReports
    });

    const shouldLoadExtracurricular = activeTab === 'extracurricular' || activeTab === 'development';
    const normalizedSemesterId = activeSemesterId && activeSemesterId !== 'all' ? activeSemesterId : null;
    const { data: extracurricularData } = useQuery({
        queryKey: ['studentExtra', studentId, normalizedSemesterId],
        queryFn: async () => {
            const [rawStudentExtracurriculars, extracurricularAttendance, extracurricularGrades] = await Promise.all([
                fetchAllPages<any>((from, to) => {
                    let q = supabase
                        .from('student_extracurriculars')
                        .select('id, user_id, student_id, extracurricular_id, extracurricular_student_id, semester_id, joined_at, status, created_at, deleted_at, extracurriculars(id, user_id, name, category, description, schedule_day, schedule_time, coach_name, max_participants, is_active, created_at, updated_at, deleted_at)')
                        .eq('student_id', studentId!)
                        .is('deleted_at', null)
                        .is('extracurriculars.deleted_at', null);
                    if (normalizedSemesterId && typeof (q as { eq?: unknown }).eq === 'function') {
                        q = q.eq('semester_id', normalizedSemesterId);
                    }
                    const ordered = typeof (q as { order?: unknown }).order === 'function'
                        ? q.order('id', { ascending: true })
                        : q;
                    return typeof (ordered as { range?: unknown }).range === 'function'
                        ? ordered.range(from, to)
                        : ordered;
                }),
                fetchAllPages<any>((from, to) => {
                    let q = supabase
                        .from('extracurricular_attendance')
                        .select('id, user_id, student_id, extracurricular_student_id, extracurricular_id, semester_id, date, status, notes, created_at, deleted_at')
                        .eq('student_id', studentId!)
                        .is('deleted_at', null);
                    if (normalizedSemesterId && typeof (q as { eq?: unknown }).eq === 'function') {
                        q = q.eq('semester_id', normalizedSemesterId);
                    }
                    const ordered = typeof (q as { order?: unknown }).order === 'function'
                        ? q.order('id', { ascending: true })
                        : q;
                    return typeof (ordered as { range?: unknown }).range === 'function'
                        ? ordered.range(from, to)
                        : ordered;
                }),
                fetchAllPages<any>((from, to) => {
                    let q = supabase
                        .from('extracurricular_grades')
                        .select('id, user_id, student_id, extracurricular_student_id, extracurricular_id, semester_id, grade, score, description, notes, created_at, updated_at, deleted_at')
                        .eq('student_id', studentId!)
                        .is('deleted_at', null);
                    if (normalizedSemesterId && typeof (q as { eq?: unknown }).eq === 'function') {
                        q = q.eq('semester_id', normalizedSemesterId);
                    }
                    const ordered = typeof (q as { order?: unknown }).order === 'function'
                        ? q.order('id', { ascending: true })
                        : q;
                    return typeof (ordered as { range?: unknown }).range === 'function'
                        ? ordered.range(from, to)
                        : ordered;
                }),
            ]);
            const studentExtracurriculars = rawStudentExtracurriculars.filter(
                (row) => row.extracurriculars && row.extracurriculars.deleted_at == null
            );
            return {
                studentExtracurriculars,
                extracurricularAttendance,
                extracurricularGrades,
            };
        },
        enabled: !!studentId && !!user && shouldLoadExtracurricular
    });

    const { data: unreadMessagesCount = 0 } = useQuery({
        queryKey: ['studentCommsUnreadCount', studentId],
        queryFn: async () => {
            const { count, error } = await supabase
                .from('communications')
                .select('id', { count: 'exact', head: true })
                .eq('student_id', studentId!)
                .eq('sender', 'parent')
                .eq('is_read', false);
            if (error) throw error;
            return count || 0;
        },
        enabled: !!studentId && !!user,
        staleTime: 30 * 1000
    });

    const { data: communications = [] } = useQuery({
        queryKey: ['studentComms', studentId],
        queryFn: async () => {
            const records = await fetchAllPages<CommunicationRow>((from, to) => {
                const q = supabase
                    .from('communications')
                    .select('id, user_id, teacher_id, student_id, sender, message, is_read, parent_id, attachment_url, attachment_type, attachment_name, created_at')
                    .eq('student_id', studentId!);
                const ordered = typeof (q as { order?: unknown }).order === 'function'
                    ? q.order('created_at', { ascending: true }).order('id', { ascending: true })
                    : q;
                return typeof (ordered as { range?: unknown }).range === 'function'
                    ? ordered.range(from, to)
                    : ordered;
            });
            const teacherIds = [...new Set(records
                .filter((record) => record.sender === 'teacher' && record.teacher_id)
                .map((record) => record.teacher_id as string))];

            if (teacherIds.length === 0) {
                return records;
            }

            const teacherNames = await fetchRecorderNames(teacherIds, 'communications');

            return records.map((record) => ({
                ...record,
                teacher_name: record.sender === 'teacher'
                    ? teacherNames[record.teacher_id ?? ''] || null
                    : null,
            }));
        },
        enabled: !!studentId && !!user && activeTab === 'communication'
    });

    return {
        academicRecords,
        quizPoints,
        reports,
        extracurricularData,
        unreadMessagesCount,
        communications,
    };
}
