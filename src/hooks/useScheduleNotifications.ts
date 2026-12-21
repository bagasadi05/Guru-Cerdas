import { useEffect, useRef } from 'react';
import { logger } from '../services/logger';
import { pushNotificationService } from '../services/PushNotificationService';
import { supabase } from '../services/supabase';
import { syncNotificationPreferences } from '../services/notificationPreferenceSync';
import { clearNotifications, unbindPreferences } from '../services/NotificationService';

/**
 * usePushSubscriptionSync
 *
 * Replaces the old in-SW setTimeout scheduler. This hook ensures that:
 *   1. Whenever a user logs in, the existing push subscription (if any) is
 *      persisted in the `push_subscriptions` table.
 *   2. If the SW reports a subscription change event, the client re-syncs
 *      its subscription with the server.
 *   3. On mount, cleans up stale subscriptions older than 90 days.
 *
 * Note: scheduling of notifications is now server-side. The Supabase
 * `dispatch-push` Edge Function (triggered by pg_cron) is responsible for
 * sending Web Push messages to subscribed users.
 */
export const usePushSubscriptionSync = (userId: string | null | undefined) => {
  const lastUserIdRef = useRef<string | null>(null);

  // Cleanup stale subscriptions for the authenticated user
  useEffect(() => {
    if (!userId) return;
    const cleanup = async () => {
      try {
        const { error } = await supabase
          .from('push_subscriptions' as any)
          .delete()
          .eq('user_id', userId)
          .lt('last_seen_at', new Date(Date.now() - 90 * 86400000).toISOString());
        if (error) {
          logger.warn('Push subscription cleanup failed', 'PushSubscriptionSync', error);
        }
      } catch (e) {
        logger.warn('Push subscription cleanup failed', 'PushSubscriptionSync', e);
      }
    };
    cleanup();
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      if (lastUserIdRef.current) {
        clearNotifications(lastUserIdRef.current);
      } else {
        clearNotifications();
      }
      lastUserIdRef.current = null;
      unbindPreferences();
      return;
    }
    const sync = () => {
      void syncNotificationPreferences(userId).catch((err) => {
        logger.warn('Notification preference sync failed', 'PushSubscriptionSync', err);
      });
      void pushNotificationService.sync(userId).catch((err) => {
        logger.warn('Push subscription sync on login failed', 'PushSubscriptionSync', err);
      });
    };
    if (lastUserIdRef.current !== userId) {
      lastUserIdRef.current = userId;
      sync();
    }

    // Request permission after the user installs the PWA.
    const handleAppInstalled = () => {
      logger.info('PWA installed, automatically requesting push permission...', 'PushSubscriptionSync');
      void pushNotificationService.enable(userId).catch(err => {
        logger.warn('Auto push subscription after install failed', 'PushSubscriptionSync', err);
      });
    };

    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('online', sync);

    return () => {
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('online', sync);
    };
  }, [userId]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'PUSH_SUBSCRIPTION_EXPIRED') {
        setTimeout(async () => {
          const {
            data: { user },
          } = await supabase.auth.getUser();
          if (user) {
            void pushNotificationService.sync(user.id).catch((err) => {
              logger.warn('Push resync after expiry failed', 'PushSubscriptionSync', err);
            });
          }
        }, 1000);
      }
    };

    navigator.serviceWorker.addEventListener('message', handleMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleMessage);
    };
  }, []);
};

// Backward-compatible alias
export const useScheduleNotifications = usePushSubscriptionSync;
