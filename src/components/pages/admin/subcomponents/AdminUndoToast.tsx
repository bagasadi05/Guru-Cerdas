import React from 'react';
import { Trash2, Undo2, X } from 'lucide-react';
import type { UserRoleRecord } from '../types';

interface AdminUndoToastProps {
    isOpen: boolean;
    user: UserRoleRecord | null;
    onUndo: (user: UserRoleRecord) => void;
    onDismiss: () => void;
}

export const AdminUndoToast: React.FC<AdminUndoToastProps> = ({
    isOpen,
    user,
    onUndo,
    onDismiss,
}) => {
    if (!isOpen || !user) return null;

    return (
        <div
            role="status"
            aria-live="polite"
            className="fixed bottom-6 left-1/2 -translate-x-1/2 w-max max-w-[calc(100vw-2rem)] bg-gray-900 dark:bg-gray-800 text-white px-4 py-3 sm:px-6 sm:py-4 rounded-2xl shadow-2xl flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4 z-50 animate-fade-in border border-white/10"
        >
            <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 shrink-0 rounded-full bg-emerald-500/20 flex items-center justify-center">
                    <Trash2 size={16} className="text-emerald-400" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                    <p className="text-sm font-medium">Pengguna dipindahkan ke Tempat Sampah</p>
                    <p className="text-xs text-gray-300 truncate">{user.email}</p>
                </div>
            </div>
            <div className="flex items-center gap-2 ml-auto">
                <button
                    type="button"
                    onClick={() => onUndo(user)}
                    className="flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] sm:min-h-[38px] bg-brand-600 hover:bg-brand-700 rounded-xl text-sm font-medium transition-all cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                >
                    <Undo2 size={16} aria-hidden="true" />
                    Batalkan
                </button>
                <button
                    type="button"
                    onClick={onDismiss}
                    className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center hover:bg-white/10 rounded-lg transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    aria-label="Tutup notifikasi"
                >
                    <X size={16} aria-hidden="true" />
                </button>
            </div>
        </div>
    );
};
