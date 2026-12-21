import React, { useState, useEffect, useCallback } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';
import { ClockIcon, UsersIcon, EditIcon, PlusIcon, TrashIcon } from '../Icons';
import { AuditLog, getAuditLogs, getUserActivityLogs } from '../../services/gradeService';

interface AuditLogViewerProps {
    isOpen: boolean;
    onClose: () => void;
    tableName?: string;
    recordId?: string;
    title?: string;
    showUserLogs?: boolean;
}

const INTERNAL_AUDIT_KEYS = new Set([
    'id',
    'user_id',
    'school_id',
    'created_at',
    'updated_at',
    'deleted_at',
]);

/** Stable deep equality check via sorted-key JSON serialization. */
function stableStringify(value: unknown): string {
    if (value === null || value === undefined) return String(value);
    if (typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) {
        return `[${value.map(stableStringify).join(',')}]`;
    }
    const obj = value as Record<string, unknown>;
    const sortedKeys = Object.keys(obj).sort();
    return `{${sortedKeys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

function areValuesEqual(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) return true;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
        return false;
    }
    return stableStringify(a) === stableStringify(b);
}

function formatAuditValue(value: unknown): string {
    if (value === undefined) return '(tidak ada)';
    if (value === null) return '-';
    if (typeof value === 'object') {
        try {
            return JSON.stringify(value);
        } catch {
            return String(value);
        }
    }
    return String(value);
}

function formatFieldLabel(key: string): string {
    return key.replace(/_/g, ' ');
}

function getVisibleEntries(data: Record<string, unknown>): Array<[string, unknown]> {
    return Object.entries(data).filter(
        ([key]) => !INTERNAL_AUDIT_KEYS.has(key)
    );
}

/**
 * Component to view audit logs / changelog
 */
export const AuditLogViewer: React.FC<AuditLogViewerProps> = ({
    isOpen,
    onClose,
    tableName = 'academic_records',
    recordId,
    title = 'Riwayat Perubahan',
    showUserLogs = false,
}) => {
    const [logs, setLogs] = useState<AuditLog[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const fetchLogs = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const data = showUserLogs
                ? await getUserActivityLogs(50)
                : await getAuditLogs(tableName, recordId, 50);
            setLogs(data);
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Gagal memuat riwayat perubahan.';
            console.error('Failed to fetch audit logs:', err);
            setError(message);
            setLogs([]);
        } finally {
            setLoading(false);
        }
    }, [showUserLogs, tableName, recordId]);

    useEffect(() => {
        if (isOpen) {
            fetchLogs();
        }
    }, [isOpen, fetchLogs]);

    const formatDate = (dateStr: string) => {
        const date = new Date(dateStr);
        return date.toLocaleDateString('id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    };

    const getActionIcon = (action: string) => {
        switch (action) {
            case 'INSERT':
                return <PlusIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
            case 'UPDATE':
                return <EditIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
            case 'DELETE':
                return <TrashIcon className="w-4 h-4 text-red-600 dark:text-red-400" />;
            default:
                return <ClockIcon className="w-4 h-4 text-gray-600 dark:text-gray-400" />;
        }
    };

    const getActionLabel = (action: string) => {
        switch (action) {
            case 'INSERT':
                return 'Ditambahkan';
            case 'UPDATE':
                return 'Diubah';
            case 'DELETE':
                return 'Dihapus';
            default:
                return action;
        }
    };

    const getUpdateChanges = (log: AuditLog): Record<string, { old: unknown; new: unknown }> => {
        const changes: Record<string, { old: unknown; new: unknown }> = {};
        const oldData = log.old_data || {};
        const newData = log.new_data || {};
        const allKeys = new Set([...Object.keys(oldData), ...Object.keys(newData)]);

        allKeys.forEach((key) => {
            const oldVal = oldData[key];
            const newVal = newData[key];
            if (!areValuesEqual(oldVal, newVal)) {
                changes[key] = { old: oldVal, new: newVal };
            }
        });

        return changes;
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={title}>
            <div className="space-y-4 max-h-[60vh] overflow-y-auto">
                {loading ? (
                    <div className="flex items-center justify-center py-8">
                        <div className="w-8 h-8 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
                    </div>
                ) : error ? (
                    <div className="text-center py-8 px-4 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30">
                        <p className="text-sm font-medium text-red-700 dark:text-red-300 mb-3">
                            {error}
                        </p>
                        <Button
                            variant="outline"
                            onClick={fetchLogs}
                            className="min-h-[44px] border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-300"
                        >
                            Coba Lagi
                        </Button>
                    </div>
                ) : logs.length === 0 ? (
                    <div className="text-center py-8 text-gray-600 dark:text-gray-400">
                        <ClockIcon className="w-12 h-12 mx-auto mb-3 opacity-50" />
                        <p>Belum ada riwayat perubahan</p>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {logs.map((log) => (
                            <div
                                key={log.id}
                                className="p-4 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700"
                            >
                                {/* Header */}
                                <div className="flex items-center justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-2">
                                        {getActionIcon(log.action)}
                                        <span className="font-medium text-gray-900 dark:text-gray-100">
                                            {getActionLabel(log.action)}
                                        </span>
                                    </div>
                                    <span className="text-xs text-gray-600 dark:text-gray-400">
                                        {formatDate(log.created_at)}
                                    </span>
                                </div>

                                {/* User info */}
                                <div className="flex items-center gap-1 text-sm text-gray-600 dark:text-gray-400 mb-3">
                                    <UsersIcon className="w-3 h-3" />
                                    <span>{log.user_email || 'Unknown user'}</span>
                                </div>

                                {/* Changes */}
                                {log.action === 'UPDATE' && (() => {
                                    const entries = Object.entries(getUpdateChanges(log));
                                    if (entries.length === 0) {
                                        return (
                                            <p className="text-xs text-gray-600 dark:text-gray-400 italic">
                                                Tidak ada perbedaan nilai yang terdeteksi.
                                            </p>
                                        );
                                    }
                                    return (
                                        <div className="space-y-1">
                                            {entries.map(([key, value]) => (
                                                <div key={key} className="text-sm break-words">
                                                    <span className="text-gray-600 dark:text-gray-400 capitalize">
                                                        {formatFieldLabel(key)}:{' '}
                                                    </span>
                                                    <span className="text-red-700 dark:text-red-400 line-through">
                                                        {formatAuditValue(value.old)}
                                                    </span>
                                                    <span className="mx-1 text-gray-500">→</span>
                                                    <span className="text-emerald-700 dark:text-emerald-400">
                                                        {formatAuditValue(value.new)}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    );
                                })()}

                                {log.action === 'INSERT' && log.new_data && (() => {
                                    const entries = getVisibleEntries(log.new_data);
                                    return entries.length > 0 ? (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-sm text-gray-700 dark:text-gray-300">
                                            {entries.slice(0, 6).map(([key, val]) => (
                                                <div key={key} className="break-words">
                                                    <span className="text-gray-600 dark:text-gray-400 capitalize">
                                                        {formatFieldLabel(key)}:{' '}
                                                    </span>
                                                    <strong>{formatAuditValue(val)}</strong>
                                                </div>
                                            ))}
                                        </div>
                                    ) : null;
                                })()}

                                {log.action === 'DELETE' && log.old_data && (() => {
                                    const entries = getVisibleEntries(log.old_data);
                                    return entries.length > 0 ? (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-sm text-red-700 dark:text-red-400">
                                            {entries.slice(0, 6).map(([key, val]) => (
                                                <div key={key} className="break-words">
                                                    <span className="capitalize opacity-80">
                                                        {formatFieldLabel(key)}:{' '}
                                                    </span>
                                                    <strong>{formatAuditValue(val)}</strong>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="text-sm text-red-700 dark:text-red-400">
                                            Data dihapus
                                        </div>
                                    );
                                })()}
                            </div>
                        ))}
                    </div>
                )}

                {/* Footer */}
                <div className="flex justify-end pt-4 border-t border-gray-200 dark:border-gray-700">
                    <Button variant="ghost" onClick={onClose} className="min-h-[44px]">
                        Tutup
                    </Button>
                </div>
            </div>
        </Modal>
    );
};

/**
 * Compact inline changelog badge
 */
export const ChangelogBadge: React.FC<{
    onClick: () => void;
    changeCount?: number;
}> = ({ onClick, changeCount }) => (
    <button
        type="button"
        onClick={onClick}
        className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 px-3 py-2 sm:px-2 sm:py-1 text-xs font-medium text-gray-600 dark:text-gray-300 hover:text-brand-600 dark:hover:text-brand-400
                   bg-gray-100 dark:bg-gray-800 rounded-lg hover:bg-brand-50 dark:hover:bg-brand-900/20 transition-colors"
    >
        <ClockIcon className="w-3.5 h-3.5" />
        Riwayat
        {changeCount !== undefined && changeCount > 0 && (
            <span className="px-1.5 py-0.5 bg-brand-600 text-white rounded-full text-[11px]">
                {changeCount}
            </span>
        )}
    </button>
);

export default AuditLogViewer;
