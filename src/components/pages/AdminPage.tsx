import React, { Suspense, lazy } from 'react';
import { useAdminPageState } from './admin/hooks/useAdminPageState';
import {
    AdminHeader,
    AdminLoadingScreen,
    AdminDeleteUserModal,
    AdminUndoToast,
    AdminErrorToast,
} from './admin/subcomponents';
import { OverviewTab } from './admin/OverviewTab';

const LazySemesterManagement = lazy(() =>
    import('../settings/SemesterManagement').then((m) => ({ default: m.SemesterManagement }))
);
const LazyStudentsMasterDataTab = lazy(() =>
    import('./admin/StudentsMasterDataTab').then((m) => ({ default: m.StudentsMasterDataTab }))
);
const LazyClassesMasterDataTab = lazy(() =>
    import('./admin/ClassesMasterDataTab').then((m) => ({ default: m.ClassesMasterDataTab }))
);
const LazyUsersTab = lazy(() =>
    import('./admin/UsersTab').then((m) => ({ default: m.UsersTab }))
);
const LazyAnnouncementsTab = lazy(() =>
    import('./admin/AnnouncementsTab').then((m) => ({ default: m.AnnouncementsTab }))
);
const LazyTeacherAssignmentsTab = lazy(() =>
    import('./admin/TeacherAssignmentsTab').then((m) => ({ default: m.TeacherAssignmentsTab }))
);
const LazyActivityLogsTab = lazy(() =>
    import('./admin/ActivityLogsTab').then((m) => ({ default: m.ActivityLogsTab }))
);
const LazySystemTab = lazy(() =>
    import('./admin/SystemTab').then((m) => ({ default: m.SystemTab }))
);
const LazyModulAjarBankTab = lazy(() =>
    import('./admin/ModulAjarBankTab').then((m) => ({ default: m.ModulAjarBankTab }))
);
const LazyTelegramNotificationTab = lazy(() =>
    import('./admin/TelegramNotificationTab').then((m) => ({ default: m.TelegramNotificationTab }))
);

const AdminTabFallback: React.FC = () => (
    <div className="space-y-4 py-4 animate-pulse" aria-busy="true" aria-label="Memuat tab admin">
        <div className="h-10 w-64 rounded-xl bg-slate-200/80 dark:bg-slate-800" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80" />
            <div className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80" />
            <div className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80" />
        </div>
        <div className="h-64 rounded-2xl bg-slate-200/60 dark:bg-slate-800/70" />
    </div>
);

export const AdminPage: React.FC = () => {
    const {
        user,
        authLoading,
        isAdmin,
        activeTab,
        setActiveTab,
        error,
        setError,
        currentTime,
        refreshAll,
        // Stats
        stats,
        statsLoading,
        statsError,
        fetchStats,
        // System Health
        systemHealth,
        isChecking,
        checkSystemHealth,
        // Logs
        activityLogs,
        logsLoading,
        logsError,
        logSearchTerm,
        setLogSearchTerm,
        logPage,
        setLogPage,
        logTotal,
        fetchActivityLogs,
        logAdminAction,
        // Announcements
        announcements,
        announcementsLoading,
        handleCreateAnnouncement,
        handleDeleteAnnouncement,
        // Users
        users,
        deletedUsers,
        showDeletedUsers,
        setShowDeletedUsers,
        usersLoading,
        searchTerm,
        setSearchTerm,
        roleFilter,
        setRoleFilter,
        userPage,
        setUserPage,
        userTotal,
        deletedPage,
        setDeletedPage,
        deletedTotal,
        editingUserId,
        setEditingUserId,
        newRole,
        setNewRole,
        newName,
        setNewName,
        updating,
        isDeleting,
        deleteModal,
        setDeleteModal,
        undoToast,
        setUndoToast,
        fetchUsers,
        handleUpdateUser,
        handleToggleApproval,
        openDeleteModal,
        confirmSoftDelete,
        restoreUser,
        permanentDeleteUser,
    } = useAdminPageState();

    if (authLoading || isAdmin === null) {
        return <AdminLoadingScreen />;
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-brand-50/30 dark:from-gray-900 dark:via-gray-900 dark:to-brand-950/20">
            <div className="max-w-7xl mx-auto px-4 py-6 md:px-8">
                {/* Header & Tabs Navigation */}
                <AdminHeader
                    currentTime={currentTime}
                    activeTab={activeTab}
                    onTabChange={setActiveTab}
                    onRefresh={refreshAll}
                    statsLoading={statsLoading}
                />

                {/* Tab Content */}
                <div
                    role="tabpanel"
                    id={`admin-tabpanel-${activeTab}`}
                    aria-labelledby={`admin-tab-${activeTab}`}
                    tabIndex={0}
                    className="focus:outline-none"
                >
                    {activeTab === 'overview' && (
                        <OverviewTab
                            stats={stats}
                            statsLoading={statsLoading}
                            loading={statsLoading}
                            error={statsError}
                            onTabChange={setActiveTab}
                        />
                    )}

                    <Suspense fallback={<AdminTabFallback />}>
                        {activeTab === 'students' && (
                            <LazyStudentsMasterDataTab />
                        )}

                        {activeTab === 'classes' && (
                            <LazyClassesMasterDataTab onLogAction={logAdminAction} />
                        )}
                        {activeTab === 'academic' && (
                            <LazySemesterManagement />
                        )}

                        {activeTab === 'users' && (
                            <LazyUsersTab
                                currentUserId={user?.id}
                                users={users}
                                deletedUsers={deletedUsers}
                                usersLoading={usersLoading}
                                searchTerm={searchTerm}
                                setSearchTerm={setSearchTerm}
                                roleFilter={roleFilter}
                                setRoleFilter={setRoleFilter}
                                userPage={userPage}
                                setUserPage={setUserPage}
                                deletedPage={deletedPage}
                                setDeletedPage={setDeletedPage}
                                editingUserId={editingUserId}
                                setEditingUserId={setEditingUserId}
                                newRole={newRole}
                                setNewRole={setNewRole}
                                newName={newName}
                                setNewName={setNewName}
                                updating={updating}
                                isDeleting={isDeleting}
                                handleUpdateUser={handleUpdateUser}
                                handleToggleApproval={handleToggleApproval}
                                openDeleteModal={openDeleteModal}
                                restoreUser={restoreUser}
                                permanentDeleteUser={permanentDeleteUser}
                                userTotal={userTotal}
                                deletedTotal={deletedTotal}
                                showDeletedUsers={showDeletedUsers}
                                setShowDeletedUsers={setShowDeletedUsers}
                                onLogAction={logAdminAction}
                                onRefreshRequested={() => {
                                    fetchStats();
                                    fetchUsers();
                                    fetchActivityLogs();
                                }}
                            />
                        )}

                        {activeTab === 'announcements' && (
                            <LazyAnnouncementsTab
                                announcements={announcements}
                                announcementsLoading={announcementsLoading}
                                onCreateAnnouncement={handleCreateAnnouncement}
                                onDeleteAnnouncement={handleDeleteAnnouncement}
                            />
                        )}

                        {activeTab === 'assignments' && (
                            <LazyTeacherAssignmentsTab
                                currentUserId={user?.id}
                                onLogAction={async (tableName, action, recordId, oldData, newData) => {
                                    await logAdminAction(tableName, action, recordId, oldData, newData);
                                    fetchActivityLogs();
                                }}
                            />
                        )}

                        {activeTab === 'activity' && (
                            <LazyActivityLogsTab
                                activityLogs={activityLogs}
                                logsLoading={logsLoading}
                                error={logsError}
                                onRetry={fetchActivityLogs}
                                logSearchTerm={logSearchTerm}
                                setLogSearchTerm={setLogSearchTerm}
                                logPage={logPage}
                                setLogPage={setLogPage}
                                logTotal={logTotal}
                                fetchActivityLogs={fetchActivityLogs}
                            />
                        )}

                        {activeTab === 'system' && (
                            <LazySystemTab
                                systemHealth={systemHealth}
                                isChecking={isChecking}
                                checkSystemHealth={checkSystemHealth}
                                stats={stats}
                                deletedTotal={deletedTotal}
                                logTotal={logTotal}
                            />
                        )}

                        {activeTab === 'modul-ajar-bank' && (
                            <LazyModulAjarBankTab />
                        )}

                        {activeTab === 'notifications' && (
                            <LazyTelegramNotificationTab />
                        )}
                    </Suspense>
                </div>

                {/* Error Toast */}
                <AdminErrorToast
                    error={error}
                    onDismiss={() => setError(null)}
                />

                {/* Delete Confirmation Modal */}
                <AdminDeleteUserModal
                    isOpen={deleteModal.show}
                    user={deleteModal.user}
                    isDeleting={isDeleting}
                    onClose={() => setDeleteModal({ show: false, user: null })}
                    onConfirm={confirmSoftDelete}
                />

                {/* Success / Undo Toast */}
                <AdminUndoToast
                    isOpen={undoToast.show}
                    user={undoToast.user}
                    onUndo={(u) => {
                        restoreUser(u);
                        setUndoToast({ show: false, user: null, timeout: null });
                    }}
                    onDismiss={() => setUndoToast({ show: false, user: null, timeout: null })}
                />
            </div>
        </div>
    );
};

export default AdminPage;
