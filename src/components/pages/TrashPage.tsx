/**
 * Trash Page (Recycle Bin)
 * 
 * Displays soft-deleted items with restore and permanent delete options.
 * Items are automatically deleted after 30 days.
 */

import React from 'react';
import { Button } from '../ui/Button';
import { Trash2, Info, RefreshCw, Loader2, AlertTriangle, Shield } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { isLeadershipRole } from '../navigation/menuRegistry';
import { useTrashData } from './trash/hooks/useTrashData';
import { useTrashMutations } from './trash/hooks/useTrashMutations';
import { TrashStats } from './trash/components/TrashStats';
import { TrashToolbar } from './trash/components/TrashToolbar';
import { TrashList } from './trash/components/TrashList';
import { TrashModals } from './trash/components/TrashModals';

interface TrashPageProps {
    embedded?: boolean;
}

const TrashPage: React.FC<TrashPageProps> = ({ embedded = false }) => {
    const { userRole } = useAuth();
    const isReadOnly = isLeadershipRole(userRole) || userRole === 'viewer';

    // 1. Data and UI States Hook
    const trashData = useTrashData();

    // 2. Mutations Hook
    const trashMutations = useTrashMutations({
        setSelectedItems: trashData.setSelectedItems,
        setConfirmDeleteId: trashData.setConfirmDeleteId,
        setConfirmBulkDelete: trashData.setConfirmBulkDelete,
        setConfirmEmptyTrash: trashData.setConfirmEmptyTrash,
        setConfirmRestoreAll: trashData.setConfirmRestoreAll,
    });

    const outerClass = embedded ? '' : 'min-h-screen bg-slate-50 dark:bg-slate-900';
    const innerClass = embedded
        ? 'space-y-6 w-full'
        : 'p-4 md:p-6 lg:p-8 space-y-6 w-full pb-24 lg:pb-6';

    if (trashData.isLoading) {
        return (
            <div className={embedded ? 'py-16 flex items-center justify-center' : 'min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900'}>
                <div className="text-center">
                    <Loader2 className="w-10 h-10 text-brand-500 animate-spin mx-auto" />
                    <p className="mt-4 text-slate-600 dark:text-slate-400">Memuat item yang dihapus...</p>
                </div>
            </div>
        );
    }

    if (trashData.isError) {
        const errorMessage = trashData.error instanceof Error
            ? trashData.error.message
            : 'Terjadi kesalahan saat memuat data sampah.';
        return (
            <div className={outerClass}>
                <div className={innerClass}>
                    <div
                        role="alert"
                        className="p-6 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-center space-y-4"
                    >
                        <div className="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-500/20 flex items-center justify-center mx-auto">
                            <AlertTriangle className="w-6 h-6 text-red-700 dark:text-red-400" />
                        </div>
                        <div>
                            <p className="font-semibold text-red-800 dark:text-red-300">Gagal memuat data sampah</p>
                            <p className="text-sm text-red-700 dark:text-red-400 mt-1">{errorMessage}</p>
                        </div>
                        <Button
                            onClick={() => trashData.refetch()}
                            variant="outline"
                            className="min-h-[44px] border-red-300 dark:border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-500/20"
                        >
                            <RefreshCw className="w-4 h-4 mr-2" />
                            Coba Lagi
                        </Button>
                    </div>
                </div>
            </div>
        );
    }

    const HeadingTag = embedded ? 'h2' : 'h1';

    return (
        <div className={outerClass}>
            <div className={innerClass}>
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-3 mb-2">
                            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 to-red-600 flex items-center justify-center shadow-lg shadow-red-500/20" aria-hidden="true">
                                <Trash2 className="w-6 h-6 text-white" />
                            </div>
                            <div>
                                <HeadingTag className={embedded ? 'text-2xl font-bold text-slate-900 dark:text-white' : 'text-3xl font-bold text-slate-900 dark:text-white'}>
                                    Sampah
                                </HeadingTag>
                                <p className="text-slate-600 dark:text-slate-400 text-sm">
                                    {trashData.stats.total} item • Otomatis dihapus setelah 30 hari
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => trashData.setShowInfo(true)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors shadow-sm"
                            title="Informasi"
                            aria-label="Informasi tentang sampah"
                        >
                            <Info className="w-5 h-5" />
                        </button>

                        {trashData.stats.total > 0 && !isReadOnly && (
                            <>
                                <Button
                                    onClick={() => trashData.setConfirmRestoreAll(true)}
                                    disabled={trashMutations.isAnyPending}
                                    variant="outline"
                                    className="min-h-[44px] bg-white dark:bg-slate-800/50 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
                                >
                                    <RefreshCw className="w-4 h-4 mr-2" />
                                    Pulihkan Semua
                                </Button>
                                <Button
                                    onClick={() => trashData.setConfirmEmptyTrash(true)}
                                    disabled={trashMutations.isAnyPending}
                                    variant="outline"
                                    className="min-h-[44px] bg-white dark:bg-slate-800/50 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10"
                                >
                                    <Trash2 className="w-4 h-4 mr-2" />
                                    Kosongkan
                                </Button>
                            </>
                        )}
                    </div>
                </div>

                {/* Read-only Banner */}
                {isReadOnly && (
                    <div className="flex items-center gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30">
                        <Shield className="w-5 h-5 text-amber-700 dark:text-amber-400 flex-shrink-0" aria-hidden="true" />
                        <p className="text-sm text-amber-800 dark:text-amber-300">
                            Mode hanya-baca: Anda dapat melihat detail item sampah, tetapi aksi pemulihan dan penghapusan permanen dinonaktifkan untuk peran Anda.
                        </p>
                    </div>
                )}

                {/* Warning Banner for Expiring Items */}
                {trashData.stats.expiringToday > 0 && (
                    <div className="flex items-center gap-3 p-4 rounded-2xl bg-gradient-to-r from-red-500/10 to-orange-500/10 border border-red-500/20">
                        <div className="w-10 h-10 rounded-xl bg-red-500/20 flex items-center justify-center flex-shrink-0" aria-hidden="true">
                            <AlertTriangle className="w-5 h-5 text-red-700 dark:text-red-400" />
                        </div>
                        <div>
                            <p className="font-semibold text-red-700 dark:text-red-400">
                                {trashData.stats.expiringToday} item akan dihapus permanen dalam ≤ 1 hari!
                            </p>
                            <p className="text-sm text-red-700/90 dark:text-red-300/90">
                                Pulihkan sekarang jika masih diperlukan.
                            </p>
                        </div>
                    </div>
                )}

                {/* Stats Cards */}
                <TrashStats
                    stats={trashData.stats}
                    filterEntity={trashData.filterEntity}
                    setFilterEntity={trashData.setFilterEntity}
                />

                {/* Search, Sort, and Actions Toolbar */}
                <TrashToolbar
                    searchQuery={trashData.searchQuery}
                    setSearchQuery={trashData.setSearchQuery}
                    filterEntity={trashData.filterEntity}
                    setFilterEntity={trashData.setFilterEntity}
                    sortBy={trashData.sortBy}
                    setSortBy={trashData.setSortBy}
                    showExpiringOnly={trashData.showExpiringOnly}
                    setShowExpiringOnly={trashData.setShowExpiringOnly}
                    selectedItems={trashData.selectedItems}
                    selectedItemsArray={trashData.selectedItemsArray}
                    restoreBulkMutation={trashMutations.restoreBulkMutation}
                    setConfirmBulkDelete={trashData.setConfirmBulkDelete}
                    hasActiveFilters={trashData.hasActiveFilters}
                    stats={trashData.stats}
                    isAnyPending={trashMutations.isAnyPending}
                    isReadOnly={isReadOnly}
                />

                {/* Items List */}
                <TrashList
                    filteredItems={trashData.filteredItems}
                    groupedItems={trashData.groupedItems}
                    selectedItems={trashData.selectedItems}
                    toggleSelect={trashData.toggleSelect}
                    selectAll={trashData.selectAll}
                    searchQuery={trashData.searchQuery}
                    filterEntity={trashData.filterEntity}
                    setConfirmRestoreEntity={trashData.setConfirmRestoreEntity}
                    setViewDetailItem={trashData.setViewDetailItem}
                    setConfirmDeleteId={trashData.setConfirmDeleteId}
                    restoreMutation={trashMutations.restoreMutation}
                    isAnyPending={trashMutations.isAnyPending}
                    isReadOnly={isReadOnly}
                />

                {/* Interactive Modals Dialog Switcher */}
                <TrashModals
                    showInfo={trashData.showInfo}
                    setShowInfo={trashData.setShowInfo}
                    viewDetailItem={trashData.viewDetailItem}
                    setViewDetailItem={trashData.setViewDetailItem}
                    confirmDeleteId={trashData.confirmDeleteId}
                    setConfirmDeleteId={trashData.setConfirmDeleteId}
                    itemToDelete={trashData.itemToDelete}
                    confirmBulkDelete={trashData.confirmBulkDelete}
                    setConfirmBulkDelete={trashData.setConfirmBulkDelete}
                    selectedItemsCount={trashData.selectedItems.size}
                    selectedItemsArray={trashData.selectedItemsArray}
                    confirmEmptyTrash={trashData.confirmEmptyTrash}
                    setConfirmEmptyTrash={trashData.setConfirmEmptyTrash}
                    totalCount={trashData.stats.total}
                    allDeletedItems={trashData.allDeletedItems}
                    confirmRestoreAll={trashData.confirmRestoreAll}
                    setConfirmRestoreAll={trashData.setConfirmRestoreAll}
                    confirmRestoreEntity={trashData.confirmRestoreEntity}
                    setConfirmRestoreEntity={trashData.setConfirmRestoreEntity}
                    restoreEntityItems={trashData.restoreEntityItems}
                    restoreMutation={trashMutations.restoreMutation}
                    restoreBulkMutation={trashMutations.restoreBulkMutation}
                    permanentDeleteMutation={trashMutations.permanentDeleteMutation}
                    bulkPermanentDeleteMutation={trashMutations.bulkPermanentDeleteMutation}
                    isAnyPending={trashMutations.isAnyPending}
                    isReadOnly={isReadOnly}
                />
            </div>
        </div>
    );
};

export default TrashPage;
