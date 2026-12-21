/**
 * @fileoverview Academic and behavior data fetching for Dashboard
 * 
 * @module hooks/dashboard/fetchDashboardAcademic
 */

import { supabase } from '../../services/supabase';
import type { Database } from '../../services/database.types';
import type { DashboardQueryData, StudentAchievement } from '../../types';
import { chunkArray, fetchAllPages } from './fetchDashboardCore';

export interface DashboardAcademicData {
    academicRecords: DashboardQueryData['academicRecords'];
    violations: DashboardQueryData['violations'];
    achievements: DashboardQueryData['achievements'];
}

export const fetchDashboardAcademic = async (
    activeStudentIds: Set<string>,
    semesterId?: string | null
): Promise<DashboardAcademicData> => {
    if (activeStudentIds.size === 0) {
        return {
            academicRecords: [],
            violations: [],
            achievements: [],
        };
    }

    const studentIdChunks = chunkArray(Array.from(activeStudentIds));

    const [academicPages, violationPages, achievementPages] = await Promise.all([
        Promise.all(
            studentIdChunks.map(chunk =>
                fetchAllPages<DashboardQueryData['academicRecords'][number]>((from, to) => {
                    let query = supabase
                        .from('academic_records')
                        .select('student_id, subject, score, assessment_name, created_at')
                        .is('deleted_at', null)
                        .in('student_id', chunk);
                    if (semesterId) {
                        query = query.eq('semester_id', semesterId);
                    }
                    return query
                        .order('created_at', { ascending: false })
                        .order('id')
                        .range(from, to);
                })
            )
        ),
        Promise.all(
            studentIdChunks.map(chunk =>
                fetchAllPages<DashboardQueryData['violations'][number] & { date?: string; created_at?: string | null }>((from, to) => {
                    let query = supabase
                        .from('violations')
                        .select('student_id, points, date, created_at')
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
                fetchAllPages<Database['public']['Tables']['student_achievements']['Row']>((from, to) => {
                    let query = supabase
                        .from('student_achievements')
                        .select('*')
                        .is('deleted_at', null)
                        .in('student_id', chunk);
                    if (semesterId) {
                        query = query.eq('semester_id', semesterId);
                    }
                    return query.order('id').range(from, to);
                })
            )
        ),
    ]);

    const academicRecords = academicPages
        .flat()
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

    return {
        academicRecords,
        violations: violationPages.flat(),
        achievements: achievementPages.flat() as StudentAchievement[],
    };
};
