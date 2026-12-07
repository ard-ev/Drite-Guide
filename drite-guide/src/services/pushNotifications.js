import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';

import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { logWarning } from '../utils/logger';
import { safeGetItem } from '../utils/storage';

const isNativePlatform = Platform.OS === 'ios' || Platform.OS === 'android';

// The token this device registered, so sign-out can remove it again.
let registeredToken = null;

if (isNativePlatform) {
  // Show the banner even while the app is open; the in-app list updates live
  // at the same time.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

function getProjectId() {
  return (
    Constants.expoConfig?.extra?.eas?.projectId ||
    Constants.easConfig?.projectId ||
    null
  );
}

// Same key the notification settings screen saves its switches under.
const NOTIFICATION_SETTINGS_STORAGE_KEY = '@drite_guide_notification_settings';

// Push is on unless the user switched it off in the notification settings.
export async function isPushEnabledForUser(userId) {
  try {
    const stored = await safeGetItem(`${NOTIFICATION_SETTINGS_STORAGE_KEY}:${userId || 'device'}`);
    const settings = stored ? JSON.parse(stored) : null;
    return settings?.pushNotifications !== false;
  } catch {
    return true;
  }
}

// Asks for permission (only the first time) and links this device's push
// token to the signed-in user. Safe to call on every sign-in and app start.
export async function registerForPushNotifications() {
  if (!isNativePlatform || !isSupabaseConfigured) {
    return null;
  }

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Dritë Guide',
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: '#D51E1E',
      });
    }

    let { status } = await Notifications.getPermissionsAsync();

    if (status === 'undetermined') {
      ({ status } = await Notifications.requestPermissionsAsync());
    }

    if (status !== 'granted') {
      return null;
    }

    const projectId = getProjectId();
    const { data: token } = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );

    if (!token) {
      return null;
    }

    const { error } = await supabase.rpc('register_push_token', {
      p_token: token,
      p_platform: Platform.OS,
    });

    if (error) {
      throw error;
    }

    registeredToken = token;
    return token;
  } catch (error) {
    // Simulators and devices without Google Play services have no token.
    logWarning('Push notifications could not be enabled.', error);
    return null;
  }
}

// Stops pushes for the account that just signed out on this device.
export async function unregisterPushNotifications() {
  const token = registeredToken;
  registeredToken = null;

  if (!token || !isSupabaseConfigured) {
    return;
  }

  try {
    await supabase.rpc('unregister_push_token', { p_token: token });
  } catch (error) {
    logWarning('Push token could not be removed.', error);
  }
}

export async function setAppBadgeCount(count) {
  if (!isNativePlatform) {
    return;
  }

  try {
    await Notifications.setBadgeCountAsync(Math.max(0, count || 0));
  } catch {
    // Some Android launchers have no badges.
  }
}

// Calls onOpen with the push payload whenever the user taps a notification,
// including the one that launched the app.
export function subscribeToNotificationTaps(onOpen) {
  if (!isNativePlatform) {
    return () => {};
  }

  const handled = new Set();
  const handle = (response) => {
    const id = response?.notification?.request?.identifier;
    const data = response?.notification?.request?.content?.data;

    if (!data || (id && handled.has(id))) {
      return;
    }

    if (id) {
      handled.add(id);
    }

    onOpen(data);
  };

  Notifications.getLastNotificationResponseAsync()
    .then(handle)
    .catch(() => {});

  const subscription = Notifications.addNotificationResponseReceivedListener(handle);
  return () => subscription.remove();
}
