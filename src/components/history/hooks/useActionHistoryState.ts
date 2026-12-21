import { useState, useMemo } from 'react';
import { useAuth } from '../../../hooks/useAuth';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../../hooks/useToast';
import {
    getActionHistory,
    undo,
    clearHistory,
    ActionHistoryItem,
    ActionType,
} from '../../../services/UndoManager';
import { SoftDeleteEntity } from '../../../services/SoftDeleteService';
import { ActionHistoryDateRange, ActionHistoryStats } from '../types';
import { actionTypeConfig, entityLabels } from '../config';

const MAX_EXPORT_ITEMS = 5000;
const EXPORT_BATCH_SIZE = 100;

/** Format local date as YYYY-MM-DD (avoids UTC drift from toISOString). */
const formatLocalDateForFilename = (date: Date = new Date()): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

/** RFC 4180 CSV escaping with spreadsheet formula neutralization. */
const escapeCsvField = (value: unknown): string => {
    const raw = value === null || value === undefined ? '' : String(value);
    const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    const escaped = neutralized.replace(/"/g, '""');
    return `"${escaped}"`;
};

const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const useActionHistoryState = () => {
    const { user } = useAuth();
    const toast = useToast();
    const queryClient = useQueryClient();

    const [searchQuery, setSearchQuery] = useState('');
    const [filterType, setFilterType] = useState<ActionType | 'all'>('all');
    const [filterEntity, setFilterEntity] = useState<SoftDeleteEntity | 'all'>('all');
    const [dateRange, setDateRange] = useState<ActionHistoryDateRange>({});
    const [showFilters, setShowFilters] = useState(false);
    const [page, setPage] = useState(0);
    const [showInfo, setShowInfo] = useState(false);
    const [viewDetailItem, setViewDetailItem] = useState<ActionHistoryItem | null>(null);
    const [confirmClearHistory, setConfirmClearHistory] = useState(false);
    const [showExport, setShowExport] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const pageSize = 20;

    // Fetch action history
    const { data, isLoading, isError, error, refetch } = useQuery({
        queryKey: ['action-history', user?.id, page, pageSize, filterType, filterEntity, dateRange, searchQuery],
        queryFn: () => getActionHistory(user!.id, pageSize, page * pageSize, {
            type: filterType,
            entity: filterEntity,
            startDate: dateRange.start,
            endDate: dateRange.end,
            search: searchQuery
        }),
        enabled: !!user?.id,
    });

    const actions = useMemo(() => data?.items || [], [data?.items]);
    const totalCount = data?.total || 0;

    // Undo mutation
    const undoMutation = useMutation({
        mutationFn: async (actionId: string) => {
            const result = await undo(actionId, user?.id);
            if (!result.success) throw new Error(result.error);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['action-history'] });
            queryClient.invalidateQueries({ queryKey: ['students'] });
            queryClient.invalidateQueries({ queryKey: ['classes'] });
            queryClient.invalidateQueries({ queryKey: ['attendance'] });
            queryClient.invalidateQueries({ queryKey: ['deleted-items'] });
            toast.success('Aksi berhasil dibatalkan');
        },
        onError: (err) => {
            toast.error(`Gagal membatalkan: ${err instanceof Error ? err.message : 'Unknown error'}`);
        },
    });

    const pendingUndoId: string | null = undoMutation.isPending && typeof undoMutation.variables === 'string'
        ? undoMutation.variables
        : null;

    // Clear history mutation
    const clearHistoryMutation = useMutation({
        mutationFn: async () => {
            if (!user?.id) {
                throw new Error('Pengguna tidak terautentikasi');
            }
            const result = await clearHistory(user.id);
            if (!result.success) throw new Error(result.error);
        },
        onSuccess: () => {
            setPage(0);
            queryClient.invalidateQueries({ queryKey: ['action-history'] });
            setConfirmClearHistory(false);
            toast.success('Riwayat berhasil dihapus');
        },
        onError: (err) => {
            toast.error(`Gagal menghapus riwayat: ${err instanceof Error ? err.message : 'Unknown error'}`);
        },
    });

    // Statistics: total is server count; breakdown reflects current page when paginated
    const stats: ActionHistoryStats = useMemo(() => {
        const createCount = actions.filter(a => a.actionType === 'create').length;
        const updateCount = actions.filter(a => a.actionType === 'update').length;
        const deleteCount = actions.filter(a => a.actionType === 'delete' || a.actionType === 'bulk_delete').length;

        return {
            total: totalCount,
            undoable: actions.filter(a => a.canUndo).length,
            create: createCount,
            update: updateCount,
            delete: deleteCount,
            isPageScoped: totalCount > actions.length,
        };
    }, [actions, totalCount]);

    // Group by date
    const groupedActions = useMemo(() => {
        const groups: { [key: string]: ActionHistoryItem[] } = {};
        const today = new Date().toDateString();
        const yesterday = new Date(new Date().getTime() - 86400000).toDateString();

        actions.forEach(action => {
            const actionDate = new Date(action.createdAt);
            const dateString = actionDate.toDateString();

            let dateKey: string;
            if (dateString === today) {
                dateKey = 'Hari Ini';
            } else if (dateString === yesterday) {
                dateKey = 'Kemarin';
            } else {
                dateKey = actionDate.toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                });
            }

            if (!groups[dateKey]) {
                groups[dateKey] = [];
            }
            groups[dateKey].push(action);
        });

        return groups;
    }, [actions]);

    // Format relative time helper (includes date + time for >24h actions)
    const formatRelativeTime = (date: Date) => {
        const parsedDate = new Date(date);
        const now = new Date();
        const diffMs = now.getTime() - parsedDate.getTime();
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);

        if (diffMins < 1) return 'Baru saja';
        if (diffMins < 60) return `${diffMins} menit lalu`;
        if (diffHours < 24) return `${diffHours} jam lalu`;

        const dateStr = parsedDate.toLocaleDateString('id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
        });
        const timeStr = parsedDate.toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
        });
        return `${dateStr}, ${timeStr}`;
    };

    // Clear filters
    const clearFilters = () => {
        setFilterType('all');
        setFilterEntity('all');
        setDateRange({});
        setSearchQuery('');
        setPage(0);
    };

    // Export to CSV / JSON
    const handleExport = async (format: 'csv' | 'json', scope: 'page' | 'all' = 'page') => {
        setIsExporting(true);
        try {
            let itemsToExport = actions;

            if (scope === 'all' && user?.id && totalCount > actions.length) {
                const collected: ActionHistoryItem[] = [];
                let offset = 0;
                const filters = {
                    type: filterType,
                    entity: filterEntity,
                    startDate: dateRange.start,
                    endDate: dateRange.end,
                    search: searchQuery,
                };

                while (offset < MAX_EXPORT_ITEMS) {
                    const batch = await getActionHistory(user.id, EXPORT_BATCH_SIZE, offset, filters);
                    collected.push(...batch.items);
                    offset += batch.items.length;
                    if (batch.items.length < EXPORT_BATCH_SIZE || collected.length >= batch.total) {
                        break;
                    }
                }
                itemsToExport = collected;
            }

            const localDate = formatLocalDateForFilename();

            if (format === 'csv') {
                const headers = [
                    'ID',
                    'Tanggal',
                    'Waktu',
                    'Created At (ISO)',
                    'Tipe Aksi',
                    'Entitas',
                    'ID Entitas',
                    'Deskripsi',
                    'Dapat Dibatalkan',
                ];
                const rows = itemsToExport.map(action => {
                    const created = new Date(action.createdAt);
                    return [
                        action.id,
                        created.toLocaleDateString('id-ID'),
                        created.toLocaleTimeString('id-ID'),
                        created.toISOString(),
                        actionTypeConfig[action.actionType]?.labelPast || action.actionType,
                        entityLabels[action.entity] || action.entity,
                        (action.entityIds || []).join('; '),
                        action.description,
                        action.canUndo ? 'Ya' : 'Tidak',
                    ].map(escapeCsvField).join(',');
                });

                const csv = '\uFEFF' + [headers.map(escapeCsvField).join(','), ...rows].join('\r\n');
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                triggerBlobDownload(blob, `riwayat-aksi-${localDate}.csv`);
            } else {
                const exportData = itemsToExport.map(action => {
                    const created = new Date(action.createdAt);
                    return {
                        id: action.id,
                        actionType: action.actionType,
                        actionLabel: actionTypeConfig[action.actionType]?.labelPast || action.actionType,
                        entity: action.entity,
                        entityLabel: entityLabels[action.entity] || action.entity,
                        entityIds: action.entityIds || [],
                        description: action.description,
                        createdAt: created.toISOString(),
                        tanggal: created.toLocaleDateString('id-ID'),
                        waktu: created.toLocaleTimeString('id-ID'),
                        canUndo: action.canUndo,
                        previousState: action.previousState ?? null,
                    };
                });

                const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json;charset=utf-8;' });
                triggerBlobDownload(blob, `riwayat-aksi-${localDate}.json`);
            }

            toast.success(`Berhasil export ${itemsToExport.length} riwayat aksi`);
            setShowExport(false);
        } catch (exportError) {
            toast.error('Gagal export data');
            console.error('Export error:', exportError);
        } finally {
            setIsExporting(false);
        }
    };

    const hasActiveFilters = Boolean(
        filterType !== 'all' ||
        filterEntity !== 'all' ||
        dateRange.start ||
        dateRange.end ||
        searchQuery
    );

    const activeFilterCount = [
        filterType !== 'all',
        filterEntity !== 'all',
        !!dateRange.start,
        !!dateRange.end,
        !!searchQuery
    ].filter(Boolean).length;

    return {
        user,
        actions,
        totalCount,
        isLoading,
        isError,
        error,
        refetch,
        stats,
        groupedActions,
        pageSize,
        page,
        setPage,
        searchQuery,
        setSearchQuery,
        filterType,
        setFilterType,
        filterEntity,
        setFilterEntity,
        dateRange,
        setDateRange,
        showFilters,
        setShowFilters,
        hasActiveFilters,
        activeFilterCount,
        clearFilters,
        showInfo,
        setShowInfo,
        viewDetailItem,
        setViewDetailItem,
        confirmClearHistory,
        setConfirmClearHistory,
        showExport,
        setShowExport,
        isExporting,
        handleExport,
        undoMutation,
        pendingUndoId,
        clearHistoryMutation,
        formatRelativeTime,
    };
};
