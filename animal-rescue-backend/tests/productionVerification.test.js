process.env.DEV_STORE_PERSIST = 'false';

const assert = require('assert');
const http = require('http');
const path = require('path');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { io: ioClient } = require(path.join(
  __dirname,
  '../../mobile/node_modules/socket.io-client'
));

const app = require('../src/app');
const { initSocket } = require('../src/socket');
const connectDB = require('../src/config/db');
const notificationService = require('../src/services/notificationService');
const {
  saveUser,
  saveEscalation,
  getEscalation,
  getUserByPhone,
  getRescuerById,
} = require('../src/utils/devStore');
const { processExpiredEscalations } = require('../src/services/escalationProcessor');

function waitForEvent(socket, event, predicate = () => true, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);

    function handler(payload) {
      try {
        if (predicate(payload)) {
          clearTimeout(timer);
          socket.off(event, handler);
          resolve(payload);
        }
      } catch (err) {
        clearTimeout(timer);
        socket.off(event, handler);
        reject(err);
      }
    }

    socket.on(event, handler);
  });
}

function connectSocket(baseUrl, auth) {
  return new Promise((resolve, reject) => {
    const socket = ioClient(baseUrl, {
      auth,
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Socket connection timed out'));
    }, 4000);

    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(err);
    });
  });
}

async function expectConnectFailure(baseUrl, auth, label) {
  let failed = false;
  try {
    const s = await connectSocket(baseUrl, auth);
    s.disconnect();
  } catch (err) {
    failed = true;
  }
  assert.strictEqual(failed, true, `${label} should fail socket handshake`);
}

async function run() {
  console.log('===================================================================');
  console.log('PRODUCTION READINESS E2E VERIFICATION (HTTP + SOCKET.IO + RBAC)');
  console.log('===================================================================\n');

  const server = http.createServer(app);
  initSocket(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const port = server.address().port;
  const originUrl = `http://127.0.0.1:${port}`;
  const baseUrl = `${originUrl}/api/v1`;
  const openSockets = [];

  const trackSocket = (s) => {
    openSockets.push(s);
    return s;
  };

  const api = async (method, urlPath, body, token) => {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let json = null;
    try {
      json = await res.json();
    } catch {
      // non-json response
    }
    return { status: res.status, json };
  };

  try {
    // 1. Health Endpoint
    const health = await api('GET', '/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.json.status, 'ok');
    assert.ok(health.json.services && typeof health.json.services.mongodb === 'boolean');
    console.log('PASS 1: GET /api/v1/health returns 200 ok with live service flags');

    // 2. Role Registration, Login & RBAC Enforcement
    const suffix = String(Date.now()).slice(-7);
    const citizenAPhone = `910${suffix}`;
    const citizenBPhone = `920${suffix}`;
    const rescuer1Phone = `930${suffix}`;
    const rescuer2Phone = `940${suffix}`;
    const coordPhone = `950${suffix}`;

    const regCoord = await api('POST', '/auth/register', {
      name: 'Blocked Coord',
      phone: coordPhone,
      password: 'password123',
      role: 'coordinator',
    });
    assert.strictEqual(regCoord.status, 400, 'Public registration must reject coordinator role');

    const regCitizenA = await api('POST', '/auth/register', {
      name: 'Citizen Alpha',
      phone: citizenAPhone,
      password: 'password123',
      role: 'citizen',
    });
    assert.strictEqual(regCitizenA.status, 201);
    const citizenAToken = regCitizenA.json.token;

    const regCitizenB = await api('POST', '/auth/register', {
      name: 'Citizen Beta',
      phone: citizenBPhone,
      password: 'password123',
      role: 'citizen',
    });
    assert.strictEqual(regCitizenB.status, 201);
    const citizenBToken = regCitizenB.json.token;

    const regRescuer1 = await api('POST', '/auth/register', {
      name: 'Rescuer One',
      phone: rescuer1Phone,
      password: 'password123',
      role: 'rescuer',
      organizationName: 'Care Paws 1',
      animalsHandled: ['dog', 'cat'],
      location: { latitude: 12.9716, longitude: 77.5946 },
    });
    assert.strictEqual(regRescuer1.status, 201);
    const rescuer1Token = regRescuer1.json.token;

    const regRescuer2 = await api('POST', '/auth/register', {
      name: 'Rescuer Two',
      phone: rescuer2Phone,
      password: 'password123',
      role: 'rescuer',
      organizationName: 'Care Paws 2',
      animalsHandled: ['dog', 'bird'],
      location: { latitude: 12.975, longitude: 77.599 },
    });
    assert.strictEqual(regRescuer2.status, 201);
    const rescuer2Token = regRescuer2.json.token;

    const r1Profile = await api('GET', '/rescuers/profile', undefined, rescuer1Token);
    assert.strictEqual(r1Profile.status, 200);
    const rescuer1Id = r1Profile.json.rescuer._id;

    const r2Profile = await api('GET', '/rescuers/profile', undefined, rescuer2Token);
    assert.strictEqual(r2Profile.status, 200);
    const rescuer2Id = r2Profile.json.rescuer._id;

    saveUser({
      name: 'Lead Coordinator',
      phone: coordPhone,
      passwordHash: bcrypt.hashSync('password123', 10),
      role: 'coordinator',
    });
    const coordLogin = await api('POST', '/auth/login', { phone: coordPhone, password: 'password123' });
    assert.strictEqual(coordLogin.status, 200);
    assert.strictEqual(coordLogin.json.user.role, 'coordinator');
    const coordToken = coordLogin.json.token;

    // Unauthorized and cross-role rejection
    assert.strictEqual((await api('GET', '/cases')).status, 401);
    assert.strictEqual((await api('GET', '/cases', undefined, 'bad.jwt.token')).status, 401);
    assert.strictEqual((await api('GET', '/coordinator/cases', undefined, citizenAToken)).status, 403);
    assert.strictEqual((await api('GET', '/coordinator/stats', undefined, rescuer1Token)).status, 403);
    assert.strictEqual((await api('GET', '/rescuers', undefined, citizenAToken)).status, 403);
    assert.strictEqual((await api('GET', '/dispatch/nearby', undefined, citizenAToken)).status, 403);

    const coordStats = await api('GET', '/coordinator/stats', undefined, coordToken);
    assert.strictEqual(coordStats.status, 200);
    console.log('PASS 2: RBAC, 401/403 isolation, and coordinator login verified');

    // 3. Coordinator Rescuer Verification
    const badVerify = await api(
      'PATCH',
      `/coordinator/rescuers/${rescuer1Id}/verify`,
      { verificationStatus: 'invalid_state' },
      coordToken
    );
    assert.strictEqual(badVerify.status, 400);

    const approveR1 = await api(
      'PATCH',
      `/coordinator/rescuers/${rescuer1Id}/verify`,
      { verificationStatus: 'approved' },
      coordToken
    );
    assert.strictEqual(approveR1.status, 200);
    assert.strictEqual(approveR1.json.rescuer.verificationStatus, 'approved');

    const approveR2 = await api(
      'PATCH',
      `/coordinator/rescuers/${rescuer2Id}/verify`,
      { verificationStatus: 'approved' },
      coordToken
    );
    assert.strictEqual(approveR2.status, 200);
    console.log('PASS 3: Coordinator rescuer verification verified');

    // 4. Socket Authentication & Real-Time Flow
    await expectConnectFailure(originUrl, {}, 'Unauthenticated socket');
    await expectConnectFailure(originUrl, { token: 'invalid.jwt.token' }, 'Invalid JWT socket');

    const coordSocket = trackSocket(await connectSocket(originUrl, { token: coordToken }));
    const citizenASocket = trackSocket(await connectSocket(originUrl, { token: citizenAToken }));
    const rescuer1Socket = trackSocket(await connectSocket(originUrl, { token: rescuer1Token }));
    const rescuer2Socket = trackSocket(await connectSocket(originUrl, { token: rescuer2Token }));

    // Coordinator receives live case_created upon Citizen A emergency report
    const coordCreatedPromise = waitForEvent(
      coordSocket,
      'case_created',
      (p) => p?.case?.animalType === 'dog'
    );
    const reportRes = await api(
      'POST',
      '/reports',
      {
        animalType: 'dog',
        description: 'Injured stray limping near park gate',
        latitude: 12.9718,
        longitude: 77.5948,
        urgency: 'HIGH',
        clientRequestId: `e2e-req-${Date.now()}-1`,
      },
      citizenAToken
    );
    assert.strictEqual(reportRes.status, 201);
    const caseId = reportRes.json.case._id;
    const coordCreated = await coordCreatedPromise;
    assert.strictEqual(String(coordCreated.caseId), String(caseId));

    // Guest report creates scoped trackingToken
    const guestReportRes = await api('POST', '/reports', {
      animalType: 'cat',
      description: 'Kitten stuck near drainage pipe',
      latitude: 12.972,
      longitude: 77.596,
      urgency: 'MEDIUM',
      clientRequestId: `e2e-guest-${Date.now()}`,
    });
    assert.strictEqual(guestReportRes.status, 201);
    assert.ok(guestReportRes.json.trackingToken, 'Guest report must issue trackingToken');
    const guestCaseId = guestReportRes.json.case._id;
    const guestToken = guestReportRes.json.trackingToken;

    // Citizen A data isolation vs Citizen B and unauthenticated guest
    assert.strictEqual((await api('GET', `/cases/${caseId}`, undefined, citizenAToken)).status, 200);
    assert.strictEqual((await api('GET', `/cases/${caseId}`, undefined, citizenBToken)).status, 403);
    assert.strictEqual((await api('GET', `/cases/${caseId}`)).status, 401);

    // Guest Socket.IO scoped token isolation
    const guestSocket = trackSocket(await connectSocket(originUrl, { trackingToken: guestToken }));
    const joinedGuestRoom = waitForEvent(guestSocket, 'joined_case', (p) => String(p.caseId) === String(guestCaseId));
    guestSocket.emit('join_case', { caseId: guestCaseId });
    await joinedGuestRoom;

    const guestDeniedOther = waitForEvent(guestSocket, 'case_error', (p) => String(p.caseId) === String(caseId));
    guestSocket.emit('join_case', { caseId });
    await guestDeniedOther;

    // Citizen A joins case room & cannot skip directly to on_the_way before accept
    const citizenJoined = waitForEvent(citizenASocket, 'joined_case', (p) => String(p.caseId) === String(caseId));
    citizenASocket.emit('join_case', { caseId });
    await citizenJoined;

    const unacceptedTransition = await api(
      'PATCH',
      `/cases/${caseId}/status`,
      { status: 'on_the_way' },
      rescuer1Token
    );
    assert.strictEqual(unacceptedTransition.status, 403, 'Unassigned rescuer cannot update case before accepting');

    // Concurrent acceptCase race: Rescuer 1 & Rescuer 2 accept simultaneously -> 1 wins (200), 1 rejected (409)
    const acceptSocketCitizenPromise = waitForEvent(
      citizenASocket,
      'case_status',
      (p) => p?.status === 'accepted'
    );
    const acceptSocketCoordPromise = waitForEvent(
      coordSocket,
      'case_status',
      (p) => String(p?.caseId) === String(caseId) && p?.status === 'accepted'
    );

    const [acceptR1, acceptR2] = await Promise.all([
      api('POST', `/dispatch/${caseId}/accept`, {}, rescuer1Token),
      api('POST', `/dispatch/${caseId}/accept`, {}, rescuer2Token),
    ]);

    const statuses = [acceptR1.status, acceptR2.status].sort((a, b) => a - b);
    assert.deepStrictEqual(
      statuses,
      [200, 409],
      `Concurrent accept race must yield [200, 409], got ${JSON.stringify(statuses)}`
    );

    const winnerToken = acceptR1.status === 200 ? rescuer1Token : rescuer2Token;
    const loserToken = acceptR1.status === 200 ? rescuer2Token : rescuer1Token;
    const winnerSocket = acceptR1.status === 200 ? rescuer1Socket : rescuer2Socket;
    const loserSocket = acceptR1.status === 200 ? rescuer2Socket : rescuer1Socket;

    await Promise.all([acceptSocketCitizenPromise, acceptSocketCoordPromise]);

    // Unassigned rescuer cannot join active case room or emit location updates
    const loserRoomErr = waitForEvent(loserSocket, 'case_error', (p) => String(p.caseId) === String(caseId));
    loserSocket.emit('join_case', { caseId });
    await loserRoomErr;

    const loserLocErr = waitForEvent(loserSocket, 'location_error');
    loserSocket.emit('rescuer_location_update', { caseId, latitude: 12.97, longitude: 77.59 });
    await loserLocErr;

    const citizenLocErr = waitForEvent(citizenASocket, 'location_error');
    citizenASocket.emit('rescuer_location_update', { caseId, latitude: 12.97, longitude: 77.59 });
    await citizenLocErr;

    assert.strictEqual(
      (await api('GET', `/cases/${caseId}`, undefined, loserToken)).status,
      403,
      'Unassigned rescuer must receive 403 for another rescuer active case'
    );

    // Assigned rescuer joins case & streams GPS location to Citizen A
    const winnerJoin = waitForEvent(winnerSocket, 'joined_case', (p) => String(p.caseId) === String(caseId));
    winnerSocket.emit('join_case', { caseId });
    await winnerJoin;

    const citizenLocUpdate = waitForEvent(
      citizenASocket,
      'rescuer_location',
      (p) => Math.abs(p.latitude - 12.9735) < 0.0001
    );
    winnerSocket.emit('rescuer_location_update', {
      caseId,
      latitude: 12.9735,
      longitude: 77.5955,
    });
    const receivedLoc = await citizenLocUpdate;
    assert.strictEqual(receivedLoc.latitude, 12.9735);
    assert.strictEqual(receivedLoc.longitude, 77.5955);
    console.log('PASS 4: Socket auth, guest token scoping, concurrent accept race, and live GPS relay verified');

    // 5. Status Progression, Multi-Status Query, Backwards Rejection & QR Auto-Generation
    for (const nextStatus of ['on_the_way', 'reached_location', 'animal_picked_up', 'at_shelter', 'treatment_started']) {
      const upd = await api('PATCH', `/cases/${caseId}/status`, { status: nextStatus }, winnerToken);
      assert.strictEqual(upd.status, 200, `Failed advancing to ${nextStatus}`);
      assert.strictEqual(upd.json.case.status, nextStatus);
    }

    // Comma-separated multi-status filtering (used by Coordinator Active Cases screen)
    const multiStatusQuery = await api(
      'GET',
      '/cases?status=accepted,on_the_way,reached_location,animal_picked_up,at_shelter,treatment_started',
      undefined,
      coordToken
    );
    assert.strictEqual(multiStatusQuery.status, 200);
    assert.ok(
      multiStatusQuery.json.cases.some((c) => String(c._id) === String(caseId)),
      'Comma-separated status filter must include treatment_started case'
    );

    const backwardsStep = await api('PATCH', `/cases/${caseId}/status`, { status: 'on_the_way' }, winnerToken);
    assert.strictEqual(backwardsStep.status, 409, 'Backwards status transition must return 409');

    const completeRes = await api(
      'PATCH',
      `/cases/${caseId}/status`,
      { status: 'completed', medicalNotes: 'Leg splinted', treatment: 'First aid + fluids' },
      winnerToken
    );
    assert.strictEqual(completeRes.status, 200);
    assert.strictEqual(completeRes.json.case.status, 'completed');

    // Completed case cannot be modified or reassigned
    assert.strictEqual(
      (await api('PATCH', `/cases/${caseId}/status`, { status: 'on_the_way' }, winnerToken)).status,
      409
    );
    assert.strictEqual(
      (await api('POST', `/coordinator/cases/${caseId}/assign`, { rescuerId: rescuer1Id }, coordToken)).status,
      409
    );

    // Animal profile + QR lookup auto-generated on completion
    const animalByCase = await api('GET', `/animals/case/${caseId}`);
    assert.strictEqual(animalByCase.status, 200);
    const animalQr = await api('GET', `/animals/qr/${caseId}`);
    assert.strictEqual(animalQr.status, 200);
    console.log('PASS 5: Rescue status lifecycle, multi-status filter, closed-case guards, and Animal QR verified');

    // 6. Coordinator Manual Assignment + Reassignment Socket Broadcasts + Escalation Processor
    const assignCaseRes = await api(
      'POST',
      '/reports',
      {
        animalType: 'bird',
        description: 'Pigeon with injured wing on balcony',
        latitude: 12.971,
        longitude: 77.594,
        urgency: 'MEDIUM',
        clientRequestId: `e2e-reassign-${Date.now()}`,
      },
      citizenAToken
    );
    assert.strictEqual(assignCaseRes.status, 201);
    const case2Id = assignCaseRes.json.case._id;

    const citizenJoin2 = waitForEvent(citizenASocket, 'joined_case', (p) => String(p.caseId) === String(case2Id));
    citizenASocket.emit('join_case', { caseId: case2Id });
    await citizenJoin2;

    const citizenAssignedPromise = waitForEvent(
      citizenASocket,
      'case_assigned',
      (p) => String(p?.case?._id) === String(case2Id)
    );
    const rescuer1AssignedPromise = waitForEvent(
      rescuer1Socket,
      'case_assigned',
      (p) => String(p?.caseId) === String(case2Id)
    );

    const manualAssign1 = await api(
      'POST',
      `/coordinator/cases/${case2Id}/assign`,
      { rescuerId: rescuer1Id, note: 'Priority dispatch' },
      coordToken
    );
    assert.strictEqual(manualAssign1.status, 200);
    assert.strictEqual(String(manualAssign1.json.case.assignedRescuer._id), String(rescuer1Id));
    await Promise.all([citizenAssignedPromise, rescuer1AssignedPromise]);

    const manualReassign2 = await api(
      'POST',
      `/coordinator/cases/${case2Id}/assign`,
      { rescuerId: rescuer2Id, note: 'Reassigned closer unit' },
      coordToken
    );
    assert.strictEqual(manualReassign2.status, 200);
    assert.strictEqual(String(manualReassign2.json.case.assignedRescuer._id), String(rescuer2Id));

    // Expired escalation processing
    const expiredEsc = saveEscalation({
      caseId: case2Id,
      rescuerId: new mongoose.Types.ObjectId().toString(),
      attemptNumber: 1,
      status: 'pending',
      alertedAt: new Date(Date.now() - 400000),
      expiresAt: new Date(Date.now() - 10000),
    });
    const processedCount = await processExpiredEscalations();
    assert.ok(processedCount >= 1, 'Escalation processor must handle expired pending escalations');
    assert.notStrictEqual(getEscalation(expiredEsc._id).status, 'pending');
    console.log('PASS 6: Coordinator manual assignment, reassignment, and escalation processor verified');

    // 7. Upload Security Validation (Malformed file rejected, fail-closed when Gemini key empty)
    const txtForm = new FormData();
    txtForm.append('photo', new Blob(['not an image'], { type: 'text/plain' }), 'bad.txt');
    const txtUpload = await fetch(`${baseUrl}/upload`, { method: 'POST', body: txtForm });
    assert.strictEqual(txtUpload.status, 400, 'Non-image file must be rejected with 400');

    const prevGeminiKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = '';
    try {
      const tinyPng = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64'
      );
      const pngForm = new FormData();
      pngForm.append('photo', new Blob([tinyPng], { type: 'image/png' }), 'test.png');
      const pngUpload = await fetch(`${baseUrl}/upload`, { method: 'POST', body: pngForm });
      assert.strictEqual(
        pngUpload.status,
        503,
        `Without GEMINI_API_KEY, /upload must fail closed with 503 IMAGE_CHECK_UNAVAILABLE, got ${pngUpload.status}`
      );
    } finally {
      if (prevGeminiKey !== undefined) process.env.GEMINI_API_KEY = prevGeminiKey;
      else delete process.env.GEMINI_API_KEY;
    }
    console.log('PASS 7: Upload security (non-image 400 + fail-closed 503 without Gemini key) verified');

    // 8. Production Guarantees (No fake push success; DB & Health fail fast when DB down in prod)
    const notifySkip = await notificationService.notifyRescuerNewCase(
      { _id: rescuer1Id, organizationName: 'Test Org' },
      { _id: caseId, animalType: 'dog', urgency: 'HIGH' },
      { totalScore: 0.9 }
    );
    assert.strictEqual(notifySkip.success, false, 'Unconfigured push must not pretend success');
    assert.strictEqual(notifySkip.skipped, true);

    const prevNodeEnv = process.env.NODE_ENV;
    const prevAllowDemo = process.env.ALLOW_DEMO_DB;
    const prevMongoUri = process.env.MONGO_URI;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.ALLOW_DEMO_DB;
      const prodHealth = await api('GET', '/health');
      assert.strictEqual(prodHealth.status, 503, 'Production health check must return 503 when DB is disconnected');
      assert.strictEqual(prodHealth.json.database, 'disconnected');

      process.env.MONGO_URI = 'mongodb://127.0.0.1:1/animal_rescue_fail_fast?serverSelectionTimeoutMS=250';
      await assert.rejects(
        () => connectDB(),
        'connectDB() must reject in production when MongoDB is unreachable'
      );
    } finally {
      if (prevNodeEnv !== undefined) process.env.NODE_ENV = prevNodeEnv;
      else delete process.env.NODE_ENV;
      if (prevAllowDemo !== undefined) process.env.ALLOW_DEMO_DB = prevAllowDemo;
      else delete process.env.ALLOW_DEMO_DB;
      if (prevMongoUri !== undefined) process.env.MONGO_URI = prevMongoUri;
      else delete process.env.MONGO_URI;
    }
    console.log('PASS 8: Production fail-fast guards (DB, /health 503, honest notification status) verified');

    // 9. Multi-Role Device Token Isolation, Logout Clear, and Invalid Token Cleanup
    assert.strictEqual((await api('POST', '/auth/device-token', { token: 'unauth' })).status, 401);
    assert.strictEqual((await api('POST', '/auth/device-token', { token: '   ' }, citizenAToken)).status, 400);

    const sharedDeviceToken = 'ExponentPushToken[shared-device-abc123]';
    assert.strictEqual(
      (await api('POST', '/auth/device-token', { token: sharedDeviceToken }, citizenAToken)).status,
      200
    );
    assert.strictEqual(getUserByPhone(citizenAPhone).fcmToken, sharedDeviceToken);

    // Rescuer 1 signs in on the same device and registers the same token -> clears Citizen A's copy
    assert.strictEqual(
      (await api('POST', '/rescuers/device-token', { token: sharedDeviceToken }, rescuer1Token)).status,
      200
    );
    assert.strictEqual(getUserByPhone(citizenAPhone).fcmToken, null, 'Switching account must detach previous user token');
    assert.strictEqual(getRescuerById(rescuer1Id).fcmToken, sharedDeviceToken);

    // Invalid / expired Expo push token triggers DeviceNotRegistered -> clears token cleanly
    const origFetch = global.fetch;
    global.fetch = async (url) => {
      if (String(url).includes('exp.host')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { status: 'error', message: 'Device not registered', details: { error: 'DeviceNotRegistered' } },
          }),
        };
      }
      return origFetch.apply(this, arguments);
    };
    try {
      const staleResult = await notificationService.notifyRescuerNewCase(
        getRescuerById(rescuer1Id),
        { _id: caseId, animalType: 'dog', urgency: 'HIGH' },
        { totalScore: 0.95 }
      );
      assert.strictEqual(staleResult.success, false);
      assert.strictEqual(staleResult.tokenInvalidated, true);
      assert.strictEqual(getRescuerById(rescuer1Id).fcmToken, null, 'Stale token must be wiped after DeviceNotRegistered');
    } finally {
      global.fetch = origFetch;
    }

    // Re-register for Coordinator only -> escalation notification sends only to coordinator token
    const coordPushToken = 'ExponentPushToken[coord-only-xyz]';
    assert.strictEqual(
      (await api('POST', '/auth/device-token', { token: coordPushToken }, coordToken)).status,
      200
    );
    const pushTargets = [];
    global.fetch = async (url, opts) => {
      if (String(url).includes('exp.host')) {
        const body = JSON.parse(opts.body);
        pushTargets.push(body.to);
        return { ok: true, status: 200, json: async () => ({ data: { status: 'ok', id: 'ticket-1' } }) };
      }
      return origFetch.apply(this, arguments);
    };
    try {
      const escResult = await notificationService.notifyCoordinatorEscalation(
        { _id: caseId, status: 'reported' },
        'No rescuers responded'
      );
      assert.strictEqual(escResult.success, true);
      assert.strictEqual(escResult.sentCount, 1);
      assert.deepStrictEqual(pushTargets, [coordPushToken], 'Only coordinator token must receive escalation alerts');
    } finally {
      global.fetch = origFetch;
    }

    // Sign-out cleanup clears coordinator token
    assert.strictEqual((await api('DELETE', '/auth/device-token', undefined, coordToken)).status, 200);
    assert.strictEqual(getUserByPhone(coordPhone).fcmToken, null);
    console.log('PASS 9: Multi-role push tokens, account-switch isolation, logout delete, and error cleanup verified');

    console.log('\nALL PRODUCTION READINESS E2E VERIFICATION CHECKS PASSED!');
  } finally {
    for (const s of openSockets) {
      try {
        s.disconnect();
      } catch {
        // ignore cleanup error
      }
    }
    await new Promise((resolve) => server.close(resolve));
  }
}

run().catch((err) => {
  console.error('PRODUCTION E2E VERIFICATION FAILED:', err);
  process.exit(1);
});
