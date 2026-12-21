import React from 'react';
import { AlertCircle, X } from 'lucide-react';

interface AdminErrorToastProps {
    error: string | null;
    onDismiss: () => void;
}

export const AdminErrorToast: React.FC<AdminErrorToastProps> = ({ error, onDismiss }) => {
    if (!error) return null;

    return (
        <div
            role="alert"
            aria-live="assertive"
            className="fixed bottom-4 right-4 max-w-[calc(100vw-2rem)] bg-red-600 text-white px-4 py-3 sm:px-6 rounded-xl shadow-lg flex items-center gap-3 z-50 animate-fade-in"
        >
            <AlertCircle size={20} className="shrink-0" aria-hidden="true" />
            <span className="text-sm font-medium break-words">{error}</span>
            <button
                type="button"
                onClick={onDismiss}
                aria-label="Tutup pesan error"
                className="shrink-0 cursor-pointer hover:bg-white/15 rounded-lg transition-colors min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
                <X size={18} aria-hidden="true" />
            </button>
        </div>
    );
};
