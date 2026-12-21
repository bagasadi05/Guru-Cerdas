import React, { useState, useEffect, useCallback } from 'react';
import {
    Search,
    Loader2,
    Edit2,
    Save,
    X,
    Trash2,
    Undo2,
    UserPlus,
    AlertTriangle,
    ShieldAlert,
} from 'lucide-react';
import { UserRoleRecord } from './types';
import { getRoleBadgeClass } from './components';
import { Button } from '../../ui/Button';
import { useAuth } from '../../../hooks/useAuth';
import { createClient } from '@supabase/supabase-js';
import { supabase } from '../../../services/supabase';
import { USER_PAGE_SIZE } from './utils';

type AssignableRole =
    | 'admin'
    | 'teacher'
    | 'waka_kesiswaan'
    | 'waka_kurikulum'
    | 'kepala_madrasah'
    | 'student'
    | 'parent';

interface TeacherAssignmentSummaryRow {
    teacher_user_id: string;
    assignment_role: string;
    notes: string | null;
    classes: { name: string } | { name: string }[] | null;
}

interface UsersTabProps {
    currentUserId?: string;
    users: UserRoleRecord[];
    deletedUsers: UserRoleRecord[];
    usersLoading: boolean;
    searchTerm: string;
    setSearchTerm: (term: string) => void;
    roleFilter: string;
    setRoleFilter: (filter: string) => void;
    userPage: number;
    setUserPage: React.Dispatch<React.SetStateAction<number>>;
    deletedPage: number;
    setDeletedPage: React.Dispatch<React.SetStateAction<number>>;
    editingUserId: string | null;
    setEditingUserId: (id: string | null) => void;
    newRole: string;
    setNewRole: (role: string) => void;
    newName: string;
    setNewName: (name: string) => void;
    updating: boolean;
    isDeleting?: boolean;
    handleUpdateUser: (userId: string) => Promise<void>;
    openDeleteModal: (user: UserRoleRecord) => void;
    restoreUser: (user: UserRoleRecord) => Promise<void>;
    permanentDeleteUser: (userId: string) => Promise<void>;
    userTotal: number;
    deletedTotal: number;
    showDeletedUsers: boolean;
    setShowDeletedUsers: (show: boolean) => void;
    handleToggleApproval?: (userId: string, currentStatus: boolean) => Promise<void>;
    onLogAction?: (tableName: string, action: string, recordId: string, oldData?: unknown, newData?: unknown) => Promise<void>;
    onRefreshRequested?: () => void;
}

const roleLabelMap: Record<string, string> = {
    admin: 'Admin',
    teacher: 'Guru',
    waka_kesiswaan: 'Waka Kesiswaan',
    waka_kurikulum: 'Waka Kurikulum',
    kepala_madrasah: 'Kepala Madrasah',
    student: 'Siswa',
    parent: 'Orang Tua',
    user: 'Pengguna',
};

const getRoleLabel = (value?: string | null) => {
    if (!value) return roleLabelMap.user;
    return roleLabelMap[value] || value;
};

export const UsersTab: React.FC<UsersTabProps> = ({
    currentUserId,
    users,
    deletedUsers,
    usersLoading,
    searchTerm,
    setSearchTerm,
    roleFilter,
    setRoleFilter,
    userPage,
    setUserPage,
    deletedPage,
    setDeletedPage,
    editingUserId,
    setEditingUserId,
    newRole,
    setNewRole,
    newName,
    setNewName,
    updating,
    isDeleting = false,
    handleUpdateUser,
    openDeleteModal,
    restoreUser,
    permanentDeleteUser,
    userTotal,
    deletedTotal,
    showDeletedUsers,
    setShowDeletedUsers,
    handleToggleApproval,
    onLogAction,
    onRefreshRequested,
}) => {
    const { user } = useAuth();
    const activeCurrentUserId = currentUserId ?? user?.id;

    const [showAddModal, setShowAddModal] = useState(false);
    const [addUserForm, setAddUserForm] = useState<{ name: string; email: string; password: string; role: AssignableRole }>({
        name: '',
        email: '',
        password: '',
        role: 'teacher',
    });
    const [isAddingUser, setIsAddingUser] = useState(false);
    const [addUserError, setAddUserError] = useState<string | null>(null);
    const [walasAssignments, setWalasAssignments] = useState<Record<string, string[]>>({});
    const [permanentDeleteTarget, setPermanentDeleteTarget] = useState<UserRoleRecord | null>(null);
    const [isPermanentDeleting, setIsPermanentDeleting] = useState(false);

    const activeApprovedAdminCount = users.filter(
        (u) => u.role === 'admin' && u.is_approved !== false && !u.deleted_at
    ).length;

    const getProtectionReason = (target: UserRoleRecord): string | null => {
        if (target.user_id === activeCurrentUserId) {
            return 'Akun Anda sendiri tidak dapat diubah atau dihapus dari sini.';
        }
        if (
            target.role === 'admin' &&
            target.is_approved !== false &&
            !target.deleted_at &&
            activeApprovedAdminCount <= 1
        ) {
            return 'Admin aktif terakhir tidak dapat dinonaktifkan, diubah perannya, atau dihapus.';
        }
        return null;
    };

    const closeAddModal = useCallback(() => {
        if (isAddingUser) return;
        setShowAddModal(false);
        setAddUserError(null);
    }, [isAddingUser]);

    const closePermanentDeleteModal = useCallback(() => {
        if (isPermanentDeleting) return;
        setPermanentDeleteTarget(null);
    }, [isPermanentDeleting]);

    useEffect(() => {
        if (!showAddModal) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') closeAddModal();
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [showAddModal, closeAddModal]);

    useEffect(() => {
        if (!permanentDeleteTarget) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') closePermanentDeleteModal();
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [permanentDeleteTarget, closePermanentDeleteModal]);

    useEffect(() => {
        const fetchAssignments = async () => {
            try {
                const { data: semesters } = await supabase
                    .from('semesters')
                    .select('id')
                    .eq('is_active', true)
                    .limit(1);
                if (!semesters || semesters.length === 0) return;

                const { data } = await supabase
                    .from('teacher_class_assignments')
                    .select('teacher_user_id, assignment_role, notes, classes(name)')
                    .in('assignment_role', ['homeroom', 'assistant'])
                    .eq('semester_id', semesters[0].id)
                    .is('deleted_at', null);

                if (data) {
                    const mapping: Record<string, string[]> = {};
                    (data as TeacherAssignmentSummaryRow[]).forEach((a) => {
                        if (!mapping[a.teacher_user_id]) mapping[a.teacher_user_id] = [];
                        const roleLabel =
                            a.assignment_role === 'assistant' || a.notes === 'Asisten'
                                ? 'Asisten'
                                : 'Walas';
                        const cls = Array.isArray(a.classes) ? a.classes[0] : a.classes;
                        const className = cls?.name?.replace('Kelas ', '') || '';
                        mapping[a.teacher_user_id].push(className ? `${roleLabel} ${className}` : roleLabel);
                    });
                    setWalasAssignments(mapping);
                }
            } catch (err) {
                console.error('Failed to fetch walas assignments:', err);
            }
        };
        fetchAssignments();
    }, []);

    const handleAddUser = async (e: React.FormEvent) => {
        e.preventDefault();
        setAddUserError(null);
        setIsAddingUser(true);
        try {
            // Gunakan tempClient dengan persistSession: false agar tidak me-logout admin
            const tempClient = createClient(
                import.meta.env.VITE_SUPABASE_URL,
                import.meta.env.VITE_SUPABASE_ANON_KEY,
                { auth: { persistSession: false, autoRefreshToken: false } }
            );

            const { data, error } = await tempClient.auth.signUp({
                email: addUserForm.email,
                password: addUserForm.password,
                options: {
                    data: { full_name: addUserForm.name },
                },
            });

            if (error) throw error;
            if (!data.user) throw new Error('Gagal membuat akun.');

            const createdUserId = data.user.id;
            const rolePayload = {
                role: addUserForm.role,
                is_approved: true,
            };

            const { error: updateError } = await supabase
                .from('user_roles')
                .update(rolePayload)
                .eq('user_id', createdUserId);

            if (updateError) {
                setAddUserError(
                    `Akun autentikasi berhasil dibuat (${addUserForm.email}), tetapi sinkronisasi peran ke "${getRoleLabel(addUserForm.role)}" gagal: ${updateError.message}. Silakan muat ulang daftar pengguna dan atur peran secara manual atau sinkronkan tabel user_roles.`
                );
                if (onRefreshRequested) onRefreshRequested();
                return;
            }

            if (onLogAction) {
                await onLogAction('user_roles', 'INSERT', createdUserId, null, {
                    user_id: createdUserId,
                    email: addUserForm.email,
                    full_name: addUserForm.name,
                    role: addUserForm.role,
                    is_approved: true,
                });
            }

            setShowAddModal(false);
            setAddUserError(null);
            setAddUserForm({ name: '', email: '', password: '', role: 'teacher' });
            if (onRefreshRequested) onRefreshRequested();
        } catch (err: unknown) {
            setAddUserError(err instanceof Error ? err.message : 'Gagal menambahkan pengguna.');
        } finally {
            setIsAddingUser(false);
        }
    };

    const handleConfirmPermanentDelete = async () => {
        if (!permanentDeleteTarget) return;
        setIsPermanentDeleting(true);
        try {
            await permanentDeleteUser(permanentDeleteTarget.user_id);
            setPermanentDeleteTarget(null);
        } finally {
            setIsPermanentDeleting(false);
        }
    };

    const userPageCount = Math.max(1, Math.ceil(userTotal / USER_PAGE_SIZE));
    const deletedPageCount = Math.max(1, Math.ceil(deletedTotal / USER_PAGE_SIZE));

    const userRangeStart = userTotal === 0 ? 0 : (userPage - 1) * USER_PAGE_SIZE + 1;
    const userRangeEnd = userTotal === 0 ? 0 : Math.min(userRangeStart + users.length - 1, userTotal);
    const deletedRangeStart = deletedTotal === 0 ? 0 : (deletedPage - 1) * USER_PAGE_SIZE + 1;
    const deletedRangeEnd = deletedTotal === 0 ? 0 : Math.min(deletedRangeStart + deletedUsers.length - 1, deletedTotal);

    return (
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-hidden">
            {/* Controls */}
            <div className="p-6 border-b border-gray-100 dark:border-gray-700 flex flex-col md:flex-row gap-4">
                <div className="flex-1 relative">
                    <label htmlFor="admin-users-search" className="sr-only">
                        Cari nama atau email pengguna
                    </label>
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} aria-hidden="true" />
                    <input
                        id="admin-users-search"
                        type="text"
                        placeholder="Cari nama atau email..."
                        value={searchTerm}
                        onChange={(e) => {
                            setSearchTerm(e.target.value);
                            setUserPage(1);
                            setDeletedPage(1);
                        }}
                        className="w-full pl-10 pr-4 py-2.5 min-h-[44px] sm:min-h-[40px] bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                    />
                </div>
                <div>
                    <label htmlFor="admin-users-role-filter" className="sr-only">
                        Filter berdasarkan peran
                    </label>
                    <select
                        id="admin-users-role-filter"
                        value={roleFilter}
                        onChange={(e) => {
                            setRoleFilter(e.target.value);
                            setUserPage(1);
                            setDeletedPage(1);
                        }}
                        className="w-full md:w-auto px-4 py-2.5 min-h-[44px] sm:min-h-[40px] bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                    >
                        <option value="all">Semua Peran</option>
                        <option value="admin">Admin</option>
                        <option value="teacher">Guru</option>
                        <option value="waka_kesiswaan">Waka Kesiswaan</option>
                        <option value="waka_kurikulum">Waka Kurikulum</option>
                        <option value="kepala_madrasah">Kepala Madrasah</option>
                        <option value="student">Siswa</option>
                        <option value="parent">Orang Tua</option>
                    </select>
                </div>
                <Button
                    onClick={() => {
                        setAddUserError(null);
                        setShowAddModal(true);
                    }}
                    className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] whitespace-nowrap bg-brand-600 hover:bg-brand-700 text-white"
                >
                    <UserPlus size={18} aria-hidden="true" />
                    <span>Tambah Pengguna</span>
                </Button>
            </div>

            {/* User Table */}
            <div className="overflow-x-auto">
                <table className="w-full" aria-label="Tabel Daftar Pengguna">
                    <thead className="bg-gray-50 dark:bg-gray-900/50">
                        <tr className="text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider">
                            <th className="px-6 py-4 text-left">Pengguna</th>
                            <th className="px-6 py-4 text-left">Peran</th>
                            <th className="px-6 py-4 text-left">Persetujuan</th>
                            <th className="px-6 py-4 text-left">Bergabung</th>
                            <th className="px-6 py-4 text-right">Aksi</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                        {usersLoading ? (
                            <tr>
                                <td colSpan={5} className="px-6 py-12 text-center">
                                    <Loader2 className="w-8 h-8 animate-spin text-brand-500 mx-auto" aria-label="Memuat daftar pengguna" />
                                </td>
                            </tr>
                        ) : users.length === 0 ? (
                            <tr>
                                <td colSpan={5} className="px-6 py-12 text-center text-gray-600 dark:text-gray-400">
                                    Tidak ada pengguna ditemukan
                                </td>
                            </tr>
                        ) : users.map((u) => {
                            const protectionReason = getProtectionReason(u);
                            const isProtected = Boolean(protectionReason);
                            const isSelf = u.user_id === activeCurrentUserId;

                            return (
                                <tr key={u.user_id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30">
                                    <td className="px-6 py-4">
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 shrink-0 rounded-full bg-gradient-to-br from-brand-600 to-brand-700 flex items-center justify-center text-white font-bold">
                                                {u.full_name?.[0]?.toUpperCase() || u.email?.[0]?.toUpperCase() || 'U'}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                {editingUserId === u.user_id && !isProtected ? (
                                                    <>
                                                        <label htmlFor={`edit-user-name-${u.user_id}`} className="sr-only">
                                                            Nama lengkap untuk {u.email}
                                                        </label>
                                                        <input
                                                            id={`edit-user-name-${u.user_id}`}
                                                            type="text"
                                                            value={newName}
                                                            onChange={(e) => setNewName(e.target.value)}
                                                            className="w-full px-2 py-1.5 mb-1 text-sm font-medium border-2 border-brand-500 rounded-lg dark:bg-gray-900"
                                                            placeholder="Nama Lengkap"
                                                            autoFocus
                                                        />
                                                    </>
                                                ) : (
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <p className="font-medium text-gray-900 dark:text-white truncate">
                                                            {u.full_name || 'Tanpa Nama'}
                                                        </p>
                                                        {isSelf && (
                                                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-800">
                                                                Anda
                                                            </span>
                                                        )}
                                                        {!isSelf && isProtected && (
                                                            <span
                                                                title={protectionReason || undefined}
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800"
                                                            >
                                                                <ShieldAlert size={12} aria-hidden="true" />
                                                                Admin Terakhir
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                                <p className="text-xs text-gray-600 dark:text-gray-400 truncate">{u.email}</p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4">
                                        {editingUserId === u.user_id && !isProtected ? (
                                            <div className="flex items-center gap-2">
                                                <label htmlFor={`edit-user-role-${u.user_id}`} className="sr-only">
                                                    Peran untuk {u.full_name || u.email}
                                                </label>
                                                <select
                                                    id={`edit-user-role-${u.user_id}`}
                                                    value={newRole}
                                                    onChange={(e) => setNewRole(e.target.value)}
                                                    className="px-3 py-1.5 min-h-[44px] sm:min-h-[36px] text-sm border-2 border-brand-500 rounded-lg bg-white dark:bg-gray-900"
                                                >
                                                    <option value="admin">Admin</option>
                                                    <option value="teacher">Guru</option>
                                                    <option value="waka_kesiswaan">Waka Kesiswaan</option>
                                                    <option value="waka_kurikulum">Waka Kurikulum</option>
                                                    <option value="kepala_madrasah">Kepala Madrasah</option>
                                                    <option value="student">Siswa</option>
                                                    <option value="parent">Orang Tua</option>
                                                </select>
                                                <button
                                                    type="button"
                                                    onClick={() => handleUpdateUser(u.user_id)}
                                                    disabled={updating}
                                                    aria-label={`Simpan perubahan untuk ${u.full_name || u.email}`}
                                                    className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center p-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                                                >
                                                    {updating ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Save size={14} aria-hidden="true" />}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingUserId(null)}
                                                    aria-label="Batal edit"
                                                    className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center p-1.5 bg-gray-200 dark:bg-gray-700 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                                                >
                                                    <X size={14} aria-hidden="true" />
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="flex flex-col gap-1.5 items-start">
                                                <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getRoleBadgeClass(u.role || 'user')}`}>
                                                    {getRoleLabel(u.role)}
                                                </span>
                                                {walasAssignments[u.user_id]?.map((assignment, idx) => (
                                                    <span
                                                        key={idx}
                                                        className="px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-800 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-200 dark:border-blue-800"
                                                    >
                                                        {assignment}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </td>
                                    <td className="px-6 py-4">
                                        <div className="flex items-center gap-2">
                                            {u.is_approved ? (
                                                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/20 dark:text-emerald-300 dark:border-emerald-900/50">
                                                    Disetujui
                                                </span>
                                            ) : (
                                                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/20 dark:text-amber-300 dark:border-amber-900/50 animate-pulse">
                                                    Menunggu
                                                </span>
                                            )}
                                            {!isProtected && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleToggleApproval?.(u.user_id, !!u.is_approved)}
                                                    className={`text-xs min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded-lg border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                                                        u.is_approved
                                                            ? 'border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800'
                                                            : 'border-brand-200 text-brand-700 hover:bg-brand-50 dark:border-brand-800 dark:text-brand-400 dark:hover:bg-brand-950/20 font-medium'
                                                    }`}
                                                >
                                                    {u.is_approved ? 'Blokir' : 'Setujui'}
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-sm text-gray-600 dark:text-gray-400">
                                        {u.created_at ? new Date(u.created_at).toLocaleDateString('id-ID') : '-'}
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                        <div className="flex justify-end gap-2">
                                            <button
                                                type="button"
                                                disabled={isProtected || isDeleting}
                                                title={protectionReason || `Edit ${u.full_name || u.email}`}
                                                aria-label={`Edit pengguna ${u.full_name || u.email}`}
                                                onClick={() => {
                                                    setEditingUserId(u.user_id);
                                                    setNewRole(u.role || 'teacher');
                                                    setNewName(u.full_name || '');
                                                }}
                                                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center p-2 text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/20 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                                            >
                                                <Edit2 size={16} aria-hidden="true" />
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isProtected || isDeleting}
                                                title={protectionReason || `Hapus ${u.full_name || u.email}`}
                                                aria-label={`Hapus pengguna ${u.full_name || u.email}`}
                                                onClick={() => openDeleteModal(u)}
                                                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                                            >
                                                <Trash2 size={16} aria-hidden="true" />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            {/* Pagination Controls active users */}
            {!usersLoading && userTotal > 0 && (
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 px-6 py-4 border-t border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900/10">
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                        Menampilkan {userRangeStart}-{userRangeEnd} dari {userTotal}
                    </p>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setUserPage((prev) => Math.max(1, prev - 1))}
                            disabled={userPage === 1 || usersLoading}
                            className="px-3 py-2 min-h-[44px] sm:min-h-[36px] text-sm bg-gray-100 dark:bg-gray-700 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-200 dark:hover:bg-gray-600 transition-all"
                        >
                            Sebelumnya
                        </button>
                        <span className="text-sm text-gray-600 dark:text-gray-400">
                            Halaman {userPage} dari {userPageCount}
                        </span>
                        <button
                            type="button"
                            onClick={() => setUserPage((prev) => Math.min(userPageCount, prev + 1))}
                            disabled={userPage >= userPageCount || usersLoading}
                            className="px-3 py-2 min-h-[44px] sm:min-h-[36px] text-sm bg-gray-100 dark:bg-gray-700 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-200 dark:hover:bg-gray-600 transition-all"
                        >
                            Berikutnya
                        </button>
                    </div>
                </div>
            )}

            {/* Deleted Users Toggle Block */}
            <div className="mt-8 border-t border-gray-100 dark:border-gray-700 pt-6">
                <div className="px-6 pb-4 flex items-center justify-between gap-3">
                    <div>
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white">Pengguna yang Dihapus</h3>
                        <p className="text-xs text-gray-600 dark:text-gray-400">Daftar akun yang dinonaktifkan (dapat dipulihkan)</p>
                    </div>
                    <Button
                        variant="outline"
                        aria-expanded={showDeletedUsers}
                        onClick={() => setShowDeletedUsers(!showDeletedUsers)}
                        className="min-h-[44px] sm:min-h-[38px] bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300"
                    >
                        {showDeletedUsers ? 'Sembunyikan' : `Tampilkan (${deletedTotal})`}
                    </Button>
                </div>

                {showDeletedUsers && (
                    <div className="animate-fade-in">
                        <div className="overflow-x-auto border-t border-gray-100 dark:border-gray-700">
                            <table className="w-full" aria-label="Tabel Pengguna yang Dihapus">
                                <thead className="bg-red-50/30 dark:bg-red-950/10">
                                    <tr className="text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider">
                                        <th className="px-6 py-4 text-left">Pengguna</th>
                                        <th className="px-6 py-4 text-left">Peran Sebelum Hapus</th>
                                        <th className="px-6 py-4 text-left">Tanggal Dihapus</th>
                                        <th className="px-6 py-4 text-right">Aksi Pemulihan</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                    {usersLoading ? (
                                        <tr>
                                            <td colSpan={4} className="px-6 py-12 text-center">
                                                <Loader2 className="w-8 h-8 animate-spin text-brand-500 mx-auto" aria-label="Memuat pengguna terhapus" />
                                            </td>
                                        </tr>
                                    ) : deletedUsers.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className="px-6 py-12 text-center text-gray-600 dark:text-gray-400">
                                                Tidak ada pengguna terhapus ditemukan
                                            </td>
                                        </tr>
                                    ) : deletedUsers.map((u) => {
                                        const isSelf = u.user_id === activeCurrentUserId;
                                        return (
                                            <tr key={u.user_id} className="hover:bg-red-50/10 dark:hover:bg-red-950/5">
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-10 h-10 shrink-0 rounded-full bg-gray-300 dark:bg-gray-700 flex items-center justify-center text-gray-700 dark:text-gray-200 font-bold">
                                                            {u.full_name?.[0]?.toUpperCase() || u.email?.[0]?.toUpperCase() || 'U'}
                                                        </div>
                                                        <div>
                                                            <p className="font-medium text-gray-600 dark:text-gray-300 line-through">
                                                                {u.full_name || 'Tanpa Nama'}
                                                            </p>
                                                            <p className="text-xs text-gray-500 dark:text-gray-400">{u.email}</p>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getRoleBadgeClass(u.role || 'user')} opacity-75`}>
                                                        {getRoleLabel(u.role)}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4 text-sm text-gray-600 dark:text-gray-400">
                                                    {u.deleted_at ? new Date(u.deleted_at).toLocaleDateString('id-ID') : '-'}
                                                </td>
                                                <td className="px-6 py-4 text-right">
                                                    <div className="flex justify-end gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => restoreUser(u)}
                                                            className="min-h-[44px] sm:min-h-[36px] px-3 py-2 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-all border border-emerald-200 dark:border-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                                                            title="Pulihkan Pengguna"
                                                        >
                                                            <Undo2 size={14} aria-hidden="true" />
                                                            Pulihkan
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={isSelf || isPermanentDeleting}
                                                            onClick={() => setPermanentDeleteTarget(u)}
                                                            className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                                                            title={isSelf ? 'Akun Anda sendiri tidak dapat dihapus permanen.' : 'Hapus Permanen'}
                                                            aria-label={`Hapus permanen ${u.full_name || u.email}`}
                                                        >
                                                            <Trash2 size={16} aria-hidden="true" />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* Pagination Deleted Users */}
                        {!usersLoading && deletedTotal > 0 && (
                            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 px-6 py-4 border-t border-gray-100 dark:border-gray-700 bg-red-50/10 dark:bg-red-950/5">
                                <p className="text-sm text-gray-600 dark:text-gray-400">
                                    Menampilkan {deletedRangeStart}-{deletedRangeEnd} dari {deletedTotal}
                                </p>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setDeletedPage((prev) => Math.max(1, prev - 1))}
                                        disabled={deletedPage === 1 || usersLoading}
                                        className="px-3 py-2 min-h-[44px] sm:min-h-[36px] text-sm bg-red-100/60 dark:bg-red-900/20 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-red-100 dark:hover:bg-red-900/30 transition-all"
                                    >
                                        Sebelumnya
                                    </button>
                                    <span className="text-sm text-gray-600 dark:text-gray-400">
                                        Halaman {deletedPage} dari {deletedPageCount}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setDeletedPage((prev) => Math.min(deletedPageCount, prev + 1))}
                                        disabled={deletedPage >= deletedPageCount || usersLoading}
                                        className="px-3 py-2 min-h-[44px] sm:min-h-[36px] text-sm bg-red-100/60 dark:bg-red-900/20 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-red-100 dark:hover:bg-red-900/30 transition-all"
                                    >
                                        Berikutnya
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Add User Modal */}
            {showAddModal && (
                <div
                    role="presentation"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) closeAddModal();
                    }}
                    className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4"
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="add-user-modal-title"
                        className="bg-white dark:bg-gray-800 rounded-2xl max-w-md w-full p-6 shadow-2xl animate-fade-in"
                    >
                        <div className="flex items-center justify-between mb-4">
                            <h3 id="add-user-modal-title" className="text-xl font-bold text-gray-900 dark:text-white">
                                Tambah Pengguna Baru
                            </h3>
                            <button
                                type="button"
                                onClick={closeAddModal}
                                disabled={isAddingUser}
                                aria-label="Tutup modal tambah pengguna"
                                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center rounded-lg text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                            >
                                <X size={20} aria-hidden="true" />
                            </button>
                        </div>
                        {addUserError && (
                            <div
                                role="alert"
                                className="mb-4 p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-800 dark:text-red-300 rounded-xl text-sm"
                            >
                                {addUserError}
                            </div>
                        )}
                        <form onSubmit={handleAddUser} className="space-y-4">
                            <div>
                                <label htmlFor="add-user-name" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Nama Lengkap
                                </label>
                                <input
                                    id="add-user-name"
                                    type="text"
                                    required
                                    value={addUserForm.name}
                                    onChange={(e) => setAddUserForm({ ...addUserForm, name: e.target.value })}
                                    className="w-full px-4 py-2 min-h-[44px] sm:min-h-[40px] border rounded-xl dark:bg-gray-900 dark:border-gray-700"
                                    placeholder="Masukkan nama lengkap"
                                    disabled={isAddingUser}
                                />
                            </div>
                            <div>
                                <label htmlFor="add-user-email" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Email
                                </label>
                                <input
                                    id="add-user-email"
                                    type="email"
                                    required
                                    value={addUserForm.email}
                                    onChange={(e) => setAddUserForm({ ...addUserForm, email: e.target.value })}
                                    className="w-full px-4 py-2 min-h-[44px] sm:min-h-[40px] border rounded-xl dark:bg-gray-900 dark:border-gray-700"
                                    placeholder="email@sekolah.sch.id"
                                    disabled={isAddingUser}
                                />
                            </div>
                            <div>
                                <label htmlFor="add-user-password" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Password
                                </label>
                                <input
                                    id="add-user-password"
                                    type="password"
                                    required
                                    minLength={6}
                                    value={addUserForm.password}
                                    onChange={(e) => setAddUserForm({ ...addUserForm, password: e.target.value })}
                                    className="w-full px-4 py-2 min-h-[44px] sm:min-h-[40px] border rounded-xl dark:bg-gray-900 dark:border-gray-700"
                                    placeholder="Minimal 6 karakter"
                                    disabled={isAddingUser}
                                />
                            </div>
                            <div>
                                <label htmlFor="add-user-role" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Peran
                                </label>
                                <select
                                    id="add-user-role"
                                    value={addUserForm.role}
                                    onChange={(e) => setAddUserForm({ ...addUserForm, role: e.target.value as AssignableRole })}
                                    className="w-full px-4 py-2 min-h-[44px] sm:min-h-[40px] border rounded-xl dark:bg-gray-900 dark:border-gray-700"
                                    disabled={isAddingUser}
                                >
                                    <option value="admin">Admin</option>
                                    <option value="teacher">Guru</option>
                                    <option value="waka_kesiswaan">Waka Kesiswaan</option>
                                    <option value="waka_kurikulum">Waka Kurikulum</option>
                                    <option value="kepala_madrasah">Kepala Madrasah</option>
                                    <option value="student">Siswa</option>
                                    <option value="parent">Orang Tua</option>
                                </select>
                            </div>
                            <div className="flex gap-3 pt-4">
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="flex-1 min-h-[44px] sm:min-h-[40px]"
                                    onClick={closeAddModal}
                                    disabled={isAddingUser}
                                >
                                    Batal
                                </Button>
                                <Button
                                    type="submit"
                                    className="flex-1 min-h-[44px] sm:min-h-[40px] bg-brand-600 hover:bg-brand-700 text-white"
                                    disabled={isAddingUser}
                                >
                                    {isAddingUser ? <Loader2 size={18} className="animate-spin mx-auto" aria-hidden="true" /> : 'Simpan Akun'}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Permanent Delete Confirmation Modal */}
            {permanentDeleteTarget && (
                <div
                    role="presentation"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) closePermanentDeleteModal();
                    }}
                    className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4"
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="permanent-delete-user-modal-title"
                        className="bg-white dark:bg-gray-800 rounded-2xl max-w-md w-full p-6 shadow-2xl animate-fade-in"
                    >
                        <div className="flex items-start gap-4 mb-4">
                            <div className="p-3 bg-red-100 dark:bg-red-900/30 rounded-full shrink-0">
                                <AlertTriangle size={24} className="text-red-600 dark:text-red-400" aria-hidden="true" />
                            </div>
                            <div>
                                <h3
                                    id="permanent-delete-user-modal-title"
                                    className="text-lg font-bold text-gray-900 dark:text-white"
                                >
                                    Hapus Permanen Pengguna?
                                </h3>
                                <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">
                                    Aksi ini akan menghapus data peran pengguna secara permanen dan tidak dapat dipulihkan kembali.
                                </p>
                            </div>
                        </div>

                        <div className="bg-gray-50 dark:bg-gray-900/50 rounded-xl p-4 mb-6">
                            <p className="font-semibold text-gray-900 dark:text-white truncate">
                                {permanentDeleteTarget.full_name || 'Tanpa Nama'}
                            </p>
                            <p className="text-sm text-gray-600 dark:text-gray-300 truncate">
                                {permanentDeleteTarget.email}
                            </p>
                        </div>

                        <div className="flex gap-3">
                            <button
                                type="button"
                                onClick={closePermanentDeleteModal}
                                disabled={isPermanentDeleting}
                                className="flex-1 min-h-[44px] px-4 py-2.5 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 font-medium rounded-xl hover:bg-gray-200 dark:hover:bg-gray-600 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmPermanentDelete}
                                disabled={isPermanentDeleting}
                                className="flex-1 min-h-[44px] px-4 py-2.5 bg-red-600 text-white font-medium rounded-xl hover:bg-red-700 transition-all flex items-center justify-center gap-2 shadow-lg shadow-red-500/30 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                            >
                                {isPermanentDeleting ? (
                                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                                ) : (
                                    <Trash2 size={16} aria-hidden="true" />
                                )}
                                {isPermanentDeleting ? 'Menghapus...' : 'Hapus Permanen'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
