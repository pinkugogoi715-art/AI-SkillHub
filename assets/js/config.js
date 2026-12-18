/* ============================================================================
   Fill these in to switch the app from offline demo mode to live Firebase.
   Paste the config object from Firebase Console → Project settings → Your apps.

   While apiKey is empty the app runs in local demo mode (data stays in this
   browser). Once filled, every account, code, sale and wallet becomes real and
   is shared across all devices. See SETUP.md for the full walkthrough.
   ========================================================================== */

export const FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};

export const firebaseEnabled = Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);

/** Region you deploy Cloud Functions to (must match functions/index.js). */
export const FUNCTIONS_REGION = 'asia-south1';
