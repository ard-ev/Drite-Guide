import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  deleteNotification as deleteNotificationInSupabase,
  getNotifications,
  markNotificationUnread,
  markNotificationsRead,
} from '../services/notificationsService';
import {
  isPushEnabledForUser,
  registerForPushNotifications,
  setAppBadgeCount,
  subscribeToNotificationTaps,
  unregisterPushNotifications,
} from '../services/pushNotifications';
import { navigationRef, openFromPushNotification } from '../navigation/navigationRef';
import { logWarning } from '../utils/logger';
import { useAuth } from './AuthContext';

const NotificationsContext = createContext(null);

// Holds the signed-in user's notifications for the bell on Account and the
// notifications list; new ones arrive live.
export function NotificationsProvider({ children }) {
  const { currentUser } = useAuth();
  const userId = currentUser?.id || null;
  const [notifications, setNotifications] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const refreshNotifications = useCallback(async () => {
    if (!userIdRef.current || !isSupabaseConfigured) {
      setNotifications([]);
      return;
    }

    const requestedFor = userIdRef.current;
    setIsLoading(true);

    try {
      const nextNotifications = await getNotifications();

      if (userIdRef.current === requestedFor) {
        setNotifications(nextNotifications);
      }
    } catch (error) {
      logWarning('Notifications could not be loaded.', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    setNotifications([]);

    if (!userId || !isSupabaseConfigured) {
      return undefined;
    }

    refreshNotifications();

    let reloadTimer = null;
    const channel = supabase
      .channel(`notifications-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          clearTimeout(reloadTimer);
          reloadTimer = setTimeout(() => refreshNotifications(), 400);
        }
      )
      .subscribe();

    return () => {
      clearTimeout(reloadTimer);
      supabase.removeChannel(channel);
    };
  }, [refreshNotifications, userId]);

  // Link this device to whoever is signed in; drop it again on sign-out so
  // the next person on the device doesn't get the previous user's pushes.
  const pushUserIdRef = useRef(null);

  useEffect(() => {
    if (userId) {
      pushUserIdRef.current = userId;
      isPushEnabledForUser(userId).then((enabled) => {
        if (enabled && pushUserIdRef.current === userId) {
          registerForPushNotifications();
        }
      });
      return;
    }

    if (pushUserIdRef.current) {
      pushUserIdRef.current = null;
      unregisterPushNotifications();
      setAppBadgeCount(0);
    }
  }, [userId]);

  const markAllRead = useCallback(async () => {
    const unreadIds = notifications
      .filter((item) => !item.read_at)
      .map((item) => item.id);

    if (unreadIds.length === 0) {
      return;
    }

    const now = new Date().toISOString();
    setNotifications((current) =>
      current.map((item) => (item.read_at ? item : { ...item, read_at: now }))
    );

    try {
      await markNotificationsRead(unreadIds);
    } catch (error) {
      logWarning('Notifications could not be marked as read.', error);
      refreshNotifications();
    }
  }, [notifications, refreshNotifications]);

  const setNotificationRead = useCallback(
    async (id, isRead) => {
      const target = notifications.find((item) => item.id === id);

      if (!target || Boolean(target.read_at) === isRead) {
        return;
      }

      const readAt = isRead ? new Date().toISOString() : null;
      setNotifications((current) =>
        current.map((item) => (item.id === id ? { ...item, read_at: readAt } : item))
      );

      try {
        if (isRead) {
          await markNotificationsRead([id]);
        } else {
          await markNotificationUnread(id);
        }
      } catch (error) {
        logWarning('Notification could not be updated.', error);
        refreshNotifications();
      }
    },
    [notifications, refreshNotifications]
  );

  const removeNotification = useCallback(
    async (id) => {
      setNotifications((current) => current.filter((item) => item.id !== id));

      try {
        await deleteNotificationInSupabase(id);
      } catch (error) {
        logWarning('Notification could not be deleted.', error);
        refreshNotifications();
      }
    },
    [refreshNotifications]
  );

  const unreadCount = notifications.filter((item) => !item.read_at).length;

  useEffect(() => {
    if (userId) {
      setAppBadgeCount(unreadCount);
    }
  }, [unreadCount, userId]);

  // Tapping a push opens what it is about and counts as reading it.
  useEffect(() => {
    let retryTimer = null;

    const unsubscribe = subscribeToNotificationTaps((data) => {
      if (data.notificationId) {
        markNotificationsRead([data.notificationId])
          .then(() => refreshNotifications())
          .catch(() => {});
      }

      // On a cold start the navigator may still be mounting.
      let attempts = 0;
      const open = () => {
        if (navigationRef.isReady()) {
          openFromPushNotification(data);
          return;
        }

        attempts += 1;
        if (attempts < 40) {
          retryTimer = setTimeout(open, 250);
        }
      };
      open();
    });

    return () => {
      clearTimeout(retryTimer);
      unsubscribe();
    };
  }, [refreshNotifications]);

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      isLoading,
      refreshNotifications,
      markAllRead,
      setNotificationRead,
      removeNotification,
    }),
    [
      isLoading,
      markAllRead,
      notifications,
      refreshNotifications,
      removeNotification,
      setNotificationRead,
      unreadCount,
    ]
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationsContext);

  if (!context) {
    throw new Error('useNotifications must be used inside NotificationsProvider.');
  }

  return context;
}
