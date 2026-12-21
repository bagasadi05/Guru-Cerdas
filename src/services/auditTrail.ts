import { supabase } from './supabase';
import { Database } from './database.types';
import { logger } from './logger';

type AuditLogInsert = Database['public']['Tables']['audit_logs']['Insert'];

export type AuditTrailAction = 'INSERT' | 'UPDATE' | 'DELETE';
export type AuditTrailData = Record<string, unknown> | null;

export interface AuditLogWriteResult {
    success: boolean;
    error?: string;
}

export async function writeAuditLog(params: {
    userId: string | null;
    userEmail?: string | null;
    tableName: string;
    recordId: string;
    action: AuditTrailAction;
    oldData?: AuditTrailData;
    newData?: AuditTrailData;
}): Promise<AuditLogWriteResult> {
    if (!params.userId || !params.userId.trim()) {
        logger.warn(
            `Skipping audit log write for ${params.tableName}:${params.recordId} — missing userId`,
            'auditTrail'
        );
        return { success: false, error: 'Missing userId for audit log' };
    }

    try {
        const payload: AuditLogInsert = {
            user_id: params.userId,
            user_email: params.userEmail || null,
            table_name: params.tableName,
            record_id: params.recordId,
            action: params.action,
            old_data: (params.oldData || null) as AuditLogInsert['old_data'],
            new_data: (params.newData || null) as AuditLogInsert['new_data'],
            user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
        };

        const { error } = await supabase.from('audit_logs').insert(payload);
        if (error) {
            logger.error('Failed to write audit log', new Error(error.message), {
                tableName: params.tableName,
                recordId: params.recordId,
                action: params.action,
            });
            return { success: false, error: error.message };
        }

        return { success: true };
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error writing audit log';
        logger.error('Failed to write audit log', error instanceof Error ? error : 'auditTrail', {
            tableName: params.tableName,
            recordId: params.recordId,
            action: params.action,
        });
        return { success: false, error: message };
    }
}
