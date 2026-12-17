/**
 * Detect whether an error from mutation replay is non-recoverable (permanent client error).
 */
export const isPermanentMutationError = (error: unknown): boolean => {
    if (!error) return false;
    const msg = error instanceof Error ? error.message : String(error);
    const code = (typeof error === 'object' && error !== null && 'code' in error) ? String((error as { code: unknown }).code) : '';
    const status = (typeof error === 'object' && error !== null && 'status' in error) ? (error as { status: unknown }).status : undefined;

    if (status === 400 || status === 404 || status === 422) return true;
    if (msg.includes('HTTP 400') || msg.includes('HTTP 404') || msg.includes('HTTP 422')) return true;

    // Postgres permanent schema / syntax error codes:
    // 22P02: invalid text representation (e.g. invalid UUID)
    // 23502: not_null_violation
    // 23503: foreign_key_violation
    // 42P01: undefined_table
    // 42703: undefined_column
    if (['22P02', '23502', '23503', '42P01', '42703'].some(c => code === c || msg.includes(c))) return true;

    return false;
};
import { supabase } from '../supabase';
import { storageGetJSON, storageSetJSON, storageRemove } from '../../utils/storage';
import { logger } from '../logger';
import { beginSyncBypass, endSyncBypass } from '../syncBypass';
import type { Database } from '../database.types';
import type { ConflictResolution, QueuedMutation, SyncProgress } from './types';
import { detectConflict, resolveConflict } from './conflictResolver';

export type ProcessQueueResult = SyncProgress & {
    syncedTables: Set<QueuedMutation['table']>;
    firstError?: string;
};

const QUEUE_KEY = 'supabase-offline-queue';
const DB_NAME = 'PortalGuruOfflineDB';
const DB_VERSION = 1;
const STORE_NAME = 'offlineQueue';
const SYNC_LOCK_NAME = 'guru-cerdas-offline-queue-sync';
const STALE_LEASE_MS = 60_000;

// ============================================
// ORIGINAL FUNCTIONAL INDEXEDDB SETUP
// ============================================

let db: IDBDatabase | null = null;
let inFlightProcessQueue: Promise<ProcessQueueResult> | null = null;
let syncProgressListeners: ((progress: SyncProgress) => void)[] = [];
let currentSyncProgress: SyncProgress = {
    total: 0,
    processed: 0,
    succeeded: 0,
    failed: 0,
    status: 'idle'
};

const isPurgeableTable = (table: string | undefined): boolean => {
    return !table || table === 'rpc' || table === 'audit_logs';
};

const matchesUserScope = (mutation: QueuedMutation, userId?: string | null): boolean => {
    if (!userId) return true;
    return !mutation.userId || mutation.userId === userId;
};

/**
 * Initialize IndexedDB for functional queue
 */
export const initDB = (): Promise<IDBDatabase> => {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            reject(new Error('IndexedDB is not available in this environment'));
            return;
        }

        if (db) {
            resolve(db);
            return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onerror = () => {
            logger.error('Failed to open IndexedDB, falling back to localStorage');
            reject(request.error);
        };

        request.onsuccess = () => {
            const database = request.result;
            database.onclose = () => {
                if (db === database) {
                    db = null;
                }
            };
            database.onversionchange = () => {
                database.close?.();
                if (db === database) {
                    db = null;
                }
            };
            db = database;
            resolve(database);
        };

        request.onupgradeneeded = (event) => {
            const database = (event.target as IDBOpenDBRequest).result;
            if (!database.objectStoreNames.contains(STORE_NAME)) {
                const store = database.createObjectStore(STORE_NAME, { keyPath: 'id' });
                store.createIndex('status', 'status', { unique: false });
                store.createIndex('createdAt', 'createdAt', { unique: false });
            }
        };
    });
};

/**
 * Fallback to storage utility if IndexedDB fails
 */
const getQueueFromStorageUtility = async (): Promise<QueuedMutation[]> => {
    try {
        const queue = await storageGetJSON<QueuedMutation[]>(QUEUE_KEY);
        return queue || [];
    } catch (e) {
        logger.error('Failed to read offline queue from storage utility', undefined, e);
        await storageRemove(QUEUE_KEY);
        return [];
    }
};

const saveQueueToStorageUtility = async (queue: QueuedMutation[]): Promise<void> => {
    await storageSetJSON(QUEUE_KEY, queue);
    window.dispatchEvent(new Event('storage'));
};

// ============================================
// ORIGINAL FUNCTIONAL QUEUE OPERATIONS
// ============================================

/**
 * Retrieves the mutation queue
 *
 * @returns {Promise<QueuedMutation[]>} Current queued mutations sorted by the storage backend.
 */
export const getQueue = async (): Promise<QueuedMutation[]> => {
    try {
        const database = await initDB();
        return new Promise((resolve, reject) => {
            const transaction = database.transaction(STORE_NAME, 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.getAll();

            request.onsuccess = () => {
                resolve(request.result || []);
            };

            request.onerror = () => {
                reject(request.error);
            };
        });
    } catch {
        // Fallback to storage utility
        return await getQueueFromStorageUtility();
    }
};

/**
 * Adds a new mutation to the offline queue
 *
 * @param {Omit<QueuedMutation, 'id' | 'status' | 'retryCount' | 'maxRetries' | 'createdAt'>} mutation - Mutation payload to queue for later sync.
 * @returns {Promise<void>} Resolves after the mutation has been persisted.
 */
export const addToQueue = async (mutation: Omit<QueuedMutation, 'id' | 'status' | 'retryCount' | 'maxRetries' | 'createdAt'>, options?: { requirePersistence?: boolean }): Promise<void> => {
    const newMutation: QueuedMutation = {
        ...mutation,
        id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        status: 'pending',
        retryCount: 0,
        maxRetries: 3,
        createdAt: Date.now(),
    };

    try {
        const database = await initDB();
        await new Promise<void>((resolve, reject) => {
            const transaction = database.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.add(newMutation);

            transaction.oncomplete = () => {
                window.dispatchEvent(new Event('storage'));
                resolve();
            };

            request.onerror = () => {
                reject(request.error);
            };
            transaction.onerror = () => reject(transaction.error || new Error('Offline queue transaction failed'));
            transaction.onabort = () => reject(transaction.error || new Error('Offline queue transaction aborted'));
        });
    } catch (error) {
        if (options?.requirePersistence) throw error;
        // Fallback to storage utility
        const queue = await getQueueFromStorageUtility();
        queue.push(newMutation);
        await saveQueueToStorageUtility(queue);
    }
};

/**
 * Updates a mutation in the queue
 *
 * @param {string} id - Queue item identifier.
 * @param {Partial<QueuedMutation>} updates - Partial mutation fields to merge.
 * @returns {Promise<void>} Resolves after the queued mutation is updated.
 */
export const updateMutation = async (id: string, updates: Partial<QueuedMutation>): Promise<void> => {
    try {
        const database = await initDB();
        return new Promise((resolve, reject) => {
            const transaction = database.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const getRequest = store.get(id);

            getRequest.onsuccess = () => {
                const mutation = getRequest.result;
                if (mutation) {
                    const updatedMutation = { ...mutation, ...updates };
                    const putRequest = store.put(updatedMutation);
                    putRequest.onsuccess = () => resolve();
                    putRequest.onerror = () => reject(putRequest.error);
                } else {
                    resolve();
                }
            };

            getRequest.onerror = () => reject(getRequest.error);
        });
    } catch {
        // Fallback to storage utility
        const queue = await getQueueFromStorageUtility();
        const index = queue.findIndex(m => m.id === id);
        if (index !== -1) {
            queue[index] = { ...queue[index], ...updates };
            await saveQueueToStorageUtility(queue);
        }
    }
};

/**
 * Removes a mutation from the queue
 *
 * @param {string} id - Queue item identifier to remove.
 * @returns {Promise<void>} Resolves after the item is removed.
 */
export const removeMutation = async (id: string): Promise<void> => {
    try {
        const database = await initDB();
        return new Promise((resolve, reject) => {
            const transaction = database.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.delete(id);

            request.onsuccess = () => {
                window.dispatchEvent(new Event('storage'));
                resolve();
            };

            request.onerror = () => reject(request.error);
        });
    } catch {
        // Fallback to storage utility
        const queue = await getQueueFromStorageUtility();
        const filteredQueue = queue.filter(m => m.id !== id);
        await saveQueueToStorageUtility(filteredQueue);
    }
};

/**
 * Clears the entire mutation queue
 *
 * @returns {Promise<void>} Resolves after all queued mutations are removed.
 */
export const clearQueue = async (): Promise<void> => {
    try {
        const database = await initDB();
        return new Promise((resolve, reject) => {
            const transaction = database.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.clear();

            request.onsuccess = () => {
                window.dispatchEvent(new Event('storage'));
                resolve();
            };

            request.onerror = () => reject(request.error);
        });
    } catch {
        await storageRemove(QUEUE_KEY);
        window.dispatchEvent(new Event('storage'));
    }
};

/**
 * Get pending mutations count (optionally scoped to a specific userId)
 */
export const getPendingCount = async (userId?: string | null): Promise<number> => {
    const queue = await getQueue();
    return queue.filter(
        m =>
            (m.status === 'pending' || m.status === 'failed') &&
            !isPurgeableTable(m.table) &&
            matchesUserScope(m, userId)
    ).length;
};

/**
 * Get failed mutations (optionally scoped to a specific userId)
 */
export const getFailedMutations = async (userId?: string | null): Promise<QueuedMutation[]> => {
    const queue = await getQueue();
    return queue.filter(m => m.status === 'failed' && matchesUserScope(m, userId));
};

/**
 * Subscribe to sync progress updates
 *
 * @param {(progress: SyncProgress) => void} callback - Listener called whenever sync progress changes.
 * @returns {() => void} Unsubscribe function that removes the listener.
 */
export const subscribeSyncProgress = (callback: (progress: SyncProgress) => void): () => void => {
    syncProgressListeners.push(callback);
    callback(currentSyncProgress);
    return () => {
        syncProgressListeners = syncProgressListeners.filter(cb => cb !== callback);
    };
};

/**
 * Notify all sync progress listeners
 */
const notifySyncProgress = (progress: SyncProgress) => {
    currentSyncProgress = progress;
    syncProgressListeners.forEach(cb => cb(progress));
};

/**
 * Calculate delay with exponential backoff
 */
const getBackoffDelay = (retryCount: number): number => {
    return Math.min(1000 * Math.pow(2, retryCount), 8000); // Max 8 seconds
};

interface CodedError extends Error {
    code?: string;
    status?: number;
}

const createCodedError = (message: string, code?: string, status?: number): CodedError => {
    const err: CodedError = new Error(message);
    if (code !== undefined) err.code = code;
    if (status !== undefined) err.status = status;
    return err;
};

type DynamicSupabaseTable = {
    select?: (columns: string) => {
        eq: (col: string, val: unknown) => {
            maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: { code?: string; message?: string } | null }>;
        };
    };
    insert: (values: Record<string, unknown> | Record<string, unknown>[]) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
    update: (values: Record<string, unknown>) => {
        match: (query: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
    };
    upsert: (
        values: Record<string, unknown> | Record<string, unknown>[],
        options?: { onConflict?: string },
    ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
    delete: () => {
        match: (query: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
    };
};

const stripInternalFields = (record: Record<string, unknown>): Record<string, unknown> => {
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record)) {
        if (!key.startsWith('_')) {
            cleaned[key] = value;
        }
    }
    return cleaned;
};

const getDynamicTable = (table: Exclude<QueuedMutation['table'], 'rpc'>): DynamicSupabaseTable =>
    supabase.from(table) as unknown as DynamicSupabaseTable;

/**
 * Process a single mutation
 */
export const processMutation = async (mutation: QueuedMutation): Promise<boolean> => {
    const { table, operation, payload, onConflict, request } = mutation;

    beginSyncBypass();
    try {
        const { data: sessionData } = await supabase.auth.getSession();
        const currentUserId = sessionData.session?.user?.id;

        if (!sessionData.session) {
            logger.info('Session is null during replay, keeping item pending', 'OfflineQueue', { id: mutation.id });
            throw createCodedError('SESSION_NULL', 'SESSION_NULL');
        }

        // Identity Guard
        if (mutation.userId === null || mutation.userId === undefined) {
            // Legacy item ownership verification
            const queue = await getQueue();
            const otherUserIds = new Set(queue.map(m => m.userId).filter((uid): uid is string => !!uid));
            if (otherUserIds.size > 0 && !otherUserIds.has(currentUserId!)) {
                logger.warn('Ambiguous owners for legacy mutation, keeping pending', 'OfflineQueue', { id: mutation.id });
                throw createCodedError('USER_AMBIGUOUS', 'USER_AMBIGUOUS');
            }
        } else if (mutation.userId !== currentUserId) {
            logger.info('Replay user mismatch, keeping item pending', 'OfflineQueue', {
                id: mutation.id,
                mutationUserId: mutation.userId,
                currentUserId
            });
            throw createCodedError('USER_MISMATCH', 'USER_MISMATCH');
        }

        let result;

        if (request) {
            let token = sessionData.session.access_token;

            const executeFetch = async (accessToken: string): Promise<Response> => {
                const headers: Record<string, string> = {
                    ...request.headers,
                    'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY || '',
                    'Authorization': `Bearer ${accessToken}`
                };

                return await fetch(request.url, {
                    method: request.method,
                    headers,
                    body: request.body
                });
            };

            let response = await executeFetch(token!);

            if (response.status === 401) {
                logger.info('Received 401 during replay, attempting session refresh', 'OfflineQueue');
                const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();
                if (refreshError || !refreshData.session) {
                    logger.warn('Session refresh failed during replay, keeping item pending', 'OfflineQueue', refreshError);
                    throw createCodedError('SESSION_EXPIRED', 'SESSION_EXPIRED');
                }

                token = refreshData.session.access_token;
                response = await executeFetch(token!);

                if (response.status === 401) {
                    logger.error('Received 401 even after session refresh, keeping item pending', 'OfflineQueue');
                    throw createCodedError('SESSION_EXPIRED', 'SESSION_EXPIRED');
                }
            }

            if (!response.ok) {
                const errText = await response.text();
                // Check if it is an RLS error code in the body or 403 status
                if (response.status === 403 || errText.includes('42501') || errText.includes('permission denied')) {
                    throw createCodedError(`RLS_FORBIDDEN: ${errText || 'Access Denied'}`, '42501');
                }
                let parsedCode: string | undefined;
                try {
                    const parsed = JSON.parse(errText) as { code?: string };
                    if (parsed?.code) parsedCode = parsed.code;
                } catch {
                    // Non-JSON response body
                }
                throw createCodedError(`HTTP ${response.status}: ${errText || response.statusText}`, parsedCode, response.status);
            }

            return true;
        }

        if (table === 'rpc') {
            logger.warn('Purging invalid RPC mutation without request payload', 'OfflineQueue', { id: mutation.id });
            return true;
        }

        const dynamicTable = getDynamicTable(table);

        switch (operation) {
            case 'insert':
                result = await dynamicTable.insert(payload);
                if (table === 'attitude_records' && result.error?.code === '23505') {
                    const rows = (Array.isArray(payload) ? payload : [payload]) as Database['public']['Tables']['attitude_records']['Insert'][];
                    let nonConflictError: typeof result.error = null;
                    for (const row of rows) {
                        const single = await supabase.from('attitude_records').insert(row);
                        if (single.error && single.error.code === '23505') {
                            let lookupQuery = supabase
                                .from('attitude_records')
                                .select('id, notes')
                                .eq('student_id', row.student_id)
                                .eq('subject', row.subject ?? 'Umum')
                                .eq('assessment_name', row.assessment_name ?? '')
                                .is('deleted_at', null);
                            lookupQuery = row.semester_id
                                ? lookupQuery.eq('semester_id', row.semester_id)
                                : lookupQuery.is('semester_id', null);

                            const { data: existingRows, error: lookupError } = await lookupQuery.limit(1);
                            if (lookupError) {
                                nonConflictError = lookupError;
                                break;
                            }

                            const existing = existingRows?.[0];
                            if (existing) {
                                const { error: updateError } = await supabase
                                    .from('attitude_records')
                                    .update({
                                        date: row.date,
                                        spiritual_predicate: row.spiritual_predicate,
                                        social_predicate: row.social_predicate,
                                        notes: row.notes || existing.notes,
                                        updated_at: new Date().toISOString(),
                                    })
                                    .eq('id', existing.id);
                                if (updateError) {
                                    nonConflictError = updateError;
                                    break;
                                }
                            }
                        } else if (single.error) {
                            nonConflictError = single.error;
                            break;
                        }
                    }
                    result = { data: null, error: nonConflictError };
                }
                break;
            case 'update':
                if (payload && !Array.isArray(payload) && payload.id) {
                    const strategy: ConflictResolution = mutation.conflictStrategy ?? 'merge';
                    let effectivePayload = stripInternalFields(payload);

                    if (typeof dynamicTable.select === 'function') {
                        try {
                            const { data: serverRow, error: fetchError } = await dynamicTable
                                .select('*')
                                .eq('id', payload.id)
                                .maybeSingle();

                            if (!fetchError && serverRow && typeof serverRow.updated_at === 'string') {
                                const localTimestamp =
                                    typeof payload._localTimestamp === 'string'
                                        ? payload._localTimestamp
                                        : new Date(mutation.createdAt || Date.now()).toISOString();
                                const localCandidate: Record<string, unknown> & {
                                    id?: string;
                                    updated_at?: string;
                                    _localTimestamp?: string;
                                } = {
                                    ...payload,
                                    id: String(payload.id),
                                    _localTimestamp: localTimestamp,
                                };
                                const serverCandidate = serverRow as Record<string, unknown> & {
                                    id?: string;
                                    updated_at?: string;
                                };

                                if (detectConflict(localCandidate, serverCandidate)) {
                                    logger.warn(
                                        `Sync conflict detected on ${table}#${String(payload.id)} (strategy: ${strategy})`,
                                        'OfflineQueue',
                                        { mutationId: mutation.id, serverUpdatedAt: serverRow.updated_at, localTimestamp }
                                    );
                                    const resolved = resolveConflict(localCandidate, serverCandidate, strategy);
                                    if (strategy === 'server_wins') {
                                        return true;
                                    }
                                    if (
                                        typeof resolved === 'object' &&
                                        resolved !== null &&
                                        'needsManualResolution' in resolved &&
                                        resolved.needsManualResolution
                                    ) {
                                        throw createCodedError(
                                            'CONFLICT_MANUAL: Data di server lebih baru dari perubahan offline. Perlu tinjauan manual.',
                                            'CONFLICT_MANUAL'
                                        );
                                    }
                                    effectivePayload = stripInternalFields(resolved as Record<string, unknown>);
                                }
                            }
                        } catch (conflictErr: unknown) {
                            const conflictCode =
                                typeof conflictErr === 'object' && conflictErr !== null && 'code' in conflictErr
                                    ? String((conflictErr as { code?: unknown }).code ?? '')
                                    : '';
                            if (conflictCode === 'CONFLICT_MANUAL') {
                                throw conflictErr;
                            }
                            logger.warn('Conflict pre-check skipped due to read failure', 'OfflineQueue', conflictErr);
                        }
                    }

                    result = await dynamicTable.update(effectivePayload).match({ id: payload.id });
                } else {
                    const err = new Error('Legacy update mutation lacks valid payload.id');
                    logger.error(err.message, 'OfflineQueue', { mutationId: mutation.id });
                    throw err;
                }
                break;
            case 'upsert':
                if (onConflict) {
                    result = await dynamicTable.upsert(payload, { onConflict });
                } else {
                    result = await dynamicTable.upsert(payload);
                }
                break;
            case 'delete':
                if (payload && !Array.isArray(payload) && payload.id) {
                    result = await dynamicTable.delete().match({ id: payload.id });
                } else {
                    const err = new Error('Legacy delete mutation lacks valid payload.id');
                    logger.error(err.message, 'OfflineQueue', { mutationId: mutation.id });
                    throw err;
                }
                break;
            default:
                throw new Error(`Unknown operation: ${operation}`);
        }

        if (result.error) {
            throw result.error;
        }

        return true;
    } catch (error) {
        logger.error(`Failed to process mutation ${mutation.id}`, undefined, error);
        throw error;
    } finally {
        endSyncBypass();
    }
};

/**
 * Retry a specific failed mutation
 *
 * @param {string} id - Queue item identifier to retry.
 * @returns {Promise<boolean>} True when the retry succeeds, otherwise false.
 */
export const retryMutation = async (id: string): Promise<boolean> => {
    const queue = await getQueue();
    const mutation = queue.find(m => m.id === id);

    if (!mutation || mutation.status !== 'failed') {
        return false;
    }

    await updateMutation(id, { status: 'processing', lastAttempt: Date.now() });

    try {
        await processMutation(mutation);
        await removeMutation(id);
        return true;
    } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        await updateMutation(id, {
            status: 'failed',
            error: errorMessage,
            retryCount: mutation.retryCount + 1
        });
        return false;
    }
};

const executeProcessQueue = async (): Promise<ProcessQueueResult> => {
    const syncedTables = new Set<QueuedMutation['table']>();

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const progress: SyncProgress = {
            total: 0,
            processed: 0,
            succeeded: 0,
            failed: 0,
            status: 'idle'
        };
        notifySyncProgress(progress);
        return { ...progress, syncedTables };
    }

    const queue = await getQueue();
    // Auto-purge corrupted legacy RPC entries and non-sync tables (audit_logs)
    const corrupted = queue.filter(m => isPurgeableTable(m.table));
    for (const item of corrupted) {
        await removeMutation(item.id).catch(() => {});
    }
    const cleanQueue = queue.filter(m => !isPurgeableTable(m.table));

    // Stale-lease recovery: reset items stuck in 'processing' for > 60s back to 'pending'
    const now = Date.now();
    const recoveredQueue: QueuedMutation[] = [];
    for (const item of cleanQueue) {
        if (item.status === 'processing') {
            const leaseStart = item.lastAttempt ?? item.createdAt ?? 0;
            if (now - leaseStart > STALE_LEASE_MS) {
                logger.warn(`Recovering stale processing mutation ${item.id} (${item.table})`, 'OfflineQueue');
                await updateMutation(item.id, { status: 'pending' });
                recoveredQueue.push({ ...item, status: 'pending' });
                continue;
            }
        }
        recoveredQueue.push(item);
    }

    // FIFO ordering by createdAt ASC
    const pendingMutations = recoveredQueue
        .filter(m => m.status === 'pending' || m.status === 'failed')
        .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));

    if (pendingMutations.length === 0) {
        const progress: SyncProgress = {
            total: 0,
            processed: 0,
            succeeded: 0,
            failed: 0,
            status: 'completed'
        };
        notifySyncProgress(progress);
        return { ...progress, syncedTables };
    }

    const progress: SyncProgress = {
        total: pendingMutations.length,
        processed: 0,
        succeeded: 0,
        failed: 0,
        status: 'syncing'
    };
    let firstError: string | undefined;
    notifySyncProgress(progress);

    for (const mutation of pendingMutations) {
        // Skip if max retries exceeded
        if (mutation.retryCount >= mutation.maxRetries) {
            await updateMutation(mutation.id, { status: 'failed', error: 'Max retries exceeded' });
            progress.processed++;
            progress.failed++;
            if (!firstError) firstError = 'Max retries exceeded';
            notifySyncProgress({ ...progress });
            continue;
        }

        // Apply exponential backoff delay if this is a retry
        if (mutation.retryCount > 0) {
            const delay = getBackoffDelay(mutation.retryCount);
            await new Promise(resolve => setTimeout(resolve, delay));
        }

        await updateMutation(mutation.id, { status: 'processing', lastAttempt: Date.now() });

        try {
            await processMutation(mutation);
            await removeMutation(mutation.id);
            syncedTables.add(mutation.table);
            progress.succeeded++;
        } catch (error: unknown) {
            const errCode = typeof error === 'object' && error !== null && 'code' in error
                ? String((error as { code?: unknown }).code ?? '')
                : undefined;
            const errorMessage = error instanceof Error ? error.message : String(error);
            const isSessionIssue = errCode === 'SESSION_NULL' || errCode === 'SESSION_EXPIRED';
            const isUserOwnershipIssue = errCode === 'USER_MISMATCH' || errCode === 'USER_AMBIGUOUS';

            if (isSessionIssue) {
                logger.warn('Sync halted due to auth session issue', 'OfflineQueue', error);
                await updateMutation(mutation.id, { status: 'pending', error: errorMessage });
                progress.failed++;
                progress.processed++;
                if (!firstError) firstError = errorMessage;
                notifySyncProgress({ ...progress });
                break;
            }

            if (isUserOwnershipIssue) {
                logger.warn('Skipping mutation for different/ambiguous user to avoid head-of-line blocking', 'OfflineQueue', {
                    id: mutation.id,
                    code: errCode
                });
                await updateMutation(mutation.id, { status: 'pending', error: errorMessage });
                progress.processed++;
                notifySyncProgress({ ...progress });
                continue;
            }

            const isPermanent = isPermanentMutationError(error);
            const isRLSError = errCode === '42501' || errorMessage.includes('42501') || errorMessage.includes('403') || errorMessage.includes('RLS_FORBIDDEN') || errorMessage.includes('permission denied');

            if (isPermanent) {
                logger.error(`Permanent client error for ${mutation.table} (${mutation.id}), discarding: ${errorMessage}`, 'OfflineQueue', error);
                await removeMutation(mutation.id).catch(() => {});
                progress.failed++;
                if (!firstError) firstError = errorMessage;
            } else if (isRLSError) {
                logger.error('RLS Access Denied during replay, marking as failed', 'OfflineQueue', error);
                const rlsMessage = `Akses ditolak: ${errorMessage}`;
                await updateMutation(mutation.id, {
                    status: 'failed',
                    error: rlsMessage
                });
                progress.failed++;
                if (!firstError) firstError = rlsMessage;
            } else {
                await updateMutation(mutation.id, {
                    status: 'failed',
                    error: errorMessage,
                    retryCount: mutation.retryCount + 1
                });
                progress.failed++;
                if (!firstError) firstError = errorMessage;
            }
        }

        progress.processed++;
        notifySyncProgress({ ...progress });
    }

    progress.status = progress.failed > 0 ? 'error' : 'completed';
    notifySyncProgress(progress);

    return {
        ...progress,
        syncedTables,
        ...(firstError ? { firstError } : {}),
    };
};

/**
 * Process all pending mutations with exponential backoff.
 * Uses an in-flight singleton promise and Web Locks API (when available) to prevent concurrent sync loops.
 *
 * @returns {Promise<ProcessQueueResult>} Final sync progress and synced tables after processing the queue.
 */
export const processQueue = async (): Promise<ProcessQueueResult> => {
    if (inFlightProcessQueue) {
        return inFlightProcessQueue;
    }

    const runWithLock = async (): Promise<ProcessQueueResult> => {
        if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
            return await navigator.locks.request(SYNC_LOCK_NAME, async () => {
                return await executeProcessQueue();
            });
        }
        return await executeProcessQueue();
    };

    const currentRun = runWithLock().finally(() => {
        if (inFlightProcessQueue === currentRun) {
            inFlightProcessQueue = null;
        }
    });

    inFlightProcessQueue = currentRun;
    return currentRun;
};

/**
 * Discard a failed mutation
 *
 * @param {string} id - Queue item identifier to discard.
 * @returns {Promise<void>} Resolves after the failed mutation is removed.
 */
export const discardMutation = async (id: string): Promise<void> => {
    await removeMutation(id);
};

/**
 * Discard all failed mutations (optionally scoped to a specific userId)
 *
 * @param {string | null} [userId] - Optional user ID to scope deletion.
 * @returns {Promise<void>} Resolves after every matching failed mutation is removed.
 */
export const discardAllFailed = async (userId?: string | null): Promise<void> => {
    const queue = await getQueue();
    const failedMutations = queue.filter(m => m.status === 'failed' && matchesUserScope(m, userId));
    await Promise.all(failedMutations.map(m => removeMutation(m.id)));
};
