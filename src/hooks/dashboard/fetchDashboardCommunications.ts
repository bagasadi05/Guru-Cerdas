/**
 * @fileoverview Communications data fetching for Dashboard (Unread parent messages)
 * 
 * @module hooks/dashboard/fetchDashboardCommunications
 */

import { supabase } from '../../services/supabase';
import type { DashboardQueryData } from '../../types';
import { chunkArray } from './fetchDashboardCore';

export interface DashboardCommunicationsData {
    unreadParentMessages: DashboardQueryData['unreadParentMessages'];
}

export const fetchDashboardCommunications = async (
    activeStudentIds: Set<string>
): Promise<DashboardCommunicationsData> => {
    if (activeStudentIds.size === 0) {
        return { unreadParentMessages: [] };
    }

    const studentIdChunks = chunkArray(Array.from(activeStudentIds));
    const chunkResults = await Promise.all(
        studentIdChunks.map(async chunk => {
            const { data, error } = await supabase
                .from('communications')
                .select('id, student_id, message, created_at, sender, is_read')
                .is('deleted_at', null)
                .in('student_id', chunk)
                .eq('sender', 'parent')
                .eq('is_read', false)
                .order('created_at', { ascending: false })
                .limit(10);

            if (error) {
                throw new Error(error.message || 'Gagal memuat pesan orang tua.');
            }
            return data || [];
        })
    );

    const unreadParentMessages = chunkResults
        .flat()
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
        .slice(0, 10);

    return {
        unreadParentMessages,
    };
};
