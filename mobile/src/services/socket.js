import { io } from 'socket.io-client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from './api';

const TRACKING_TOKENS_KEY = '@animal_rescue_tracking_tokens';

let socket = null;
let currentCaseId = null;
let activeAuthSignature = null;
const caseUpdateListeners = new Set();
const locationListeners = new Set();
const connectionListeners = new Set();
const coordinatorListeners = new Set();
const rescuerListeners = new Set();

let lastLocationSentAt = 0;
let lastSentCoords = null;
const MIN_LOCATION_INTERVAL_MS = 4500; // ~5 second throttle window

/**
 * Derives Socket server base URL from API_BASE_URL
 * (e.g. http://192.168.1.10:5000/api/v1 -> http://192.168.1.10:5000)
 */
function getSocketUrl() {
  if (!API_BASE_URL) {
    return typeof __DEV__ !== 'undefined' && __DEV__ ? 'http://localhost:5000' : '';
  }
  return API_BASE_URL.replace(/\/api\/v1\/?$/, '');
}

/**
 * Stores a scoped guest tracking token returned when a guest reports an emergency
 */
export async function saveGuestTrackingToken(caseId, trackingToken) {
  if (!caseId || !trackingToken) return;
  try {
    const raw = await AsyncStorage.getItem(TRACKING_TOKENS_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[String(caseId)] = trackingToken;
    await AsyncStorage.setItem(TRACKING_TOKENS_KEY, JSON.stringify(map));
  } catch (e) {
    /* ignore */
  }
}

export async function getGuestTrackingToken(caseId) {
  if (!caseId) return null;
  try {
    const raw = await AsyncStorage.getItem(TRACKING_TOKENS_KEY);
    const map = raw ? JSON.parse(raw) : {};
    return map[String(caseId)] || null;
  } catch (e) {
    return null;
  }
}

/**
 * Calculates rough distance in meters between two lat/lng coordinates
 */
function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // Earth radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function notifyConnectionChange(connected) {
  connectionListeners.forEach((cb) => {
    try {
      cb(connected);
    } catch (e) {
      /* ignore */
    }
  });
}

function attachSocketListeners(s) {
  s.on('connect', () => {
    console.log('[SOCKET] Connected to realtime server:', s.id);
    notifyConnectionChange(true);

    // Rejoin active case room after disconnect/reconnect
    if (currentCaseId) {
      console.log('[SOCKET] Rejoining active case room on reconnect:', currentCaseId);
      s.emit('join_case', { caseId: currentCaseId });
    }
  });

  s.on('disconnect', (reason) => {
    console.log('[SOCKET] Disconnected from realtime server:', reason);
    notifyConnectionChange(false);
  });

  s.on('connect_error', (err) => {
    console.log('[SOCKET] Connection error:', err.message);
    notifyConnectionChange(false);
  });

  s.on('case_error', (err) => {
    console.warn('[SOCKET] Case room error:', err?.error || err);
  });

  s.on('location_error', (err) => {
    console.warn('[SOCKET] Location event error:', err?.error || err);
  });

  // Case lifecycle updates (dispatch, status changes, escalation)
  const handleCaseStatus = (data) => {
    caseUpdateListeners.forEach((cb) => {
      try {
        cb(data);
      } catch (e) {
        console.error('Error in caseUpdateListener callback:', e);
      }
    });
    coordinatorListeners.forEach((cb) => {
      try {
        cb('case_update', data);
      } catch (e) {
        /* ignore */
      }
    });
  };

  s.on('case_status', handleCaseStatus);
  s.on('case:updated', handleCaseStatus);
  s.on('case_assigned', handleCaseStatus);
  s.on('case_escalated', handleCaseStatus);

  const handleGlobalEvent = (eventName) => (data) => {
    coordinatorListeners.forEach((cb) => {
      try {
        cb(eventName, data);
      } catch (e) {
        /* ignore */
      }
    });
    rescuerListeners.forEach((cb) => {
      try {
        cb(eventName, data);
      } catch (e) {
        /* ignore */
      }
    });
  };

  s.on('case_created', handleGlobalEvent('case_created'));
  s.on('case_assigned', handleGlobalEvent('case_assigned'));
  s.on('case_escalated', handleGlobalEvent('case_escalated'));
  s.on('case_status', handleGlobalEvent('case_status'));
  s.on('case_declined', handleGlobalEvent('case_declined'));

  // Listen for rescuer location broadcasts
  const handleRescuerLocation = (data) => {
    locationListeners.forEach((cb) => {
      try {
        cb(data);
      } catch (e) {
        console.error('Error in locationListener callback:', e);
      }
    });
  };

  s.on('rescuer_location', handleRescuerLocation);
  s.on('rescuer:location', handleRescuerLocation);
}

/**
 * Initializes and returns the shared Socket.IO connection
 */
export async function connectSocket(caseIdForGuest = null) {
  const socketUrl = getSocketUrl();
  if (!socketUrl) {
    return null;
  }
  let token = null;
  try {
    token = await AsyncStorage.getItem('user_token');
  } catch (e) {
    token = null;
  }

  let trackingToken = null;
  if (!token && (caseIdForGuest || currentCaseId)) {
    trackingToken = await getGuestTrackingToken(caseIdForGuest || currentCaseId);
  }

  const nextSignature = `${token || ''}|${trackingToken || ''}`;
  if (!token && !trackingToken) {
    // Nothing to authenticate with right now
    return null;
  }

  if (socket && activeAuthSignature === nextSignature) {
    if (!socket.connected) {
      socket.connect();
    }
    return socket;
  }

  // Credentials changed (login/logout/new guest case): cleanly tear down old socket
  if (socket) {
    socket.disconnect();
    socket = null;
  }

  activeAuthSignature = nextSignature;
  socket = io(socketUrl, {
    auth: token ? { token } : { trackingToken },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 10000,
  });

  attachSocketListeners(socket);
  return socket;
}

/**
 * Disconnects the socket cleanly
 */
export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  currentCaseId = null;
  activeAuthSignature = null;
  lastLocationSentAt = 0;
  lastSentCoords = null;
  notifyConnectionChange(false);
}

export function getSocket() {
  return socket;
}

/**
 * Checks if the socket is currently connected
 */
export function isSocketConnected() {
  return Boolean(socket && socket.connected);
}

/**
 * Subscribes to socket connection state changes
 * (used by screens to toggle fallback HTTP polling)
 */
export function onConnectionChange(callback) {
  connectionListeners.add(callback);
  callback(isSocketConnected());
  return () => {
    connectionListeners.delete(callback);
  };
}

/**
 * Joins a specific rescue case room and subscribes to events.
 * Returns an unsubscribe cleanup function.
 */
export async function joinCase(caseId, onCaseUpdate, onLocation) {
  if (!caseId) return () => {};

  currentCaseId = String(caseId);
  const s = await connectSocket(currentCaseId);

  if (onCaseUpdate) {
    caseUpdateListeners.add(onCaseUpdate);
  }
  if (onLocation) {
    locationListeners.add(onLocation);
  }

  if (s) {
    s.emit('join_case', { caseId: currentCaseId });
  }

  return () => {
    if (onCaseUpdate) {
      caseUpdateListeners.delete(onCaseUpdate);
    }
    if (onLocation) {
      locationListeners.delete(onLocation);
    }
    if (caseUpdateListeners.size === 0 && locationListeners.size === 0) {
      leaveCase(caseId);
    }
  };
}

/**
 * Leaves a case room
 */
export function leaveCase(caseId) {
  if (socket && socket.connected && caseId) {
    socket.emit('leave_case', { caseId: String(caseId) });
  }
  if (String(currentCaseId) === String(caseId)) {
    currentCaseId = null;
  }
}

/**
 * Subscribes a coordinator dashboard to real-time system events
 */
export async function subscribeCoordinatorEvents(callback) {
  coordinatorListeners.add(callback);
  await connectSocket();
  return () => {
    coordinatorListeners.delete(callback);
  };
}

/**
 * Subscribes a rescuer portal to real-time dispatch events
 */
export async function subscribeRescuerEvents(callback) {
  rescuerListeners.add(callback);
  await connectSocket();
  return () => {
    rescuerListeners.delete(callback);
  };
}

/**
 * Streams rescuer location to the case room.
 * Throttled to ~5 seconds and filtered by meaningful movement (> 5 meters)
 * unless 15 seconds have elapsed without an update.
 */
export function sendLocationUpdate({ caseId, latitude, longitude, heading = 0, speed = 0 }) {
  if (!socket || !socket.connected || !caseId) return false;
  if (latitude === undefined || longitude === undefined) return false;

  const now = Date.now();
  const timeSinceLastMs = now - lastLocationSentAt;

  if (timeSinceLastMs < MIN_LOCATION_INTERVAL_MS) {
    return false;
  }

  if (lastSentCoords) {
    const distanceMeters = calculateDistanceMeters(
      lastSentCoords.latitude,
      lastSentCoords.longitude,
      latitude,
      longitude
    );
    if (distanceMeters < 5 && timeSinceLastMs < 15000) {
      return false;
    }
  }

  lastLocationSentAt = now;
  lastSentCoords = { latitude, longitude };

  socket.emit('rescuer_location_update', {
    caseId: String(caseId),
    latitude,
    longitude,
    heading,
    speed,
    timestamp: new Date().toISOString(),
  });

  return true;
}

export default {
  connectSocket,
  disconnectSocket,
  getSocket,
  isSocketConnected,
  onConnectionChange,
  joinCase,
  leaveCase,
  subscribeCoordinatorEvents,
  subscribeRescuerEvents,
  sendLocationUpdate,
  saveGuestTrackingToken,
  getGuestTrackingToken,
};
