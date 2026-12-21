import React, { useMemo, useState } from 'react';
import {
    Activity,
    AlertCircle,
    ChevronDown,
    ChevronUp,
    Download,
    RefreshCw,
    Search,
    Loader2,
} from 'lucide-react';
import { AuditLog } from './types';
import { LOG_PAGE_SIZE } from './constants';
import { schoolDate } from '../../../utils/reminderDates';

interface ActivityLogsTabProps {
    activityLogs: AuditLog[];
    logsLoading: boolean;
    logSearchTerm: string;
    setLogSearchTerm: (term: string) => void;
    logPage: number;
    setLogPage: React.Dispatch<React.SetStateAction<number>>;
    logTotal: number;
    fetchActivityLogs: () => Promise<void>;
    error?: string | null;
    onRetry?: () => void;
}

const KNOWN_ACTIONS = ['INSERT', 'UPDATE', 'UPDATE_ROLE', 'DELETE', 'SOFT_DELETE', 'RESTORE'];

/**
 * Prevents CSV formula injection in Excel / Google Sheets by prefixing cells
 * that start with =, +, -, @, tab, or carriage return with a single quote.
 */
const sanitizeCsvCell = (value: unknown): string => {
    const raw = value === null || value === undefined ? '' : String(value);
    const trimmedForCheck = raw.replace(/^\s+/, '');
    const neutralized = /^[=+\-@\t\r]/.test(raw) || /^[=+\-@]/.test(trimmedForCheck)
        ? `'${raw}`
        : raw;
    return `"${neutralized.replace(/"/g, '""')}"`;
};

const formatLogTimestamp = (iso: string): string => {
    return new Date(iso).toLocaleString('id-ID', {
        year: 'numeric',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    });
};

export const ActivityLogsTab: React.FC<ActivityLogsTabProps> = ({
    activityLogs,
    logsLoading,
    logSearchTerm,
    setLogSearchTerm,
    logPage,
    setLogPage,
    logTotal,
    fetchActivityLogs,
    error = null,
    onRetry,
}) => {
    const [actionFilter, setActionFilter] = useState<string>('ALL');
    const [tableFilter, setTableFilter] = useState<string>('ALL');
    const [expandedId, setExpandedId] = useState<string | null>(null);

    const logPageCount = Math.max(1, Math.ceil(logTotal / LOG_PAGE_SIZE));
    const logRangeStart = logTotal === 0 ? 0 : (logPage - 1) * LOG_PAGE_SIZE + 1;
    const logRangeEnd = logTotal === 0 ? 0 : Math.min(logRangeStart + activityLogs.length - 1, logTotal);

    const actionOptions = useMemo(() => {
        const set = new Set<string>(KNOWN_ACTIONS);
        activityLogs.forEach((l) => {
            if (l.action) set.add(l.action);
        });
        return Array.from(set).sort();
    }, [activityLogs]);

    const tableOptions = useMemo(() => {
        const set = new Set<string>();
        activityLogs.forEach((l) => {
            if (l.table_name) set.add(l.table_name);
        });
        return Array.from(set).sort();
    }, [activityLogs]);

    const filteredLogs = useMemo(() => {
        return activityLogs.filter((log) => {
            if (actionFilter !== 'ALL' && log.action !== actionFilter) return false;
            if (tableFilter !== 'ALL' && log.table_name !== tableFilter) return false;
            return true;
        });
    }, [activityLogs, actionFilter, tableFilter]);

    const handleExportCsv = () => {
        if (filteredLogs.length === 0) return;
        const headers = ['Waktu', 'Pengguna', 'Aksi', 'Tabel', 'Record ID', 'Old Data', 'New Data'];
        const rows = filteredLogs.map((log) => [
            sanitizeCsvCell(formatLogTimestamp(log.created_at)),
            sanitizeCsvCell(log.user_email || 'Sistem'),
            sanitizeCsvCell(log.action),
            sanitizeCsvCell(log.table_name),
            sanitizeCsvCell(log.record_id || ''),
            sanitizeCsvCell(log.old_data ? JSON.stringify(log.old_data) : ''),
            sanitizeCsvCell(log.new_data ? JSON.stringify(log.new_data) : ''),
        ]);
        const csvContent = [headers.map(sanitizeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `log-aktivitas-${schoolDate()}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    const handleRetry = () => {
        if (onRetry) {
            onRetry();
        } else {
            void fetchActivityLogs();
        }
    };

    return (
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 overflow-hidden">
            <div className="p-6 border-b border-gray-100 dark:border-gray-700">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                        <Activity size={20} className="text-brand-500" aria-hidden="true" />
                        Log Aktivitas
                    </h3>
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={handleExportCsv}
                            disabled={filteredLogs.length === 0}
                            className="flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-xl hover:bg-emerald-100 dark:hover:bg-emerald-900/40 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                        >
                            <Download size={16} aria-hidden="true" />
                            Ekspor CSV
                        </button>
                        <button
                            type="button"
                            onClick={() => void fetchActivityLogs()}
                            disabled={logsLoading}
                            className="flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl hover:bg-gray-200 dark:hover:bg-gray-600 disabled:opacity-60 transition-all"
                        >
                            <RefreshCw size={16} className={logsLoading ? 'animate-spin' : ''} aria-hidden="true" />
                            Muat Ulang
                        </button>
                    </div>
                </div>

                <div className="mt-4 flex flex-col md:flex-row gap-3">
                    <div className="flex-1 relative">
                        <label htmlFor="activity-log-search" className="sr-only">
                            Cari log, pengguna, atau tabel
                        </label>
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} aria-hidden="true" />
                        <input
                            id="activity-log-search"
                            type="text"
                            placeholder="Cari log, pengguna, atau tabel..."
                            value={logSearchTerm}
                            onChange={(e) => {
                                setLogSearchTerm(e.target.value);
                                setLogPage(1);
                            }}
                            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                        />
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3">
                        <div>
                            <label htmlFor="activity-log-action-filter" className="sr-only">
                                Filter berdasarkan aksi
                            </label>
                            <select
                                id="activity-log-action-filter"
                                value={actionFilter}
                                onChange={(e) => setActionFilter(e.target.value)}
                                className="w-full sm:w-44 min-h-[44px] px-3 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                            >
                                <option value="ALL">Semua Aksi</option>
                                {actionOptions.map((action) => (
                                    <option key={action} value={action}>
                                        {action}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="activity-log-table-filter" className="sr-only">
                                Filter berdasarkan tabel
                            </label>
                            <select
                                id="activity-log-table-filter"
                                value={tableFilter}
                                onChange={(e) => setTableFilter(e.target.value)}
                                className="w-full sm:w-48 min-h-[44px] px-3 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                            >
                                <option value="ALL">Semua Tabel</option>
                                {tableOptions.map((table) => (
                                    <option key={table} value={table}>
                                        {table}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-300 mt-3">Riwayat semua aksi admin</p>
            </div>

            {error ? (
                <div role="alert" className="p-8 text-center">
                    <div className="max-w-md mx-auto bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-2xl p-6">
                        <AlertCircle size={32} className="text-red-600 dark:text-red-400 mx-auto mb-3" aria-hidden="true" />
                        <p className="text-sm font-medium text-red-800 dark:text-red-200 mb-4">
                            {error}
                        </p>
                        <button
                            type="button"
                            onClick={handleRetry}
                            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 bg-red-600 text-white rounded-xl text-sm font-medium hover:bg-red-700 transition-colors"
                        >
                            <RefreshCw size={16} aria-hidden="true" />
                            Coba Lagi
                        </button>
                    </div>
                </div>
            ) : logsLoading ? (
                <div className="p-12 text-center">
                    <Loader2 className="w-8 h-8 animate-spin text-brand-500 mx-auto" aria-label="Memuat log aktivitas" />
                </div>
            ) : filteredLogs.length === 0 ? (
                <div className="p-12 text-center text-gray-600 dark:text-gray-300">
                    <Activity size={48} className="mx-auto mb-4 opacity-30" aria-hidden="true" />
                    <p>
                        {activityLogs.length === 0
                            ? 'Belum ada log aktivitas'
                            : 'Tidak ada log yang cocok dengan filter yang dipilih'}
                    </p>
                </div>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full" aria-label="Tabel Log Aktivitas">
                        <thead className="bg-gray-50 dark:bg-gray-900/50">
                            <tr className="text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider">
                                <th className="px-6 py-3 text-left">Waktu</th>
                                <th className="px-6 py-3 text-left">Pengguna</th>
                                <th className="px-6 py-3 text-left">Aksi</th>
                                <th className="px-6 py-3 text-left">Tabel</th>
                                <th className="px-6 py-3 text-left">Detail</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                            {filteredLogs.map((log) => {
                                const isExpanded = expandedId === log.id;
                                const hasPayload = Boolean(log.old_data || log.new_data);
                                return (
                                    <React.Fragment key={log.id}>
                                        <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/30">
                                            <td className="px-6 py-4 text-sm text-gray-600 dark:text-gray-300 whitespace-nowrap">
                                                {formatLogTimestamp(log.created_at)}
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-900 dark:text-gray-100">
                                                {log.user_email || 'Sistem'}
                                            </td>
                                            <td className="px-6 py-4">
                                                <span className={`px-2 py-1 text-xs font-semibold rounded-lg ${
                                                    log.action === 'INSERT' || log.action === 'RESTORE'
                                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
                                                        : log.action === 'UPDATE' || log.action === 'UPDATE_ROLE'
                                                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300'
                                                            : log.action === 'DELETE' || log.action === 'SOFT_DELETE'
                                                                ? 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300'
                                                                : 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200'
                                                }`}>
                                                    {log.action}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-sm font-mono text-gray-700 dark:text-gray-300">
                                                {log.table_name}
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-600 dark:text-gray-300">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="font-mono text-xs">
                                                        {log.record_id ? `ID: ${log.record_id.slice(0, 8)}...` : '-'}
                                                    </span>
                                                    {hasPayload && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setExpandedId(isExpanded ? null : log.id)}
                                                            aria-expanded={isExpanded}
                                                            aria-label={isExpanded ? 'Sembunyikan detail perubahan' : 'Lihat detail perubahan'}
                                                            className="inline-flex items-center gap-1 min-h-[44px] px-3 py-1.5 text-xs font-medium text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-900/30 rounded-lg hover:bg-brand-100 dark:hover:bg-brand-900/50 transition-colors"
                                                        >
                                                            {isExpanded ? (
                                                                <>
                                                                    Tutup <ChevronUp size={14} aria-hidden="true" />
                                                                </>
                                                            ) : (
                                                                <>
                                                                    Payload <ChevronDown size={14} aria-hidden="true" />
                                                                </>
                                                            )}
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                        {isExpanded && hasPayload && (
                                            <tr className="bg-gray-50/80 dark:bg-gray-900/40">
                                                <td colSpan={5} className="px-6 py-4">
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                        <div>
                                                            <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                                                                Data Sebelumnya (old_data)
                                                            </p>
                                                            <pre className="p-3 rounded-xl bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 text-xs font-mono text-gray-800 dark:text-gray-200 overflow-x-auto max-h-64">
                                                                {log.old_data ? JSON.stringify(log.old_data, null, 2) : '—'}
                                                            </pre>
                                                        </div>
                                                        <div>
                                                            <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                                                                Data Baru (new_data)
                                                            </p>
                                                            <pre className="p-3 rounded-xl bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 text-xs font-mono text-gray-800 dark:text-gray-200 overflow-x-auto max-h-64">
                                                                {log.new_data ? JSON.stringify(log.new_data, null, 2) : '—'}
                                                            </pre>
                                                        </div>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {!error && !logsLoading && logTotal > 0 && (
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 px-6 py-4 border-t border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900/10">
                    <p className="text-sm text-gray-600 dark:text-gray-300">
                        Menampilkan {logRangeStart}-{logRangeEnd} dari {logTotal.toLocaleString('id-ID')}
                    </p>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setLogPage((prev) => Math.max(1, prev - 1))}
                            disabled={logPage === 1 || logsLoading}
                            className="min-h-[44px] px-4 py-2 text-sm bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-200 dark:hover:bg-gray-600 transition-all"
                        >
                            Sebelumnya
                        </button>
                        <span className="text-sm text-gray-600 dark:text-gray-300">
                            Halaman {logPage} dari {logPageCount}
                        </span>
                        <button
                            type="button"
                            onClick={() => setLogPage((prev) => Math.min(logPageCount, prev + 1))}
                            disabled={logPage >= logPageCount || logsLoading}
                            className="min-h-[44px] px-4 py-2 text-sm bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-200 dark:hover:bg-gray-600 transition-all"
                        >
                            Berikutnya
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};
