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
import { onSchedule } from "firebase-functions/v2/scheduler";

// Named Enterprise Firestore database configured for this project (NOT "(default)")
const FIRESTORE_DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID ||
  "ai-studio-b7101f9b-df7d-4117-b4fb-198efe8332cc";
const REGION = "asia-east1";
const BOOTSTRAP_ADMIN_EMAIL = (
  process.env.BOOTSTRAP_ADMIN_EMAIL || "yklam121159@gmail.com"
)
  .trim()
  .toLowerCase();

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
        Boolean(BOOTSTRAP_ADMIN_EMAIL) &&
        callerEmail === BOOTSTRAP_ADMIN_EMAIL;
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

// =========================================================================
// Scheduled Daily Borrowed Equipment Summary (08:30 HKT via Cloud Scheduler)
// =========================================================================

const escapeHtml = (input: unknown): string =>
  String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const stripOuterQuotes = (input: unknown): string => {
  let str = String(input ?? "").trim();
  while (
    str.length >= 2 &&
    ((str.startsWith('"') && str.endsWith('"')) ||
      (str.startsWith("'") && str.endsWith("'")))
  ) {
    str = str.slice(1, -1).trim();
  }
  return str;
};

const cleanTelegramToken = (raw: string): string => {
  let val = stripOuterQuotes(raw).replace(/[\r\n\s]+/g, "");
  if (!val) return "";
  if (val.includes("api.telegram.org/bot")) {
    const parts = val.split("api.telegram.org/bot");
    if (parts.length > 1) val = parts[1].split("/")[0];
  } else if (val.includes("/bot")) {
    const parts = val.split("/bot");
    if (parts.length > 1) val = parts[1].split("/")[0];
  }
  if (val.toLowerCase().startsWith("bot") && /^\d+:/.test(val.slice(3))) {
    val = val.slice(3);
  }
  const match = val.match(/(\d{6,15}:[A-Za-z0-9_-]{20,})/);
  return match ? match[1] : val;
};

async function getReconciledBorrowedItemsForSummary() {
  const borrowedMap = new Map<string, Record<string, string>>();

  const equipSnap = await db.collection("equipment").where("status", "==", "borrowed").get();
  equipSnap.docs.forEach((docSnap) => {
    const d = docSnap.data();
    borrowedMap.set(docSnap.id, {
      id: docSnap.id,
      name: String(d.name || "未知裝備"),
      equipmentCode: String(d.equipmentCode || docSnap.id),
      currentBorrowerName: String(d.currentBorrowerName || ""),
      currentBorrowerRank: String(d.currentBorrowerRank || ""),
      currentBorrowerMemberNumber: String(d.currentBorrowerMemberNumber || ""),
      currentBorrowerDutyDate: String(d.currentBorrowerDutyDate || ""),
      currentBorrowerDutyMatter: String(d.currentBorrowerDutyMatter || ""),
    });
  });

  const recordsSnap = await db.collection("records").where("status", "==", "borrowed").get();
  recordsSnap.docs.forEach((docSnap) => {
    const r = docSnap.data();
    const equipmentId = String(r.equipmentId || "");
    if (!equipmentId) return;

    const existing = borrowedMap.get(equipmentId);
    if (!existing) {
      borrowedMap.set(equipmentId, {
        id: equipmentId,
        name: String(r.equipmentName || "未知裝備"),
        equipmentCode: equipmentId,
        currentBorrowerName: String(r.borrowerName || ""),
        currentBorrowerRank: String(r.rank || ""),
        currentBorrowerMemberNumber: String(r.memberNumber || ""),
        currentBorrowerDutyDate: String(r.dutyDate || ""),
        currentBorrowerDutyMatter: String(r.dutyMatter || ""),
      });
    } else if (
      r.isExchange ||
      !existing.currentBorrowerName ||
      existing.currentBorrowerName === "未知借用人"
    ) {
      if (r.borrowerName) existing.currentBorrowerName = String(r.borrowerName);
      if (r.rank) existing.currentBorrowerRank = String(r.rank);
      if (r.memberNumber) existing.currentBorrowerMemberNumber = String(r.memberNumber);
      if (r.dutyDate) existing.currentBorrowerDutyDate = String(r.dutyDate);
      if (r.dutyMatter) existing.currentBorrowerDutyMatter = String(r.dutyMatter);
    }
  });

  return Array.from(borrowedMap.values());
}

async function sendTelegramSummaryMessage(
  token: string,
  chatId: string,
  text: string,
): Promise<boolean> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
      }),
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      logger.error("Telegram scheduled summary failed", {
        status: response.status,
        error: errText.slice(0, 200),
      });
      return false;
    }
    return true;
  } catch (err: any) {
    logger.error("Telegram scheduled summary network error", {
      error: String(err?.message || err),
    });
    return false;
  }
}

export const sendDailyBorrowedSummaryScheduled = onSchedule(
  {
    schedule: "30 8 * * *",
    timeZone: "Asia/Hong_Kong",
    region: REGION,
  },
  async () => {
    const token = cleanTelegramToken(process.env.TELEGRAM_BOT_TOKEN || "");
    const chatId = stripOuterQuotes(process.env.TELEGRAM_CHAT_ID || "").replace(/[\r\n\s]+/g, "");

    if (!token || !chatId) {
      logger.warn(
        "sendDailyBorrowedSummaryScheduled skipped: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not configured",
      );
      return;
    }

    const borrowedItems = await getReconciledBorrowedItemsForSummary();
    const timeStr = escapeHtml(
      new Date().toLocaleDateString("zh-HK", { timeZone: "Asia/Hong_Kong" }),
    );

    let msg: string;
    if (borrowedItems.length === 0) {
      msg = `<b>📋 銅鑼灣支隊 - 每日借出裝備報告 (${timeStr})</b>\n\n現時沒有借出的裝備。`;
    } else {
      msg = `<b>📋 銅鑼灣支隊 - 每日借出裝備報告 (${timeStr})</b>\n\n`;
      msg += `<b>現時共借出 ${borrowedItems.length} 項裝備：</b>\n`;
      borrowedItems.forEach((item, idx) => {
        const rank = item.currentBorrowerRank
          ? `[${escapeHtml(item.currentBorrowerRank.toUpperCase())}] `
          : "";
        const num = item.currentBorrowerMemberNumber
          ? `(${escapeHtml(item.currentBorrowerMemberNumber)})`
          : "";
        const name = escapeHtml(item.currentBorrowerName || "未知借用人");
        const dutyDate = escapeHtml(item.currentBorrowerDutyDate || "未填寫");
        const dutyMatter = item.currentBorrowerDutyMatter
          ? ` (${escapeHtml(item.currentBorrowerDutyMatter)})`
          : "";
        const itemName = escapeHtml(item.name || "未知裝備");
        const equipCode = escapeHtml(item.equipmentCode || item.id);
        msg += `\n${idx + 1}. <b>${itemName}</b> [${equipCode}]\n`;
        msg += `   👤 借用人: ${name} ${rank}${num}\n`.trim() + "\n";
        msg += `   📅 值勤日期: ${dutyDate}${dutyMatter}\n`;
      });
    }

    const sent = await sendTelegramSummaryMessage(token, chatId, msg);
    logger.info("sendDailyBorrowedSummaryScheduled completed", {
      count: borrowedItems.length,
      sent,
    });
  },
);
