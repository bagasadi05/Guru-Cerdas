import React from 'react';
import { Button } from '../../../ui/Button';
import { Search, ArrowUpDown, RotateCcw, Trash2, X } from 'lucide-react';
import { entityConfig, sortOptions, useTrashData } from '../hooks/useTrashData';
import { useTrashMutations } from '../hooks/useTrashMutations';
import { SoftDeleteEntity } from '../../../../services/SoftDeleteService';

interface TrashToolbarProps {
    searchQuery: string;
    setSearchQuery: (q: string) => void;
    filterEntity: ReturnType<typeof useTrashData>['filterEntity'];
    setFilterEntity: ReturnType<typeof useTrashData>['setFilterEntity'];
    sortBy: ReturnType<typeof useTrashData>['sortBy'];
    setSortBy: ReturnType<typeof useTrashData>['setSortBy'];
    showExpiringOnly: boolean;
    setShowExpiringOnly: React.Dispatch<React.SetStateAction<boolean>>;
    selectedItems: Set<string>;
    selectedItemsArray: ReturnType<typeof useTrashData>['selectedItemsArray'];
    restoreBulkMutation: ReturnType<typeof useTrashMutations>['restoreBulkMutation'];
    setConfirmBulkDelete: (confirm: boolean) => void;
    hasActiveFilters: boolean;
    stats: ReturnType<typeof useTrashData>['stats'];
    isAnyPending: boolean;
    isReadOnly?: boolean;
}

export const TrashToolbar: React.FC<TrashToolbarProps> = ({
    searchQuery,
    setSearchQuery,
    filterEntity,
    setFilterEntity,
    sortBy,
    setSortBy,
    showExpiringOnly,
    setShowExpiringOnly,
    selectedItems,
    selectedItemsArray,
    restoreBulkMutation,
    setConfirmBulkDelete,
    hasActiveFilters,
    stats,
    isAnyPending,
    isReadOnly = false,
}) => {
    return (
        <div className="space-y-4">
            {/* Search, Sort, and Actions */}
            <div className="flex flex-col md:flex-row gap-4">
                <div className="relative flex-1">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" aria-hidden="true" />
                    <input
                        type="text"
                        aria-label="Cari item yang dihapus"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari item yang dihapus..."
                        className="w-full min-h-[44px] pl-12 pr-4 py-3 bg-white dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500 shadow-sm transition-shadow"
                    />
                </div>

                {/* Sort Dropdown */}
                <div className="relative">
                    <select
                        aria-label="Urutkan item sampah"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as ReturnType<typeof useTrashData>['sortBy'])}
                        className="w-full md:w-auto min-h-[44px] appearance-none pl-10 pr-10 py-3 bg-white dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 rounded-xl text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500 shadow-sm cursor-pointer"
                    >
                        {sortOptions.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                    </select>
                    <ArrowUpDown className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" aria-hidden="true" />
                </div>

                {selectedItems.size > 0 && !isReadOnly && (
                    <div className="hidden md:flex items-center gap-2 animate-fade-in">
                        <span className="text-sm text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-lg">
                            {selectedItems.size} dipilih
                        </span>
                        <Button
                            onClick={() => restoreBulkMutation.mutate(selectedItemsArray)}
                            disabled={isAnyPending}
                            size="sm"
                            className="min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            <RotateCcw className="w-4 h-4 mr-1.5" />
                            Pulihkan
                        </Button>
                        <Button
                            onClick={() => setConfirmBulkDelete(true)}
                            disabled={isAnyPending}
                            variant="ghost"
                            size="sm"
                            className="min-h-[44px] text-red-700 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 hover:bg-red-500/10"
                        >
                            <Trash2 className="w-4 h-4 mr-1.5" />
                            Hapus
                        </Button>
                    </div>
                )}
            </div>

            {selectedItems.size > 0 && !isReadOnly && (
                <div className="md:hidden fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-4 right-4 z-30">
                    <div className="flex items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/50 shadow-xl rounded-2xl px-4 py-3">
                        <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                            {selectedItems.size} dipilih
                        </span>
                        <div className="flex items-center gap-2">
                            <Button
                                onClick={() => restoreBulkMutation.mutate(selectedItemsArray)}
                                disabled={isAnyPending}
                                size="sm"
                                className="min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                                <RotateCcw className="w-4 h-4 mr-1.5" />
                                Pulihkan
                            </Button>
                            <Button
                                onClick={() => setConfirmBulkDelete(true)}
                                disabled={isAnyPending}
                                variant="ghost"
                                size="sm"
                                className="min-h-[44px] text-red-700 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 hover:bg-red-500/10"
                            >
                                <Trash2 className="w-4 h-4 mr-1.5" />
                                Hapus
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* Filter Chips */}
            <div className="flex flex-wrap items-center gap-2">
                <button type="button"
                    onClick={() => setFilterEntity('all')}
                    aria-pressed={filterEntity === 'all'}
                    className={`min-h-[44px] px-3.5 py-2 rounded-full text-sm font-medium border transition-colors ${
                        filterEntity === 'all'
                            ? 'bg-brand-600 text-white border-brand-600'
                            : 'bg-white dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700/50 hover:border-brand-300 dark:hover:border-brand-500/50'
                    }`}
                >
                    Semua ({stats.total})
                </button>

                {Object.entries(entityConfig).map(([key, config]) => (
                    <button type="button"
                        key={key}
                        onClick={() => setFilterEntity(filterEntity === key ? 'all' : key as SoftDeleteEntity)}
                        aria-pressed={filterEntity === key}
                        className={`min-h-[44px] px-3.5 py-2 rounded-full text-sm font-medium border transition-colors ${
                            filterEntity === key
                                ? `border-transparent ${config.bgColor} ${config.color} ring-2 ring-brand-500/40`
                                : 'bg-white dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700/50 hover:border-brand-300 dark:hover:border-brand-500/50'
                        }`}
                    >
                        <span className="inline-flex items-center gap-1.5">
                            {config.icon}
                            {config.labelPlural} ({stats[key as SoftDeleteEntity] ?? 0})
                        </span>
                    </button>
                ))}

                <button type="button"
                    onClick={() => setShowExpiringOnly(prev => !prev)}
                    aria-pressed={showExpiringOnly}
                    className={`min-h-[44px] px-3.5 py-2 rounded-full text-sm font-medium border transition-colors ${
                        showExpiringOnly
                            ? 'bg-red-600 text-white border-red-600'
                            : 'bg-white dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700/50 hover:border-red-300 dark:hover:border-red-500/50'
                    }`}
                >
                    Segera Hapus ({stats.expiringThisWeek})
                </button>

                {hasActiveFilters && (
                    <button type="button"
                        onClick={() => {
                            setSearchQuery('');
                            setFilterEntity('all');
                            setShowExpiringOnly(false);
                        }}
                        className="ml-auto min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-sm font-medium border border-slate-200 dark:border-slate-700/50 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-800/50"
                    >
                        <X className="w-4 h-4" />
                        Reset Filter
                    </button>
                )}
            </div>
        </div>
    );
};
