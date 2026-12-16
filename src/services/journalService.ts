import { supabase, wasLastResponseQueued } from './supabase';
import { r2StorageService } from './r2StorageService';
import { resolveStorageFileUrl } from '../utils/storageSignedUrl';
import type {
    TeachingJournal,
    TeachingJournalInsert,
    TeachingJournalUpdate,
    TeachingJournalFilters,
    TeachingJournalRekap,
} from '../types/teachingJournal';

const hasOfflineQueuedMarker = (payload: unknown): boolean => {
    if (!payload || typeof payload !== 'object') return false;
    const rec = payload as Record<string, unknown>;
    return rec.offline === true && rec.queued === true;
};

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/**
 * Fetch journals for the authenticated user filtered by optional params.
 * Results are ordered by date descending.
 */
const getByPeriod = async (filters: TeachingJournalFilters = {}): Promise<TeachingJournal[]> => {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
        throw new Error('User session not found.');
    }

    let query = supabase
        .from('teaching_journals')
        .select('*');

    if (!filters.allTeachers) {
        query = query.eq('user_id', userData.user.id);
    }

    if (filters.classId) {
        query = query.eq('class_id', filters.classId);
    }
    if (filters.subject) {
        query = query.eq('subject', filters.subject);
    }
    if (filters.date) {
        query = query.eq('date', filters.date);
    }
    if (filters.startDate) {
        query = query.gte('date', filters.startDate);
    }
    if (filters.endDate) {
        query = query.lte('date', filters.endDate);
    }

    query = query.order('date', { ascending: false });

    const { data, error } = await query;
    if (error) throw error;

    const rows = (data || []) as TeachingJournal[];
    return Promise.all(
        rows.map(async (row) =>
            row.attachment_url
                ? { ...row, attachment_url: await resolveStorageFileUrl(row.attachment_url) }
                : row
        )
    );
};

/**
 * Fetch journals for a specific class (current user).
 */
const getByClass = async (classId: string): Promise<TeachingJournal[]> => {
    return getByPeriod({ classId });
};

/**
 * Fetch journals for a specific date (current user).
 */
const getByDate = async (date: string): Promise<TeachingJournal[]> => {
    return getByPeriod({ date });
};

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

/**
 * Create a new teaching journal entry. user_id is injected from the auth session.
 */
const create = async (
    payload: Omit<TeachingJournalInsert, 'user_id'>
): Promise<TeachingJournal> => {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
        throw new Error('User session not found.');
    }

    const fullPayload: TeachingJournalInsert = {
        ...payload,
        user_id: userData.user.id,
    };

    const { data, error } = await supabase
        .from('teaching_journals')
        .insert(fullPayload)
        .select('*')
        .single();

    if (error) throw error;

    if (hasOfflineQueuedMarker(data) || (!data && wasLastResponseQueued())) {
        return {
            ...fullPayload,
            id: 'offline-queued-id',
            isOfflineQueued: true
        } as unknown as TeachingJournal;
    }

    return data as TeachingJournal;
};

/**
 * Update an existing teaching journal entry.
 */
const update = async (
    id: string,
    payload: TeachingJournalUpdate
): Promise<TeachingJournal> => {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
        throw new Error('User session not found.');
    }

    const { data, error } = await supabase
        .from('teaching_journals')
        .update(payload)
        .eq('id', id)
        .eq('user_id', userData.user.id)
        .select('*')
        .single();

    if (error) throw error;

    if (hasOfflineQueuedMarker(data) || (!data && wasLastResponseQueued())) {
        return {
            ...payload,
            id,
            user_id: userData.user.id,
            isOfflineQueued: true
        } as unknown as TeachingJournal;
    }

    return data as TeachingJournal;
};

/**
 * Delete a teaching journal entry. Also removes any associated attachment from storage.
 */
const remove = async (id: string): Promise<void> => {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
        throw new Error('User session not found.');
    }

    // 1. Fetch attachment URL before deletion
    const { data: journal, error: fetchError } = await supabase
        .from('teaching_journals')
        .select('attachment_url')
        .eq('id', id)
        .eq('user_id', userData.user.id)
        .single();

    if (fetchError) throw fetchError;

    // 2. Remove attachment file from storage if it exists
    if (journal?.attachment_url) {
        try {
            await removeAttachment(journal.attachment_url);
        } catch {
            // Storage cleanup failed but the DB record will still be deleted
        }
    }

    // 3. Delete the database record
    const { error: deleteError } = await supabase
        .from('teaching_journals')
        .delete()
        .eq('id', id)
        .eq('user_id', userData.user.id);

    if (deleteError) throw deleteError;
};

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

/**
 * Upload an attachment file to the teaching_journals folder in Cloudflare R2.
 */
const uploadAttachment = async (
    _userId: string,
    file: File
): Promise<{ publicUrl: string; storagePath: string }> => {
    const result = await r2StorageService.uploadFile(file, 'teaching_journals');
    return {
        publicUrl: result.publicUrl,
        storagePath: result.key,
    };
};

/**
 * Remove an attachment file from storage by its public URL.
 */
const removeAttachment = async (url: string): Promise<void> => {
    await r2StorageService.deleteFile({ publicUrl: url });
};

// ---------------------------------------------------------------------------
// Rekap (Recap / Summary)
// ---------------------------------------------------------------------------

/**
 * Get a recap of journal entries grouped by class and subject.
 * Aggregation is done client-side for simplicity.
 */
const getRekap = async (filters: TeachingJournalFilters = {}): Promise<TeachingJournalRekap[]> => {
    const journals = await getByPeriod(filters);

    // Fetch class names for all referenced class_ids
    const classIds = [...new Set(journals.map((j) => j.class_id).filter(Boolean))] as string[];
    let classMap: Record<string, string> = {};

    if (classIds.length > 0) {
        const { data: classes } = await supabase
            .from('classes')
            .select('id, name')
            .in('id', classIds);

        if (classes) {
            classMap = classes.reduce(
                (acc: Record<string, string>, c: { id: string; name: string }) => {
                    acc[c.id] = c.name;
                    return acc;
                },
                {} as Record<string, string>
            );
        }
    }

    // Fetch teacher names
    const userIds = [...new Set(journals.map((j) => j.user_id).filter(Boolean))] as string[];
    let userMap: Record<string, string> = {};

    if (userIds.length > 0) {
        // `users` table exists in the public schema but may not be in generated types
        const { data: users } = await (supabase as any)
            .from('users')
            .select('id, name')
            .in('id', userIds);

        if (users) {
            userMap = (users as { id: string; name: string }[]).reduce(
                (acc: Record<string, string>, u: { id: string; name: string }) => {
                    acc[u.id] = u.name;
                    return acc;
                },
                {} as Record<string, string>
            );
        }
    }

    // Group by classId + subject + userId
    const grouped: Record<string, TeachingJournal[]> = {};
    for (const j of journals) {
        const key = `${j.class_id ?? 'no-class'}::${j.subject}::${j.user_id ?? 'no-user'}`;
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(j);
    }

    return Object.entries(grouped).map(([key, entries]) => {
        const [classId, subject, userId] = key.split('::');
        const dates = entries.map((e) => e.date).sort();
        return {
            classId,
            className: classMap[classId] ?? 'Unknown Class',
            subject,
            userId,
            teacherName: userMap[userId] ?? 'Guru',
            totalMeetings: entries.length,
            journalsFilled: entries.length,
            lastJournalDate: dates.length > 0 ? dates[dates.length - 1] : null,
        };
    });
};

export default {
    getByPeriod,
    getByClass,
    getByDate,
    create,
    update,
    remove,
    uploadAttachment,
    removeAttachment,
    getRekap,
};
