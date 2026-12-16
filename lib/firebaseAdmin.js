const fs = require('fs');
const path = require('path');
const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

const CONFIG_DIR = path.resolve(__dirname, '..', 'config');
const DEFAULT_SERVICE_ACCOUNT_PATH = path.resolve(
  CONFIG_DIR,
  'serviceAccountKey.json',
);

function resolveServiceAccountPath() {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return path.resolve(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  }
  if (fs.existsSync(DEFAULT_SERVICE_ACCOUNT_PATH)) {
    return DEFAULT_SERVICE_ACCOUNT_PATH;
  }
  if (fs.existsSync(CONFIG_DIR)) {
    const matched = fs
      .readdirSync(CONFIG_DIR)
      .find(name => name.endsWith('.json') && name.includes('firebase-adminsdk'));
    if (matched) {
      return path.resolve(CONFIG_DIR, matched);
    }
  }
  return DEFAULT_SERVICE_ACCOUNT_PATH;
}

function ensureAdminApp() {
  if (getApps().length === 0) {
    const keyPath = resolveServiceAccountPath();
    if (!fs.existsSync(keyPath)) {
      throw new Error(
        `Firebase Admin service account key not found at: ${keyPath}\n` +
        'Download a service account JSON from Firebase Console -> Project Settings -> Service accounts -> Generate new private key,\n' +
        'and save it in config/ (e.g. config/serviceAccountKey.json or the downloaded *firebase-adminsdk*.json).',
      );
    }
    const serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
    initializeApp({
      credential: cert(serviceAccount),
    });
  }
}

function getAdminFirestore() {
  ensureAdminApp();
  return getFirestore();
}

function getAdminAuth() {
  ensureAdminApp();
  return getAuth();
}

module.exports = {
  getAdminAuth,
  getAdminFirestore,
  resolveServiceAccountPath,
  DEFAULT_SERVICE_ACCOUNT_PATH,
};
