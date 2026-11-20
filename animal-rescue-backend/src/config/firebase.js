const fs = require('fs');
const firebaseApp = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');

const { initializeApp, getApps, getApp, cert, applicationDefault, refreshToken } = firebaseApp;

const admin = {
  ...firebaseApp,
  app: (name) => getApp(name),
  messaging: (app) => getMessaging(app),
  credential: {
    cert,
    applicationDefault,
    refreshToken,
  },
};

Object.defineProperty(admin, 'apps', {
  enumerable: true,
  get: () => getApps(),
});

let isConfigured = false;

/**
 * Resolve Firebase service account credentials from path, inline JSON, or env vars.
 */
function resolveServiceAccount() {
  const accountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH && process.env.FIREBASE_SERVICE_ACCOUNT_PATH.trim();
  if (accountPath && fs.existsSync(accountPath)) {
    return JSON.parse(fs.readFileSync(accountPath, 'utf8'));
  }

  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  }

  const projectId = process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PROJECT_ID.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_CLIENT_EMAIL.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY
    ? process.env.FIREBASE_PRIVATE_KEY.trim().replace(/^["']|["']$/g, '').replace(/\\n/g, '\n')
    : null;

  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }

  return null;
}

function initFirebase() {
  if (getApps().length > 0) {
    isConfigured = true;
    return admin;
  }

  try {
    const serviceAccount = resolveServiceAccount();
    if (serviceAccount) {
      initializeApp({
        credential: cert(serviceAccount),
      });
      isConfigured = true;
    }
  } catch (err) {
    console.warn('[FIREBASE WARNING] Failed to initialize Firebase Admin SDK:', err.message);
  }

  return admin;
}

initFirebase();

module.exports = {
  admin,
  isConfigured: () => isConfigured,
};

