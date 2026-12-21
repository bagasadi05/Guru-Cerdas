import { useEffect, useCallback, useRef, useState } from 'react';
import { Database } from '../services/database.types';
import { logger } from '../services/logger';
import {
    checkAndNotify,
    clearNotifications,
    getDueTasks,
    DueTask,
    getUnreadCount
} from '../services/NotificationService';
import { useAuth } from './useAuth';

type Task = Database['public']['Tables']['tasks']['Row'];

interface UseTaskNotificationsReturn {
    dueTasks: DueTask[];
    overdueCount: number;
    upcomingCount: number;
    unreadCount: number;
    checkNow: () => Promise<void>;
    isLoading: boolean;
}

/**
 * Hook for managing task notifications
 * 
 * Automatically checks for due tasks and provides counts for UI badges.
 */
export const useTaskNotifications = (_tasks?: Task[]): UseTaskNotificationsReturn => {
    const { user } = useAuth();
    const lastUserIdRef = useRef<string | null>(null);
    const [dueTasks, setDueTasks] = useState<DueTask[]>([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [isLoading, setIsLoading] = useState(false);

    // Clear previous user's notification cache on logout
    useEffect(() => {
        if (user?.id) {
            lastUserIdRef.current = user.id;
            return;
        }
        if (lastUserIdRef.current) {
            clearNotifications(lastUserIdRef.current);
            lastUserIdRef.current = null;
        }
        setDueTasks([]);
        setUnreadCount(0);
    }, [user?.id]);

    // In-app notification check
    const checkNow = useCallback(async () => {
        if (!user) return;

        setIsLoading(true);
        try {
            const tasksData = await getDueTasks(user.id);
            const count = await checkAndNotify(user.id, tasksData);
            setDueTasks(tasksData);
            setUnreadCount(count);
        } catch (error) {
            logger.error('Error checking task notifications', error as Error, undefined, 'TaskNotifications');
        } finally {
            setIsLoading(false);
        }
    }, [user]);

    // Check on mount and periodically
    useEffect(() => {
        if (user) {
            checkNow();
            // Check every 15 minutes
            const interval = setInterval(checkNow, 15 * 60 * 1000);
            return () => clearInterval(interval);
        }
    }, [user, checkNow]);

    // Update unread count when storage changes
    useEffect(() => {
        const syncUnreadCount = () => {
            setUnreadCount(user?.id ? getUnreadCount(user.id) : 0);
        };
        window.addEventListener('portal-guru-notifications-updated', syncUnreadCount);
        window.addEventListener('storage', syncUnreadCount);
        return () => {
            window.removeEventListener('portal-guru-notifications-updated', syncUnreadCount);
            window.removeEventListener('storage', syncUnreadCount);
        };
    }, [user?.id]);

    const overdueCount = dueTasks.filter(t => t.isOverdue).length;
    const upcomingCount = dueTasks.filter(t => !t.isOverdue).length;

    return {
        dueTasks,
        overdueCount,
        upcomingCount,
        unreadCount,
        checkNow,
        isLoading,
    };
};

export default useTaskNotifications;
