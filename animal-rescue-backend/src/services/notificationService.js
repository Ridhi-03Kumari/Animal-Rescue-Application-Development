const { admin, isConfigured } = require('../config/firebase');
const Rescuer = require('../models/Rescuer');
const User = require('../models/User');
const {
  isDbConnected,
  updateRescuer,
  updateUser,
  getUserById,
  usersMap,
} = require('../utils/devStore');

const INVALID_FCM_ERROR_CODES = new Set([
  'messaging/invalid-registration-token',
  'messaging/registration-token-not-registered',
  'messaging/invalid-argument',
]);

async function clearRescuerToken(rescuer) {
  try {
    const rescuerId = rescuer._id;
    const userId = rescuer.user ? rescuer.user._id || rescuer.user : null;

    if (!isDbConnected()) {
      if (userId) {
        updateRescuer(userId, { fcmToken: null });
        updateUser(userId, { fcmToken: null });
      }
    } else {
      await Promise.all([
        rescuerId ? Rescuer.findByIdAndUpdate(rescuerId, { fcmToken: null }) : Promise.resolve(),
        userId ? User.findByIdAndUpdate(userId, { fcmToken: null }) : Promise.resolve(),
      ]);
    }
    console.log(`[FCM] Deactivated expired/invalid device token for rescuer ${rescuerId || userId}`);
  } catch (err) {
    console.error('[FCM] Error clearing invalid rescuer token:', err.message);
  }
}

async function clearUserToken(userId) {
  try {
    if (!userId) return;
    if (!isDbConnected()) {
      updateUser(userId, { fcmToken: null });
    } else {
      await User.findByIdAndUpdate(userId, { fcmToken: null });
    }
    console.log(`[FCM] Deactivated expired/invalid device token for user ${userId}`);
  } catch (err) {
    console.error('[FCM] Error clearing invalid user token:', err.message);
  }
}

/**
 * Unified real push delivery across Expo Push Tokens and native FCM tokens.
 * Never returns success when skipped or delivery fails.
 */
async function deliverPushNotification({
  token,
  title,
  body,
  data = {},
  channelId = 'emergency-rescues',
  targetLabel = 'device',
  onInvalidToken = null,
}) {
  const cleanToken = token ? String(token).trim() : '';
  if (!cleanToken) {
    return { success: false, skipped: true, reason: 'missing_device_token' };
  }

  // Normalize all FCM data values to strings as required by Firebase Admin SDK
  const stringData = Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, v === undefined || v === null ? '' : String(v)])
  );

  // 1. Expo Push Token (used when client falls back to Expo Go)
  if (/^Expo(nent)?PushToken\[.+\]$/.test(cleanToken)) {
    try {
      const expoRes = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: cleanToken,
          title,
          body,
          sound: 'default',
          priority: 'high',
          channelId,
          data: stringData,
        }),
      });
      const expoJson = await expoRes.json().catch(() => null);
      const ticket = Array.isArray(expoJson?.data) ? expoJson.data[0] : expoJson?.data;
      if (expoRes.ok && ticket?.status === 'ok') {
        console.log(`[EXPO PUSH SUCCESS] Sent notification to ${targetLabel}: ${ticket.id}`);
        return { success: true, channel: 'expo', messageId: ticket.id };
      }

      const errorCode = ticket?.details?.error || `HTTP_${expoRes.status}`;
      const errorMsg = ticket?.message || `Expo push request failed (${errorCode})`;
      console.error(`[EXPO PUSH ERROR] Failed for ${targetLabel}: ${errorCode} - ${errorMsg}`);

      let tokenInvalidated = false;
      if (errorCode === 'DeviceNotRegistered' && typeof onInvalidToken === 'function') {
        await onInvalidToken();
        tokenInvalidated = true;
      }
      return { success: false, channel: 'expo', errorCode, error: errorMsg, tokenInvalidated };
    } catch (expoErr) {
      console.error(`[EXPO PUSH ERROR] Network error for ${targetLabel}:`, expoErr.message);
      return { success: false, channel: 'expo', error: expoErr.message, tokenInvalidated: false };
    }
  }

  // 2. Native FCM / APNs Device Token via Firebase Admin SDK
  if (!isConfigured()) {
    return { success: false, skipped: true, reason: 'firebase_not_configured' };
  }

  try {
    const message = {
      token: cleanToken,
      notification: {
        title,
        body,
      },
      data: stringData,
      android: {
        priority: 'high',
        notification: {
          channelId,
          sound: 'default',
        },
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            badge: 1,
          },
        },
      },
    };

    const response = await admin.messaging().send(message);
    console.log(`[FCM SUCCESS] Sent notification to ${targetLabel}: ${response}`);
    return { success: true, channel: 'fcm', messageId: response };
  } catch (fcmError) {
    const errorCode = fcmError.code || 'messaging/unknown-error';
    console.error(`[FCM ERROR] Delivery failed for ${targetLabel} (${errorCode}): ${fcmError.message}`);

    let tokenInvalidated = false;
    if (INVALID_FCM_ERROR_CODES.has(errorCode) && typeof onInvalidToken === 'function') {
      await onInvalidToken();
      tokenInvalidated = true;
    }

    return {
      success: false,
      channel: 'fcm',
      errorCode,
      error: fcmError.message,
      tokenInvalidated,
    };
  }
}

/**
 * Send rescue dispatch push notification to selected rescuer only
 */
exports.notifyRescuerNewCase = async (rescuer, caseData, scoreDetails = {}) => {
  const caseId = caseData._id ? caseData._id.toString() : 'unknown';
  const animalType = (caseData.animalType || 'Animal').toUpperCase();
  const urgency = caseData.urgency || 'MEDIUM';

  const title = `🚨 Urgent Rescue: ${animalType}`;
  const body = `Urgency: ${urgency}. A new animal emergency is waiting for your response.`;

  console.log(`\n========================================`);
  console.log(`[PUSH NOTIFICATION] -> Sent to Rescuer: ${rescuer.organizationName || rescuer._id}`);
  console.log(`Title: ${title}`);
  console.log(`Body: ${body}`);
  console.log(`CaseId: ${caseId}`);
  console.log(`Matching Score: ${scoreDetails.totalScore}`);
  console.log(`========================================\n`);

  let token = rescuer.fcmToken || null;
  if (!token && rescuer.user) {
    const uid = rescuer.user._id || rescuer.user;
    if (isDbConnected()) {
      const owner = await User.findById(uid).select('fcmToken').lean();
      token = owner?.fcmToken || null;
    } else {
      token = getUserById(uid)?.fcmToken || null;
    }
  }

  return deliverPushNotification({
    token,
    title,
    body,
    channelId: 'emergency-rescues',
    targetLabel: `rescuer ${rescuer._id}`,
    data: {
      type: 'RESCUE_REQUEST',
      caseId,
      urgency,
      animalType: caseData.animalType || 'animal',
    },
    onInvalidToken: () => clearRescuerToken(rescuer),
  });
};

exports.sendRescueDispatchNotification = exports.notifyRescuerNewCase;

/**
 * Send live rescue status notification to the reporting citizen (if signed in with device token)
 */
exports.notifyCitizenStatusUpdate = async (caseData, statusMessage) => {
  const caseId = caseData._id ? caseData._id.toString() : '';
  console.log(`\n[PUSH NOTIFICATION] -> Sent to Citizen: Case ${caseId} updated to "${statusMessage}"`);

  const citizenRef = caseData.citizen;
  if (!citizenRef) {
    return { success: false, skipped: true, reason: 'guest_reporter' };
  }

  const citizenId = citizenRef._id || citizenRef;
  let token = citizenRef.fcmToken || null;

  if (!token) {
    if (isDbConnected()) {
      const citizenDoc = await User.findById(citizenId).select('fcmToken').lean();
      token = citizenDoc?.fcmToken || null;
    } else {
      token = getUserById(citizenId)?.fcmToken || null;
    }
  }

  return deliverPushNotification({
    token,
    title: '🐾 Rescue Status Update',
    body: statusMessage,
    channelId: 'case-updates',
    targetLabel: `citizen ${citizenId}`,
    data: {
      type: 'CASE_STATUS',
      caseId,
      status: caseData.status || '',
    },
    onInvalidToken: () => clearUserToken(citizenId),
  });
};

/**
 * Send escalation notification to registered coordinators / admins only
 */
exports.notifyCoordinatorEscalation = async (caseData, reason) => {
  const caseId = caseData._id ? caseData._id.toString() : '';
  console.log(`\n🚨 [COORDINATOR ALERT] -> Case ${caseId} requires manual intervention! Reason: ${reason}`);

  let staff = [];
  if (isDbConnected()) {
    staff = await User.find({
      role: { $in: ['coordinator', 'admin'] },
      fcmToken: { $nin: [null, ''] },
    })
      .select('_id fcmToken')
      .lean();
  } else {
    staff = Array.from(usersMap.values()).filter(
      (u) => ['coordinator', 'admin'].includes(u.role) && Boolean(u.fcmToken)
    );
  }

  if (staff.length === 0) {
    return { success: false, skipped: true, reason: 'no_coordinator_tokens', sentCount: 0, failedCount: 0 };
  }

  const results = await Promise.all(
    staff.map((member) =>
      deliverPushNotification({
        token: member.fcmToken,
        title: '🚨 Rescue Escalated - Manual Dispatch Needed',
        body: reason || `Case #${caseId.slice(-6).toUpperCase()} needs coordinator assignment.`,
        channelId: 'emergency-rescues',
        targetLabel: `coordinator ${member._id}`,
        data: {
          type: 'CASE_ESCALATED',
          caseId,
          status: caseData.status || '',
        },
        onInvalidToken: () => clearUserToken(member._id),
      })
    )
  );

  const sentCount = results.filter((r) => r.success).length;
  const failedCount = results.length - sentCount;
  return {
    success: sentCount > 0,
    sentCount,
    failedCount,
    results,
  };
};

exports.deliverPushNotification = deliverPushNotification;
