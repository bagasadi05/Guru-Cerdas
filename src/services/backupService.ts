/**
 * Backup and Restore Service
 *
 * This module provides functionality for exporting and importing complete database backups
 * for the Portal Guru application. Backups include all user data across multiple tables
 * and can be used for data migration, disaster recovery, or archival purposes.
 *
 * Backups are exported as JSON files with versioning support for future compatibility.
 *
 * @module services/backupService
 * @since 1.0.0
 */

import { supabase } from './supabase';
import { Database } from './database.types';

/**
 * Structure of a complete database backup.
 *
 * Scope & metadata table exclusion:
 * Backups only include teacher-owned operational tables listed in `BACKUP_TABLES`.
 * Global/system and device-scoped metadata tables are intentionally excluded so
 * restoring a backup cannot overwrite school-wide or security state:
 * - `user_roles`, `school_info`, `academic_years`, `semesters` (global/admin metadata)
 * - `user_settings`, `user_notification_preferences`, `push_subscriptions` (account/device preferences)
 */
type BackupData = {
    version: number;
    timestamp: number;
    data: {
        students: Database['public']['Tables']['students']['Row'][];
        classes: Database['public']['Tables']['classes']['Row'][];
        attendance: Database['public']['Tables']['attendance']['Row'][];
        academic_records: Database['public']['Tables']['academic_records']['Row'][];
        violations: Database['public']['Tables']['violations']['Row'][];
        quiz_points: Database['public']['Tables']['quiz_points']['Row'][];
        reports: Database['public']['Tables']['reports']['Row'][];
        tasks: Database['public']['Tables']['tasks']['Row'][];
        schedules: Database['public']['Tables']['schedules']['Row'][];
    };
};

/**
 * Validation result for backup file
 */
export type ValidationResult = {
    isValid: boolean;
    errors: string[];
    warnings: string[];
    preview?: {
        table: string;
        count: number;
    }[];
};

export const BACKUP_VERSION = 2;
const EXPORT_PAGE_SIZE = 1000;
export const MAX_BACKUP_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_ROW_ERRORS_PER_TABLE = 5;

const BACKUP_TABLES: readonly (keyof BackupData['data'])[] = [
    'students',
    'classes',
    'attendance',
    'academic_records',
    'violations',
    'quiz_points',
    'reports',
    'tasks',
    'schedules',
];

/**
 * Required non-null fields per table matching Supabase Insert schema
 * (excluding `user_id`, which is checked/scoped during restore).
 */
const REQUIRED_FIELDS: Record<keyof BackupData['data'], readonly string[]> = {
    students: ['name'],
    classes: ['name'],
    attendance: ['date', 'status', 'student_id'],
    academic_records: ['notes', 'score', 'student_id', 'subject'],
    violations: ['date', 'description', 'points', 'student_id'],
    quiz_points: ['max_points', 'points', 'quiz_date', 'quiz_name', 'student_id'],
    reports: ['date', 'notes', 'student_id', 'title'],
    tasks: ['title'],
    schedules: ['class_id', 'day', 'end_time', 'start_time', 'subject'],
};

const LIVE_COLUMNS: Record<keyof BackupData['data'], readonly string[]> = {
    students: [
        'access_code', 'avatar_url', 'birth_date', 'class_id', 'created_at',
        'deleted_at', 'gender', 'graduation_year', 'id', 'last_class_name',
        'name', 'nis', 'nisn', 'parent_name', 'parent_phone', 'status', 'user_id',
    ],
    classes: [
        'academic_year', 'created_at', 'deleted_at', 'grade_level', 'id',
        'is_archived', 'name', 'updated_at', 'user_id', 'wali_kelas_id',
    ],
    attendance: [
        'created_at', 'date', 'deleted_at', 'id', 'notes',
        'official_at', 'official_by', 'official_status', 'semester_id',
        'status', 'student_id', 'teacher_id', 'teacher_status', 'user_id',
    ],
    academic_records: [
        'assessment_name', 'created_at', 'deleted_at', 'id', 'notes',
        'score', 'semester_id', 'student_id', 'subject', 'user_id', 'version',
    ],
    violations: [
        'context_notes', 'created_at', 'date', 'deleted_at', 'description',
        'evidence_url', 'follow_up_notes', 'follow_up_status', 'id',
        'parent_notified', 'parent_notified_at', 'points', 'semester_id',
        'severity', 'student_id', 'type', 'user_id',
    ],
    quiz_points: [
        'category', 'created_at', 'deleted_at', 'id', 'is_used',
        'max_points', 'points', 'quiz_date', 'quiz_name', 'semester_id',
        'student_id', 'subject', 'used_at', 'used_for_subject', 'user_id',
    ],
    reports: [
        'attachment_url', 'category', 'created_at', 'date', 'deleted_at',
        'id', 'notes', 'student_id', 'tags', 'title', 'user_id',
    ],
    tasks: [
        'class_id', 'completed', 'created_at', 'deleted_at', 'description',
        'due_date', 'id', 'status', 'title', 'updated_at', 'user_id',
    ],
    schedules: [
        'class_id', 'created_at', 'day', 'deleted_at', 'end_time',
        'id', 'reminded', 'room', 'start_time', 'subject', 'updated_at', 'user_id',
    ],
};

function getLocalDateString(date: Date = new Date()): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function sanitizeFilename(filename: string): string {
    const cleaned = filename.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
    return cleaned || `portal-guru-backup-${getLocalDateString()}.json`;
}

async function fetchAllUserRows<T>(table: keyof BackupData['data'], userId: string): Promise<T[]> {
    const rows: T[] = [];
    let offset = 0;

    while (true) {
        const { data, error } = await (supabase.from(table) as any)
            .select('*')
            .eq('user_id', userId)
            .range(offset, offset + EXPORT_PAGE_SIZE - 1);

        if (error) {
            throw new Error(`Export failed on ${table}: ${error.message}`);
        }

        const page = (data || []) as T[];
        rows.push(...page);

        if (page.length < EXPORT_PAGE_SIZE) {
            break;
        }
        offset += EXPORT_PAGE_SIZE;
    }

    return rows;
}

const sanitizeRowsForTable = <T extends Record<string, unknown>>(
    table: keyof BackupData['data'],
    rows: T[],
    userId: string
): T[] => {
    const allowedColumns = LIVE_COLUMNS[table];
    return rows.map((row) => {
        const sanitized = Object.fromEntries(
            Object.entries(row).filter(([key]) => allowedColumns.includes(key))
        );
        return { ...sanitized, user_id: userId } as unknown as T;
    });
};

/**
 * Validate backup file structure before import.
 *
 * @param data Parsed JSON backup payload
 * @param currentUserId Optional authenticated user ID to detect cross-account rows upfront
 */
export const validateBackup = (data: unknown, currentUserId?: string): ValidationResult => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const preview: { table: string; count: number }[] = [];

    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return { isValid: false, errors: ['File backup tidak valid: bukan objek JSON'], warnings };
    }

    const backup = data as Partial<BackupData>;

    if (backup.version === undefined || backup.version === null) {
        errors.push('File backup tidak memiliki informasi versi');
    } else if (typeof backup.version !== 'number' || !Number.isInteger(backup.version) || backup.version < 1) {
        errors.push(`Versi file backup tidak valid (${String(backup.version)})`);
    } else if (backup.version > BACKUP_VERSION) {
        errors.push(
            `Versi backup (${backup.version}) lebih baru dari versi yang didukung (${BACKUP_VERSION}). Perbarui aplikasi sebelum memulihkan.`
        );
    } else if (backup.version < BACKUP_VERSION) {
        warnings.push(`Versi backup (${backup.version}) lebih lama dari versi saat ini (${BACKUP_VERSION})`);
    }

    if (backup.timestamp === undefined || backup.timestamp === null) {
        warnings.push('File backup tidak memiliki timestamp');
    } else if (typeof backup.timestamp !== 'number' || !Number.isFinite(backup.timestamp) || backup.timestamp <= 0) {
        warnings.push('Format timestamp backup tidak valid');
    }

    if (!backup.data || typeof backup.data !== 'object' || Array.isArray(backup.data)) {
        errors.push('File backup tidak memiliki data');
    } else {
        const knownTables = new Set<string>(BACKUP_TABLES);
        const extraTables = Object.keys(backup.data).filter((key) => !knownTables.has(key));
        if (extraTables.length > 0) {
            warnings.push(
                `Tabel tidak dikenal atau metadata yang dikecualikan akan diabaikan saat pemulihan: ${extraTables.join(', ')}`
            );
        }

        BACKUP_TABLES.forEach((table) => {
            const tableData = (backup.data as Record<string, unknown>)[table];
            if (tableData === undefined || tableData === null) {
                return;
            }
            if (!Array.isArray(tableData)) {
                errors.push(`Data ${table} harus berupa array`);
                return;
            }
            if (tableData.length === 0) {
                return;
            }

            const seenIds = new Set<string>();
            const requiredFields = REQUIRED_FIELDS[table];
            let tableErrorCount = 0;
            let suppressedErrorCount = 0;
            let userMismatchCount = 0;
            let duplicateIdCount = 0;

            const pushTableError = (msg: string) => {
                if (tableErrorCount < MAX_ROW_ERRORS_PER_TABLE) {
                    errors.push(msg);
                    tableErrorCount++;
                } else {
                    suppressedErrorCount++;
                }
            };

            tableData.forEach((rawRow, idx) => {
                if (!rawRow || typeof rawRow !== 'object' || Array.isArray(rawRow)) {
                    pushTableError(`Baris ${idx + 1} pada ${table} tidak valid (harus berupa objek)`);
                    return;
                }

                const row = rawRow as Record<string, unknown>;

                if (Object.prototype.hasOwnProperty.call(row, 'id') && row.id !== undefined && row.id !== null) {
                    if ((typeof row.id !== 'string' && typeof row.id !== 'number') || String(row.id).trim() === '') {
                        pushTableError(`Baris ${idx + 1} pada ${table} memiliki kolom id tidak valid`);
                    } else {
                        const normalizedId = String(row.id);
                        if (seenIds.has(normalizedId)) {
                            duplicateIdCount++;
                            if (duplicateIdCount <= MAX_ROW_ERRORS_PER_TABLE) {
                                pushTableError(`ID duplikat "${normalizedId}" ditemukan pada tabel ${table} (baris ${idx + 1})`);
                            }
                        } else {
                            seenIds.add(normalizedId);
                        }
                    }
                }

                for (const field of requiredFields) {
                    const value = row[field];
                    const isEmptyString = field !== 'notes' && typeof value === 'string' && value.trim() === '';
                    if (value === undefined || value === null || isEmptyString) {
                        pushTableError(`Baris ${idx + 1} pada ${table} kehilangan field wajib "${field}"`);
                    }
                }

                if (
                    currentUserId
                    && Object.prototype.hasOwnProperty.call(row, 'user_id')
                    && row.user_id !== undefined
                    && row.user_id !== null
                    && row.user_id !== ''
                    && row.user_id !== currentUserId
                ) {
                    userMismatchCount++;
                }
            });

            if (duplicateIdCount > MAX_ROW_ERRORS_PER_TABLE) {
                errors.push(`Tabel ${table} memiliki total ${duplicateIdCount} ID duplikat`);
            }
            if (suppressedErrorCount > 0) {
                errors.push(`Tabel ${table} memiliki ${suppressedErrorCount} kesalahan validasi baris tambahan`);
            }
            if (userMismatchCount > 0) {
                errors.push(
                    `Data ${table} memiliki ${userMismatchCount} baris milik pengguna lain (user_id tidak cocok)`
                );
            }

            preview.push({ table, count: tableData.length });
        });
    }

    return {
        isValid: errors.length === 0,
        errors,
        warnings,
        preview,
    };
};

/**
 * Download backup file directly
 */
export const downloadBackup = (blob: Blob, filename?: string): void => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = sanitizeFilename(
        filename || `portal-guru-backup-${getLocalDateString()}.json`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};

/**
 * Exports a complete backup of all user data to a JSON file.
 */
export const exportBackup = async (userId: string): Promise<Blob> => {
    const [
        students,
        classes,
        attendance,
        academic_records,
        violations,
        quiz_points,
        reports,
        tasks,
        schedules,
    ] = await Promise.all([
        fetchAllUserRows<Database['public']['Tables']['students']['Row']>('students', userId),
        fetchAllUserRows<Database['public']['Tables']['classes']['Row']>('classes', userId),
        fetchAllUserRows<Database['public']['Tables']['attendance']['Row']>('attendance', userId),
        fetchAllUserRows<Database['public']['Tables']['academic_records']['Row']>('academic_records', userId),
        fetchAllUserRows<Database['public']['Tables']['violations']['Row']>('violations', userId),
        fetchAllUserRows<Database['public']['Tables']['quiz_points']['Row']>('quiz_points', userId),
        fetchAllUserRows<Database['public']['Tables']['reports']['Row']>('reports', userId),
        fetchAllUserRows<Database['public']['Tables']['tasks']['Row']>('tasks', userId),
        fetchAllUserRows<Database['public']['Tables']['schedules']['Row']>('schedules', userId),
    ]);

    const backupData: BackupData = {
        version: BACKUP_VERSION,
        timestamp: Date.now(),
        data: {
            students,
            classes,
            attendance,
            academic_records,
            violations,
            quiz_points,
            reports,
            tasks,
            schedules,
        },
    };

    const jsonString = JSON.stringify(backupData, null, 2);
    return new Blob([jsonString], { type: 'application/json' });
};

/**
 * Imports and restores data from a backup file.
 */
export const importBackup = async (file: File, userId: string): Promise<void> => {
    if (file.size > MAX_BACKUP_FILE_SIZE_BYTES) {
        throw new Error('Ukuran file backup melebihi batas maksimum 25 MB.');
    }

    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const json = e.target?.result as string;
                if (!json) throw new Error('File backup kosong');
                if (json.length > MAX_BACKUP_FILE_SIZE_BYTES) {
                    throw new Error('Isi file backup melebihi batas maksimum 25 MB.');
                }

                const parsed: unknown = JSON.parse(json);
                const validation = validateBackup(parsed, userId);
                if (!validation.isValid) {
                    throw new Error(`Validasi backup gagal: ${validation.errors.join('; ')}`);
                }

                const backup = parsed as BackupData;

                const scopeUserId = <T extends Record<string, any>>(rows: T[]): T[] => {
                    let mismatch = false;
                    for (const row of rows) {
                        if (!row || typeof row !== 'object') continue;
                        if (Object.prototype.hasOwnProperty.call(row, 'user_id')) {
                            const rowUserId = row.user_id;
                            if (rowUserId && rowUserId !== userId) {
                                mismatch = true;
                                break;
                            }
                        }
                    }

                    if (mismatch) {
                        throw new Error('Backup user_id does not match the current user.');
                    }

                    return rows.map(row => {
                        if (!row || typeof row !== 'object') return row;
                        return { ...row, user_id: userId };
                    });
                };

                const scopedClasses = sanitizeRowsForTable('classes', scopeUserId(backup.data.classes || []), userId);
                const scopedStudents = sanitizeRowsForTable('students', scopeUserId(backup.data.students || []), userId);
                const scopedAttendance = sanitizeRowsForTable('attendance', scopeUserId(backup.data.attendance || []), userId);
                const scopedAcademicRecords = sanitizeRowsForTable('academic_records', scopeUserId(backup.data.academic_records || []), userId);
                const scopedViolations = sanitizeRowsForTable('violations', scopeUserId(backup.data.violations || []), userId);
                const scopedQuizPoints = sanitizeRowsForTable('quiz_points', scopeUserId(backup.data.quiz_points || []), userId);
                const scopedReports = sanitizeRowsForTable('reports', scopeUserId(backup.data.reports || []), userId);
                const scopedTasks = sanitizeRowsForTable('tasks', scopeUserId(backup.data.tasks || []), userId);
                const scopedSchedules = sanitizeRowsForTable('schedules', scopeUserId(backup.data.schedules || []), userId);

                // 1. Upsert Classes
                if (scopedClasses.length > 0) {
                    const { error } = await supabase.from('classes').upsert(scopedClasses);
                    if (error) throw new Error(`Gagal memulihkan tabel classes: ${error.message}`);
                }

                // 2. Upsert Students
                if (scopedStudents.length > 0) {
                    const { error } = await supabase.from('students').upsert(scopedStudents);
                    if (error) throw new Error(`Gagal memulihkan tabel students: ${error.message}`);
                }

                // 3. Upsert dependent records in parallel and surface ALL partial failures
                const tasks: Array<{ table: string; promise: PromiseLike<{ error: { message: string } | null }> }> = [];
                if (scopedAttendance.length > 0) tasks.push({ table: 'attendance', promise: supabase.from('attendance').upsert(scopedAttendance) });
                if (scopedAcademicRecords.length > 0) tasks.push({ table: 'academic_records', promise: supabase.from('academic_records').upsert(scopedAcademicRecords) });
                if (scopedViolations.length > 0) tasks.push({ table: 'violations', promise: supabase.from('violations').upsert(scopedViolations) });
                if (scopedQuizPoints.length > 0) tasks.push({ table: 'quiz_points', promise: supabase.from('quiz_points').upsert(scopedQuizPoints) });
                if (scopedReports.length > 0) tasks.push({ table: 'reports', promise: supabase.from('reports').upsert(scopedReports) });
                if (scopedTasks.length > 0) tasks.push({ table: 'tasks', promise: supabase.from('tasks').upsert(scopedTasks) });
                if (scopedSchedules.length > 0) tasks.push({ table: 'schedules', promise: supabase.from('schedules').upsert(scopedSchedules) });

                const results = await Promise.allSettled(tasks.map(t => t.promise));
                const failedMessages: string[] = [];

                results.forEach((result, idx) => {
                    const table = tasks[idx].table;
                    if (result.status === 'rejected') {
                        const msg = result.reason instanceof Error ? result.reason.message : String(result.reason);
                        failedMessages.push(`${table}: ${msg}`);
                    } else if (result.value.error) {
                        failedMessages.push(`${table}: ${result.value.error.message}`);
                    }
                });

                if (failedMessages.length > 0) {
                    throw new Error(`Pemulihan sebagian gagal (${failedMessages.length} tabel): ${failedMessages.join(' | ')}`);
                }

                resolve();
            } catch (err) {
                reject(err);
            }
        };
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsText(file);
    });
};
