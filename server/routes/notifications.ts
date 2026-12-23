import type express from "express";
import { admin, BOOTSTRAP_ADMIN_EMAIL, getDb } from "../config/firebaseAdmin";
import { verifyAnyUser, verifyCronOrAdmin, verifyDutyManager } from "../middleware/auth";
import {
  getServerTelegramConfig,
  sendDailyBorrowedSummary,
  sendTelegramMessage,
} from "../services/telegram";
import { recordServerDiagnosticEvent } from "../utils/diagnostics";
import {
  createRateLimiter,
  escapeHtml,
  extractCleanEmail,
  isValidDocId,
  normalizeFromAddress,
  sanitizeDiagnosticText,
  sanitizeMultiline,
  sanitizeSingleLine,
  stripOuterQuotes,
} from "../utils/security";

const DEFAULT_RESEND_FROM =
  '"CWB Div. - WILL.K.L.YEUNG" <cwbdiv_cpl_4821_@cwbambequip.app>';

export function registerNotificationRoutes(
  app: express.Express,
  sensitiveActionLimiter: express.RequestHandler,
) {
  const emailRateLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    max: 10,
    message: "Email notification rate limit exceeded. Please wait a few minutes.",
  });
  const telegramRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 15,
    message: "Telegram notification rate limit exceeded.",
  });

  // Authenticated structured Telegram notification endpoint
  app.post("/api/notifications/telegram", verifyAnyUser, telegramRateLimiter, async (req, res) => {
    try {
      const { eventType, payload } = req.body || {};
      const isAdminCaller = Boolean((req as any).isAdmin);
      const allowedEvents = ["borrow", "return", "extend", "exchange", "uniform", "daily_summary"] as const;

      if (!allowedEvents.includes(eventType)) {
        return res.status(400).json({ error: "Invalid notification eventType" });
      }

      if ((eventType === "uniform" || eventType === "daily_summary") && !isAdminCaller) {
        return res.status(403).json({ error: "Forbidden: Admin access required for this notification type" });
      }

      if (eventType === "daily_summary") {
        const result = await sendDailyBorrowedSummary(true);
        return res.json({ success: true, sent: result.sent, count: result.count });
      }

      const p = payload && typeof payload === "object" ? payload : {};
      const hkTime = new Date().toLocaleString("zh-HK", { timeZone: "Asia/Hong_Kong" });
      let telegramMsg = "";

      if (eventType === "borrow") {
        const applicant = escapeHtml(sanitizeSingleLine(p.applicant, 150) || "未知");
        const equipmentName = escapeHtml(sanitizeSingleLine(p.equipmentName, 150) || "未知裝備");
        const dutyDate = escapeHtml(sanitizeSingleLine(p.dutyDate, 50) || "N/A");
        const dutyMatter = escapeHtml(sanitizeSingleLine(p.dutyMatter, 250) || "N/A");
        telegramMsg =
          `<b>📦 銅鑼灣支隊 - 裝備借用</b>\n\n` +
          `<b>申請人:</b> ${applicant}\n` +
          `<b>裝備:</b> ${equipmentName}\n` +
          `<b>值勤日期:</b> ${dutyDate}\n` +
          `<b>值勤事項:</b> ${dutyMatter}`;
      } else if (eventType === "return") {
        const returner = escapeHtml(sanitizeSingleLine(p.returner, 150) || "未知");
        const equipmentName = escapeHtml(sanitizeSingleLine(p.equipmentName, 150) || "未知裝備");
        const returnDate = escapeHtml(sanitizeSingleLine(p.returnDate, 60) || hkTime);
        telegramMsg =
          `<b>📦 銅鑼灣支隊 - 裝備歸還</b>\n\n` +
          `<b>歸還人:</b> ${returner}\n` +
          `<b>裝備:</b> ${equipmentName}\n` +
          `<b>歸還日期:</b> ${returnDate}`;
      } else if (eventType === "extend") {
        const applicant = escapeHtml(sanitizeSingleLine(p.applicant, 150) || "未知");
        const equipmentName = escapeHtml(sanitizeSingleLine(p.equipmentName, 150) || "未知裝備");
        const newDutyDate = escapeHtml(sanitizeSingleLine(p.newDutyDate, 50) || "N/A");
        const newDutyMatter = escapeHtml(sanitizeSingleLine(p.newDutyMatter, 250) || "N/A");
        telegramMsg =
          `<b>📦 銅鑼灣支隊 - 借用延期</b>\n\n` +
          `<b>申請人:</b> ${applicant}\n` +
          `<b>裝備:</b> ${equipmentName}\n` +
          `<b>新值勤日期:</b> ${newDutyDate}\n` +
          `<b>新值勤事項:</b> ${newDutyMatter}`;
      } else if (eventType === "exchange") {
        const originalBorrower = escapeHtml(sanitizeSingleLine(p.originalBorrower, 150) || "未知");
        const newReceiver = escapeHtml(sanitizeSingleLine(p.newReceiver, 150) || "未知");
        const rawItems = Array.isArray(p.items) ? p.items.slice(0, 50) : [];
        const itemsList = rawItems
          .map((name: unknown) => `- ${escapeHtml(sanitizeSingleLine(name, 150))}`)
          .join("\n");
        const dutyDate = escapeHtml(sanitizeSingleLine(p.dutyDate, 50) || "N/A");
        const dutyMatter = escapeHtml(sanitizeSingleLine(p.dutyMatter, 250) || "N/A");
        telegramMsg =
          `<b>📦 銅鑼灣支隊 - 裝備交換</b>\n\n` +
          `<b>原借用人:</b> ${originalBorrower}\n` +
          `<b>新接收人:</b> ${newReceiver}\n` +
          `<b>裝備:</b>\n${itemsList || "- 無"}\n\n` +
          `<b>值勤日期:</b> ${dutyDate}\n` +
          `<b>值勤事項:</b> ${dutyMatter}`;
      } else if (eventType === "uniform") {
        const title = escapeHtml(sanitizeSingleLine(p.title, 120) || "制服紀錄更新");
        const memberInfo = escapeHtml(sanitizeSingleLine(p.memberInfo, 180) || "未知");
        const rawItems = Array.isArray(p.items) ? p.items.slice(0, 50) : [];
        const itemsList = rawItems
          .map((line: unknown) => `• ${escapeHtml(sanitizeSingleLine(line, 200))}`)
          .join("\n");
        const remarks = escapeHtml(sanitizeSingleLine(p.remarks, 300));
        telegramMsg =
          `<b>👔 銅鑼灣支隊 - ${title}</b>\n\n` +
          `<b>隊員:</b> ${memberInfo}\n` +
          (itemsList ? `<b>項目:</b>\n${itemsList}\n\n` : "") +
          (remarks ? `<b>備註:</b> ${remarks}\n\n` : "") +
          `<b>日期:</b> ${escapeHtml(hkTime)}`;
      }

      const sent = await sendTelegramMessage(telegramMsg);
      const { token, chatId } = getServerTelegramConfig();
      const configured = Boolean(token && chatId);
      return res.json({ success: true, sent, configured });
    } catch (error: any) {
      console.error("Telegram notification endpoint error:", error.message || error);
      return res.status(500).json({ error: "Failed to dispatch notification" });
    }
  });

  // Daily Borrowed Equipment Summary Endpoint (Protected by X-Cron-Secret or Admin Auth)
  const handleDailySummaryRoute = async (req: express.Request, res: express.Response) => {
    try {
      const shouldSend = req.query.send !== "false";
      const result = await sendDailyBorrowedSummary(shouldSend);
      res.json({ success: true, count: result.count, sent: result.sent });
    } catch (err: any) {
      console.error("Daily summary error:", err.message || err);
      res.status(500).json({ error: "Failed to generate daily summary" });
    }
  };
  app.get("/api/cron/daily-borrowed-summary", verifyCronOrAdmin, sensitiveActionLimiter, handleDailySummaryRoute);
  app.post("/api/cron/daily-borrowed-summary", verifyCronOrAdmin, sensitiveActionLimiter, handleDailySummaryRoute);

  // Issue Feedback Endpoint
  app.post("/api/report-issue", verifyAnyUser, telegramRateLimiter, async (req, res) => {
    try {
      const { issueId, category, title, description } = req.body || {};
      const decoded = (req as any).user as admin.auth.DecodedIdToken;
      const serverProfile = (req as any).userProfile || {};
      const uid = decoded.uid;

      const cleanTitle = sanitizeSingleLine(title, 200);
      const cleanDescription = sanitizeMultiline(description, 3000);
      const allowedCategories = ["bug", "suggest", "other"] as const;
      const cleanCategory = allowedCategories.includes(category) ? category : "other";

      if (!cleanTitle || !cleanDescription) {
        return res.status(400).json({ error: "Title and description are required" });
      }

      if (issueId !== undefined && issueId !== null && issueId !== "" && !isValidDocId(issueId)) {
        return res.status(400).json({ error: "Invalid issueId format" });
      }

      const reporterName = sanitizeSingleLine(
        serverProfile.displayName || decoded.name || "Anonymous",
        100,
      );
      const reporterEmail = sanitizeSingleLine(
        serverProfile.email || decoded.email || "",
        255,
      );
      const reporterRank = sanitizeSingleLine(serverProfile.rank || "", 20).toUpperCase();
      const reporterMemberNo = sanitizeSingleLine(serverProfile.memberNumber || "", 20);

      const db = getDb();
      let finalIssueId = isValidDocId(issueId) ? issueId : "";

      try {
        const issueRef = finalIssueId
          ? db.collection("issues").doc(finalIssueId)
          : db.collection("issues").doc();
        finalIssueId = issueRef.id;

        const docSnap = await issueRef.get();
        if (!docSnap.exists) {
          await issueRef.set({
            id: finalIssueId,
            userId: uid,
            category: cleanCategory,
            title: cleanTitle,
            description: cleanDescription,
            displayName: reporterName,
            email: reporterEmail,
            memberNumber: reporterMemberNo,
            rank: reporterRank,
            status: "pending",
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        }
      } catch (firestoreError: any) {
        console.warn("[Fail-Safe] Backend Firestore issue write skipped:", firestoreError.code || firestoreError.message);
      }

      const timeStr = escapeHtml(new Date().toLocaleString("zh-HK", { timeZone: "Asia/Hong_Kong" }));
      const categoryLabel =
        cleanCategory === "bug"
          ? "🔴 系統故障 (Bug)"
          : cleanCategory === "suggest"
            ? "💡 改善建議"
            : "❓ 其他問題";

      const telegramMsg = [
        `<b>⚠️ 系統收到新的問題回報!</b>\n`,
        `<b>👤 回報者:</b> ${reporterRank ? `[${escapeHtml(reporterRank)}] ` : ""}${escapeHtml(reporterName)} (${escapeHtml(reporterMemberNo || "無編號")})`,
        `<b>📧 電子郵件:</b> ${escapeHtml(reporterEmail || "無")}`,
        `<b>📁 問題類型:</b> ${categoryLabel}`,
        `<b>📋 主題:</b> ${escapeHtml(cleanTitle)}\n`,
        `<b>📝 描述:</b>`,
        `${escapeHtml(cleanDescription)}\n`,
        `<i>🕒 時間: ${timeStr} (HKT)</i>`,
        finalIssueId ? `<b>🆔 Document ID:</b> <code>${escapeHtml(finalIssueId)}</code>` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const sent = await sendTelegramMessage(telegramMsg);
      res.json({ success: true, issueId: finalIssueId, sent });
    } catch (error: any) {
      console.error("Report Issue API Error:", error.message || error);
      res.status(500).json({ error: "Failed to submit issue report" });
    }
  });

  // FCM Web Push Dispatch Endpoint (Duty Managers / Admins Only)
  app.post("/api/push/send", verifyDutyManager, sensitiveActionLimiter, async (req, res) => {
    try {
      const rawUserIds = Array.isArray(req.body?.userIds) ? req.body.userIds : [];
      const uniqueUserIds: string[] = Array.from(
        new Set<string>(
          rawUserIds
            .map((id: unknown) => sanitizeSingleLine(id, 128))
            .filter((id: string) => isValidDocId(id)),
        ),
      ).slice(0, 200);

      if (uniqueUserIds.length === 0) {
        return res.status(400).json({ ok: false, error: "請提供有效的目標使用者 ID。" });
      }

      const title = sanitizeSingleLine(req.body?.title, 150) || "銅鑼灣支隊 - 系統通知";
      const body = sanitizeMultiline(req.body?.body, 500) || "您有新的值勤通知。";
      const rawUrl = sanitizeSingleLine(req.body?.url, 200) || "/?tab=duties";
      const url = rawUrl.startsWith("/") ? rawUrl : "/?tab=duties";
      const tab = sanitizeSingleLine(req.body?.tab, 40).replace(/[^a-zA-Z0-9_-]/g, "") || "duties";
      const tag = sanitizeSingleLine(req.body?.tag, 100) || "cwb-div-push";

      const db = getDb();
      const messaging = admin.messaging();
      const invalidCodes = new Set([
        "messaging/registration-token-not-registered",
        "messaging/invalid-registration-token",
      ]);

      let sent = 0;
      let removed = 0;
      let totalTokens = 0;

      const CHUNK_SIZE = 30;
      for (let i = 0; i < uniqueUserIds.length; i += CHUNK_SIZE) {
        const chunk = uniqueUserIds.slice(i, i + CHUNK_SIZE);
        const snap = await db.collection("push_tokens").where("userId", "in", chunk).get();

        totalTokens += snap.size;

        await Promise.all(
          snap.docs.map(async (tokenDoc) => {
            const fcmToken = String(tokenDoc.data()?.fcmToken || "").trim();
            if (!fcmToken) {
              await tokenDoc.ref.delete();
              removed += 1;
              return;
            }
            try {
              await messaging.send({
                token: fcmToken,
                data: { title, body, url, tab, tag },
                webpush: {
                  headers: { Urgency: "high" },
                  fcmOptions: { link: url },
                },
              });
              sent += 1;
            } catch (sendErr: any) {
              const code = String(sendErr?.code || "");
              if (invalidCodes.has(code)) {
                await tokenDoc.ref.delete();
                removed += 1;
              } else {
                console.warn("FCM send warning:", tokenDoc.id, code || sendErr?.message);
              }
            }
          }),
        );
      }

      return res.json({ ok: true, sent, removed, totalTokens });
    } catch (err: any) {
      const msg = String(err?.message || "發送推播通知失敗");
      const lower = msg.toLowerCase();
      if (
        lower.includes("default credentials") ||
        lower.includes("credential") ||
        lower.includes("unauthorized") ||
        lower.includes("permission")
      ) {
        return res.status(503).json({
          ok: false,
          code: "SERVER_CREDENTIALS_UNAVAILABLE",
          error:
            "本機或後端尚未設定 Firebase Admin 服務帳號憑證，無法經 Express API 發送 FCM（請改用已部署的 Cloud Functions 或 GAS 發送）。",
        });
      }
      console.error("/api/push/send error:", msg);
      return res.status(500).json({ ok: false, error: msg });
    }
  });

  // Notify active admin + duty_admin managers when a member submits a new duty request
  app.post("/api/push/notify-duty-request", verifyAnyUser, sensitiveActionLimiter, async (req, res) => {
    try {
      const decoded = (req as any).user as admin.auth.DecodedIdToken;
      const requestId = sanitizeSingleLine(req.body?.requestId, 128);
      if (!isValidDocId(requestId)) {
        return res.status(400).json({ ok: false, error: "無效的當更請求 ID。" });
      }

      const db = getDb();
      const reqSnap = await db.collection("duty_requests").doc(requestId).get();
      if (!reqSnap.exists) {
        return res.status(404).json({ ok: false, error: "找不到該筆當更請求。" });
      }

      const reqData = reqSnap.data() || {};
      if (reqData.status !== "pending") {
        return res.json({ ok: true, sent: 0, removed: 0, totalTokens: 0, recipients: 0 });
      }
      if (String(reqData.userId || "") !== decoded.uid) {
        return res.status(403).json({ ok: false, error: "無權限觸發此當更請求的通知。" });
      }

      const managersSnap = await db
        .collection("users")
        .where("role", "in", ["admin", "duty_admin"])
        .get();
      const managerIds: string[] = Array.from(
        new Set(
          managersSnap.docs
            .filter((d) => d.data()?.disabled !== true)
            .map((d) => String(d.data()?.uid || d.id || "").trim())
            .filter((id) => isValidDocId(id)),
        ),
      );

      if (managerIds.length === 0) {
        return res.json({ ok: true, sent: 0, removed: 0, totalTokens: 0, recipients: 0 });
      }

      const rank = String(reqData.rank || "").trim().toUpperCase();
      const displayName = String(reqData.displayName || "隊員").trim();
      const memberNumber = String(reqData.memberNumber || "").trim();
      const applicant = `${rank ? `[${rank}] ` : ""}${displayName}${memberNumber ? ` (${memberNumber})` : ""}`;

      const dutyTitle = sanitizeSingleLine(reqData.dutyTitle || "值勤", 120);
      const dutyDate = String(reqData.dutyDate || "").trim();
      const dutyEndDate = String(reqData.dutyEndDate || "").trim();
      const dutyStartTime = String(reqData.dutyStartTime || "").trim();
      const dutyEndTime = String(reqData.dutyEndTime || "").trim();
      const dateRange =
        dutyEndDate && dutyEndDate > dutyDate
          ? `${dutyDate} ${dutyStartTime} – ${dutyEndDate} ${dutyEndTime}`
          : `${dutyDate} ${dutyStartTime}–${dutyEndTime}`;

      const attType = String(reqData.attendanceType || "full");
      const lateTime = String(reqData.lateArrivalTime || "").trim();
      const earlyTime = String(reqData.earlyLeaveTime || "").trim();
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

      const title = sanitizeSingleLine(`新當更請求：${dutyTitle}`, 150);
      const body = sanitizeMultiline(`${applicant} 申請 ${dateRange}${attendanceSuffix}`, 500);
      const url = "/?tab=duty-manage";
      const tab = "duty-manage";
      const tag = `duty-req-new-${requestId}`;

      const messaging = admin.messaging();
      const invalidCodes = new Set([
        "messaging/registration-token-not-registered",
        "messaging/invalid-registration-token",
      ]);

      let sent = 0;
      let removed = 0;
      let totalTokens = 0;

      const CHUNK_SIZE = 30;
      for (let i = 0; i < managerIds.length; i += CHUNK_SIZE) {
        const chunk = managerIds.slice(i, i + CHUNK_SIZE);
        const snap = await db.collection("push_tokens").where("userId", "in", chunk).get();

        totalTokens += snap.size;

        await Promise.all(
          snap.docs.map(async (tokenDoc) => {
            const fcmToken = String(tokenDoc.data()?.fcmToken || "").trim();
            if (!fcmToken) {
              await tokenDoc.ref.delete();
              removed += 1;
              return;
            }
            try {
              await messaging.send({
                token: fcmToken,
                data: { title, body, url, tab, tag },
                webpush: {
                  headers: { Urgency: "high" },
                  fcmOptions: { link: url },
                },
              });
              sent += 1;
            } catch (sendErr: any) {
              const code = String(sendErr?.code || "");
              if (invalidCodes.has(code)) {
                await tokenDoc.ref.delete();
                removed += 1;
              } else {
                console.warn("FCM notify-duty-request warning:", tokenDoc.id, code || sendErr?.message);
              }
            }
          }),
        );
      }

      return res.json({ ok: true, sent, removed, totalTokens, recipients: managerIds.length });
    } catch (err: any) {
      const msg = String(err?.message || "發送當更請求通知失敗");
      const lower = msg.toLowerCase();
      if (
        lower.includes("default credentials") ||
        lower.includes("credential") ||
        lower.includes("unauthorized") ||
        lower.includes("permission")
      ) {
        return res.status(503).json({
          ok: false,
          code: "SERVER_CREDENTIALS_UNAVAILABLE",
          error: "本機或後端尚未設定 Firebase Admin 服務帳號憑證，無法經 Express API 發送 FCM。",
        });
      }
      console.error("/api/push/notify-duty-request error:", msg);
      return res.status(500).json({ ok: false, error: msg });
    }
  });

  // Helper for resolving registered user in email notifications
  const lookupRegisteredUser = async (
    db: FirebaseFirestore.Firestore,
    opts: { uid?: unknown; rank?: unknown; memberNumber?: unknown },
  ): Promise<FirebaseFirestore.DocumentData | null> => {
    try {
      if (isValidDocId(opts.uid)) {
        const docSnap = await db.collection("users").doc(opts.uid).get();
        if (docSnap.exists && docSnap.data()?.disabled !== true) {
          return docSnap.data() || null;
        }
      }
      const cleanRank = sanitizeSingleLine(opts.rank, 20).toUpperCase();
      const cleanMemberNo = sanitizeSingleLine(opts.memberNumber, 20);
      if (cleanRank && cleanMemberNo) {
        const snap = await db
          .collection("users")
          .where("memberNumber", "==", cleanMemberNo)
          .limit(10)
          .get();
        const found = snap.docs.find((d) => {
          const data = d.data();
          return (
            data?.disabled !== true &&
            String(data?.rank || "").trim().toUpperCase() === cleanRank
          );
        });
        if (found) return found.data();
      }
    } catch (err: any) {
      console.warn("User lookup warning in notify-email:", err.code || err.message);
    }
    return null;
  };

  // Equipment Action Result Email Notification
  app.post("/api/equipment/notify-email", verifyAnyUser, emailRateLimiter, async (req, res) => {
    try {
      const decoded = (req as any).user as admin.auth.DecodedIdToken;
      const callerProfile = (req as any).userProfile || {};
      const isAdminCaller = Boolean((req as any).isAdmin);

      const {
        actionType,
        actorUid,
        actorName,
        actorRank,
        actorMemberNumber,
        previousHolder,
        previousHolderUid,
        previousHolderRank,
        previousHolderMemberNumber,
        items,
        dutyDate,
        dutyMatter,
        returnDate,
        resultingStatus,
      } = req.body || {};

      const allowedActions = ["borrow", "return", "extend", "exchange"] as const;
      if (!allowedActions.includes(actionType)) {
        return res.status(400).json({ error: "Invalid equipment actionType" });
      }

      if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
        return res.status(400).json({ error: "Items array (1-50 items) is required" });
      }

      const db = getDb();

      const resolvedActor = await lookupRegisteredUser(db, {
        uid: isAdminCaller ? actorUid : decoded.uid,
        rank: isAdminCaller ? actorRank : callerProfile.rank || actorRank,
        memberNumber: isAdminCaller ? actorMemberNumber : callerProfile.memberNumber || actorMemberNumber,
      });

      const cleanRecipient = extractCleanEmail(
        resolvedActor?.email || callerProfile?.email || decoded.email,
      );

      if (!cleanRecipient) {
        return res.status(400).json({ error: "No valid registered recipient email found" });
      }

      const cleanResendKey = stripOuterQuotes(process.env.RESEND_API_KEY || "");
      if (!cleanResendKey) {
        console.warn("RESEND_API_KEY is not configured. Equipment result email skipped.");
        recordServerDiagnosticEvent({
          level: "warn",
          category: "email",
          method: "POST",
          path: "/api/equipment/notify-email",
          message: "Equipment email skipped: RESEND_API_KEY is not configured",
        });
        return res.json({
          success: true,
          sent: false,
          configured: false,
          recipient: cleanRecipient,
          message: "RESEND_API_KEY is not configured on the server.",
        });
      }

      const fromNormalized = normalizeFromAddress(
        process.env.RESEND_FROM_EMAIL || DEFAULT_RESEND_FROM,
      );

      const envCcRaw = stripOuterQuotes(process.env.RESEND_CC_EMAILS || "");
      const parsedEnvCc = envCcRaw
        ? envCcRaw.split(/[,;]+/).map(extractCleanEmail).filter(Boolean)
        : [];
      const fallbackCc = extractCleanEmail(BOOTSTRAP_ADMIN_EMAIL);
      const baseCcList = parsedEnvCc.length > 0 ? parsedEnvCc : fallbackCc ? [fallbackCc] : [];

      const registeredExtraCc: string[] = [];
      if (actionType === "return" || actionType === "exchange") {
        const otherParty = await lookupRegisteredUser(db, {
          uid: previousHolderUid,
          rank: previousHolderRank,
          memberNumber: previousHolderMemberNumber,
        });
        const otherEmail = extractCleanEmail(otherParty?.email);
        if (otherEmail) registeredExtraCc.push(otherEmail);
      }
      if (actionType === "exchange" && !isAdminCaller) {
        const receiverUser = await lookupRegisteredUser(db, {
          uid: actorUid,
          rank: actorRank,
          memberNumber: actorMemberNumber,
        });
        const receiverEmail = extractCleanEmail(receiverUser?.email);
        if (receiverEmail) registeredExtraCc.push(receiverEmail);
      }

      const ccSet = new Set<string>();
      const ccList: string[] = [];
      for (const cc of [...baseCcList, ...registeredExtraCc]) {
        const lower = cc.toLowerCase();
        if (lower !== cleanRecipient.toLowerCase() && !ccSet.has(lower)) {
          ccSet.add(lower);
          ccList.push(cc);
        }
      }

      const cleanItems = items.map((item: any) => ({
        id: sanitizeSingleLine(item?.id, 100),
        name: sanitizeSingleLine(item?.name || "未知裝備", 150),
        equipmentCode: sanitizeSingleLine(item?.equipmentCode || item?.id || "-", 100),
      }));

      const cleanActorName = sanitizeSingleLine(
        resolvedActor?.displayName || callerProfile?.displayName || actorName || "Member",
        120,
      );
      const cleanActorRank = sanitizeSingleLine(
        resolvedActor?.rank || callerProfile?.rank || actorRank,
        30,
      ).toUpperCase();
      const cleanActorMemberNo = sanitizeSingleLine(
        resolvedActor?.memberNumber || callerProfile?.memberNumber || actorMemberNumber,
        30,
      );
      const cleanPreviousHolder = sanitizeSingleLine(previousHolder, 150);
      const cleanDutyDate = sanitizeSingleLine(dutyDate, 50);
      const cleanDutyMatter = sanitizeSingleLine(dutyMatter, 250);
      const cleanReturnDate = sanitizeSingleLine(returnDate, 50);
      const cleanResultStatus = sanitizeSingleLine(resultingStatus, 40);

      const hkTimestamp = new Date().toLocaleString("zh-HK", { timeZone: "Asia/Hong_Kong" });

      const actionMetaMap: Record<
        (typeof allowedActions)[number],
        {
          zhTitle: string;
          enTitle: string;
          badgeBg: string;
          badgeText: string;
          actorLabelZh: string;
          actorLabelEn: string;
          statusZh: string;
          statusEn: string;
        }
      > = {
        borrow: {
          zhTitle: "裝備借用申請結果通知",
          enTitle: "Equipment Borrow Confirmation",
          badgeBg: "#dcfce7",
          badgeText: "#166534",
          actorLabelZh: "借用人",
          actorLabelEn: "Borrower",
          statusZh: "已成功借出",
          statusEn: "Borrowed / Confirmed",
        },
        return: {
          zhTitle: "裝備歸還申請結果通知",
          enTitle: "Equipment Return Confirmation",
          badgeBg: cleanResultStatus === "maintenance" ? "#fef3c7" : "#dcfce7",
          badgeText: cleanResultStatus === "maintenance" ? "#92400e" : "#166534",
          actorLabelZh: "歸還人",
          actorLabelEn: "Returned By",
          statusZh: cleanResultStatus === "maintenance" ? "已歸還（轉入維修檢查）" : "已成功歸還（可供借用）",
          statusEn: cleanResultStatus === "maintenance" ? "Returned (Maintenance Required)" : "Returned (Available)",
        },
        extend: {
          zhTitle: "裝備借用延期結果通知",
          enTitle: "Equipment Extension Confirmation",
          badgeBg: "#fef3c7",
          badgeText: "#92400e",
          actorLabelZh: "申請人",
          actorLabelEn: "Applicant",
          statusZh: "已成功延期",
          statusEn: "Extended / Active",
        },
        exchange: {
          zhTitle: "裝備交換轉移結果通知",
          enTitle: "Equipment Exchange Confirmation",
          badgeBg: "#dbeafe",
          badgeText: "#1e40af",
          actorLabelZh: "新接收人",
          actorLabelEn: "New Receiver",
          statusZh: "已完成交換轉移",
          statusEn: "Exchanged / Transferred",
        },
      };

      const meta = actionMetaMap[actionType as (typeof allowedActions)[number]];
      const itemSummaryTitle =
        cleanItems.length === 1
          ? cleanItems[0].name
          : `${cleanItems[0].name} 等共 ${cleanItems.length} 項裝備`;

      const subject = sanitizeSingleLine(
        `[銅鑼灣支隊 CWB Div.] ${meta.zhTitle} (${meta.enTitle}) - ${itemSummaryTitle}`,
        220,
      );

      const memberDisplay = `${cleanActorRank ? `[${cleanActorRank}] ` : ""}${cleanActorName}${
        cleanActorMemberNo ? ` (${cleanActorMemberNo})` : ""
      }`.trim();

      const itemsRowsHtml = cleanItems
        .map(
          (it, idx) => `
          <tr>
            <td style="padding: 10px 12px; border-bottom: 1px solid #e5ebe2; font-size: 13px; color: #191c18;">
              <strong>${idx + 1}. ${escapeHtml(it.name)}</strong>
            </td>
            <td style="padding: 10px 12px; border-bottom: 1px solid #e5ebe2; font-size: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #424940; text-align: right;">
              ${escapeHtml(it.equipmentCode)}
            </td>
          </tr>`,
        )
        .join("");

      const detailRows: Array<{ label: string; value: string }> = [
        { label: "申請結果 Result", value: `${meta.statusZh} / ${meta.statusEn}` },
        { label: `${meta.actorLabelZh} ${meta.actorLabelEn}`, value: memberDisplay },
      ];

      if (actionType === "exchange" && cleanPreviousHolder) {
        detailRows.push({ label: "原借用人 Previous Holder", value: cleanPreviousHolder });
      }
      if (cleanDutyDate) {
        detailRows.push({
          label: actionType === "extend" ? "新值勤日期 New Duty Date" : "值勤日期 Duty Date",
          value: cleanDutyDate,
        });
      }
      if (cleanDutyMatter) {
        detailRows.push({
          label: actionType === "extend" ? "新值勤事項 New Duty Matter" : "值勤事項 Duty Matter",
          value: cleanDutyMatter,
        });
      }
      if (actionType === "return" && cleanReturnDate) {
        detailRows.push({ label: "歸還日期 Return Date", value: cleanReturnDate });
      }
      detailRows.push({ label: "處理時間 Timestamp (HKT)", value: hkTimestamp });

      const detailRowsHtml = detailRows
        .map(
          (row) => `
          <tr>
            <td style="padding: 9px 12px; border-bottom: 1px solid #eef2ec; font-size: 12px; color: #424940; font-weight: 600; width: 42%;">
              ${escapeHtml(row.label)}
            </td>
            <td style="padding: 9px 12px; border-bottom: 1px solid #eef2ec; font-size: 13px; color: #191c18; font-weight: 600;">
              ${escapeHtml(row.value)}
            </td>
          </tr>`,
        )
        .join("");

      const html = `
<!DOCTYPE html>
<html lang="zh-HK">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin: 0; padding: 24px 12px; background-color: #f7f9f2; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans TC', Helvetica, Arial, sans-serif; color: #191c18;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border: 1px solid #dee5d9; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 16px rgba(27, 109, 52, 0.08);">
    <tr>
      <td style="background-color: #1b6d34; padding: 24px 28px; color: #ffffff;">
        <div style="font-size: 11px; letter-spacing: 1.5px; text-transform: uppercase; opacity: 0.85; font-weight: 700;">
          St. John Ambulance Brigade · Causeway Bay Division
        </div>
        <h1 style="margin: 8px 0 4px 0; font-size: 20px; font-weight: 800; color: #ffffff;">
          ${escapeHtml(meta.zhTitle)}
        </h1>
        <div style="font-size: 13px; opacity: 0.92; font-weight: 500;">
          ${escapeHtml(meta.enTitle)}
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding: 24px 28px;">
        <div style="margin-bottom: 18px;">
          <span style="display: inline-block; padding: 6px 14px; border-radius: 9999px; background-color: ${meta.badgeBg}; color: ${meta.badgeText}; font-size: 12px; font-weight: 700;">
            ${escapeHtml(meta.statusZh)} · ${escapeHtml(meta.statusEn)}
          </span>
        </div>

        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border: 1px solid #e5ebe2; border-radius: 10px; overflow: hidden; margin-bottom: 20px; border-collapse: collapse;">
          ${detailRowsHtml}
        </table>

        <div style="font-size: 12px; font-weight: 700; color: #424940; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 8px;">
          涉及裝備 Equipment Items (${cleanItems.length})
        </div>
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border: 1px solid #e5ebe2; border-radius: 10px; overflow: hidden; border-collapse: collapse; background-color: #fbfcfa;">
          ${itemsRowsHtml}
        </table>

        <p style="margin: 22px 0 0 0; font-size: 12px; line-height: 1.6; color: #424940;">
          此電郵由「銅鑼灣支隊裝備借還系統」自動發出，僅作申請結果紀錄之用。如有任何疑問，請聯絡支隊裝備管理人員。<br />
          This is an automated application result receipt from the CWB Division Equipment Management System.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding: 14px 28px; background-color: #f0f1eb; border-top: 1px solid #dee5d9; font-size: 11px; color: #424940; text-align: center;">
        Causeway Bay Division Equipment Management System · Hong Kong
      </td>
    </tr>
  </table>
</body>
</html>`.trim();

      const textLines = [
        `銅鑼灣支隊裝備借還系統 - ${meta.zhTitle} (${meta.enTitle})`,
        `==================================================`,
        ...detailRows.map((r) => `${r.label}: ${r.value}`),
        ``,
        `涉及裝備 Equipment Items (${cleanItems.length}):`,
        ...cleanItems.map((it, idx) => `${idx + 1}. ${it.name} [${it.equipmentCode}]`),
        ``,
        `此電郵由系統自動發出 / Automated system notification.`,
      ];

      const sendViaResend = async (payload: Record<string, any>) => {
        const resp = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cleanResendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });
        const data: any = await resp.json().catch(() => ({}));
        return { resp, data };
      };

      const resendPayload: Record<string, any> = {
        from: fromNormalized.formatted,
        to: [cleanRecipient],
        subject: subject || `[CWB Div.] ${meta.enTitle}`,
        html,
        text: textLines.join("\n"),
      };
      if (ccList.length > 0) {
        resendPayload.cc = ccList;
      }

      let { resp: resendResp, data: resendData } = await sendViaResend(resendPayload);

      if (!resendResp.ok && resendResp.status === 422) {
        const errMsg = String(resendData?.message || "").toLowerCase();
        if (errMsg.includes("from")) {
          const retryPayload = { ...resendPayload, from: fromNormalized.dotFreeFormatted };
          ({ resp: resendResp, data: resendData } = await sendViaResend(retryPayload));
          if (!resendResp.ok && resendResp.status === 422) {
            const barePayload = { ...resendPayload, from: fromNormalized.bareEmail };
            ({ resp: resendResp, data: resendData } = await sendViaResend(barePayload));
          }
        } else if (errMsg.includes("cc") && resendPayload.cc) {
          const fallbackBaseCc = baseCcList.filter(
            (e) => e.toLowerCase() !== cleanRecipient.toLowerCase(),
          );
          const retryPayload = { ...resendPayload };
          if (fallbackBaseCc.length > 0 && registeredExtraCc.length > 0) {
            retryPayload.cc = fallbackBaseCc;
          } else {
            delete retryPayload.cc;
          }
          ({ resp: resendResp, data: resendData } = await sendViaResend(retryPayload));
        }
      }

      if (!resendResp.ok) {
        const providerMsg = sanitizeDiagnosticText(
          resendData?.message || resendData?.name || `HTTP ${resendResp.status}`,
          180,
        );
        console.warn(`Resend API rejected email (${resendResp.status}): ${providerMsg}`);
        recordServerDiagnosticEvent({
          level: "error",
          category: "email",
          method: "POST",
          path: "/api/equipment/notify-email",
          status: resendResp.status,
          message: `Resend rejected email (${resendResp.status}): ${providerMsg}`,
        });
        return res.json({
          success: false,
          sent: false,
          configured: true,
          recipient: cleanRecipient,
          statusCode: resendResp.status,
          error: `Email delivery rejected (${providerMsg})`,
        });
      }

      res.json({
        success: true,
        sent: true,
        configured: true,
        recipient: cleanRecipient,
        emailId: resendData?.id || null,
      });
    } catch (error: any) {
      console.error("Equipment Notify Email Error:", error.message || error);
      res.status(500).json({
        success: false,
        sent: false,
        configured: true,
        error: "Failed to send equipment notification email",
      });
    }
  });
}
