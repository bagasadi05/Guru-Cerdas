import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellIcon, CheckIcon, TrashIcon, XIcon, AlertTriangleIcon, MessageSquareIcon } from 'lucide-react';
import { InternalNotification, useInternalNotifications } from '../../hooks/useInternalNotifications';

import { Button } from './Button';

interface NotificationPanelProps {
    className?: string;
}

const NotificationIcon: React.FC<{ type: InternalNotification['type'] }> = ({ type }) => {
    switch (type) {
        case 'danger':
            return <AlertTriangleIcon className="w-4 h-4 text-red-500" />;
        case 'warning':
            return <AlertTriangleIcon className="w-4 h-4 text-amber-500" />;
        case 'info':
            return <MessageSquareIcon className="w-4 h-4 text-blue-500" />;
        case 'success':
            return <CheckIcon className="w-4 h-4 text-emerald-500" />;
        default:
            return <BellIcon className="w-4 h-4 text-gray-500" />;
    }
};

const formatTimeAgo = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);
    
    if (diffInSeconds < 60) return 'Baru saja';
    if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)} menit yang lalu`;
    if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)} jam yang lalu`;
    return `${Math.floor(diffInSeconds / 86400)} hari yang lalu`;
};

const NotificationItem: React.FC<{
    notification: InternalNotification;
    onRead: (id: string) => void;
    onNavigate: (link?: string | null) => void;
}> = ({ notification, onRead, onNavigate }) => {
    const handleClick = () => {
        if (!notification.is_read) {
            onRead(notification.id);
        }
        if (notification.action_url) {
            onNavigate(notification.action_url);
        }
    };

    return (
        <button type="button"
            onClick={handleClick}
            className={`w-full text-left p-3 rounded-xl transition-colors flex items-start gap-3 ${notification.is_read
                    ? 'bg-transparent hover:bg-gray-100 dark:hover:bg-gray-800'
                    : 'bg-brand-50 dark:bg-brand-900/20 hover:bg-brand-100 dark:hover:bg-brand-900/30'
                }`}
        >
            <div className={`flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center ${notification.type === 'danger'
                    ? 'bg-red-100 dark:bg-red-900/30'
                    : notification.type === 'warning'
                        ? 'bg-amber-100 dark:bg-amber-900/30'
                        : notification.type === 'success'
                            ? 'bg-emerald-100 dark:bg-emerald-900/30'
                            : 'bg-blue-100 dark:bg-blue-900/30'
                }`}>
                <NotificationIcon type={notification.type} />
            </div>
            <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                    <p className={`text-sm font-medium ${notification.is_read
                            ? 'text-gray-700 dark:text-gray-300'
                            : 'text-gray-900 dark:text-white'
                        }`}>
                        {notification.title}
                    </p>
                    {!notification.is_read && (
                        <span className="flex-shrink-0 w-2 h-2 rounded-full bg-brand-600 mt-1.5" />
                    )}
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-2">
                    {notification.message}
                </p>
                <p className="text-xxs text-gray-400 dark:text-gray-500 mt-1">
                    {formatTimeAgo(notification.created_at)}
                </p>
            </div>
        </button>
    );
};

export const NotificationPanel: React.FC<NotificationPanelProps> = ({ className = '' }) => {
    const navigate = useNavigate();
    const [isOpen, setIsOpen] = useState(false);
    const { notifications, unreadCount, markAsRead, markAllAsRead, clearAllNotifications } = useInternalNotifications();
    const panelRef = useRef<HTMLDivElement>(null);

    // Close panel when clicking outside
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        };

        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isOpen]);

    const handleRead = (id: string) => {
        markAsRead(id);
    };

    const handleMarkAllAsRead = async () => {
        await markAllAsRead();
    };

    const handleClear = () => {
        clearAllNotifications();
    };

    const handleNavigate = (link?: string | null) => {
        if (link) {
            navigate(link);
        }
        setIsOpen(false);
    };

    return (
        <div className={`relative ${className}`} ref={panelRef}>
            {/* Trigger Button */}
            <button type="button"
                onClick={() => setIsOpen(!isOpen)}
                className="relative flex items-center justify-center h-11 w-11 min-h-[44px] min-w-[44px] rounded-xl border border-black/5 bg-white/50 text-slate-600 hover:text-slate-900 hover:bg-white dark:border-white/10 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
                aria-label="Notifikasi"
            >
                <BellIcon className="w-5 h-5" />
                {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full bg-rose-500 text-white text-xxs font-bold flex items-center justify-center">
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                )}
            </button>

            {/* Notification Panel */}
            {isOpen && (
                <div className="absolute right-0 top-full mt-2 w-[calc(100vw-32px)] sm:w-96 max-w-sm bg-white dark:bg-gray-900 rounded-2xl shadow-xl border border-gray-200 dark:border-gray-700 overflow-hidden z-50 animate-fade-in">
                    {/* Header */}
                    <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
                        <h3 className="font-semibold text-gray-900 dark:text-white">Notifikasi</h3>
                        <div className="flex items-center gap-0.5 sm:gap-1 -mr-1.5">
                            {unreadCount > 0 && (
                                <button type="button"
                                    onClick={handleMarkAllAsRead}
                                    className="h-11 w-11 sm:h-9 sm:w-9 flex items-center justify-center rounded-lg text-gray-400 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/20 transition-colors"
                                    title="Tandai semua sudah dibaca"
                                    aria-label="Tandai semua sudah dibaca"
                                >
                                    <CheckIcon className="w-4 h-4" />
                                </button>
                            )}
                            {notifications.length > 0 && (
                                <button type="button"
                                    onClick={handleClear}
                                    className="h-11 w-11 sm:h-9 sm:w-9 flex items-center justify-center rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                                    title="Hapus semua"
                                    aria-label="Hapus semua notifikasi"
                                >
                                    <TrashIcon className="w-4 h-4" />
                                </button>
                            )}
                            <button type="button"
                                onClick={() => setIsOpen(false)}
                                className="h-11 w-11 sm:h-9 sm:w-9 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                                aria-label="Tutup panel notifikasi"
                            >
                                <XIcon className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    {/* Notification List */}
                    <div className="max-h-96 overflow-y-auto p-2">
                        {notifications.length === 0 ? (
                            <div className="text-center py-12">
                                <BellIcon className="w-12 h-12 mx-auto text-gray-300 dark:text-gray-600 mb-3" />
                                <p className="text-gray-500 dark:text-gray-400 font-medium">Tidak ada notifikasi</p>
                                <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                                    Anda akan menerima notifikasi saat ada tugas mendekati deadline
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-1">
                                {notifications.map(notification => (
                                    <NotificationItem
                                        key={notification.id}
                                        notification={notification}
                                        onRead={handleRead}
                                        onNavigate={handleNavigate}
                                    />
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Footer */}
                    {notifications.length > 0 && (
                        <div className="p-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                            <Button variant="outline" size="sm" onClick={handleMarkAllAsRead} className="text-xs">
                                Tandai Semua Dibaca
                            </Button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default NotificationPanel;
