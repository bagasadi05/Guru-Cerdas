import { supabase } from './supabase';
import {
    bindPreferencesToUser, getPreferences, savePreferences, type NotificationPreferences,
} from './NotificationService';

function cacheServerPreferences(userId: string, row: { task_reminders: boolean; task_reminder_days: number }) {
    const value = { ...getPreferences(userId), taskReminders: row.task_reminders, taskReminderDays: row.task_reminder_days };
    savePreferences(value, userId);
    return value;
}

/** Load account settings and seed a missing row without overwriting another device. */
export async function syncNotificationPreferences(userId: string): Promise<NotificationPreferences> {
    const local = bindPreferencesToUser(userId);
    const { data, error } = await supabase.from('user_notification_preferences')
        .select('task_reminders,task_reminder_days').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    if (data) return cacheServerPreferences(userId, data);
    const { error: insertError } = await supabase.from('user_notification_preferences').upsert({
        user_id: userId, task_reminders: local.taskReminders, task_reminder_days: local.taskReminderDays,
    }, { onConflict: 'user_id', ignoreDuplicates: true });
    if (insertError) throw insertError;
    const { data: inserted, error: readError } = await supabase.from('user_notification_preferences')
        .select('task_reminders,task_reminder_days').eq('user_id', userId).single();
    if (readError) throw readError;
    return cacheServerPreferences(userId, inserted);
}

/** Persist only changed task settings before updating the browser cache or reporting success. */
export async function saveAccountNotificationPreferences(
    userId: string, changes: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
    const patch: { task_reminders?: boolean; task_reminder_days?: number } = {};

    if (changes.taskReminders !== undefined) {
        if (typeof changes.taskReminders !== 'boolean') {
            throw new Error('Preferensi pengingat tugas harus berupa boolean.');
        }
        patch.task_reminders = changes.taskReminders;
    }

    if (changes.taskReminderDays !== undefined) {
        if (
            typeof changes.taskReminderDays !== 'number'
            || !Number.isInteger(changes.taskReminderDays)
            || changes.taskReminderDays < 0
            || changes.taskReminderDays > 3
        ) {
            throw new Error('Hari pengingat tugas harus berupa bilangan bulat antara 0 sampai 3.');
        }
        patch.task_reminder_days = changes.taskReminderDays;
    }

    const hasLocalOnlyChanges = (
        changes.dailyDigest !== undefined
        || changes.attendanceReminders !== undefined
        || changes.messageNotifications !== undefined
    );

    if (Object.keys(patch).length === 0) {
        const nextLocal: NotificationPreferences = {
            ...getPreferences(userId),
            ...(typeof changes.dailyDigest === 'boolean' ? { dailyDigest: changes.dailyDigest } : {}),
            ...(typeof changes.attendanceReminders === 'boolean' ? { attendanceReminders: changes.attendanceReminders } : {}),
            ...(typeof changes.messageNotifications === 'boolean' ? { messageNotifications: changes.messageNotifications } : {}),
        };
        if (hasLocalOnlyChanges) {
            savePreferences(nextLocal, userId);
        }
        return nextLocal;
    }

    const { data, error } = await supabase
        .from('user_notification_preferences')
        .upsert({ user_id: userId, ...patch }, { onConflict: 'user_id' })
        .select('task_reminders,task_reminder_days')
        .single();
    if (error) throw error;
    if (!data) throw new Error('Gagal menyimpan preferensi notifikasi ke server.');

    const merged = cacheServerPreferences(userId, data);
    if (hasLocalOnlyChanges) {
        const withLocal: NotificationPreferences = {
            ...merged,
            ...(typeof changes.dailyDigest === 'boolean' ? { dailyDigest: changes.dailyDigest } : {}),
            ...(typeof changes.attendanceReminders === 'boolean' ? { attendanceReminders: changes.attendanceReminders } : {}),
            ...(typeof changes.messageNotifications === 'boolean' ? { messageNotifications: changes.messageNotifications } : {}),
        };
        savePreferences(withLocal, userId);
        return withLocal;
    }
    return merged;
}
