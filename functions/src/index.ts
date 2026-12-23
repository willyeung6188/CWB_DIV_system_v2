import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import * as logger from "firebase-functions/logger";
import {
  onDocumentCreated,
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
    if (newlyAddedIds.length > 0) {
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

      logger.info("onDutyAssignedNotify new assignment completed", {
        dutyId: event.params.dutyId,
        recipients: newlyAddedIds.length,
        ...result,
      });
    }

    // Notify already-assigned members when duty date/time/location/title changes
    const prevChangedAtMs =
      typeof before?.lastChangedAt?.toMillis === "function"
        ? before.lastChangedAt.toMillis()
        : before?.lastChangedAt || null;
    const nextChangedAtMs =
      typeof after.lastChangedAt?.toMillis === "function"
        ? after.lastChangedAt.toMillis()
        : after.lastChangedAt || null;
    const changeSummary = String(after.lastChangeSummary || "").trim();
    const hasNewChange =
      Boolean(before) &&
      Boolean(changeSummary) &&
      (changeSummary !== String(before?.lastChangeSummary || "").trim() ||
        nextChangedAtMs !== prevChangedAtMs);

    if (hasNewChange) {
      const existingAssignedIds = nextIds.filter((uid) => uid && prevIds.has(uid));
      if (existingAssignedIds.length > 0) {
        const changeResult = await sendPushToUsers(existingAssignedIds, {
          title: `⚠️ 值勤內容更改：${String(after.title || "值勤通知")}`,
          body: changeSummary,
          url: "/?tab=duties",
          tab: "duties",
          tag: `duty-change-${event.params.dutyId}`,
        });

        logger.info("onDutyAssignedNotify duty change alert completed", {
          dutyId: event.params.dutyId,
          recipients: existingAssignedIds.length,
          ...changeResult,
        });
      }
    }
  },
);

/**
 * Trigger 2a: Notify active admin and duty_admin managers when a member submits a new duty request.
 */
export const onDutyRequestCreatedNotify = onDocumentCreated(
  {
    document: "duty_requests/{requestId}",
    database: FIRESTORE_DATABASE_ID,
    region: REGION,
  },
  async (event) => {
    const data = event.data?.data();
    if (!data || data.status !== "pending") return;

    const managersSnap = await db
      .collection("users")
      .where("role", "in", ["admin", "duty_admin"])
      .get();

    const managerIds = Array.from(
      new Set(
        managersSnap.docs
          .filter((d) => d.data()?.disabled !== true)
          .map((d) => String(d.data()?.uid || d.id || "").trim())
          .filter(Boolean),
      ),
    );
    if (managerIds.length === 0) return;

    const rank = String(data.rank || "").trim().toUpperCase();
    const displayName = String(data.displayName || "隊員").trim();
    const memberNumber = String(data.memberNumber || "").trim();
    const applicant = `${rank ? `[${rank}] ` : ""}${displayName}${memberNumber ? ` (${memberNumber})` : ""}`;

    const dutyTitle = String(data.dutyTitle || "值勤").trim().slice(0, 120);
    const dutyDate = String(data.dutyDate || "").trim();
    const dutyEndDate = String(data.dutyEndDate || "").trim();
    const dutyStartTime = String(data.dutyStartTime || "").trim();
    const dutyEndTime = String(data.dutyEndTime || "").trim();
    const dateRange =
      dutyEndDate && dutyEndDate > dutyDate
        ? `${dutyDate} ${dutyStartTime} – ${dutyEndDate} ${dutyEndTime}`
        : `${dutyDate} ${dutyStartTime}–${dutyEndTime}`;

    const attType = String(data.attendanceType || "full");
    const lateTime = String(data.lateArrivalTime || "").trim();
    const earlyTime = String(data.earlyLeaveTime || "").trim();
    let attendanceSuffix = "（全更出席）";
    if (attType === "late" && lateTime) {
      attendanceSuffix = `（遲到 ${lateTime}）`;
    } else if (attType === "early_leave" && earlyTime) {
      attendanceSuffix = `（早退 ${earlyTime}）`;
    } else if (attType === "late_and_early" && (lateTime || earlyTime)) {
      const parts: string[] = [];
      if (lateTime) parts.push(`遲到 ${lateTime}`);
      if (earlyTime) parts.push(`早退 ${earlyTime}`);
      attendanceSuffix = `（${parts.join("・")}）`;
    }

    const title = `新當更請求：${dutyTitle}`.slice(0, 150);
    const body = `${applicant} 申請 ${dateRange}${attendanceSuffix}`.slice(0, 500);

    const result = await sendPushToUsers(managerIds, {
      title,
      body,
      url: "/?tab=duty-manage",
      tab: "duty-manage",
      tag: `duty-req-new-${event.params.requestId}`,
    });

    logger.info("onDutyRequestCreatedNotify completed", {
      requestId: event.params.requestId,
      recipients: managerIds.length,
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
 * Callable test endpoint: sends a test notification to the signed-in user's device(s),
 * or to a specific targetUserId when invoked by an active admin.
 */
export const sendTestPushNotification = onCall(
  { region: REGION },
  async (request) => {
    const callerUid = request.auth?.uid;
    if (!callerUid) {
      throw new HttpsError("unauthenticated", "請先登入系統後再發送測試通知。");
    }

    const data = (request.data || {}) as {
      targetUserId?: string;
      title?: string;
      body?: string;
      url?: string;
      tab?: string;
    };

    const targetUid = String(data.targetUserId || callerUid).trim();
    if (!targetUid || targetUid.length > 128) {
      throw new HttpsError("invalid-argument", "目標使用者 ID 無效。");
    }

    if (targetUid !== callerUid) {
      const callerEmail = String(request.auth?.token?.email || "").toLowerCase();
      const isBootstrapAdmin =
        request.auth?.token?.email_verified === true &&
        callerEmail === "yklam121159@gmail.com";
      if (!isBootstrapAdmin) {
        const callerSnap = await db.collection("users").doc(callerUid).get();
        const callerProfile = callerSnap.data();
        if (callerProfile?.role !== "admin" || callerProfile?.disabled === true) {
          throw new HttpsError(
            "permission-denied",
            "只有系統管理員可以針對其他使用者發送測試通知。",
          );
        }
      }
    }

    const title = String(data.title || "銅鑼灣支隊 - 測試推播通知").trim().slice(0, 150);
    const body = String(data.body || "恭喜！您的裝置已成功啟用 PWA 手機推播通知。").trim().slice(0, 500);
    const rawUrl = String(data.url || "/?tab=duties").trim();
    const url = rawUrl.startsWith("/") ? rawUrl : "/?tab=duties";
    const tab = String(data.tab || "duties").replace(/[^a-zA-Z0-9_-]/g, "") || "duties";

    const result = await sendPushToUsers([targetUid], {
      title,
      body,
      url,
      tab,
      tag: "cwb-div-test",
    });

    return result;
  },
);
