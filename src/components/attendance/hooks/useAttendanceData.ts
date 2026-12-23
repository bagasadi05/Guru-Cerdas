import { useMemo, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { User } from '@supabase/supabase-js';
import type { AppUser } from '../../../hooks/useAuth';
import { supabase } from '../../../services/supabase';
import { type TeacherClassAssignmentRow } from '../../../services/teacherAssignments';
import { fetchAllPages } from '../../../utils/fetchAllPages';
import { AttendanceRecord, AttendanceStatus, StudentRow, ClassRow, AttendanceRow, SemesterRow } from '../../../types';

const STUDENT_ID_CHUNK_SIZE = 150;

interface ChunkedQueryResult<T> {
    data: T[] | null;
    error: unknown;
}

interface ChunkedAttendanceQuery<T> extends PromiseLike<ChunkedQueryResult<T>> {
    order?: (column: string, options?: { ascending?: boolean }) => ChunkedAttendanceQuery<T>;
    range?: (from: number, to: number) => PromiseLike<ChunkedQueryResult<T>>;
    eq?: (column: string, value: string) => ChunkedAttendanceQuery<T>;
}

interface ExistingAttendanceQueryRow {
    id: string;
    student_id: string;
    status: string;
    notes: string | null;
    official_status: AttendanceStatus | null;
    teacher_id: string | null;
}

/** Runs a chunked .in('student_id', ...) query with mock-safe order tie-breaker and pagination. */
async function runChunkedAttendanceQuery<T>(
    studentIds: string[],
    buildQuery: (chunk: string[]) => ChunkedAttendanceQuery<T>,
): Promise<T[]> {
    const results: T[] = [];
    for (let i = 0; i < studentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
        const chunk = studentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
        const probe = buildQuery(chunk);
        const ordered = typeof probe?.order === 'function'
            ? probe.order('id', { ascending: true })
            : probe;
        if (typeof ordered?.range === 'function') {
            const paged = await fetchAllPages<T>((from, to) => {
                const q = buildQuery(chunk);
                const o = typeof q?.order === 'function'
                    ? q.order('id', { ascending: true })
                    : q;
                return o.range!(from, to);
            });
            results.push(...paged);
        } else {
            const { data, error } = await ordered;
            if (error) throw error;
            results.push(...((data || []) as T[]));
        }
    }
    return results;
}

interface UseAttendanceDataProps {
    user: AppUser | User | null;
    isAdmin: boolean;
    selectedSemesterId: string | null;
    selectedSemester: SemesterRow | null | undefined;
    selectedClass: string;
    setSelectedClass: (id: string) => void;
    selectedDate: string;
    calendarMonth: string;
    setAttendanceRecords: (records: Record<string, AttendanceRecord>) => void;
    setSelectedStudents: (students: Set<string>) => void;
    setIsDirty?: (dirty: boolean) => void;
    isDirty?: boolean;
}

export const useAttendanceData = ({
    user,
    isAdmin,
    selectedSemesterId,
    selectedSemester,
    selectedClass,
    setSelectedClass,
    selectedDate,
    calendarMonth,
    setAttendanceRecords,
    setSelectedStudents,
    setIsDirty,
    isDirty = false,
}: UseAttendanceDataProps) => {
    const initialSyncRef = useRef(false);
    const localDirtyRef = useRef(false);
    const attendanceContextRef = useRef<string>('');

    const { data: classes = [], isLoading: isLoadingClasses, error: classesError, refetch: refetchClasses } = useQuery({
        queryKey: ['classes', 'attendance', user?.id],
        queryFn: async () => {
            const { data, error } = await supabase.from('classes').select('id, name, user_id').is('deleted_at', null).eq('is_archived', false);
            if (error) throw error;
            return (data || []) as unknown as ClassRow[];
        },
        enabled: !!user,
    });

    const { data: teacherAssignments = [] } = useQuery({
        queryKey: ['attendanceAssignments', user?.id],
        queryFn: async () => {
            if (!user) return [];
            const { data, error } = await supabase.from('teacher_class_assignments').select('id, teacher_user_id, class_id, semester_id, assignment_role, subject_name, notes, created_by, created_at, updated_at, deleted_at').eq('teacher_user_id', user.id).is('deleted_at', null);
            if (error) throw error;
            return (data || []) as TeacherClassAssignmentRow[];
        },
        enabled: !!user,
    });

    const attendanceClasses = useMemo(() => {
        if (!classes || !user) return [];
        if (isAdmin) return classes;
        return classes.filter(c => c.user_id === user.id || teacherAssignments.some(a => a.class_id === c.id && (!selectedSemesterId || a.semester_id === selectedSemesterId)));
    }, [classes, teacherAssignments, user, isAdmin, selectedSemesterId]);

    useEffect(() => {
        if (isDirty || localDirtyRef.current) return;
        if (attendanceClasses.length === 0) { if (selectedClass) setSelectedClass(''); return; }
        if (!attendanceClasses.some(c => c.id === selectedClass)) setSelectedClass(attendanceClasses[0].id);
    }, [attendanceClasses, selectedClass, setSelectedClass, isDirty]);

    const { data: students = [], isLoading: isLoadingStudents, error: studentsError, refetch: refetchStudents } = useQuery({
        queryKey: ['studentsForAttendance', user?.id, selectedClass],
        queryFn: async () => {
            if (!selectedClass || !user) return [];
            const { data, error } = await supabase.from('students').select('id, name, class_id, user_id, gender, avatar_url').eq('class_id', selectedClass).is('deleted_at', null).order('name');
            if (error) throw error;
            return (data || []) as unknown as StudentRow[];
        },
        enabled: !!selectedClass && !!user,
        staleTime: 60 * 1000,
    });

    const { data: existingAttendance, isSuccess: hasLoadedAttendance, error: attendanceError } = useQuery({
        queryKey: ['attendanceData', user?.id, selectedClass, selectedDate],
        queryFn: async () => {
            if (!user || !students || students.length === 0) return {};
            const studentIds = students.map(s => s.id);
            const rows = await runChunkedAttendanceQuery<ExistingAttendanceQueryRow>(studentIds, (chunk) => {
                let query = supabase
                    .from('attendance')
                    .select('id, student_id, status, notes, official_status, teacher_id')
                    .eq('date', selectedDate)
                    .in('student_id', chunk)
                    .is('deleted_at', null) as unknown as ChunkedAttendanceQuery<ExistingAttendanceQueryRow>;
                if (selectedSemesterId && typeof query?.eq === 'function') {
                    query = query.eq('semester_id', selectedSemesterId);
                }
                return query;
            });
            return rows.reduce<Record<string, AttendanceRecord>>((acc, r) => {
                acc[r.student_id] = {
                    id: r.id,
                    status: r.status as AttendanceStatus,
                    note: r.notes || '',
                    official_status: r.official_status ?? undefined,
                };
                return acc;
            }, {});
        },
        enabled: !!user && !!selectedClass && !!selectedDate && students.length > 0,
    });

    useEffect(() => {
        const nextContext = `${user?.id || ''}:${selectedClass}:${selectedDate}`;
        if (attendanceContextRef.current === nextContext) return;
        attendanceContextRef.current = nextContext;
        initialSyncRef.current = false; localDirtyRef.current = false;
        setIsDirty?.(false);
        setAttendanceRecords({}); setSelectedStudents(new Set());
    }, [user?.id, selectedClass, selectedDate, setAttendanceRecords, setSelectedStudents, setIsDirty]);

    useEffect(() => {
        if (initialSyncRef.current || !hasLoadedAttendance) return;
        initialSyncRef.current = true;
        if (!localDirtyRef.current) setAttendanceRecords(existingAttendance || {});
    }, [existingAttendance, hasLoadedAttendance, students, setAttendanceRecords]);

    const calendarRange = useMemo(() => {
        const [y, m] = calendarMonth.split('-').map(Number);
        if (!y || !m) return null;
        const ms = `${y}-${String(m).padStart(2, '0')}-01`;
        const me = `${y}-${String(m).padStart(2, '0')}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
        if (!selectedSemester) return { start: ms, end: me };
        const s = ms < selectedSemester.start_date ? selectedSemester.start_date : ms;
        const e = me > selectedSemester.end_date ? selectedSemester.end_date : me;
        return s > e ? null : { start: s, end: e };
    }, [calendarMonth, selectedSemester]);

    const { data: calendarAttendance = [], error: calendarAttendanceError } = useQuery({
        queryKey: ['attendanceCalendar', user?.id, selectedClass, calendarRange?.start, calendarRange?.end, selectedSemesterId],
        queryFn: async () => {
            if (!user || !calendarRange || !students.length) return [];
            const studentIds = students.map(s => s.id);
            const rows = await runChunkedAttendanceQuery<AttendanceRow>(studentIds, (chunk) => {
                let query = supabase
                    .from('attendance')
                    .select('id, student_id, date, status')
                    .in('student_id', chunk)
                    .gte('date', calendarRange.start)
                    .lte('date', calendarRange.end)
                    .is('deleted_at', null) as unknown as ChunkedAttendanceQuery<AttendanceRow>;
                if (selectedSemesterId && typeof query?.eq === 'function') {
                    query = query.eq('semester_id', selectedSemesterId);
                }
                return query;
            });
            return rows;
        },
        enabled: !!user && !!selectedClass && !!calendarRange && students.length > 0,
    });

    return {
        classes, isLoadingClasses, classesError, refetchClasses,
        teacherAssignments,
        attendanceClasses,
        students, isLoadingStudents, studentsError, refetchStudents,
        attendanceError,
        calendarAttendanceError,
        calendarRange,
        calendarAttendance,
        initialSyncRef,
        localDirtyRef,
        hasLoadedAttendance,
    };
};
