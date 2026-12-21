import { supabase, wasLastResponseQueued } from './supabase';
import { r2StorageService } from './r2StorageService';
import { resolveStorageFileUrl } from '../utils/storageSignedUrl';
import { fetchAllPages } from '../utils/fetchAllPages';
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

const ID_CHUNK_SIZE = 100;

const escapeIlikePattern = (input: string): string =>
    input.replace(/[%_\\]/g, '\\$&');

/**
 * Guard mutations when the semester covering `date` is locked.
 * Mock-safe when the `semesters` table mock is absent or simplified in unit tests.
 */
const assertSemesterUnlockedForDate = async (date?: string | null): Promise<void> => {
    if (!date) return;
    const table = supabase.from('semesters') as unknown as Record<string, unknown>;
    if (!table || typeof table.select !== 'function') return;

    let query = (table.select as (cols: string) => Record<string, unknown>)('id, is_locked');
    if (!query || typeof query.lte !== 'function' || typeof query.gte !== 'function') return;

    query = (query.lte as (col: string, val: string) => Record<string, unknown>)('start_date', date);
    query = (query.gte as (col: string, val: string) => Record<string, unknown>)('end_date', date);
    if (typeof query.is === 'function') {
        query = (query.is as (col: string, val: null) => Record<string, unknown>)('deleted_at', null);
    }
    if (typeof query.limit === 'function') {
        query = (query.limit as (n: number) => Record<string, unknown>)(1);
    }

    const result = (typeof query.maybeSingle === 'function'
        ? await (query.maybeSingle as () => Promise<{ data: { is_locked?: boolean } | null; error: unknown }>)()
        : await (query as unknown as Promise<{ data: { is_locked?: boolean } | { is_locked?: boolean }[] | null; error: unknown }>));

    if (result?.error) {
        const errCode = (result.error as { code?: string })?.code;
        if (errCode === '42P01' || errCode === 'PGRST205') return;
        throw result.error;
    }

    const row = Array.isArray(result?.data) ? result.data[0] : result?.data;
    if (row?.is_locked === true) {
        throw new Error('Semester sedang terkunci dan Jurnal Mengajar tidak dapat diubah.');
    }
};

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/**
 * Fetch journals for the authenticated user filtered by optional params.
 * Results are ordered by date descending and paginated with fetchAllPages.
 */
const getByPeriod = async (filters: TeachingJournalFilters = {}): Promise<TeachingJournal[]> => {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
        throw new Error('User session not found.');
    }

    const buildQuery = () => {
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
            const trimmed = filters.subject.trim();
            if (trimmed) {
                const q = query as unknown as { ilike?: (col: string, pattern: string) => typeof query };
                query = typeof q.ilike === 'function'
                    ? q.ilike('subject', `%${escapeIlikePattern(trimmed)}%`)
                    : query.eq('subject', trimmed);
            }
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

        return query
            .order('date', { ascending: false })
            .order('id', { ascending: false });
    };

    const probe = buildQuery() as unknown as { range?: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }> };
    let rows: TeachingJournal[];

    if (typeof probe.range === 'function') {
        rows = await fetchAllPages<TeachingJournal>((from, to) =>
            (buildQuery() as unknown as { range: (f: number, t: number) => PromiseLike<{ data: unknown[] | null; error: unknown }> }).range(from, to)
        );
    } else {
        const { data, error } = await buildQuery();
        if (error) throw error;
        rows = (data || []) as TeachingJournal[];
    }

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

    await assertSemesterUnlockedForDate(payload.date);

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

    // Check existing journal date (in case moving out of a locked semester)
    const { data: existing, error: existingErr } = await supabase
        .from('teaching_journals')
        .select('date')
        .eq('id', id)
        .eq('user_id', userData.user.id)
        .single();

    if (existingErr) throw existingErr;
    await assertSemesterUnlockedForDate(existing?.date);
    if (payload.date && payload.date !== existing?.date) {
        await assertSemesterUnlockedForDate(payload.date);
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

    // 1. Fetch attachment URL and date before deletion
    const { data: journal, error: fetchError } = await supabase
        .from('teaching_journals')
        .select('attachment_url, date')
        .eq('id', id)
        .eq('user_id', userData.user.id)
        .single();

    if (fetchError) throw fetchError;

    // 2. Guard against deleting from a locked semester before touching storage
    await assertSemesterUnlockedForDate(journal?.date);

    // 3. Remove attachment file from storage if it exists
    if (journal?.attachment_url) {
        try {
            await removeAttachment(journal.attachment_url);
        } catch {
            // Storage cleanup failed but the DB record will still be deleted
        }
    }

    // 4. Delete the database record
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

    // Fetch class names for all referenced class_ids (chunked to <= 100)
    const classIds = [...new Set(journals.map((j) => j.class_id).filter(Boolean))] as string[];
    const classMap: Record<string, string> = {};

    for (let i = 0; i < classIds.length; i += ID_CHUNK_SIZE) {
        const chunk = classIds.slice(i, i + ID_CHUNK_SIZE);
        const { data: classes, error: classesError } = await supabase
            .from('classes')
            .select('id, name')
            .in('id', chunk);

        if (classesError) {
            console.error('Failed to fetch class names in journalService.getRekap:', classesError);
            throw classesError;
        }

        if (classes) {
            for (const c of classes as { id: string; name: string }[]) {
                classMap[c.id] = c.name;
            }
        }
    }

    // Fetch teacher names (chunked to <= 100)
    const userIds = [...new Set(journals.map((j) => j.user_id).filter(Boolean))] as string[];
    const userMap: Record<string, string> = {};

    for (let i = 0; i < userIds.length; i += ID_CHUNK_SIZE) {
        const chunk = userIds.slice(i, i + ID_CHUNK_SIZE);
        // `users` table exists in the public schema but may not be in generated types
        const { data: users, error: usersError } = await (supabase as any)
            .from('users')
            .select('id, name')
            .in('id', chunk);

        if (usersError) {
            console.error('Failed to fetch teacher names in journalService.getRekap:', usersError);
            throw usersError;
        }

        if (users) {
            for (const u of users as { id: string; name: string }[]) {
                userMap[u.id] = u.name;
            }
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
