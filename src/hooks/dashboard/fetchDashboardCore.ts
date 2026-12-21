/**
 * @fileoverview Core data fetching for Dashboard (Classes & Students)
 * 
 * @module hooks/dashboard/fetchDashboardCore
 */

import { supabase } from '../../services/supabase';
import type { StudentListItem, ClassListItem } from '../../types';

export const DASHBOARD_PAGE_SIZE = 1000;
export const DASHBOARD_IN_CHUNK_SIZE = 200;

/**
 * Splits an array into chunks of at most `size` items for safe PostgREST `.in()` filters.
 */
export function chunkArray<T>(items: T[], size: number = DASHBOARD_IN_CHUNK_SIZE): T[][] {
    if (items.length === 0) return [];
    const chunks: T[][] = [];
    for (let i = 0; i < items.length; i += size) {
        chunks.push(items.slice(i, i + size));
    }
    return chunks;
}

/**
 * Fetches all pages from a PostgREST query using `.range(from, to)` until a partial page is returned.
 * Throws immediately if any page returns a Supabase error.
 */
export async function fetchAllPages<T>(
    fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
    pageSize: number = DASHBOARD_PAGE_SIZE
): Promise<T[]> {
    const results: T[] = [];
    let from = 0;

    while (true) {
        const to = from + pageSize - 1;
        const { data, error } = await fetchPage(from, to);
        if (error) {
            throw new Error(error.message || 'Gagal memuat halaman data.');
        }
        const rows = data || [];
        results.push(...rows);
        if (rows.length < pageSize) {
            break;
        }
        from += pageSize;
    }

    return results;
}

export interface DashboardCoreData {
    classes: ClassListItem[];
    students: StudentListItem[];
    activeClassIds: Set<string>;
    activeStudentIds: Set<string>;
}

export const fetchDashboardCore = async (userId: string, userRole: string): Promise<DashboardCoreData> => {
    const isGlobalRole = userRole === 'waka_kesiswaan' || userRole === 'waka_kurikulum' || userRole === 'kepala_madrasah' || userRole === 'admin';

    const classes = await fetchAllPages<ClassListItem>((from, to) => {
        const query = isGlobalRole
            ? supabase
                .from('classes')
                .select('id, name')
                .is('deleted_at', null)
                .eq('is_archived', false)
            : supabase
                .from('classes')
                .select('id, name')
                .is('deleted_at', null)
                .eq('is_archived', false)
                .or(`user_id.eq.${userId},wali_kelas_id.eq.${userId}`);
        return query.order('id').range(from, to);
    });

    const activeClassIds = new Set(classes.map(c => c.id));
    if (activeClassIds.size === 0) {
        return {
            classes: [],
            students: [],
            activeClassIds,
            activeStudentIds: new Set<string>(),
        };
    }

    const classIdChunks = chunkArray(Array.from(activeClassIds));
    const studentPages = await Promise.all(
        classIdChunks.map(chunk =>
            fetchAllPages<StudentListItem>((from, to) =>
                supabase
                    .from('students')
                    .select('id, name, class_id, avatar_url')
                    .in('class_id', chunk)
                    .is('deleted_at', null)
                    .eq('status', 'active')
                    .order('id')
                    .range(from, to)
            )
        )
    );

    const activeStudents = studentPages.flat().filter((s): s is StudentListItem => !!s.class_id && activeClassIds.has(s.class_id));
    const activeStudentIds = new Set(activeStudents.map(s => s.id));

    return {
        classes,
        students: activeStudents,
        activeClassIds,
        activeStudentIds,
    };
};
