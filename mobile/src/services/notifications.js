import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from './api';

// Configure foreground presentation behavior
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

let pendingNotificationAction = null;
const handledNotificationIds = new Set();

function resolveExpoProjectId() {
  return process.env.EXPO_PUBLIC_EAS_PROJECT_ID || null;
}

async function ensureAndroidChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('emergency-rescues', {
    name: 'Emergency Animal Rescues',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#B3261E',
    sound: 'default',
  });
  await Notifications.setNotificationChannelAsync('case-updates', {
    name: 'Rescue Case Updates',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 200, 150, 200],
    lightColor: '#1E5631',
    sound: 'default',
  });
}

/**
 * Register device for push notifications for the signed-in user (all roles).
 * Stores a per-user cache key so account switching always updates the backend token.
 */
export async function registerForPushNotificationsAsync(userId = 'default') {
  if (Platform.OS === 'web') {
    return null;
  }

  let token = null;

  try {
    await ensureAndroidChannels();

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.log('[PUSH] Notification permissions not granted');
      return null;
    }

    // 1. Try native FCM/APNs device push token first (required for standalone APK/AAB Firebase Admin)
    try {
      const deviceTokenData = await Notifications.getDevicePushTokenAsync();
      token = deviceTokenData?.data || null;
    } catch (e) {
      // 2. In Expo Go without standalone build, try Expo push token if EAS projectId is configured
      try {
        const projectId = resolveExpoProjectId();
        const expoTokenData = await Notifications.getExpoPushTokenAsync(
          projectId ? { projectId } : undefined
        );
        token = expoTokenData?.data || null;
      } catch (err2) {
        console.log('[PUSH] Token retrieval skipped in current environment:', err2.message);
      }
    }

    if (token) {
      const storageKey = `last_registered_push_token_${userId}`;
      const lastRegistered = await AsyncStorage.getItem(storageKey);
      if (lastRegistered !== token) {
        await api.registerDeviceToken(token);
        await AsyncStorage.setItem(storageKey, token);
        console.log('[PUSH] Push token registered with backend');
      }
    }
  } catch (err) {
    console.log('[PUSH] Error in registerForPushNotificationsAsync:', err.message);
  }

  return token;
}

/**
 * Clear push token from backend and local per-user cache on sign out so logged-out devices stop receiving alerts.
 */
export async function unregisterPushNotificationsAsync(userId = 'default') {
  if (Platform.OS === 'web') return;
  try {
    await api.unregisterDeviceToken();
  } catch {
    // Best-effort clear; do not block offline logout
  }
  try {
    await AsyncStorage.removeItem(`last_registered_push_token_${userId}`);
  } catch {
    // Ignore storage error
  }
}

function getTargetRouteForData(data, userRole) {
  if (!data || !data.caseId) return null;

  if (data.type === 'RESCUE_REQUEST' && userRole === 'rescuer') {
    return { screen: 'RescueRequest', params: { caseId: data.caseId } };
  }
  if (data.type === 'CASE_STATUS' && userRole === 'citizen') {
    return { screen: 'CaseTracking', params: { caseId: data.caseId } };
  }
  if (data.type === 'CASE_ESCALATED' && (userRole === 'coordinator' || userRole === 'admin')) {
    return { screen: 'CoordinatorCaseDetail', params: { caseId: data.caseId } };
  }
  return null;
}

/**
 * Flush any tapped notification queued while the app was launching from a closed state.
 */
export function flushPendingNotification(navigationRef, userRole) {
  if (!pendingNotificationAction || !navigationRef?.isReady?.() || !userRole) {
    return;
  }
  const target = getTargetRouteForData(pendingNotificationAction, userRole);
  pendingNotificationAction = null;
  if (target) {
    navigationRef.navigate(target.screen, target.params);
  }
}

function handleNotificationResponse(response, navigationRef, userRole) {
  const requestId = response?.notification?.request?.identifier;
  if (requestId) {
    if (handledNotificationIds.has(requestId)) return;
    handledNotificationIds.add(requestId);
  }

  const data = response?.notification?.request?.content?.data;
  if (!data?.caseId) return;

  if (!navigationRef?.isReady?.() || !userRole) {
    pendingNotificationAction = data;
    return;
  }

  const target = getTargetRouteForData(data, userRole);
  if (target) {
    navigationRef.navigate(target.screen, target.params);
  }
}

/**
 * Hook up listeners for incoming notifications and notification taps (foreground, background, and cold start).
 */
export function setupNotificationListeners(navigationRef, userRole) {
  if (Platform.OS === 'web') return () => {};

  const receivedSubscription = Notifications.addNotificationReceivedListener((notification) => {
    console.log('[PUSH FOREGROUND] Received:', notification.request.content.title);
  });

  const responseSubscription = Notifications.addNotificationResponseReceivedListener((response) => {
    handleNotificationResponse(response, navigationRef, userRole);
  });

  Notifications.getLastNotificationResponseAsync()
    .then((response) => {
      if (response) {
        handleNotificationResponse(response, navigationRef, userRole);
      }
    })
    .catch(() => {});

  return () => {
    receivedSubscription.remove();
    responseSubscription.remove();
  };
}
