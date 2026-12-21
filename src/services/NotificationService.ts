/**
 * Notification Service
 * 
 * Provides task notification functionality including due task detection,
 * notification preferences, and reminder management.
 * 
 * @module services/NotificationService
 * @since 1.0.0
 */

import { supabase } from './supabase';
import { logger } from './logger';
import { daysUntilDeadline, schoolDate } from '../utils/reminderDates';
import { fetchAllPages } from '../utils/fetchAllPages';

/**
 * Notification types
 */
export type NotificationType = 'task_due' | 'task_overdue' | 'attendance_reminder' | 'message' | 'grade_trend' | 'system';

export interface Notification {
    id: string;
    type: NotificationType;
    title: string;
    message: string;
    timestamp: Date;
    read: boolean;
    metadata?: Record<string, any>;
    link?: string;
}

export interface NotificationPreferences {
    taskReminders: boolean;
    taskReminderDays: number;
    dailyDigest: boolean;
    attendanceReminders: boolean;
    messageNotifications: boolean;
}

export interface DueTask {
    id: string;
    title: string;
    description?: string;
    due_date: string;
    status: string;
    isOverdue: boolean;
    daysUntilDue: number;
}

// Storage keys
const NOTIFICATIONS_KEY = 'portal_guru_notifications';
const PREFERENCES_KEY = 'portal_guru_notification_prefs';
const PREFERENCES_OWNER_KEY = `${PREFERENCES_KEY}_owner`;
const LEGACY_OWNER_KEY = `${PREFERENCES_KEY}_legacy_owner`;
const LAST_CHECK_KEY = 'portal_guru_last_notification_check';

/**
 * Default notification preferences
 */
const DEFAULT_PREFERENCES: NotificationPreferences = {
    taskReminders: true,
    taskReminderDays: 1,
    dailyDigest: false,
    attendanceReminders: true,
    messageNotifications: true,
};

const getActiveOwner = (userId?: string): string | null =>
    userId ?? localStorage.getItem(PREFERENCES_OWNER_KEY);

const getNotificationsKey = (userId?: string): string => {
    const owner = getActiveOwner(userId);
    return owner ? `${NOTIFICATIONS_KEY}:${owner}` : NOTIFICATIONS_KEY;
};

const getLastCheckKey = (userId?: string): string => {
    const owner = getActiveOwner(userId);
    return owner ? `${LAST_CHECK_KEY}:${owner}` : LAST_CHECK_KEY;
};

/**
 * Get notifications from storage
 */
export const getNotifications = (userId?: string): Notification[] => {
    try {
        const stored = localStorage.getItem(getNotificationsKey(userId));
        if (!stored) return [];
        return JSON.parse(stored).map((n: any) => ({
            ...n,
            timestamp: new Date(n.timestamp),
        }));
    } catch {
        return [];
    }
};

/**
 * Save notifications to storage
 */
const saveNotifications = (notifications: Notification[], userId?: string): void => {
    localStorage.setItem(getNotificationsKey(userId), JSON.stringify(notifications));
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('portal-guru-notifications-updated'));
    }
};

/**
 * Add a new notification
 */
export const addNotification = (notification: Omit<Notification, 'id' | 'timestamp' | 'read'>, userId?: string): void => {
    const notifications = getNotifications(userId);
    const duplicateKey = notification.metadata?.taskId
        ?? notification.metadata?.messageId
        ?? notification.metadata?.attendanceId
        ?? notification.metadata?.gradeTrendId
        ?? notification.metadata?.systemId;

    // Only deduplicate notifications that expose a stable entity id.
    const isDuplicate = duplicateKey
        ? notifications.some(n => {
            const existingKey = n.metadata?.taskId
                ?? n.metadata?.messageId
                ?? n.metadata?.attendanceId
                ?? n.metadata?.gradeTrendId
                ?? n.metadata?.systemId;
            return n.type === notification.type && existingKey === duplicateKey;
        })
        : false;

    if (isDuplicate) return;

    const newNotification: Notification = {
        ...notification,
        id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        timestamp: new Date(),
        read: false,
    };

    notifications.unshift(newNotification);

    // Keep only last 50 notifications
    saveNotifications(notifications.slice(0, 50), userId);
};

/**
 * Mark notification as read
 */
export const markAsRead = (notificationId: string, userId?: string): void => {
    const notifications = getNotifications(userId);
    const index = notifications.findIndex(n => n.id === notificationId);

    if (index !== -1) {
        notifications[index].read = true;
        saveNotifications(notifications, userId);
    }
};

/**
 * Mark all notifications as read
 */
export const markAllAsRead = (userId?: string): void => {
    const notifications = getNotifications(userId);
    notifications.forEach(n => n.read = true);
    saveNotifications(notifications, userId);
};

/**
 * Clear all notifications
 */
export const clearNotifications = (userId?: string): void => {
    localStorage.removeItem(getNotificationsKey(userId));
    localStorage.removeItem(getLastCheckKey(userId));
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('portal-guru-notifications-updated'));
    }
};

/**
 * Get unread notification count
 */
export const getUnreadCount = (userId?: string): number => {
    return getNotifications(userId).filter(n => !n.read).length;
};

/**
 * Get notification preferences
 */
export const getPreferences = (userId?: string): NotificationPreferences => {
    try {
        const owner = userId ?? localStorage.getItem(PREFERENCES_OWNER_KEY);
        const stored = localStorage.getItem(owner ? `${PREFERENCES_KEY}:${owner}` : PREFERENCES_KEY);
        return normalizePreferences(stored ? JSON.parse(stored) : {});
    } catch {
        return { ...DEFAULT_PREFERENCES };
    }
};

/** Validate stored settings and migrate the previous hour-based selector. */
export function normalizePreferences(value: unknown): NotificationPreferences {
    const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const legacyDays = source.taskReminderHours === 6 || source.taskReminderHours === 12 ? 0
        : source.taskReminderHours === 48 ? 2 : source.taskReminderHours === 72 ? 3 : 1;
    const days = source.taskReminderDays;
    return {
        taskReminders: typeof source.taskReminders === 'boolean' ? source.taskReminders : true,
        taskReminderDays: typeof days === 'number' && Number.isInteger(days) && days >= 0 && days <= 3 ? days : legacyDays,
        dailyDigest: typeof source.dailyDigest === 'boolean' ? source.dailyDigest : false,
        attendanceReminders: typeof source.attendanceReminders === 'boolean' ? source.attendanceReminders : true,
        messageNotifications: typeof source.messageNotifications === 'boolean' ? source.messageNotifications : true,
    };
}

/** Bind local preferences to an account, importing legacy settings only once. */
export function bindPreferencesToUser(userId: string): NotificationPreferences {
    const key = `${PREFERENCES_KEY}:${userId}`;
    if (!localStorage.getItem(key)) {
        const legacyOwner = localStorage.getItem(LEGACY_OWNER_KEY);
        const legacy = !legacyOwner || legacyOwner === userId ? localStorage.getItem(PREFERENCES_KEY) : null;
        let value: unknown = {};
        try { value = legacy ? JSON.parse(legacy) : {}; } catch { /* Invalid storage uses defaults. */ }
        localStorage.setItem(key, JSON.stringify(normalizePreferences(value)));
        if (!legacyOwner) localStorage.setItem(LEGACY_OWNER_KEY, userId);
    }
    localStorage.setItem(PREFERENCES_OWNER_KEY, userId);
    return getPreferences();
}

/** Stop using the previous account's cache after logout. */
export function unbindPreferences(): void {
    localStorage.removeItem(PREFERENCES_OWNER_KEY);
}

/**
 * Save notification preferences
 */
export const savePreferences = (prefs: Partial<NotificationPreferences>, userId?: string): void => {
    const current = getPreferences(userId);
    const owner = userId ?? localStorage.getItem(PREFERENCES_OWNER_KEY);
    localStorage.setItem(owner ? `${PREFERENCES_KEY}:${owner}` : PREFERENCES_KEY,
        JSON.stringify(normalizePreferences({ ...current, ...prefs })));
    window.dispatchEvent(new CustomEvent('portal-guru-preferences-updated'));
};

/**
 * Get tasks that are due soon or overdue
 */
export const getDueTasks = async (userId: string): Promise<DueTask[]> => {
    let tasks: Array<{
        id: string;
        title: string;
        description: string | null;
        due_date: string | null;
        status: string;
    }>;

    try {
        tasks = await fetchAllPages((from, to) =>
            supabase
                .from('tasks')
                .select('id, title, description, due_date, status')
                .eq('user_id', userId)
                .in('status', ['todo', 'in_progress'])
                .is('deleted_at', null)
                .not('due_date', 'is', null)
                .order('due_date', { ascending: true })
                .order('id', { ascending: true })
                .range(from, to)
        );
    } catch (error) {
        logger.error('Error fetching due tasks for notifications', undefined, error);
        throw error;
    }

    const today = schoolDate();
    const preferences = getPreferences(userId);

    return tasks
        .filter(task => task.due_date !== null)
        .map(task => {
            const daysUntilDue = daysUntilDeadline(task.due_date!, today);

            return {
                id: task.id,
                title: task.title,
                description: task.description ?? undefined,
                due_date: task.due_date!,
                status: task.status,
                isOverdue: daysUntilDue < 0,
                daysUntilDue,
            };
        })
        .filter(task => task.isOverdue || task.daysUntilDue <= preferences.taskReminderDays);
};

const getTodayDateKey = (): string => {
    const now = new Date();
    const offsetMs = now.getTimezoneOffset() * 60 * 1000;
    return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
};

const checkAttendanceReminder = async (userId: string): Promise<void> => {
    const preferences = getPreferences(userId);
    if (!preferences.attendanceReminders) return;

    const today = getTodayDateKey();
    const [{ data: students, error: studentsError }, { data: attendance, error: attendanceError }] = await Promise.all([
        supabase
            .from('students')
            .select('id')
            .eq('user_id', userId)
            .eq('status', 'active')
            .is('deleted_at', null),
        supabase
            .from('attendance')
            .select('id')
            .eq('user_id', userId)
            .eq('date', today)
            .is('deleted_at', null),
    ]);

    if (studentsError || attendanceError) {
        logger.error('Error checking attendance notification', undefined, studentsError || attendanceError);
        return;
    }

    const totalStudents = students?.length || 0;
    const recorded = attendance?.length || 0;
    const missing = Math.max(totalStudents - recorded, 0);

    if (totalStudents > 0 && missing > 0) {
        addNotification({
            type: 'attendance_reminder',
            title: 'Absensi hari ini belum lengkap',
            message: `${missing} dari ${totalStudents} siswa belum tercatat absensinya.`,
            metadata: { attendanceId: `attendance-${today}` },
            link: '/absensi',
        }, userId);
    }
};

const checkUnreadParentMessages = async (userId: string): Promise<void> => {
    const preferences = getPreferences(userId);
    if (!preferences.messageNotifications) return;

    const { data: messages, error } = await supabase
        .from('communications')
        .select('id, student_id, message, created_at')
        .eq('sender', 'parent')
        .eq('is_read', false)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(5);

    if (error) {
        logger.error('Error checking unread parent messages', undefined, error);
        return;
    }

    if (!messages || messages.length === 0) return;

    const firstMessage = messages[0];
    addNotification({
        type: 'message',
        title: messages.length === 1 ? 'Pesan wali belum dibaca' : `${messages.length} pesan wali belum dibaca`,
        message: messages.length === 1
            ? firstMessage.message
            : 'Buka komunikasi siswa untuk meninjau pesan terbaru dari wali murid.',
        metadata: { messageId: `unread-parent-${firstMessage.id}` },
        link: `/siswa/${firstMessage.student_id}`,
    }, userId);
};

const checkGradeTrendNotifications = async (userId: string): Promise<void> => {
    const { data: records, error } = await supabase
        .from('academic_records')
        .select('student_id, subject, score, created_at')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(80);

    if (error) {
        logger.error('Error checking grade trend notifications', undefined, error);
        return;
    }

    if (!records || records.length === 0) return;

    const grouped = new Map<string, typeof records>();
    records.forEach((record) => {
        const key = `${record.student_id}:${record.subject}`;
        grouped.set(key, [...(grouped.get(key) || []), record]);
    });

    const gradeDrop = Array.from(grouped.values())
        .map((items) => [...items].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()))
        .filter((items) => items.length >= 2)
        .map(([latest, previous]) => ({
            studentId: latest.student_id,
            subject: latest.subject,
            createdAt: latest.created_at,
            drop: previous.score - latest.score,
        }))
        .filter((item) => item.drop >= 10)
        .sort((a, b) => b.drop - a.drop)[0];

    if (!gradeDrop) return;

    const { data: student } = await supabase
        .from('students')
        .select('name')
        .eq('id', gradeDrop.studentId)
        .is('deleted_at', null)
        .maybeSingle();

    addNotification({
        type: 'grade_trend',
        title: 'Tren nilai siswa menurun',
        message: `${student?.name || 'Siswa'} turun ${gradeDrop.drop} poin pada ${gradeDrop.subject}.`,
        metadata: { gradeTrendId: `${gradeDrop.studentId}-${gradeDrop.subject}-${gradeDrop.createdAt}` },
        link: `/siswa/${gradeDrop.studentId}`,
    }, userId);
};

/**
 * Check for due tasks and create notifications
 */
export const checkAndNotify = async (userId: string, preloadedDueTasks?: DueTask[]): Promise<number> => {
    const preferences = getPreferences(userId);
    const lastCheckKey = getLastCheckKey(userId);

    const lastCheck = localStorage.getItem(lastCheckKey);
    const now = Date.now();

    // Don't check more than once per 15 minutes
    if (lastCheck && now - parseInt(lastCheck) < 15 * 60 * 1000) {
        return getUnreadCount(userId);
    }

    localStorage.setItem(lastCheckKey, now.toString());

    const dueTasks = preferences.taskReminders ? (preloadedDueTasks ?? await getDueTasks(userId)) : [];
    let _newNotifications = 0;

    for (const task of dueTasks) {
        if (task.isOverdue) {
            addNotification({
                type: 'task_overdue',
                title: 'Tugas Terlambat!',
                message: `"${task.title}" sudah melewati deadline.`,
                metadata: { taskId: task.id },
                link: '/tugas',
            }, userId);
            _newNotifications++;
        } else if (task.daysUntilDue <= preferences.taskReminderDays) {
            addNotification({
                type: 'task_due',
                title: 'Tugas Hampir Deadline',
                message: task.daysUntilDue === 0 ? `"${task.title}" jatuh tempo hari ini.`
                    : `"${task.title}" jatuh tempo dalam ${task.daysUntilDue} hari.`,
                metadata: { taskId: task.id, daysLeft: task.daysUntilDue },
                link: '/tugas',
            }, userId);
            _newNotifications++;
        }
    }

    await Promise.all([
        checkAttendanceReminder(userId),
        checkUnreadParentMessages(userId),
        checkGradeTrendNotifications(userId),
    ]);

    return getUnreadCount(userId);
};

/**
 * Format time ago string
 */
export const formatTimeAgo = (date: Date): string => {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMins < 1) return 'Baru saja';
    if (diffMins < 60) return `${diffMins} menit lalu`;
    if (diffHours < 24) return `${diffHours} jam lalu`;
    if (diffDays < 7) return `${diffDays} hari lalu`;
    return date.toLocaleDateString('id-ID');
};

/**
 * Get notification icon based on type
 */
export const getNotificationIcon = (type: NotificationType): string => {
    switch (type) {
        case 'task_due':
            return '⏰';
        case 'task_overdue':
            return '🚨';
        case 'attendance_reminder':
            return '📋';
        case 'message':
            return '💬';
        case 'grade_trend':
            return 'trending-down';
        case 'system':
        default:
            return '🔔';
    }
};

export default {
    getNotifications,
    addNotification,
    markAsRead,
    markAllAsRead,
    clearNotifications,
    getUnreadCount,
    getPreferences,
    savePreferences,
    getDueTasks,
    checkAndNotify,
    formatTimeAgo,
    getNotificationIcon,
};
