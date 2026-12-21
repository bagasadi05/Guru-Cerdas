import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../../../../services/supabase';
import type { UserRoleRecord } from '../types';
import { USER_PAGE_SIZE, sanitizeSearchTerm } from '../utils';

interface UseAdminUsersOptions {
    currentUserId?: string;
    onError: (msg: string) => void;
    onLogAction?: (tableName: string, action: string, recordId: string, oldData?: unknown, newData?: unknown) => Promise<void>;
    onAfterMutation?: () => void;
}

const isActiveApprovedAdmin = (user?: UserRoleRecord | null): boolean =>
    Boolean(user && user.role === 'admin' && user.is_approved === true && !user.deleted_at);

export const useAdminUsers = ({ currentUserId, onError, onLogAction, onAfterMutation }: UseAdminUsersOptions) => {
    const [users, setUsers] = useState<UserRoleRecord[]>([]);
    const [deletedUsers, setDeletedUsers] = useState<UserRoleRecord[]>([]);
    const [showDeletedUsers, setShowDeletedUsers] = useState(false);
    const [usersLoading, setUsersLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
    const [roleFilter, setRoleFilter] = useState<string>('all');
    const [userPage, setUserPage] = useState(1);
    const [userTotal, setUserTotal] = useState(0);
    const [deletedPage, setDeletedPage] = useState(1);
    const [deletedTotal, setDeletedTotal] = useState(0);

    const [editingUserId, setEditingUserId] = useState<string | null>(null);
    const [newRole, setNewRole] = useState<string>('');
    const [newName, setNewName] = useState<string>('');
    const [updating, setUpdating] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);

    const [deleteModal, setDeleteModal] = useState<{ show: boolean; user: UserRoleRecord | null }>({
        show: false,
        user: null,
    });

    const [undoToast, setUndoToast] = useState<{
        show: boolean;
        user: UserRoleRecord | null;
        timeout: ReturnType<typeof setTimeout> | null;
    }>({
        show: false,
        user: null,
        timeout: null,
    });

    const fetchSeqRef = useRef(0);
    const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const clearUndoTimer = useCallback(() => {
        if (undoTimerRef.current) {
            clearTimeout(undoTimerRef.current);
            undoTimerRef.current = null;
        }
    }, []);

    useEffect(() => {
        return () => {
            clearUndoTimer();
        };
    }, [clearUndoTimer]);

    useEffect(() => {
        const handle = setTimeout(() => setDebouncedSearchTerm(searchTerm.trim()), 300);
        return () => clearTimeout(handle);
    }, [searchTerm]);

    useEffect(() => {
        const pageCount = Math.max(1, Math.ceil(userTotal / USER_PAGE_SIZE));
        if (userPage > pageCount) {
            setUserPage(pageCount);
        }
    }, [userTotal, userPage]);

    useEffect(() => {
        const pageCount = Math.max(1, Math.ceil(deletedTotal / USER_PAGE_SIZE));
        if (deletedPage > pageCount) {
            setDeletedPage(pageCount);
        }
    }, [deletedTotal, deletedPage]);

    const fetchUsers = useCallback(async () => {
        const seq = ++fetchSeqRef.current;
        setUsersLoading(true);
        const safeSearch = sanitizeSearchTerm(debouncedSearchTerm);
        const activeFrom = (userPage - 1) * USER_PAGE_SIZE;
        const activeTo = activeFrom + USER_PAGE_SIZE - 1;
        const deletedFrom = (deletedPage - 1) * USER_PAGE_SIZE;
        const deletedTo = deletedFrom + USER_PAGE_SIZE - 1;

        try {
            let activeQuery = supabase
                .from('user_roles')
                .select('*', { count: 'exact' })
                .is('deleted_at', null);

            let deletedQuery = supabase
                .from('user_roles')
                .select('*', { count: 'exact' })
                .not('deleted_at', 'is', null);

            if (safeSearch) {
                activeQuery = activeQuery.or(`full_name.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%`);
                deletedQuery = deletedQuery.or(`full_name.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%`);
            }

            if (roleFilter !== 'all') {
                activeQuery = activeQuery.eq('role', roleFilter);
                deletedQuery = deletedQuery.eq('role', roleFilter);
            }

            const [activeResult, deletedResult] = await Promise.all([
                activeQuery.order('created_at', { ascending: false }).range(activeFrom, activeTo),
                deletedQuery.order('deleted_at', { ascending: false }).range(deletedFrom, deletedTo),
            ]);

            if (seq !== fetchSeqRef.current) return;

            if (activeResult.error) throw activeResult.error;
            if (deletedResult.error) throw deletedResult.error;

            setUsers((activeResult.data || []) as UserRoleRecord[]);
            setUserTotal(activeResult.count || 0);
            setDeletedUsers((deletedResult.data || []) as UserRoleRecord[]);
            setDeletedTotal(deletedResult.count || 0);
        } catch (err: unknown) {
            if (seq !== fetchSeqRef.current) return;
            onError((err as Error).message);
            setUsers([]);
            setDeletedUsers([]);
            setUserTotal(0);
            setDeletedTotal(0);
        } finally {
            if (seq === fetchSeqRef.current) {
                setUsersLoading(false);
            }
        }
    }, [debouncedSearchTerm, userPage, deletedPage, roleFilter, onError]);

    const wouldRemoveLastAdmin = useCallback(async (targetUserId: string): Promise<boolean> => {
        const { count, error } = await supabase
            .from('user_roles')
            .select('user_id', { count: 'exact', head: true })
            .eq('role', 'admin')
            .eq('is_approved', true)
            .is('deleted_at', null)
            .neq('user_id', targetUserId);
        if (error) {
            throw error;
        }
        return (count ?? 0) === 0;
    }, []);

    const handleUpdateUser = async (userId: string) => {
        if (!newRole) return;
        if (currentUserId && userId === currentUserId) {
            onError('Tidak dapat mengubah akun sendiri');
            return;
        }
        setUpdating(true);
        try {
            const userToUpdate = users.find((u) => u.user_id === userId) || null;
            if (isActiveApprovedAdmin(userToUpdate) && newRole !== 'admin') {
                const isLast = await wouldRemoveLastAdmin(userId);
                if (isLast) {
                    onError('Tidak dapat menurunkan role admin aktif terakhir.');
                    return;
                }
            }

            const { data, error } = await supabase
                .from('user_roles')
                .update({ role: newRole as 'admin' | 'teacher' | 'student' | 'parent', full_name: newName || null })
                .eq('user_id', userId)
                .select('user_id');
            if (error) throw error;
            if (!data || data.length === 0) {
                throw new Error('Tidak ada data pengguna yang diperbarui. Pastikan akun Anda memiliki izin admin.');
            }
            const updatedUser = userToUpdate
                ? { ...userToUpdate, role: newRole, full_name: newName }
                : { user_id: userId, role: newRole, full_name: newName };
            if (onLogAction) {
                await onLogAction('user_roles', 'UPDATE', userId, userToUpdate, updatedUser);
            }
            setEditingUserId(null);
            fetchUsers();
            onAfterMutation?.();
        } catch (err: unknown) {
            onError('Error: ' + (err as Error).message);
        } finally {
            setUpdating(false);
        }
    };

    const handleToggleApproval = async (userId: string, currentStatus: boolean) => {
        if (currentUserId && userId === currentUserId) {
            onError('Tidak dapat mengubah status persetujuan akun sendiri');
            return;
        }
        try {
            const userToUpdate = users.find((u) => u.user_id === userId) || null;
            const nextStatus = !currentStatus;
            if (isActiveApprovedAdmin(userToUpdate) && !nextStatus) {
                const isLast = await wouldRemoveLastAdmin(userId);
                if (isLast) {
                    onError('Tidak dapat mencabut persetujuan admin aktif terakhir.');
                    return;
                }
            }
            const { data, error } = await supabase
                .from('user_roles')
                .update({ is_approved: nextStatus })
                .eq('user_id', userId)
                .select('user_id, is_approved')
                .maybeSingle();
            if (error) throw error;
            if (!data || data.is_approved !== nextStatus) {
                throw new Error('Status persetujuan tidak berubah. Pastikan akun Anda memiliki izin admin.');
            }
            const updatedUser = userToUpdate
                ? { ...userToUpdate, is_approved: nextStatus }
                : { user_id: userId, is_approved: nextStatus };
            if (onLogAction) {
                await onLogAction('user_roles', 'UPDATE', userId, userToUpdate, updatedUser);
            }
            fetchUsers();
            onAfterMutation?.();
        } catch (err: unknown) {
            onError('Error: ' + (err as Error).message);
        }
    };

    const openDeleteModal = (userToDelete: UserRoleRecord) => {
        if (currentUserId && userToDelete.user_id === currentUserId) {
            onError('Tidak dapat menghapus akun sendiri');
            return;
        }
        setDeleteModal({ show: true, user: userToDelete });
    };

    const dismissUndoToast = useCallback(() => {
        clearUndoTimer();
        setUndoToast({ show: false, user: null, timeout: null });
    }, [clearUndoTimer]);

    const confirmSoftDelete = async () => {
        const userToDelete = deleteModal.user;
        if (!userToDelete) return;
        if (currentUserId && userToDelete.user_id === currentUserId) {
            onError('Tidak dapat menghapus akun sendiri');
            return;
        }

        setIsDeleting(true);
        try {
            if (isActiveApprovedAdmin(userToDelete)) {
                const isLast = await wouldRemoveLastAdmin(userToDelete.user_id);
                if (isLast) {
                    onError('Tidak dapat menghapus admin aktif terakhir.');
                    return;
                }
            }

            const deletedAt = new Date().toISOString();
            const { data, error } = await supabase
                .from('user_roles')
                .update({ deleted_at: deletedAt } as any) // eslint-disable-line @typescript-eslint/no-explicit-any
                .eq('user_id', userToDelete.user_id)
                .select('user_id');

            if (error) throw error;
            if (!data || data.length === 0) {
                throw new Error('Pengguna tidak dapat dihapus. Pastikan akun Anda memiliki izin admin.');
            }

            if (onLogAction) {
                await onLogAction('user_roles', 'UPDATE', userToDelete.user_id, userToDelete, {
                    ...userToDelete,
                    deleted_at: deletedAt,
                });
            }

            setDeleteModal({ show: false, user: null });
            fetchUsers();
            onAfterMutation?.();

            clearUndoTimer();
            const timeoutId = setTimeout(() => {
                undoTimerRef.current = null;
                setUndoToast({ show: false, user: null, timeout: null });
            }, 3000);
            undoTimerRef.current = timeoutId;
            setUndoToast({ show: true, user: userToDelete, timeout: timeoutId });
        } catch (err: unknown) {
            onError('Error: ' + (err as Error).message);
        } finally {
            setIsDeleting(false);
        }
    };

    const restoreUser = async (userToRestore: UserRoleRecord) => {
        clearUndoTimer();
        setUndoToast({ show: false, user: null, timeout: null });
        try {
            const { data, error } = await supabase
                .from('user_roles')
                .update({ deleted_at: null } as any) // eslint-disable-line @typescript-eslint/no-explicit-any
                .eq('user_id', userToRestore.user_id)
                .select('user_id');

            if (error) throw error;
            if (!data || data.length === 0) {
                throw new Error('Pengguna tidak dapat dipulihkan. Pastikan akun Anda memiliki izin admin.');
            }

            if (onLogAction) {
                await onLogAction('user_roles', 'UPDATE', userToRestore.user_id, userToRestore, {
                    ...userToRestore,
                    deleted_at: null,
                });
            }
            fetchUsers();
            onAfterMutation?.();
        } catch (err: unknown) {
            onError('Error: ' + (err as Error).message);
        }
    };

    const permanentDeleteUser = async (userId: string) => {
        if (!userId) return;
        if (currentUserId && userId === currentUserId) {
            onError('Tidak dapat menghapus akun sendiri secara permanen');
            return;
        }

        setIsDeleting(true);
        try {
            const deletedUser = deletedUsers.find((u) => u.user_id === userId) || null;
            if (isActiveApprovedAdmin(deletedUser)) {
                const isLast = await wouldRemoveLastAdmin(userId);
                if (isLast) {
                    onError('Tidak dapat menghapus admin aktif terakhir.');
                    return;
                }
            }

            const { data, error } = await supabase
                .from('user_roles')
                .delete()
                .eq('user_id', userId)
                .select('user_id');

            if (error) throw error;
            if (!data || data.length === 0) {
                throw new Error('Pengguna tidak dapat dihapus secara permanen. Pastikan data sudah di-soft-delete dan Anda memiliki izin admin.');
            }

            if (onLogAction) {
                await onLogAction('user_roles', 'DELETE', userId, deletedUser, null);
            }
            fetchUsers();
            onAfterMutation?.();
        } catch (err: unknown) {
            onError('Error: ' + (err as Error).message);
        } finally {
            setIsDeleting(false);
        }
    };

    return {
        users,
        deletedUsers,
        showDeletedUsers,
        setShowDeletedUsers,
        usersLoading,
        searchTerm,
        setSearchTerm,
        debouncedSearchTerm,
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
        dismissUndoToast,
        fetchUsers,
        handleUpdateUser,
        handleToggleApproval,
        openDeleteModal,
        confirmSoftDelete,
        restoreUser,
        permanentDeleteUser,
    };
};
