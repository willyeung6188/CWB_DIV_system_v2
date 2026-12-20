import { deleteDoc, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { db, requestFcmToken, revokeFcmToken } from "../firebase";
import { PushDeviceType } from "../types";

const STORAGE_KEY_PREFIX = "cwb_push_token_doc_v1_";

export const isIosDevice = (): boolean => {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isClassicIos = /iPad|iPhone|iPod/i.test(ua);
  // iPadOS 13+ reports Macintosh with touch points
  const isIpadOs =
    navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1;
  return isClassicIos || isIpadOs;
};

export const isAndroidDevice = (): boolean => {
  if (typeof navigator === "undefined") return false;
  return /Android/i.test(navigator.userAgent || "");
};

export const isStandalonePwa = (): boolean => {
  if (typeof window === "undefined") return false;
  const matchDisplayMode =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone = Boolean((window.navigator as any)?.standalone);
  return matchDisplayMode || iosStandalone;
};

export const isPushApiSupported = (): boolean => {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  return (
    "serviceWorker" in navigator &&
    "Notification" in window &&
    "PushManager" in window
  );
};

export const detectDeviceType = (): PushDeviceType => {
  const standalone = isStandalonePwa();
  if (isIosDevice()) return standalone ? "ios-pwa" : "ios-web";
  if (isAndroidDevice()) return standalone ? "android-pwa" : "android-web";
  return "desktop-web";
};

// Deterministic Firestore-safe doc ID (matches ^[a-zA-Z0-9_\-]+$, length <= 128)
export const getPushTokenDocId = (uid: string, token: string): string => {
  let h1 = 0xdeadbeef ^ token.length;
  let h2 = 0x41c6ce57 ^ token.length;
  for (let i = 0; i < token.length; i++) {
    const ch = token.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hashHex =
    (h2 >>> 0).toString(16).padStart(8, "0") +
    (h1 >>> 0).toString(16).padStart(8, "0");
  const safeUid = uid.replace(/[^a-zA-Z0-9_\-]/g, "").slice(0, 100);
  return `${safeUid}_${hashHex}`;
};

export const getStoredPushTokenDocId = (uid: string): string | null => {
  try {
    return localStorage.getItem(`${STORAGE_KEY_PREFIX}${uid}`);
  } catch {
    return null;
  }
};

const setStoredPushTokenDocId = (uid: string, docId: string | null) => {
  try {
    const key = `${STORAGE_KEY_PREFIX}${uid}`;
    if (docId) {
      localStorage.setItem(key, docId);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
};

export const savePushTokenToFirestore = async (
  uid: string,
  fcmToken: string,
): Promise<string> => {
  const docId = getPushTokenDocId(uid, fcmToken);
  const userAgent =
    typeof navigator !== "undefined"
      ? (navigator.userAgent || "").slice(0, 300)
      : "";

  await setDoc(doc(db, "push_tokens", docId), {
    userId: uid,
    fcmToken,
    deviceType: detectDeviceType(),
    userAgent,
    updatedAt: serverTimestamp(),
  });

  setStoredPushTokenDocId(uid, docId);
  return docId;
};

export const removePushTokenFromFirestore = async (
  uid: string,
  fcmToken?: string,
): Promise<void> => {
  const docId = fcmToken
    ? getPushTokenDocId(uid, fcmToken)
    : getStoredPushTokenDocId(uid);
  if (docId) {
    try {
      await deleteDoc(doc(db, "push_tokens", docId));
    } catch (err) {
      console.warn("Failed to remove push_token document:", err);
    }
  }
  setStoredPushTokenDocId(uid, null);
};

export const enableWebPushForUser = async (uid: string): Promise<string> => {
  const token = await requestFcmToken();
  await savePushTokenToFirestore(uid, token);
  return token;
};

export const disableWebPushForUser = async (uid: string): Promise<void> => {
  await removePushTokenFromFirestore(uid);
  await revokeFcmToken();
};
