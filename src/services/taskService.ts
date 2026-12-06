import { supabase } from './supabase';
import { addToQueue } from './offline/functionalQueue';
import { isNetworkError } from './queuedGradeSync';

export interface CompleteTaskResult {
    queuedOffline: boolean;
}

/**
 * Marks a teacher task as completed (`status = 'done'`, `completed = true`).
 * Automatically queues the update via `functionalQueue.addToQueue` when offline
 * or when a network error occurs mid-request.
 */
export async function completeTaskWithOfflineFallback(
    taskId: string,
    userId: string,
): Promise<CompleteTaskResult> {
    const updatedAt = new Date().toISOString();
    const offlinePayload: Record<string, unknown> = {
        id: taskId,
        status: 'done',
        completed: true,
        updated_at: updatedAt,
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        await addToQueue({
            table: 'tasks',
            operation: 'update',
            payload: offlinePayload,
            userId,
        });
        return { queuedOffline: true };
    }

    try {
        const { error } = await supabase
            .from('tasks')
            .update({ status: 'done', completed: true, updated_at: updatedAt })
            .eq('id', taskId)
            .eq('user_id', userId);

        if (error) throw error;
        return { queuedOffline: false };
    } catch (error) {
        if (isNetworkError(error)) {
            await addToQueue({
                table: 'tasks',
                operation: 'update',
                payload: offlinePayload,
                userId,
            });
            return { queuedOffline: true };
        }
        throw error;
    }
}
