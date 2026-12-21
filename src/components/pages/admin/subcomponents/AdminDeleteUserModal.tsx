import React, { useEffect } from 'react';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import type { UserRoleRecord } from '../types';
import { getRoleBadgeClass } from '../components';
import { getRoleLabel } from '../utils';

interface AdminDeleteUserModalProps {
    isOpen: boolean;
    user: UserRoleRecord | null;
    isDeleting?: boolean;
    onClose: () => void;
    onConfirm: () => void;
}

export const AdminDeleteUserModal: React.FC<AdminDeleteUserModalProps> = ({
    isOpen,
    user,
    isDeleting = false,
    onClose,
    onConfirm,
}) => {
    useEffect(() => {
        if (!isOpen || !user) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !isDeleting) {
                onClose();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, user, isDeleting, onClose]);

    if (!isOpen || !user) return null;

    return (
        <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            role="presentation"
            onClick={(e) => {
                if (e.target === e.currentTarget && !isDeleting) onClose();
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="admin-delete-user-modal-title"
                className="bg-white dark:bg-gray-800 rounded-2xl max-w-md w-full p-6 shadow-2xl animate-fade-in"
            >
                <div className="flex items-center gap-4 mb-4">
                    <div className="p-3 bg-red-100 dark:bg-red-900/30 rounded-full shrink-0">
                        <AlertTriangle size={24} className="text-red-600 dark:text-red-400" aria-hidden="true" />
                    </div>
                    <div>
                        <h3
                            id="admin-delete-user-modal-title"
                            className="text-lg font-bold text-gray-900 dark:text-white"
                        >
                            Pindahkan Pengguna ke Tempat Sampah?
                        </h3>
                        <p className="text-sm text-gray-600 dark:text-gray-300">
                            Akun akan dinonaktifkan (soft-delete) dan masih dapat dipulihkan dari daftar Pengguna yang Dihapus atau melalui tombol Batalkan.
                        </p>
                    </div>
                </div>

                <div className="bg-gray-50 dark:bg-gray-900/50 rounded-xl p-4 mb-6">
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 shrink-0 rounded-full bg-gradient-to-br from-rose-600 to-red-700 flex items-center justify-center text-white font-bold text-lg">
                            {user.full_name?.[0]?.toUpperCase() || user.email?.[0]?.toUpperCase() || 'U'}
                        </div>
                        <div className="min-w-0">
                            <p className="font-semibold text-gray-900 dark:text-white truncate">
                                {user.full_name || 'Tanpa Nama'}
                            </p>
                            <p className="text-sm text-gray-600 dark:text-gray-300 truncate">{user.email}</p>
                            <span
                                className={`inline-block mt-1 px-2 py-0.5 rounded text-xs font-medium ${getRoleBadgeClass(
                                    user.role || 'user'
                                )}`}
                            >
                                {getRoleLabel(user.role)}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="flex gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isDeleting}
                        className="flex-1 min-h-[44px] px-4 py-2.5 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 font-medium rounded-xl hover:bg-gray-200 dark:hover:bg-gray-600 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                        Batal
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={isDeleting}
                        className="flex-1 min-h-[44px] px-4 py-2.5 bg-red-600 text-white font-medium rounded-xl hover:bg-red-700 transition-all flex items-center justify-center gap-2 shadow-lg shadow-red-500/30 cursor-pointer active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                    >
                        {isDeleting ? (
                            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                        ) : (
                            <Trash2 size={16} aria-hidden="true" />
                        )}
                        {isDeleting ? 'Menghapus...' : 'Hapus Pengguna'}
                    </button>
                </div>
            </div>
        </div>
    );
};
