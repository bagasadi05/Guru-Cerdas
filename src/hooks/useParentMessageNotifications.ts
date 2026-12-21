import { useEffect, useRef, useCallback } from 'react';
import { supabase } from '../services/supabase';
import { useAuth } from './useAuth';
import { useToast } from './useToast';
import { useQueryClient } from '@tanstack/react-query';
import { playMessageSound } from '../utils/notificationSound';
import { addNotification, getPreferences } from '../services/NotificationService';
import { queryKeys } from '../lib/queryKeys';

const MAX_SEEN_IDS = 100;

/**
 * Hook for listening to real-time parent messages.
 * Shows toast notifications when new messages from parents arrive.
 * Also supports browser notifications if permission is granted.
 */
export const useParentMessageNotifications = () => {
    const { user } = useAuth();
    const toast = useToast();
    const queryClient = useQueryClient();
    const seenMessageIdsRef = useRef<Set<string>>(new Set());
    const timeoutIdsRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
    const toastRef = useRef(toast);
    const queryClientRef = useRef(queryClient);

    useEffect(() => {
        toastRef.current = toast;
    }, [toast]);

    useEffect(() => {
        queryClientRef.current = queryClient;
    }, [queryClient]);

    // Show browser notification with redacted body for lock-screen privacy
    const showBrowserNotification = useCallback((title: string) => {
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            const notification = new Notification(title, {
                body: 'Pesan baru dari wali murid',
                icon: '/pwa-192x192.png',
                badge: '/pwa-192x192.png',
                tag: 'parent-message',
                requireInteraction: false,
            });

            // Auto-close after 5 seconds and track timer for cleanup
            const timerId = setTimeout(() => {
                notification.close();
                timeoutIdsRef.current.delete(timerId);
            }, 5000);
            timeoutIdsRef.current.add(timerId);

            // Focus window when notification is clicked
            notification.onclick = () => {
                window.focus();
                notification.close();
            };
        }
    }, []);

    useEffect(() => {
        if (!user?.id) return;
        let cancelled = false;
        const userId = user.id;

        // Subscribe to real-time changes on communications table scoped to the authenticated teacher
        const channel = supabase
            .channel(`parent-messages-${userId}`)
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'communications',
                    filter: `user_id=eq.${userId}`,
                },
                async (payload) => {
                    try {
                        const newMessage = payload.new as {
                            id?: string;
                            message?: unknown;
                            sender?: 'teacher' | 'parent';
                            student_id?: string;
                            user_id?: string;
                            created_at?: string;
                        };

                        if (!newMessage?.id || !newMessage?.student_id) return;
                        // Verify ownership in callback when user_id is present
                        if (newMessage.user_id && newMessage.user_id !== userId) return;
                        // Only notify for parent messages (not teacher's own messages)
                        if (newMessage.sender !== 'parent') return;

                        const seen = seenMessageIdsRef.current;
                        if (seen.has(newMessage.id)) return;
                        seen.add(newMessage.id);
                        if (seen.size > MAX_SEEN_IDS) {
                            const oldest = seen.values().next().value;
                            if (oldest) seen.delete(oldest);
                        }

                        const rawText = typeof newMessage.message === 'string' ? newMessage.message : '';
                        const messagePreview = rawText.length > 50
                            ? `${rawText.substring(0, 50)}...`
                            : rawText;

                        // Get student name for the notification
                        let studentName = 'Wali Murid';
                        const { data: student, error: studentError } = await supabase
                            .from('students')
                            .select('name')
                            .eq('id', newMessage.student_id)
                            .single();

                        if (cancelled) return;
                        if (!studentError && student?.name) {
                            studentName = student.name;
                        }

                        const notificationsEnabled = Boolean(getPreferences().messageNotifications);
                        if (notificationsEnabled) {
                            // Play custom notification sound
                            playMessageSound();

                            // Show toast notification
                            toastRef.current.info(
                                `💬 Pesan baru dari wali ${studentName}: "${messagePreview}"`,
                                { duration: 8000 }
                            );

                            addNotification({
                                type: 'message',
                                title: `Pesan dari wali ${studentName}`,
                                message: messagePreview,
                                metadata: {
                                    messageId: newMessage.id,
                                    studentId: newMessage.student_id,
                                },
                                link: `/siswa/${newMessage.student_id}`,
                            });

                            // Show browser notification if page is not focused
                            if (typeof document !== 'undefined' && document.hidden) {
                                showBrowserNotification(`Pesan dari Wali ${studentName}`);
                            }
                        }

                        // Invalidate queries to refresh data
                        const qc = queryClientRef.current;
                        qc.invalidateQueries({ queryKey: ['studentDetails'] });
                        qc.invalidateQueries({ queryKey: ['studentComms'] });
                        qc.invalidateQueries({ queryKey: ['studentCommsUnreadCount'] });
                        qc.invalidateQueries({ queryKey: queryKeys.dashboard.communications(userId) });
                        qc.invalidateQueries({ queryKey: ['parentMessages', userId] });
                    } catch {
                        // Silently ignore malformed payloads or transient query errors
                    }
                }
            )
            .subscribe();

        // Cleanup on unmount
        return () => {
            cancelled = true;
            timeoutIdsRef.current.forEach((timerId) => clearTimeout(timerId));
            timeoutIdsRef.current.clear();
            supabase.removeChannel(channel);
        };
    }, [user?.id, showBrowserNotification]);

    return {};
};
