import React from 'react';
import { Loader2, AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '../ui/Button';
import {
    useActionHistoryState,
    ActionHistoryHeader,
    ActionHistoryStatsCards,
    ActionHistoryFilters,
    ActionHistoryTimeline,
    ActionHistoryModals,
} from '../history';

interface ActionHistoryPageProps {
    embedded?: boolean;
}

const ActionHistoryPage: React.FC<ActionHistoryPageProps> = ({ embedded = false }) => {
    const {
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
    } = useActionHistoryState();

    const outerClass = embedded
        ? 'w-full'
        : 'min-h-screen bg-slate-50 dark:bg-slate-900';
    const innerClass = embedded
        ? 'space-y-6 w-full'
        : 'p-4 md:p-6 lg:p-8 space-y-6 w-full pb-24 lg:pb-6';

    if (isLoading) {
        return (
            <div className={`${embedded ? 'py-16' : 'min-h-screen bg-slate-50 dark:bg-slate-900'} flex items-center justify-center`}>
                <div className="text-center">
                    <Loader2 className="w-10 h-10 text-brand-500 animate-spin mx-auto" />
                    <p className="mt-4 text-slate-600 dark:text-slate-400">Memuat riwayat aksi...</p>
                </div>
            </div>
        );
    }

    if (isError) {
        return (
            <div className={outerClass}>
                <div className={innerClass}>
                    <div className="max-w-lg mx-auto text-center py-12 px-6 bg-white dark:bg-slate-800/40 rounded-3xl border border-red-200 dark:border-red-500/30 shadow-sm">
                        <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/10 flex items-center justify-center mb-4">
                            <AlertTriangle className="w-7 h-7 text-red-600 dark:text-red-400" />
                        </div>
                        <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
                            Gagal Memuat Riwayat Aksi
                        </h2>
                        <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
                            {error instanceof Error ? error.message : 'Terjadi kesalahan saat mengambil data riwayat aksi.'}
                        </p>
                        <Button
                            onClick={() => refetch()}
                            className="min-h-[44px] bg-brand-600 hover:bg-brand-700 text-white"
                        >
                            <RefreshCw className="w-4 h-4 mr-2" />
                            Coba Lagi
                        </Button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className={outerClass}>
            <div className={innerClass}>
                {/* Header */}
                <ActionHistoryHeader
                    totalCount={totalCount}
                    hasItems={totalCount > 0}
                    isClearPending={clearHistoryMutation.isPending}
                    embedded={embedded}
                    onExportClick={() => setShowExport(true)}
                    onInfoClick={() => setShowInfo(true)}
                    onClearHistoryClick={() => setConfirmClearHistory(true)}
                />

                {/* Enhanced Stats Cards */}
                <ActionHistoryStatsCards stats={stats} />

                {/* Filter and Search Bar */}
                <ActionHistoryFilters
                    searchQuery={searchQuery}
                    onSearchChange={(query) => {
                        setSearchQuery(query);
                        setPage(0);
                    }}
                    showFilters={showFilters}
                    onToggleShowFilters={() => setShowFilters(!showFilters)}
                    hasActiveFilters={hasActiveFilters}
                    activeFilterCount={activeFilterCount}
                    filterType={filterType}
                    onFilterTypeChange={(type) => {
                        setFilterType(type);
                        setPage(0);
                    }}
                    filterEntity={filterEntity}
                    onFilterEntityChange={(entity) => {
                        setFilterEntity(entity);
                        setPage(0);
                    }}
                    dateRange={dateRange}
                    onDateRangeChange={(range) => {
                        setDateRange(range);
                        setPage(0);
                    }}
                    totalCount={totalCount}
                    onClearFilters={clearFilters}
                />

                {/* Actions List & Timeline */}
                <ActionHistoryTimeline
                    actions={actions}
                    groupedActions={groupedActions}
                    hasActiveFilters={hasActiveFilters}
                    page={page}
                    pageSize={pageSize}
                    totalCount={totalCount}
                    onPageChange={setPage}
                    onViewDetail={setViewDetailItem}
                    onUndo={(actionId) => undoMutation.mutate(actionId)}
                    isUndoPending={undoMutation.isPending}
                    pendingUndoId={pendingUndoId}
                    formatRelativeTime={formatRelativeTime}
                />

                {/* All Dialogs & Modals */}
                <ActionHistoryModals
                    showInfo={showInfo}
                    onCloseInfo={() => setShowInfo(false)}
                    confirmClearHistory={confirmClearHistory}
                    onCloseConfirmClear={() => setConfirmClearHistory(false)}
                    onConfirmClear={() => clearHistoryMutation.mutate()}
                    isClearPending={clearHistoryMutation.isPending}
                    viewDetailItem={viewDetailItem}
                    onCloseDetail={() => setViewDetailItem(null)}
                    onUndoDetail={(actionId) => {
                        undoMutation.mutate(actionId, {
                            onSuccess: () => setViewDetailItem(null),
                        });
                    }}
                    isUndoPending={undoMutation.isPending}
                    formatRelativeTime={formatRelativeTime}
                    showExport={showExport}
                    onCloseExport={() => setShowExport(false)}
                    onExport={handleExport}
                    isExporting={isExporting}
                    actionsCount={actions.length}
                    totalCount={totalCount}
                />
            </div>
        </div>
    );
};

export default ActionHistoryPage;
