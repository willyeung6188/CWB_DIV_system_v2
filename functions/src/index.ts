import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import * as logger from "firebase-functions/logger";
import {
  onDocumentUpdated,
  onDocumentWritten,
} from "firebase-functions/v2/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

// Named Enterprise Firestore database configured for this project (NOT "(default)")
const FIRESTORE_DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID ||
  "ai-studio-b7101f9b-df7d-4117-b4fb-198efe8332cc";
const REGION = "asia-east1";

initializeApp();
const db = getFirestore(FIRESTORE_DATABASE_ID);

interface PushPayload {
  title: string;
  body: string;
  url: string;
  tab: string;
  tag?: string;
}

const INVALID_TOKEN_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload,
): Promise<{ sent: number; removed: number }> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { sent: 0, removed: 0 };

  const messaging = getMessaging();
  let sent = 0;
  let removed = 0;

  // Firestore "in" queries allow up to 30 values per batch
  const CHUNK_SIZE = 30;
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    const snap = await db
      .collection("push_tokens")
      .where("userId", "in", chunk)
      .get();

    const tasks = snap.docs.map(async (tokenDoc) => {
      const fcmToken = String(tokenDoc.data().fcmToken || "").trim();
      if (!fcmToken) {
        await tokenDoc.ref.delete();
        removed += 1;
        return;
      }

      try {
        // Send data-only payload so firebase-messaging-sw.js renders a single
        // notification with click navigation and prevents duplicate alerts.
        await messaging.send({
          token: fcmToken,
          data: {
            title: payload.title,
            body: payload.body,
            url: payload.url,
            tab: payload.tab,
            tag: payload.tag || "cwb-div-push",
          },
          webpush: {
            headers: {
              Urgency: "high",
            },
            fcmOptions: {
              link: payload.url,
            },
          },
        });
        sent += 1;
      } catch (err: any) {
        const code = String(err?.code || "");
        if (INVALID_TOKEN_CODES.has(code)) {
          await tokenDoc.ref.delete();
          removed += 1;
          logger.info("Removed invalid FCM token", { docId: tokenDoc.id, code });
        } else {
          logger.warn("Failed to send FCM push", { docId: tokenDoc.id, code });
        }
      }
    });

    await Promise.all(tasks);
  }

  return { sent, removed };
}

/**
 * Trigger 1: Notify newly assigned members when a duty is created or updated.
 */
export const onDutyAssignedNotify = onDocumentWritten(
  {
    document: "duties/{dutyId}",
    database: FIRESTORE_DATABASE_ID,
    region: REGION,
  },
  async (event) => {
    const after = event.data?.after.data();
    if (!after) return; // Duty deleted

    const before = event.data?.before.data();
    const prevIds = new Set<string>(
      Array.isArray(before?.assignedMemberIds) ? before.assignedMemberIds : [],
    );
    const nextIds: string[] = Array.isArray(after.assignedMemberIds)
      ? after.assignedMemberIds
      : [];

    const newlyAddedIds = nextIds.filter((uid) => uid && !prevIds.has(uid));
    if (newlyAddedIds.length === 0) return;

    const title = `新值勤安排：${String(after.title || "值勤通知")}`;
    const dateRange =
      after.endDate && after.endDate > after.date
        ? `${after.date} ${after.startTime} – ${after.endDate} ${after.endTime}`
        : `${after.date || ""} ${after.startTime || ""}–${after.endTime || ""}`;
    const body = `${dateRange} | 地點：${String(after.location || "-")}`.trim();

    const result = await sendPushToUsers(newlyAddedIds, {
      title,
      body,
      url: "/?tab=duties",
      tab: "duties",
      tag: `duty-${event.params.dutyId}`,
    });

    logger.info("onDutyAssignedNotify completed", {
      dutyId: event.params.dutyId,
      recipients: newlyAddedIds.length,
      ...result,
    });
  },
);

/**
 * Trigger 2: Notify member when their duty request is approved or rejected.
 */
export const onDutyRequestReviewedNotify = onDocumentUpdated(
  {
    document: "duty_requests/{requestId}",
    database: FIRESTORE_DATABASE_ID,
    region: REGION,
  },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) return;
    if (before.status !== "pending") return;
    if (after.status !== "approved" && after.status !== "rejected") return;

    const userId = String(after.userId || "");
    if (!userId) return;

    const isApproved = after.status === "approved";
    const title = isApproved
      ? `當更請求已獲批核：${String(after.dutyTitle || "")}`
      : `當更請求未獲批核：${String(after.dutyTitle || "")}`;
    const body = isApproved
      ? `${after.dutyDate || ""} ${after.dutyStartTime || ""}–${after.dutyEndTime || ""} 已加入值勤名單。`
      : `原因：${String(after.rejectionReason || "請向值勤管理員查詢")}`;

    const result = await sendPushToUsers([userId], {
      title,
      body,
      url: "/?tab=duties",
      tab: "duties",
      tag: `duty-req-${event.params.requestId}`,
    });

    logger.info("onDutyRequestReviewedNotify completed", {
      requestId: event.params.requestId,
      status: after.status,
      ...result,
    });
  },
);

/**
 * Callable test endpoint: sends a test notification to the signed-in user's device(s).
 */
export const sendTestPushNotification = onCall(
  { region: REGION },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "請先登入系統後再發送測試通知。");
    }

    const result = await sendPushToUsers([request.auth.uid], {
      title: "銅鑼灣支隊 - 測試推播通知",
      body: "恭喜！您的裝置已成功啟用 PWA 手機推播通知。",
      url: "/?tab=duties",
      tab: "duties",
      tag: "cwb-div-test",
    });

    return result;
  },
);
