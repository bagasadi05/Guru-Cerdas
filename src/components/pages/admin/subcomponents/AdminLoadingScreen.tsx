import React from 'react';
import { Loader2 } from 'lucide-react';

export const AdminLoadingScreen: React.FC = () => {
    return (
        <div
            role="status"
            aria-live="polite"
            className="flex flex-col items-center justify-center min-h-screen bg-white dark:bg-gray-900"
        >
            <Loader2 className="w-12 h-12 animate-spin text-brand-600 mb-4" aria-hidden="true" />
            <p className="text-gray-600 dark:text-gray-300 animate-pulse">Memuat Dasbor Admin...</p>
        </div>
    );
};
