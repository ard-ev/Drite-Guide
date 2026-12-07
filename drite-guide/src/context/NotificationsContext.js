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
  markNotificationsRead,
} from '../services/notificationsService';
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

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      isLoading,
      refreshNotifications,
      markAllRead,
      removeNotification,
    }),
    [isLoading, markAllRead, notifications, refreshNotifications, removeNotification, unreadCount]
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
