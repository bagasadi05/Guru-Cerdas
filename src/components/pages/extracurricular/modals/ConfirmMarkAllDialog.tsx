import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

interface ConfirmMarkAllDialogProps {
    status: string | null;
    count: number;
    onConfirm: () => void;
    onClose: () => void;
    isPending?: boolean;
    isSubmitting?: boolean;
}

export const ConfirmMarkAllDialog: React.FC<ConfirmMarkAllDialogProps> = ({
    status,
    count,
    onConfirm,
    onClose,
    isPending = false,
    isSubmitting = false,
}) => {
    const busy = isPending || isSubmitting;

    useEffect(() => {
        if (!status) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !busy) {
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [status, busy, onClose]);

    if (!status) return null;

    return createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
                role="presentation"
                aria-hidden="true"
                className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                onClick={() => {
                    if (!busy) onClose();
                }}
            />
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="confirm-mark-all-title"
                className="relative w-full max-w-sm bg-white dark:bg-slate-800 rounded-2xl shadow-2xl p-6"
            >
                <h2
                    id="confirm-mark-all-title"
                    className="text-lg font-bold text-slate-800 dark:text-white mb-2"
                >
                    Tandai Semua Siswa?
                </h2>
                <p className="text-slate-600 dark:text-slate-400 text-sm mb-4">
                    Tandai {count} siswa sebagai{' '}
                    <strong className="text-slate-900 dark:text-white">{status}</strong>?
                </p>
                <div className="flex gap-3">
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onClose}
                        className="flex-1 py-2 min-h-[44px] sm:min-h-0 rounded-xl border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
                    >
                        Batal
                    </button>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onConfirm}
                        className="flex-1 py-2 min-h-[44px] sm:min-h-0 bg-amber-500 text-white rounded-xl font-bold hover:bg-amber-600 transition-colors disabled:opacity-50"
                    >
                        {busy ? 'Memproses...' : 'Ya'}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};
