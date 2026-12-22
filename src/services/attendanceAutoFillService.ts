/**
 * Attendance Auto-Fill Service
 * Handles exception-based attendance automation (auto-filling missing weekdays as 'Hadir')
 * and smart assistant detection for unrecorded weekdays.
 */

import { supabase } from './supabase';
import { fetchAllPages } from '../utils/fetchAllPages';

const STUDENT_ID_CHUNK_SIZE = 150;
const LOCKED_SEMESTER_MESSAGE = 'Semester ini sedang terkunci dan tidak dapat diubah.';

export interface MissingWeekday {
    date: string;
    dayName: string;
    formattedDate: string;
}

export interface AutoFillResult {
    success: boolean;
    week_start: string;
    week_end: string;
    target_date: string;
    total_inserted: number;
    affected_classes: number;
}

const INDONESIAN_DAY_NAMES: Record<number, string> = {
    1: 'Senin',
    2: 'Selasa',
    3: 'Rabu',
    4: 'Kamis',
    5: 'Jumat',
    6: 'Sabtu',
    0: 'Minggu',
};

const INDONESIAN_MONTH_SHORT: Record<number, string> = {
    0: 'Jan',
    1: 'Feb',
    2: 'Mar',
    3: 'Apr',
    4: 'Mei',
    5: 'Jun',
    6: 'Jul',
    7: 'Agu',
    8: 'Sep',
    9: 'Okt',
    10: 'Nov',
    11: 'Des',
};

/**
 * Get current date string (YYYY-MM-DD) in Asia/Jakarta timezone.
 */
export function getJakartaDateString(d: Date = new Date()): string {
    const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
    return `${wib.getUTCFullYear()}-${String(wib.getUTCMonth() + 1).padStart(2, '0')}-${String(wib.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Returns the Monday (YYYY-MM-DD) of the week containing the given date.
 */
export function getMondayOfWeek(dateStr: string): string {
    const [year, month, day] = dateStr.split('-').map(Number);
    const d = new Date(year, month - 1, day);
    const dayOfWeek = d.getDay(); // 0 is Sunday, 1 is Monday...
    const diff = d.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
    const monday = new Date(d.setDate(diff));
    return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
}

/**
 * Formats a date (YYYY-MM-DD) to Indonesian short format, e.g. "Selasa, 8 Sep".
 */
export function formatIndonesianWeekdayDate(dateStr: string): { dayName: string; formattedDate: string } {
    const [year, month, day] = dateStr.split('-').map(Number);
    const d = new Date(year, month - 1, day);
    const dayName = INDONESIAN_DAY_NAMES[d.getDay()] || '';
    const monthName = INDONESIAN_MONTH_SHORT[d.getMonth()] || '';
    return {
        dayName,
        formattedDate: `${dayName}, ${day} ${monthName}`,
    };
}

interface QueryResult<T> {
    data: T[] | null;
    error: Error | null;
}

interface ChainableSemesterQuery {
    select?: (columns: string) => ChainableSemesterQuery;
    lte?: (col: string, val: string) => ChainableSemesterQuery;
    gte?: (col: string, val: string) => ChainableSemesterQuery;
    is?: (col: string, val: null) => ChainableSemesterQuery;
    limit?: (count: number) => PromiseLike<QueryResult<{ id: string; is_locked?: boolean | null }>>;
    then?: PromiseLike<QueryResult<{ id: string; is_locked?: boolean | null }>>['then'];
}

interface ChainableAttendanceQuery extends PromiseLike<QueryResult<{ date: string }>> {
    order?: (col: string, opts: { ascending: boolean }) => ChainableAttendanceQuery;
    range?: (from: number, to: number) => PromiseLike<QueryResult<{ date: string }>>;
}

async function isSemesterLockedForDate(dateStr: string): Promise<boolean> {
    if (typeof supabase?.from !== 'function') return false;
    const table = supabase.from('semesters') as unknown as ChainableSemesterQuery;
    if (typeof table?.select !== 'function') return false;
    const q1 = table.select('id, is_locked');
    if (typeof q1?.lte !== 'function') return false;
    const q2 = q1.lte('start_date', dateStr);
    if (typeof q2?.gte !== 'function') return false;
    const q3 = q2.gte('end_date', dateStr);
    if (typeof q3?.is !== 'function') return false;
    const q4 = q3.is('deleted_at', null);
    const finalQuery = typeof q4?.limit === 'function' ? q4.limit(1) : (q4 as unknown as PromiseLike<QueryResult<{ id: string; is_locked?: boolean | null }>>);
    const { data, error } = await finalQuery;
    if (error) {
        throw error;
    }
    return Boolean(Array.isArray(data) && data.length > 0 && data[0]?.is_locked === true);
}

export const attendanceAutoFillService = {
    /**
     * Calls database RPC to auto-fill missing attendance records for a class or all classes.
     */
    async autoFillWeeklyAttendance(params?: {
        classId?: string;
        targetDate?: string;
        notes?: string;
    }): Promise<AutoFillResult> {
        const targetDate = params?.targetDate || getJakartaDateString();
        if (await isSemesterLockedForDate(targetDate)) {
            throw new Error(LOCKED_SEMESTER_MESSAGE);
        }

        const { data, error } = await supabase.rpc('auto_fill_weekly_missing_attendance', {
            p_class_id: params?.classId || undefined,
            p_target_date: params?.targetDate || undefined,
            p_notes: params?.notes || '[Auto-fill Sistem: Hadir]',
        });

        if (error) {
            console.error('attendanceAutoFillService.autoFillWeeklyAttendance error:', error);
            throw error;
        }

        return data as unknown as AutoFillResult;
    },

    /**
     * Checks which weekdays (Monday to Friday, up to targetDate) have 0 attendance records for the class.
     */
    async getMissingWeekdaysForClass(
        classId: string,
        studentIds: string[],
        targetDateStr?: string
    ): Promise<MissingWeekday[]> {
        if (!classId || studentIds.length === 0) return [];

        const todayStr = targetDateStr || getJakartaDateString();
        const mondayStr = getMondayOfWeek(todayStr);

        // Generate weekdays from Monday up to today (or Friday, whichever is earlier)
        const weekdays: string[] = [];
        const [mYear, mMonth, mDay] = mondayStr.split('-').map(Number);
        const curDate = new Date(mYear, mMonth - 1, mDay);

        for (let i = 0; i < 5; i++) {
            const dateStr = `${curDate.getFullYear()}-${String(curDate.getMonth() + 1).padStart(2, '0')}-${String(curDate.getDate()).padStart(2, '0')}`;
            if (dateStr <= todayStr) {
                weekdays.push(dateStr);
            }
            curDate.setDate(curDate.getDate() + 1);
        }

        if (weekdays.length === 0) return [];

        // Query attendance records for these weekdays (chunked + mock-safe order/pagination)
        const allRows: { date: string }[] = [];
        const startDate = weekdays[0];
        const endDate = weekdays[weekdays.length - 1];

        for (let i = 0; i < studentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
            const chunk = studentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
            const buildQuery = () => supabase
                .from('attendance')
                .select('date')
                .in('student_id', chunk)
                .gte('date', startDate)
                .lte('date', endDate)
                .is('deleted_at', null) as unknown as ChainableAttendanceQuery;

            const probe = buildQuery();
            const ordered = typeof probe?.order === 'function'
                ? probe.order('id', { ascending: true })
                : probe;

            if (typeof ordered?.range === 'function') {
                const paged = await fetchAllPages<{ date: string }>((from, to) => {
                    const q = buildQuery();
                    const o = typeof q?.order === 'function'
                        ? q.order('id', { ascending: true })
                        : q;
                    return o.range!(from, to);
                });
                allRows.push(...paged);
            } else {
                const { data, error } = await ordered;
                if (error) {
                    console.error('attendanceAutoFillService.getMissingWeekdaysForClass error:', error);
                    throw error;
                }
                allRows.push(...((data || []) as { date: string }[]));
            }
        }

        const recordedDates = new Set(allRows.map(r => r.date));

        const missing: MissingWeekday[] = [];
        for (const wDate of weekdays) {
            if (!recordedDates.has(wDate)) {
                const { dayName, formattedDate } = formatIndonesianWeekdayDate(wDate);
                missing.push({
                    date: wDate,
                    dayName,
                    formattedDate,
                });
            }
        }

        return missing;
    },

    /**
     * Checks whether the attendance records for the active date were auto-filled by the system.
     */
    isDateAutoFilled(records: Record<string, { note?: string; notes?: string }>): boolean {
        const values = Object.values(records);
        if (values.length === 0) return false;
        // Check if more than half of the recorded notes contain the auto-fill tag
        let autoFilledCount = 0;
        for (const r of values) {
            const noteContent = r.note || r.notes || '';
            if (noteContent.includes('[Auto-fill')) {
                autoFilledCount++;
            }
        }
        return autoFilledCount > 0 && autoFilledCount >= Math.floor(values.length / 2);
    },
};
