import { deleteDoc, doc, serverTimestamp, setDoc } from "firebase/firestore";
import {
  auth,
  callSendPushFunction,
  db,
  registerMessagingServiceWorker,
  requestFcmToken,
  revokeFcmToken,
} from "../firebase";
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

export interface SendPushResult {
  ok: boolean;
  via?: "server" | "cloud_function";
  sent: number;
  removed: number;
  totalTokens?: number;
  code?: string;
  error?: string;
}

export const sendPushViaBackendOrFunction = async (params: {
  userIds: string[];
  title: string;
  body: string;
  url?: string;
  tab?: string;
  tag?: string;
  allowCallableFallback?: boolean;
}): Promise<SendPushResult> => {
  const userIds = Array.from(new Set(params.userIds.filter(Boolean)));
  if (userIds.length === 0) {
    return { ok: false, sent: 0, removed: 0, error: "沒有目標使用者" };
  }

  let serverError = "";
  let serverCode = "";

  try {
    const idToken = await auth.currentUser?.getIdToken();
    const res = await fetch("/api/push/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        userIds,
        title: params.title,
        body: params.body,
        url: params.url || "/?tab=duties",
        tab: params.tab || "duties",
        tag: params.tag || "cwb-div-push",
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.ok) {
      return {
        ok: true,
        via: "server",
        sent: Number(data.sent || 0),
        removed: Number(data.removed || 0),
        totalTokens: Number(data.totalTokens || 0),
      };
    }

    serverCode = String(data?.code || "");
    serverError = String(data?.error || `HTTP ${res.status}`);
  } catch (err: any) {
    serverError = err?.message || "無法連接後端推播端點";
  }

  if (params.allowCallableFallback && userIds.length === 1) {
    try {
      const fnRes = await callSendPushFunction({
        targetUserId: userIds[0],
        title: params.title,
        body: params.body,
        url: params.url || "/?tab=duties",
        tab: params.tab || "duties",
      });
      return {
        ok: true,
        via: "cloud_function",
        sent: Number(fnRes?.sent || 0),
        removed: Number(fnRes?.removed || 0),
      };
    } catch (fnErr: any) {
      const fnMsg = fnErr?.message || "Cloud Function 尚未部署或呼叫失敗";
      return {
        ok: false,
        sent: 0,
        removed: 0,
        code: serverCode || "ALL_SENDERS_FAILED",
        error: `後端 API：${serverError}；Cloud Function：${fnMsg}`,
      };
    }
  }

  return {
    ok: false,
    sent: 0,
    removed: 0,
    code: serverCode || "SERVER_PUSH_FAILED",
    error: serverError,
  };
};

export const showLocalPreviewNotification = async (params: {
  title: string;
  body: string;
  url?: string;
  tab?: string;
}): Promise<void> => {
  if (!isPushApiSupported()) {
    throw new Error("目前瀏覽器不支援本機通知預覽");
  }
  if (Notification.permission !== "granted") {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      throw new Error("請先允許瀏覽器通知權限");
    }
  }
  const registration = await registerMessagingServiceWorker();
  await registration.showNotification(params.title, {
    body: params.body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: "cwb-div-local-test",
    renotify: true,
    data: {
      url: params.url || "/?tab=duties",
      tab: params.tab || "duties",
    },
  } as NotificationOptions);
};

export const notifyManagersNewDutyRequest = async (
  requestId: string,
): Promise<SendPushResult> => {
  if (!requestId) {
    return { ok: false, sent: 0, removed: 0, error: "缺少當更請求 ID" };
  }
  try {
    const idToken = await auth.currentUser?.getIdToken();
    const res = await fetch("/api/push/notify-duty-request", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({ requestId }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.ok) {
      return {
        ok: true,
        via: "server",
        sent: Number(data.sent || 0),
        removed: Number(data.removed || 0),
        totalTokens: Number(data.totalTokens || 0),
      };
    }
    return {
      ok: false,
      sent: 0,
      removed: 0,
      code: String(data?.code || "SERVER_PUSH_FAILED"),
      error: String(data?.error || `HTTP ${res.status}`),
    };
  } catch (err: any) {
    return {
      ok: false,
      sent: 0,
      removed: 0,
      error: err?.message || "無法連接後端推播端點",
    };
  }
};
