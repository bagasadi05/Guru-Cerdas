import { supabase } from '../supabase';
import { fetchAllPages } from '../../utils/fetchAllPages';
import { dedupeAcademicRecords, dedupeQuizPoints, dedupeViolations } from '../../utils/academicRecordUtils';
import { normalizeAcademicRecords } from '../academicAnalyticsService';
// Pointer import: baris tipe analitik masih tinggal di folder komponen —
// pemindahan penuh tipe ini menyusul (F3.1 lanjutan).
import type {
    AnalyticsClass, Student, AnalyticsAttendance, AnalyticsTask,
    AnalyticsAcademicRecord, AnalyticsViolation, AnalyticsQuizPoint, AnalyticsPhSchedule, AnalyticsDataPayload,
} from '../../components/pages/analytics/types';

export interface AnalyticsQueryParams {
    userId: string;
    /** Classes already checked against what the user may see. */
    classIds: string[];
    /** 'all' or a 'YYYY-MM' month. */
    dateRange: string;
    semesterId: string | null;
}

/** Long `in (...)` lists make the request URL too long, so student ids go in batches. */
const STUDENT_ID_BATCH = 100;

export type AnalyticsRecords = Omit<AnalyticsDataPayload, 'classes'>;

export const EMPTY_ANALYTICS_DATA: AnalyticsRecords = {
    students: [], attendance: [], tasks: [],
    academicRecords: [], violations: [], quizPoints: [], phSchedules: [],
};

export function getMonthBounds(dateRange: string): { start: string; end: string } | null {
    const match = /^(\d{4})-(\d{2})$/.exec(dateRange);
    if (!match) return null;
    const lastDay = new Date(Number(match[1]), Number(match[2]), 0).getDate();
    return { start: `${dateRange}-01`, end: `${dateRange}-${String(lastDay).padStart(2, '0')}` };
}

const batches = (ids: string[]) =>
    Array.from({ length: Math.ceil(ids.length / STUDENT_ID_BATCH) }, (_, i) =>
        ids.slice(i * STUDENT_ID_BATCH, (i + 1) * STUDENT_ID_BATCH));

export async function fetchAllowedClasses(userId: string, isLeadership: boolean): Promise<AnalyticsClass[]> {
    let rawClasses: AnalyticsClass[];
    if (isLeadership) {
        rawClasses = await fetchAllPages<AnalyticsClass>((from, to) => supabase
            .from('classes')
            .select('id, name')
            .is('deleted_at', null)
            .eq('is_archived', false)
            .order('name')
            .order('id')
            .range(from, to));
    } else {
        const assignments = await fetchAllPages<{ class_id: string | null }>((from, to) => supabase
            .from('teacher_class_assignments')
            .select('class_id')
            .eq('teacher_user_id', userId)
            .is('deleted_at', null)
            .order('class_id')
            .range(from, to));

        const assignedClassIds = Array.from(new Set(assignments.map((a) => a.class_id).filter(Boolean))) as string[];

        const ownClasses = await fetchAllPages<AnalyticsClass>((from, to) => supabase
            .from('classes')
            .select('id, name')
            .eq('user_id', userId)
            .is('deleted_at', null)
            .eq('is_archived', false)
            .order('name')
            .order('id')
            .range(from, to));

        const classMap = new Map<string, AnalyticsClass>();
        for (const cls of ownClasses) {
            classMap.set(cls.id, cls);
        }

        if (assignedClassIds.length > 0) {
            for (const ids of batches(assignedClassIds)) {
                const assignedClasses = await fetchAllPages<AnalyticsClass>((from, to) => supabase
                    .from('classes')
                    .select('id, name')
                    .in('id', ids)
                    .is('deleted_at', null)
                    .eq('is_archived', false)
                    .order('name')
                    .order('id')
                    .range(from, to));
                for (const cls of assignedClasses) {
                    classMap.set(cls.id, cls);
                }
            }
        }

        rawClasses = Array.from(classMap.values());
    }

    return [...rawClasses].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}

type AttendanceWithId = AnalyticsAttendance & { id?: string | null };

const dedupeAttendanceRows = (rows: AttendanceWithId[]): AnalyticsAttendance[] => {
    const seen = new Set<string>();
    const result: AnalyticsAttendance[] = [];
    for (const row of rows) {
        const key = row.id ? String(row.id) : `${row.student_id}::${row.date}::${row.status}::${row.notes ?? ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(row);
    }
    return result;
};

/**
 * Grades always cover the whole active semester: the month filter only narrows
 * attendance, violations and activity points.
 */
export async function fetchAnalyticsData({ userId, classIds, dateRange, semesterId }: AnalyticsQueryParams): Promise<AnalyticsRecords> {
    if (classIds.length === 0) return EMPTY_ANALYTICS_DATA;

    const bounds = getMonthBounds(dateRange);

    const students = await fetchAllPages<Student>((from, to) => supabase
        .from('students')
        .select('id, name, class_id, gender, parent_phone')
        .in('class_id', classIds)
        .is('deleted_at', null)
        .order('id')
        .range(from, to));

    if (students.length === 0) return EMPTY_ANALYTICS_DATA;

    const attendanceRaw: AttendanceWithId[] = [];
    const academicRecords: AnalyticsAcademicRecord[] = [];
    const violations: AnalyticsViolation[] = [];
    const quizPoints: AnalyticsQuizPoint[] = [];

    for (const ids of batches(students.map((s) => s.id))) {
        const [att, attArchive, aca, vio, qpz] = await Promise.all([
            fetchAllPages<AttendanceWithId>((from, to) => {
                let q = supabase.from('attendance').select('id, student_id, date, status, notes').in('student_id', ids).is('deleted_at', null);
                if (bounds) q = q.gte('date', bounds.start).lte('date', bounds.end);
                if (semesterId) q = q.eq('semester_id', semesterId);
                return q.order('id').range(from, to);
            }),
            fetchAllPages<AttendanceWithId>((from, to) => {
                let q = supabase.from('attendance_archive').select('id, student_id, date, status, notes').in('student_id', ids).is('deleted_at', null);
                if (bounds) q = q.gte('date', bounds.start).lte('date', bounds.end);
                if (semesterId) q = q.eq('semester_id', semesterId);
                return q.order('id').range(from, to);
            }),
            fetchAllPages<AnalyticsAcademicRecord>((from, to) => {
                let q = supabase.from('academic_records')
                    .select('student_id, score, subject, assessment_name, created_at, semester_id, version')
                    .in('student_id', ids).is('deleted_at', null);
                if (semesterId) q = q.eq('semester_id', semesterId);
                return q.order('id').range(from, to);
            }),
            fetchAllPages<AnalyticsViolation>((from, to) => {
                let q = supabase.from('violations').select('id, student_id, type, description, points, date, created_at').in('student_id', ids).is('deleted_at', null);
                if (bounds) q = q.gte('date', bounds.start).lte('date', bounds.end);
                if (semesterId) q = q.eq('semester_id', semesterId);
                return q.order('id').range(from, to);
            }),
            fetchAllPages<AnalyticsQuizPoint>((from, to) => {
                let q = supabase.from('quiz_points').select('id, student_id, points, category, created_at').in('student_id', ids).is('deleted_at', null);
                if (bounds) q = q.gte('created_at', `${bounds.start}T00:00:00+07:00`).lte('created_at', `${bounds.end}T23:59:59.999+07:00`);
                if (semesterId) q = q.eq('semester_id', semesterId);
                return q.order('id').range(from, to);
            }),
        ]);
        attendanceRaw.push(...att, ...attArchive);
        academicRecords.push(...aca);
        violations.push(...vio);
        quizPoints.push(...qpz);
    }

    const attendance = dedupeAttendanceRows(attendanceRaw);

    const [tasks, phSchedules] = await Promise.all([
        fetchAllPages<AnalyticsTask>((from, to) => supabase
            .from('tasks')
            .select('id, status, due_date')
            .eq('user_id', userId)
            .is('deleted_at', null)
            .order('id')
            .range(from, to)),
        fetchAllPages<AnalyticsPhSchedule>((from, to) => {
            let q = supabase
                .from('ph_schedules')
                .select('id, class_id, subject, date, period_label, semester_id')
                .in('class_id', classIds)
                .is('deleted_at', null);
            if (semesterId) q = q.eq('semester_id', semesterId);
            return q.order('date').order('id').range(from, to);
        }),
    ]);

    return {
        students,
        attendance,
        tasks,
        academicRecords: normalizeAcademicRecords(dedupeAcademicRecords(academicRecords)),
        violations: dedupeViolations(violations),
        quizPoints: dedupeQuizPoints(quizPoints),
        phSchedules,
    };
}
