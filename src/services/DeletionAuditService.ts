import { supabase } from './supabase';
import { Database } from './database.types';
import {
    ALL_SOFT_DELETE_ENTITIES,
    ENTITY_KEY_COLUMN,
    ENTITY_OWNER_COLUMN,
    SoftDeleteEntity,
} from './SoftDeleteService';

type DeletionAuditRow = Database['public']['Tables']['deletion_audit']['Row'];

export interface DeletionAuditStats {
    totalDeleted: number;
    totalRestored: number;
    pendingRestore: number;
    perTable: Record<string, { deleted: number; restored: number }>;
    recentDeletions: DeletionAuditRow[];
}

const ALLOWED_RESTORE_TABLES: ReadonlySet<string> = new Set<string>(ALL_SOFT_DELETE_ENTITIES);
const PAGE_SIZE = 1000;

export async function getDeletionAudit(params?: {
    tableName?: string;
    deletedBy?: string;
    limit?: number;
    offset?: number;
    onlyRestored?: boolean;
    onlyUnrestored?: boolean;
}): Promise<{ data: DeletionAuditRow[]; count: number }> {
    let query = supabase
        .from('deletion_audit')
        .select('*', { count: 'exact' })
        .order('deleted_at', { ascending: false });

    if (params?.tableName) {
        query = query.eq('table_name', params.tableName);
    }

    if (params?.deletedBy) {
        query = query.eq('deleted_by', params.deletedBy);
    }

    if (params?.onlyRestored) {
        query = query.not('restored_at', 'is', null);
    }

    if (params?.onlyUnrestored) {
        query = query.is('restored_at', null);
    }

    if (params?.limit) {
        query = query.range(
            params.offset ?? 0,
            (params.offset ?? 0) + params.limit - 1
        );
    }

    const { data, error, count } = await query;

    if (error) {
        console.error('Failed to fetch deletion audit:', error);
        throw new Error(`Failed to fetch deletion audit: ${error.message}`);
    }

    return { data: data ?? [], count: count ?? 0 };
}

export async function getDeletionAuditStats(userId?: string): Promise<DeletionAuditStats> {
    const perTable: Record<string, { deleted: number; restored: number }> = {};
    let totalDeleted = 0;
    let totalRestored = 0;

    let offset = 0;
    while (true) {
        let aggQuery = supabase
            .from('deletion_audit')
            .select('table_name, restored_at')
            .order('deleted_at', { ascending: false })
            .range(offset, offset + PAGE_SIZE - 1);

        if (userId) {
            aggQuery = aggQuery.eq('deleted_by', userId);
        }

        const { data, error } = await aggQuery;
        if (error) {
            console.error('Failed to compute deletion audit stats:', error);
            throw new Error(`Failed to compute deletion audit stats: ${error.message}`);
        }

        const rows = data ?? [];
        for (const record of rows) {
            if (!perTable[record.table_name]) {
                perTable[record.table_name] = { deleted: 0, restored: 0 };
            }
            perTable[record.table_name].deleted++;
            totalDeleted++;
            if (record.restored_at) {
                perTable[record.table_name].restored++;
                totalRestored++;
            }
        }

        if (rows.length < PAGE_SIZE) {
            break;
        }
        offset += PAGE_SIZE;
    }

    const { data: recentDeletions } = await getDeletionAudit({
        deletedBy: userId,
        limit: 10,
        offset: 0,
    });

    return {
        totalDeleted,
        totalRestored,
        pendingRestore: Math.max(0, totalDeleted - totalRestored),
        perTable,
        recentDeletions,
    };
}

export async function restoreFromAudit(
    tableName: string,
    recordId: string,
    userId?: string
): Promise<boolean> {
    if (!ALLOWED_RESTORE_TABLES.has(tableName)) {
        console.error(`Disallowed table for audit restoration: ${tableName}`);
        return false;
    }

    const entity = tableName as SoftDeleteEntity;
    const keyColumn = ENTITY_KEY_COLUMN[entity];
    const ownerColumn = ENTITY_OWNER_COLUMN[entity];

    let effectiveUserId = userId;
    if (!effectiveUserId && supabase.auth?.getUser) {
        const { data: authData } = await supabase.auth.getUser();
        effectiveUserId = authData?.user?.id;
    }

    // Reconstruct the original data from the snapshot, scoped by deleted_by when available
    let auditQuery = supabase
        .from('deletion_audit')
        .select('id, row_snapshot')
        .eq('table_name', tableName)
        .eq('record_id', recordId)
        .is('restored_at', null)
        .order('deleted_at', { ascending: false })
        .limit(1);

    if (effectiveUserId) {
        auditQuery = auditQuery.eq('deleted_by', effectiveUserId);
    }

    const { data: auditRecord, error: fetchError } = await auditQuery.single();

    if (fetchError || !auditRecord?.row_snapshot) {
        console.error('No snapshot found for restoration:', fetchError);
        return false;
    }

    const rawSnapshot = auditRecord.row_snapshot as Record<string, unknown>;
    const restorePayload: Record<string, unknown> = {
        ...rawSnapshot,
        // Explicitly set deleted_at to null so soft-deleted rows actually restore
        // and fire the capture_soft_delete() trigger.
        deleted_at: null,
    };

    let targetQuery = (supabase.from(tableName as any) as any)
        .update(restorePayload)
        .eq(keyColumn, recordId)
        .not('deleted_at', 'is', null);

    if (ownerColumn && effectiveUserId) {
        targetQuery = targetQuery.eq(ownerColumn, effectiveUserId);
    }

    const { error: updateError } = await targetQuery;

    if (updateError) {
        console.error('Failed to restore from audit:', updateError);
        return false;
    }

    return true;
}
