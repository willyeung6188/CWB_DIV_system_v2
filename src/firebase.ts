import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  confirmPasswordReset,
  verifyPasswordResetCode,
  updateProfile,
  reauthenticateWithCredential,
  EmailAuthProvider,
  updatePassword
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import {
  getMessaging,
  getToken,
  deleteToken,
  onMessage,
  isSupported as isMessagingSupported,
  type Messaging,
  type MessagePayload,
} from 'firebase/messaging';
import { getFunctions, httpsCallable } from 'firebase/functions';

// Import the Firebase public client configuration
import firebaseConfig from '../firebase-applet-config.json';

// Initialize Firebase SDK
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth();
export const googleProvider = new GoogleAuthProvider();

// Initialize Firebase App Check when VITE_RECAPTCHA_SITE_KEY is configured
const recaptchaSiteKey = (import.meta.env.VITE_RECAPTCHA_SITE_KEY || '').trim();
if (typeof window !== 'undefined' && recaptchaSiteKey) {
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(recaptchaSiteKey),
    isTokenAutoRefreshEnabled: true,
  });
}

// Validate Connection to Firestore
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();

export const loginWithGoogle = () => signInWithPopup(auth, googleProvider);
export const loginWithEmail = (email: string, pass: string) => signInWithEmailAndPassword(auth, email, pass);
export const registerWithEmail = (email: string, pass: string) => createUserWithEmailAndPassword(auth, email, pass);
export const resetPassword = async (email: string) => {
  const actionCodeSettings = {
    url: window.location.origin,
    handleCodeInApp: true,
  };
  try {
    return await sendPasswordResetEmail(auth, email, actionCodeSettings);
  } catch (err: any) {
    // Dynamic AI Studio / Cloud Run preview domains may not be registered as authorized continue URIs
    if (err?.code === "auth/unauthorized-continue-uri" || err?.code === "auth/invalid-continue-uri") {
      return await sendPasswordResetEmail(auth, email);
    }
    throw err;
  }
};

export const verifyResetCode = (code: string) => verifyPasswordResetCode(auth, code);
export const confirmReset = (code: string, newPass: string) => confirmPasswordReset(auth, code, newPass);
export const updateDisplayName = (name: string) => {
  if (auth.currentUser) {
    return updateProfile(auth.currentUser, { displayName: name });
  }
  return Promise.reject('No user logged in');
};

export const reauthenticate = (password: string) => {
  const user = auth.currentUser;
  if (!user || !user.email) return Promise.reject('No user logged in');
  const credential = EmailAuthProvider.credential(user.email, password);
  return reauthenticateWithCredential(user, credential);
};

export const changePassword = (newPassword: string) => {
  const user = auth.currentUser;
  if (!user) return Promise.reject('No user logged in');
  return updatePassword(user, newPassword);
};

// Fallback function to create a user without signing out the current admin
export const adminCreateUser = async (email: string, pass: string, displayName: string) => {
  const secondaryApp = initializeApp(firebaseConfig, `Secondary_${Date.now()}`);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const userCredential = await createUserWithEmailAndPassword(secondaryAuth, email, pass);
    await updateProfile(userCredential.user, { displayName });
    await signOut(secondaryAuth);
    return userCredential.user;
  } finally {
    const { deleteApp } = await import('firebase/app');
    await deleteApp(secondaryApp);
  }
};

export const logout = () => signOut(auth);

// ===============================================================
// Firebase Cloud Messaging (Web Push)
// ===============================================================

export const FCM_VAPID_KEY = (import.meta.env.VITE_FIREBASE_VAPID_KEY || '').trim();
export const FCM_SW_URL = '/firebase-messaging-sw.js';
export const FCM_SW_SCOPE = '/firebase-cloud-messaging-push-scope';

let cachedMessagingPromise: Promise<Messaging | null> | null = null;

export const getMessagingIfSupported = (): Promise<Messaging | null> => {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!cachedMessagingPromise) {
    cachedMessagingPromise = isMessagingSupported()
      .then((supported) => (supported ? getMessaging(app) : null))
      .catch(() => null);
  }
  return cachedMessagingPromise;
};

export const registerMessagingServiceWorker = async (): Promise<ServiceWorkerRegistration> => {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    throw new Error('UNSUPPORTED_BROWSER');
  }

  const registration = await navigator.serviceWorker.register(FCM_SW_URL, {
    scope: FCM_SW_SCOPE,
  });

  if (registration.active) {
    return registration;
  }

  const worker = registration.installing || registration.waiting;
  if (worker) {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => resolve(), 5000);
      const onStateChange = () => {
        if (worker.state === 'activated' || worker.state === 'redundant') {
          window.clearTimeout(timeout);
          worker.removeEventListener('statechange', onStateChange);
          if (worker.state === 'redundant') {
            reject(new Error('SW_ACTIVATION_FAILED'));
          } else {
            resolve();
          }
        }
      };
      worker.addEventListener('statechange', onStateChange);
    });
  }

  return registration;
};

export const requestFcmToken = async (): Promise<string> => {
  if (typeof window === 'undefined') throw new Error('UNSUPPORTED_BROWSER');
  if (!FCM_VAPID_KEY) {
    throw new Error('MISSING_VAPID_KEY');
  }

  const messaging = await getMessagingIfSupported();
  if (!messaging) {
    throw new Error('UNSUPPORTED_BROWSER');
  }

  if (!('Notification' in window)) {
    throw new Error('UNSUPPORTED_BROWSER');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(permission === 'denied' ? 'PERMISSION_DENIED' : 'PERMISSION_DISMISSED');
  }

  const serviceWorkerRegistration = await registerMessagingServiceWorker();
  const token = await getToken(messaging, {
    vapidKey: FCM_VAPID_KEY,
    serviceWorkerRegistration,
  });

  if (!token) {
    throw new Error('EMPTY_FCM_TOKEN');
  }

  return token;
};

export const revokeFcmToken = async (): Promise<void> => {
  const messaging = await getMessagingIfSupported();
  if (!messaging) return;
  try {
    await deleteToken(messaging);
  } catch (err) {
    console.warn('FCM deleteToken warning:', err);
  }
};

export const subscribeForegroundMessages = (
  callback: (payload: MessagePayload) => void,
): (() => void) => {
  let unsubscribe: (() => void) | null = null;
  let cancelled = false;

  getMessagingIfSupported().then((messaging) => {
    if (cancelled || !messaging) return;
    unsubscribe = onMessage(messaging, callback);
  });

  return () => {
    cancelled = true;
    if (unsubscribe) unsubscribe();
  };
};

export const functionsClient = getFunctions(app, 'asia-east1');

export const callSendPushFunction = async (payload: {
  targetUserId?: string;
  title?: string;
  body?: string;
  url?: string;
  tab?: string;
}): Promise<{ sent: number; removed: number }> => {
  const fn = httpsCallable<typeof payload, { sent: number; removed: number }>(
    functionsClient,
    'sendTestPushNotification',
  );
  const res = await fn(payload);
  return res.data;
};
