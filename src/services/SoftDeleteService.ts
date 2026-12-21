/**
 * Soft Delete Service
 *
 * Provides soft delete functionality for all entities.
 * Records can be restored within 30 days before permanent deletion.
 */

import { supabase } from './supabase';
import { logger } from './logger';
import type { Database } from './database.types';

export type SoftDeleteEntity = 'students' | 'classes' | 'attendance' | 'violations' | 'quiz_points' | 'academic_records' | 'tasks'
    | 'reports' | 'schedules' | 'communications' | 'homework' | 'extracurriculars'
    | 'student_extracurriculars' | 'extracurricular_attendance' | 'extracurricular_grades'
    | 'extracurricular_students' | 'student_achievements' | 'student_development_analyses'
    | 'attitude_records' | 'school_info' | 'announcements' | 'academic_years' | 'semesters' | 'user_settings' | 'ph_schedules';

export interface SoftDeleteResult {
    success: boolean;
    deletedAt?: string;
    error?: string;
}

export interface RestoreResult {
    success: boolean;
    error?: string;
}

export interface DeletedItem {
    id: string;
    entity: SoftDeleteEntity;
    deletedAt: string;
    daysRemaining: number;
    data: Record<string, unknown>;
}

// Loose query builder shape for dynamic (entity-driven) table access.
type AnyRow = Record<string, unknown>;
type QueryResult = { data: AnyRow[] | null; error: { message: string } | null };

interface SoftDeleteQuery extends PromiseLike<QueryResult> {
    update(values: AnyRow): SoftDeleteQuery;
    delete(): SoftDeleteQuery;
    select(columns: string): SoftDeleteQuery;
    eq(column: string, value: unknown): SoftDeleteQuery;
    in(column: string, values: unknown[]): SoftDeleteQuery;
    is(column: string, value: unknown): SoftDeleteQuery;
    not(column: string, operator: unknown, value: unknown): SoftDeleteQuery;
    order(column: string, options: { ascending: boolean }): SoftDeleteQuery;
    range?(from: number, to: number): SoftDeleteQuery;
    lt(column: string, value: string): SoftDeleteQuery;
}

const PAGE_SIZE = 1000;

const tableQuery = (entity: SoftDeleteEntity): SoftDeleteQuery =>
    supabase.from(entity as keyof Database['public']['Tables']) as unknown as SoftDeleteQuery;

const STUDENT_CHILD_ENTITIES: readonly SoftDeleteEntity[] = [
    'attendance',
    'academic_records',
    'violations',
    'quiz_points',
    'student_achievements',
    'reports',
    'attitude_records',
];

async function cascadeStudentSoftDelete(studentIds: string[], deletedAt: string, userId?: string): Promise<void> {
    if (studentIds.length === 0) return;
    const results = await Promise.allSettled(
        STUDENT_CHILD_ENTITIES.map((childEntity) => {
            let query = tableQuery(childEntity)
                .update({ deleted_at: deletedAt })
                .in('student_id', studentIds)
                .is('deleted_at', null);

            const ownerColumn = ENTITY_OWNER_COLUMN[childEntity];
            if (ownerColumn && userId) {
                query = query.eq(ownerColumn, userId);
            }
            return query;
        })
    );

    results.forEach((result, index) => {
        const childEntity = STUDENT_CHILD_ENTITIES[index];
        if (result.status === 'rejected') {
            logger.error(`Cascade soft delete failed for ${childEntity}`, result.reason instanceof Error ? result.reason : 'SoftDelete');
        } else if (result.value.error) {
            logger.error(`Cascade soft delete error for ${childEntity}`, new Error(result.value.error.message || 'Cascade soft delete failed'));
        }
    });
}

async function cascadeStudentRestore(studentIds: string[], deletedAt: string | null, userId?: string): Promise<void> {
    if (studentIds.length === 0 || !deletedAt) return;
    const results = await Promise.allSettled(
        STUDENT_CHILD_ENTITIES.map((childEntity) => {
            let query = tableQuery(childEntity)
                .update({ deleted_at: null })
                .in('student_id', studentIds)
                .eq('deleted_at', deletedAt);

            const ownerColumn = ENTITY_OWNER_COLUMN[childEntity];
            if (ownerColumn && userId) {
                query = query.eq(ownerColumn, userId);
            }
            return query;
        })
    );

    results.forEach((result, index) => {
        const childEntity = STUDENT_CHILD_ENTITIES[index];
        if (result.status === 'rejected') {
            logger.error(`Cascade restore failed for ${childEntity}`, result.reason instanceof Error ? result.reason : 'SoftDelete');
        } else if (result.value.error) {
            logger.error(`Cascade restore error for ${childEntity}`, new Error(result.value.error.message || 'Cascade restore failed'));
        }
    });
}

/**
 * Soft delete a record by setting deleted_at timestamp
 */
export async function softDelete(
    entity: SoftDeleteEntity,
    id: string,
    userId?: string
): Promise<SoftDeleteResult> {
    try {
        const deletedAt = new Date().toISOString();
        const keyColumn = ENTITY_KEY_COLUMN[entity];
        const ownerColumn = ENTITY_OWNER_COLUMN[entity];

        let updateQuery = tableQuery(entity)
            .update({ deleted_at: deletedAt })
            .eq(keyColumn, id);

        if (ownerColumn && userId) {
            updateQuery = updateQuery.eq(ownerColumn, userId);
        }

        const hasSelect = typeof updateQuery.select === 'function';
        const { data, error } = hasSelect
            ? await updateQuery.select(keyColumn)
            : await updateQuery;

        if (error) throw error;

        if (hasSelect && Array.isArray(data) && data.length === 0) {
            return {
                success: false,
                error: 'Data tidak ditemukan atau tidak memiliki izin untuk menghapus.'
            };
        }

        if (entity === 'students') {
            await cascadeStudentSoftDelete([id], deletedAt, userId);
        }

        return { success: true, deletedAt };
    } catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to soft delete'
        };
    }
}

/**
 * Soft delete multiple records as a single operation
 */
export async function softDeleteBulk(
    entity: SoftDeleteEntity,
    ids: string[],
    userId?: string
): Promise<SoftDeleteResult> {
    try {
        if (ids.length === 0) {
            return { success: true, deletedAt: new Date().toISOString() };
        }

        const deletedAt = new Date().toISOString();
        const keyColumn = ENTITY_KEY_COLUMN[entity];
        const ownerColumn = ENTITY_OWNER_COLUMN[entity];

        let updateQuery = tableQuery(entity)
            .update({ deleted_at: deletedAt })
            .in(keyColumn, ids)
            .is('deleted_at', null);

        if (ownerColumn && userId) {
            updateQuery = updateQuery.eq(ownerColumn, userId);
        }

        const hasSelect = typeof updateQuery.select === 'function';
        const { data, error } = hasSelect
            ? await updateQuery.select(keyColumn)
            : await updateQuery;

        if (error) throw error;

        if (hasSelect && Array.isArray(data) && data.length === 0) {
            return {
                success: false,
                error: 'Data tidak ditemukan atau tidak memiliki izin untuk menghapus.'
            };
        }

        const affectedIds = hasSelect && Array.isArray(data)
            ? data.map((row) => row[keyColumn] as string).filter(Boolean)
            : ids;

        if (entity === 'students') {
            await cascadeStudentSoftDelete(affectedIds, deletedAt, userId);
        }

        return { success: true, deletedAt };
    } catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to bulk soft delete'
        };
    }
}

/**
 * Restore a soft-deleted record by clearing deleted_at
 */
export async function restore(
    entity: SoftDeleteEntity,
    id: string,
    userId?: string
): Promise<RestoreResult> {
    try {
        const keyColumn = ENTITY_KEY_COLUMN[entity];
        const ownerColumn = ENTITY_OWNER_COLUMN[entity];

        let studentDeletedAt: string | null = null;
        if (entity === 'students') {
            let selectQuery = tableQuery('students')
                .select('deleted_at')
                .eq(keyColumn, id)
                .not('deleted_at', 'is', null);

            if (ownerColumn && userId) {
                selectQuery = selectQuery.eq(ownerColumn, userId);
            }

            const { data: studentRows, error: selectError } = await selectQuery;
            if (selectError) throw selectError;
            studentDeletedAt = (studentRows?.[0]?.deleted_at as string | null) ?? null;
        }

        let updateQuery = tableQuery(entity)
            .update({ deleted_at: null })
            .eq(keyColumn, id)
            .not('deleted_at', 'is', null);

        if (ownerColumn && userId) {
            updateQuery = updateQuery.eq(ownerColumn, userId);
        }

        const { error } = await updateQuery;
        if (error) throw error;

        if (entity === 'students') {
            await cascadeStudentRestore([id], studentDeletedAt, userId);
        }

        return { success: true };
    } catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to restore'
        };
    }
}

/**
 * Restore multiple soft-deleted records
 */
export async function restoreBulk(
    entity: SoftDeleteEntity,
    ids: string[],
    userId?: string
): Promise<RestoreResult> {
    try {
        const keyColumn = ENTITY_KEY_COLUMN[entity];
        const ownerColumn = ENTITY_OWNER_COLUMN[entity];

        const studentDeletedGroups = new Map<string, string[]>();
        if (entity === 'students' && ids.length > 0) {
            let selectQuery = tableQuery('students')
                .select('id, deleted_at')
                .in(keyColumn, ids)
                .not('deleted_at', 'is', null);

            if (ownerColumn && userId) {
                selectQuery = selectQuery.eq(ownerColumn, userId);
            }

            const { data: studentRows, error: selectError } = await selectQuery;
            if (selectError) throw selectError;

            for (const row of studentRows || []) {
                const rowId = row.id as string | undefined;
                const rowDeletedAt = row.deleted_at as string | null | undefined;
                if (rowId && rowDeletedAt) {
                    const group = studentDeletedGroups.get(rowDeletedAt) || [];
                    group.push(rowId);
                    studentDeletedGroups.set(rowDeletedAt, group);
                }
            }
        }

        let updateQuery = tableQuery(entity)
            .update({ deleted_at: null })
            .in(keyColumn, ids)
            .not('deleted_at', 'is', null);

        if (ownerColumn && userId) {
            updateQuery = updateQuery.eq(ownerColumn, userId);
        }

        const { error } = await updateQuery;
        if (error) throw error;

        if (entity === 'students' && studentDeletedGroups.size > 0) {
            await Promise.all(
                Array.from(studentDeletedGroups.entries()).map(([deletedAt, groupIds]) =>
                    cascadeStudentRestore(groupIds, deletedAt, userId)
                )
            );
        }

        return { success: true };
    } catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to bulk restore'
        };
    }
}

/**
 * Permanently delete a record (removes from database)
 */
export async function permanentDelete(
    entity: SoftDeleteEntity,
    id: string,
    userId?: string
): Promise<{ success: boolean; error?: string }> {
    try {
        const keyColumn = ENTITY_KEY_COLUMN[entity];
        const ownerColumn = ENTITY_OWNER_COLUMN[entity];

        let deleteQuery = tableQuery(entity)
            .delete()
            .eq(keyColumn, id)
            .not('deleted_at', 'is', null);

        if (ownerColumn && userId) {
            deleteQuery = deleteQuery.eq(ownerColumn, userId);
        }

        const { error } = await deleteQuery;

        if (error) throw error;

        return { success: true };
    } catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to permanently delete'
        };
    }
}

/**
 * Kolom owner (pemilik record) per entity untuk trash view.
 */
export const ENTITY_OWNER_COLUMN: Readonly<Record<SoftDeleteEntity, string | null>> = {
    students: 'user_id',
    classes: 'user_id',
    attendance: 'user_id',
    violations: 'user_id',
    quiz_points: 'user_id',
    academic_records: 'user_id',
    tasks: 'user_id',
    reports: 'user_id',
    schedules: 'user_id',
    communications: 'user_id',
    // homework & announcements: tidak punya kolom user_id (global/sekolah) → skip
    homework: null,
    extracurriculars: 'user_id',
    student_extracurriculars: 'user_id',
    extracurricular_attendance: 'user_id',
    extracurricular_grades: 'user_id',
    extracurricular_students: 'user_id',
    student_achievements: 'user_id',
    student_development_analyses: 'user_id',
    attitude_records: 'user_id',
    school_info: 'user_id',
    announcements: null,
    academic_years: 'user_id',
    semesters: 'user_id',
    user_settings: 'user_id',
    ph_schedules: 'created_by',
};

/**
 * Get all soft-deleted items for trash view (paginated with .range() loop)
 */
export async function getDeletedItems(
    entity: SoftDeleteEntity,
    userId: string
): Promise<DeletedItem[]> {
    const ownerColumn = ENTITY_OWNER_COLUMN[entity];
    if (!ownerColumn) {
        return [];
    }

    const allRows: AnyRow[] = [];
    let offset = 0;

    while (true) {
        let query = tableQuery(entity)
            .select('*')
            .eq(ownerColumn, userId)
            .not('deleted_at', 'is', null)
            .order('deleted_at', { ascending: false });

        const hasRange = typeof query.range === 'function';
        if (hasRange) {
            query = query.range!(offset, offset + PAGE_SIZE - 1);
        }

        const { data, error } = await query;

        if (error) {
            logger.error(`Failed to get deleted ${entity}`, error instanceof Error ? error : 'SoftDelete', error);
            throw new Error(`Failed to get deleted ${entity}: ${error.message}`);
        }

        const rows = data || [];
        allRows.push(...rows);

        if (!hasRange || rows.length < PAGE_SIZE) {
            break;
        }
        offset += PAGE_SIZE;
    }

    const now = new Date();
    const RETENTION_DAYS = 30;

    return allRows
        .filter((item) => item.deleted_at !== null)
        .map((item) => {
            const deletedAt = new Date(item.deleted_at as string);
            const daysSinceDelete = Math.floor((now.getTime() - deletedAt.getTime()) / (1000 * 60 * 60 * 24));
            const daysRemaining = Math.max(0, RETENTION_DAYS - daysSinceDelete);

            return {
                id: item[ENTITY_KEY_COLUMN[entity]] as string,
                entity,
                deletedAt: item.deleted_at as string,
                daysRemaining,
                data: item,
            };
        });
}

export const ALL_SOFT_DELETE_ENTITIES: SoftDeleteEntity[] = [
    'students', 'classes', 'attendance', 'tasks',
    'violations', 'quiz_points', 'academic_records',
    'reports', 'schedules', 'communications', 'homework',
    'extracurriculars', 'student_extracurriculars',
    'extracurricular_attendance', 'extracurricular_grades',
    'extracurricular_students', 'student_achievements',
    'student_development_analyses', 'attitude_records', 'school_info',
    'announcements', 'academic_years', 'semesters', 'user_settings',
    'ph_schedules',
];

export async function getAllDeletedItems(userId: string): Promise<DeletedItem[]> {
    const results = await Promise.all(
        ALL_SOFT_DELETE_ENTITIES.map(entity => getDeletedItems(entity, userId))
    );

    return results
        .flat()
        .sort((a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime());
}

/**
 * Kolom kunci (primary key) per entity.
 */
export const ENTITY_KEY_COLUMN: Readonly<Record<SoftDeleteEntity, string>> = {
    students: 'id',
    classes: 'id',
    attendance: 'id',
    violations: 'id',
    quiz_points: 'id',
    academic_records: 'id',
    tasks: 'id',
    reports: 'id',
    schedules: 'id',
    communications: 'id',
    homework: 'id',
    extracurriculars: 'id',
    student_extracurriculars: 'id',
    extracurricular_attendance: 'id',
    extracurricular_grades: 'id',
    extracurricular_students: 'id',
    student_achievements: 'id',
    student_development_analyses: 'id',
    attitude_records: 'id',
    school_info: 'id',
    announcements: 'id',
    academic_years: 'id',
    semesters: 'id',
    user_settings: 'user_id',
    ph_schedules: 'id',
};

export async function cleanupExpired(userId?: string): Promise<{
    success: boolean;
    deletedCounts: Record<string, number>;
    error?: string;
}> {
    const RETENTION_DAYS = 30;
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - RETENTION_DAYS);
    const cutoffISO = cutoffDate.toISOString();

    const deletedCounts: Record<string, number> = Object.fromEntries(
        ALL_SOFT_DELETE_ENTITIES.map(e => [e, 0])
    );
    const failedTables: string[] = [];

    try {
        for (const entity of ALL_SOFT_DELETE_ENTITIES) {
            const ownerColumn = ENTITY_OWNER_COLUMN[entity];
            if (!ownerColumn) {
                // Skip global/null-owner tables (homework, announcements)
                continue;
            }

            const keyColumn = ENTITY_KEY_COLUMN[entity];

            let selectQuery = tableQuery(entity)
                .select(keyColumn)
                .lt('deleted_at', cutoffISO);

            if (userId) {
                selectQuery = selectQuery.eq(ownerColumn, userId);
            }

            const { data: itemsToDelete, error: selectError } = await selectQuery;

            if (selectError) {
                logger.error(`Failed to query ${entity}`, new Error(selectError.message || 'Query failed'));
                failedTables.push(`${entity}: ${selectError.message}`);
                continue;
            }

            if (!itemsToDelete || itemsToDelete.length === 0) {
                continue;
            }

            const keys = itemsToDelete.map((item) => item[keyColumn] as string);
            let deleteQuery = tableQuery(entity)
                .delete()
                .in(keyColumn, keys)
                .not('deleted_at', 'is', null);

            if (userId) {
                deleteQuery = deleteQuery.eq(ownerColumn, userId);
            }

            const { error: deleteError } = await deleteQuery;

            if (deleteError) {
                logger.error(`Failed to delete ${entity}`, new Error(deleteError.message || 'Delete failed'));
                failedTables.push(`${entity}: ${deleteError.message}`);
                continue;
            }

            deletedCounts[entity] = keys.length;
        }

        if (failedTables.length > 0) {
            return {
                success: false,
                deletedCounts,
                error: `Gagal membersihkan sebagian tabel: ${failedTables.join(' | ')}`,
            };
        }

        return { success: true, deletedCounts };
    } catch (error) {
        return {
            success: false,
            deletedCounts,
            error: error instanceof Error ? error.message : 'Failed to cleanup expired records'
        };
    }
}

export default {
    softDelete,
    softDeleteBulk,
    restore,
    restoreBulk,
    permanentDelete,
    getDeletedItems,
    getAllDeletedItems,
    cleanupExpired,
};
