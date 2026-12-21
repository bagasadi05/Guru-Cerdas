import { useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../../hooks/useAuth';
import { useToast } from '../../../../hooks/useToast';
import {
    restore,
    restoreBulk,
    permanentDelete,
    cleanupExpired,
    SoftDeleteEntity,
    DeletedItem,
    ALL_SOFT_DELETE_ENTITIES,
} from '../../../../services/SoftDeleteService';

interface UseTrashMutationsProps {
    setSelectedItems: (items: Set<string>) => void;
    setConfirmDeleteId: (id: string | null) => void;
    setConfirmBulkDelete: (confirm: boolean) => void;
    setConfirmEmptyTrash: (confirm: boolean) => void;
    setConfirmRestoreAll: (confirm: boolean) => void;
}

// Helper to invalidate all entity queries
function invalidateAllEntityQueries(queryClient: ReturnType<typeof useQueryClient>) {
    for (const entity of ALL_SOFT_DELETE_ENTITIES) {
        queryClient.invalidateQueries({ queryKey: [entity] });
    }
}

function invalidateAuditQueries(queryClient: ReturnType<typeof useQueryClient>) {
    queryClient.invalidateQueries({ queryKey: ['deletion-audit-stats'] });
    queryClient.invalidateQueries({ queryKey: ['deletion-audit-recent'] });
}

export const useTrashMutations = ({
    setSelectedItems,
    setConfirmDeleteId,
    setConfirmBulkDelete,
    setConfirmEmptyTrash,
    setConfirmRestoreAll,
}: UseTrashMutationsProps) => {
    const { user } = useAuth();
    const toast = useToast();
    const queryClient = useQueryClient();

    // Restore mutation
    const restoreMutation = useMutation({
        mutationFn: async (item: DeletedItem) => {
            const result = await restore(item.entity, item.id);
            if (!result.success) throw new Error(result.error);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['deleted-items'] });
            invalidateAllEntityQueries(queryClient);
            invalidateAuditQueries(queryClient);
            toast.success('Item berhasil dipulihkan');
        },
        onError: (error) => {
            toast.error(`Gagal memulihkan: ${error instanceof Error ? error.message : 'Unknown error'}`);
        },
    });

    // Restore bulk mutation (tracks restored entities so partial failure still invalidates)
    const restoreBulkMutation = useMutation({
        mutationFn: async (items: DeletedItem[]) => {
            const grouped = items.reduce((acc, item) => {
                if (!acc[item.entity]) acc[item.entity] = [];
                acc[item.entity].push(item.id);
                return acc;
            }, {} as Record<SoftDeleteEntity, string[]>);

            const restoredEntities: SoftDeleteEntity[] = [];
            try {
                for (const [entity, ids] of Object.entries(grouped)) {
                    const result = await restoreBulk(entity as SoftDeleteEntity, ids);
                    if (!result.success) {
                        const err = new Error(result.error || `Gagal memulihkan ${entity}`) as Error & {
                            restoredEntities?: SoftDeleteEntity[];
                        };
                        err.restoredEntities = restoredEntities;
                        throw err;
                    }
                    restoredEntities.push(entity as SoftDeleteEntity);
                }
                return { restoredEntities, count: items.length };
            } catch (error) {
                const err = error instanceof Error
                    ? (error as Error & { restoredEntities?: SoftDeleteEntity[] })
                    : (new Error('Unknown error') as Error & { restoredEntities?: SoftDeleteEntity[] });
                err.restoredEntities = err.restoredEntities ?? restoredEntities;
                throw err;
            }
        },
        onSuccess: (_, variables) => {
            setSelectedItems(new Set());
            setConfirmRestoreAll(false);
            toast.success(`${variables.length} item berhasil dipulihkan`);
        },
        onError: (error) => {
            toast.error(`Gagal memulihkan: ${error instanceof Error ? error.message : 'Unknown error'}`);
        },
        onSettled: (data, error) => {
            queryClient.invalidateQueries({ queryKey: ['deleted-items'] });
            invalidateAuditQueries(queryClient);

            const restoredEntities =
                data?.restoredEntities ??
                (error as (Error & { restoredEntities?: SoftDeleteEntity[] }) | null)?.restoredEntities ??
                [];
            if (restoredEntities.length > 0) {
                for (const entity of restoredEntities) {
                    queryClient.invalidateQueries({ queryKey: [entity] });
                }
            }
        },
    });

    // Permanent delete mutation
    const permanentDeleteMutation = useMutation({
        mutationFn: async (item: DeletedItem) => {
            const result = await permanentDelete(item.entity, item.id);
            if (!result.success) throw new Error(result.error);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['deleted-items'] });
            invalidateAuditQueries(queryClient);
            setConfirmDeleteId(null);
            toast.success('Item dihapus permanen');
        },
        onError: (error) => {
            toast.error(`Gagal menghapus: ${error instanceof Error ? error.message : 'Unknown error'}`);
        },
    });

    // Bulk permanent delete mutation with allSettled
    const bulkPermanentDeleteMutation = useMutation({
        mutationFn: async (items: DeletedItem[]) => {
            const results = await Promise.allSettled(
                items.map(item => permanentDelete(item.entity, item.id))
            );
            const failed = results.filter(r =>
                r.status === 'rejected' || (r.status === 'fulfilled' && !r.value.success)
            );
            return { total: items.length, success: items.length - failed.length, failed: failed.length };
        },
        onSuccess: ({ total, success, failed }) => {
            queryClient.invalidateQueries({ queryKey: ['deleted-items'] });
            invalidateAuditQueries(queryClient);
            setSelectedItems(new Set());
            setConfirmBulkDelete(false);
            setConfirmEmptyTrash(false);
            if (failed === 0) {
                toast.success(`${success} item dihapus permanen`);
            } else {
                toast.warning(`${success} dari ${total} item berhasil dihapus. ${failed} gagal.`);
            }
        },
        onError: (error) => {
            toast.error(`Gagal menghapus: ${error instanceof Error ? error.message : 'Unknown error'}`);
        },
    });

    // Throttle cleanup logic - runs max once per 24 hours
    useEffect(() => {
        const CLEANUP_KEY = 'trash-last-cleanup';
        const ONE_DAY = 24 * 60 * 60 * 1000;
        const lastCleanup = localStorage.getItem(CLEANUP_KEY);
        const now = Date.now();

        if (lastCleanup && now - Number(lastCleanup) < ONE_DAY) return;

        let cancelled = false;
        const performCleanup = async () => {
            try {
                const result = await cleanupExpired(user?.id);
                if (cancelled) return;
                if (result.success) {
                    localStorage.setItem(CLEANUP_KEY, String(now));
                    if (Object.values(result.deletedCounts).some(c => c > 0)) {
                        const total = Object.values(result.deletedCounts).reduce((a, b) => a + b, 0);
                        toast.info(`${total} item kadaluarsa (>30 hari) telah dibersihkan otomatis.`);
                        queryClient.invalidateQueries({ queryKey: ['deleted-items'] });
                        invalidateAuditQueries(queryClient);
                    }
                }
            } catch {
                // Do not persist CLEANUP_KEY on failure so it retries later
            }
        };
        performCleanup();

        return () => { cancelled = true; };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const isAnyPending =
        restoreMutation.isPending ||
        restoreBulkMutation.isPending ||
        permanentDeleteMutation.isPending ||
        bulkPermanentDeleteMutation.isPending;

    return {
        restoreMutation,
        restoreBulkMutation,
        permanentDeleteMutation,
        bulkPermanentDeleteMutation,
        isAnyPending,
    };
};
