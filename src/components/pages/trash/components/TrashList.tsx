import React from 'react';
import { Button } from '../../../ui/Button';
import { Trash2, RotateCcw, Clock, Eye, FileText } from 'lucide-react';
import {
    entityConfig,
    getItemDisplayName,
    getItemSubtitle,
    getViolationRiskBadge,
    formatDeletedTime,
    useTrashData,
} from '../hooks/useTrashData';
import { useTrashMutations } from '../hooks/useTrashMutations';
import { DeletedItem, SoftDeleteEntity } from '../../../../services/SoftDeleteService';

interface TrashListProps {
    filteredItems: DeletedItem[];
    groupedItems: Record<SoftDeleteEntity, DeletedItem[]>;
    selectedItems: Set<string>;
    toggleSelect: (id: string) => void;
    selectAll: () => void;
    searchQuery: string;
    filterEntity: ReturnType<typeof useTrashData>['filterEntity'];
    setConfirmRestoreEntity: (entity: SoftDeleteEntity | null) => void;
    setViewDetailItem: (item: DeletedItem | null) => void;
    setConfirmDeleteId: (id: string | null) => void;
    restoreMutation: ReturnType<typeof useTrashMutations>['restoreMutation'];
    isAnyPending: boolean;
    isReadOnly?: boolean;
}

export const TrashList: React.FC<TrashListProps> = ({
    filteredItems,
    groupedItems,
    selectedItems,
    toggleSelect,
    selectAll,
    searchQuery,
    filterEntity,
    setConfirmRestoreEntity,
    setViewDetailItem,
    setConfirmDeleteId,
    restoreMutation,
    isAnyPending,
    isReadOnly = false,
}) => {
    if (filteredItems.length === 0) {
        return (
            <div className="text-center py-20 bg-white dark:bg-slate-800/30 rounded-3xl border border-slate-200 dark:border-slate-700/50 shadow-sm">
                <div className="w-24 h-24 mx-auto rounded-3xl bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-700 flex items-center justify-center mb-6">
                    <Trash2 className="w-12 h-12 text-slate-500 dark:text-slate-400" />
                </div>
                <h3 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Sampah Kosong</h3>
                <p className="text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                    {searchQuery || filterEntity !== 'all'
                        ? 'Tidak ada item yang cocok dengan filter Anda'
                        : 'Tidak ada item yang dihapus. Item yang dihapus akan muncul di sini.'}
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Select All */}
            {!isReadOnly && (
                <div className="flex items-center justify-between">
                    <label className="flex items-center gap-3 min-h-[44px] cursor-pointer group">
                        <input
                            type="checkbox"
                            aria-label="Pilih semua item sampah"
                            checked={selectedItems.size === filteredItems.length && filteredItems.length > 0}
                            onChange={selectAll}
                            disabled={isAnyPending}
                            className="w-5 h-5 rounded-md border-slate-300 dark:border-slate-600 text-brand-600 focus:ring-brand-500 bg-white dark:bg-slate-800 cursor-pointer disabled:opacity-50"
                        />
                        <span className="text-sm font-medium text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-white transition-colors">
                            Pilih Semua ({filteredItems.length})
                        </span>
                    </label>
                </div>
            )}

            {/* Grouped Items */}
            {Object.entries(groupedItems).map(([entity, items]) => {
                if (items.length === 0) return null;

                const rawConfig = entityConfig[entity as SoftDeleteEntity];
                const config = rawConfig || {
                    label: entity,
                    labelPlural: entity,
                    icon: <FileText className="w-4 h-4" />,
                    color: 'text-slate-700 dark:text-slate-300',
                    bgColor: 'bg-slate-500/10',
                    borderColor: 'border-slate-500/20',
                };

                return (
                    <div key={entity} className="animate-fade-in">
                        <div className="flex flex-wrap items-center gap-3 mb-4">
                            <div className={`w-8 h-8 rounded-xl ${config.bgColor} flex items-center justify-center ${config.color}`} aria-hidden="true">
                                {config.icon}
                            </div>
                            <h3 className="font-bold text-lg text-slate-900 dark:text-white">{config.labelPlural}</h3>
                            <span className="text-sm text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 rounded-full">
                                {items.length}
                            </span>
                            {items.length > 0 && !isReadOnly && (
                                <Button
                                    onClick={() => setConfirmRestoreEntity(entity as SoftDeleteEntity)}
                                    disabled={isAnyPending}
                                    size="sm"
                                    variant="ghost"
                                    className="ml-auto min-h-[44px] text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10"
                                >
                                    <RotateCcw className="w-4 h-4 mr-1.5" />
                                    Pulihkan Semua {config.labelPlural}
                                </Button>
                            )}
                        </div>

                        <div className="grid gap-3">
                            {items.map(item => {
                                const displayName = getItemDisplayName(item);
                                const riskBadge = getViolationRiskBadge(item);
                                return (
                                    <div
                                        key={item.id}
                                        className={`group flex flex-wrap items-center gap-3 sm:gap-4 p-4 bg-white dark:bg-slate-800/40 border rounded-2xl hover:shadow-md transition-all ${
                                            selectedItems.has(item.id)
                                                ? 'ring-2 ring-brand-500 border-brand-500/50'
                                                : 'border-slate-200 dark:border-slate-700/50'
                                        }`}
                                    >
                                        {!isReadOnly && (
                                            <input
                                                type="checkbox"
                                                aria-label={`Pilih ${displayName}`}
                                                checked={selectedItems.has(item.id)}
                                                onChange={() => toggleSelect(item.id)}
                                                disabled={isAnyPending}
                                                className="w-5 h-5 rounded-md border-slate-300 dark:border-slate-600 text-brand-600 focus:ring-brand-500 bg-white dark:bg-slate-800 cursor-pointer disabled:opacity-50"
                                            />
                                        )}

                                        <div className={`w-12 h-12 rounded-xl ${config.bgColor} flex items-center justify-center ${config.color} flex-shrink-0`} aria-hidden="true">
                                            {config.icon}
                                        </div>

                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <p className="font-semibold text-slate-900 dark:text-white truncate">
                                                    {displayName}
                                                </p>
                                                {riskBadge && (
                                                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-red-500/15 text-red-700 dark:text-red-400 border border-red-500/20">
                                                        {riskBadge}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-3 mt-1 flex-wrap">
                                                {getItemSubtitle(item) && (
                                                    <span className="text-xs text-slate-600 dark:text-slate-300">
                                                        {getItemSubtitle(item)}
                                                    </span>
                                                )}
                                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                                    Dihapus {formatDeletedTime(item.deletedAt)}
                                                </span>
                                            </div>
                                        </div>

                                        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold ${
                                            item.daysRemaining <= 3
                                                ? 'bg-red-500/15 text-red-700 dark:text-red-400'
                                                : item.daysRemaining <= 7
                                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                                                    : 'bg-slate-100 dark:bg-slate-700/50 text-slate-700 dark:text-slate-300'
                                        }`}>
                                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                            {item.daysRemaining} hari
                                        </div>

                                        <div className="flex items-center gap-1 sm:ml-auto">
                                            <button
                                                type="button"
                                                onClick={() => setViewDetailItem(item)}
                                                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
                                                title="Lihat Detail"
                                                aria-label={`Lihat detail ${displayName}`}
                                            >
                                                <Eye className="w-5 h-5" />
                                            </button>
                                            {!isReadOnly && (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => restoreMutation.mutate(item)}
                                                        disabled={isAnyPending}
                                                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-emerald-500/15 text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                        title="Pulihkan"
                                                        aria-label={`Pulihkan ${displayName}`}
                                                    >
                                                        <RotateCcw className="w-5 h-5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmDeleteId(item.id)}
                                                        disabled={isAnyPending}
                                                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-red-500/15 text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                        title="Hapus Permanen"
                                                        aria-label={`Hapus permanen ${displayName}`}
                                                    >
                                                        <Trash2 className="w-5 h-5" />
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                );
            })}
        </div>
    );
};
