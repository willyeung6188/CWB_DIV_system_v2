import type express from "express";
import {
  getAdminAuth,
  getAdminDb,
  getAdminMessaging,
} from "../config/firebaseAdmin.ts";
import {
  type AuthenticatedRequest,
  requireCronSecret,
  verifyFirebaseToken,
} from "../middleware/auth.ts";
import {
  formatIssueReportMessage,
  formatTelegramEventMessage,
  sendDailyBorrowedSummary,
  sendTelegramMessage,
} from "../services/telegram.ts";
import { recordServerDiagnosticEvent } from "../utils/diagnostics.ts";
import {
  escapeHtml,
  extractCleanEmail,
  isValidDocId,
  isValidEmailAddress,
  normalizeFromAddress,
  sanitizeMultiline,
  sanitizeSingleLine,
  stripOuterQuotes,
} from "../utils/security.ts";

const EQUIPMENT_EMAIL_ACTIONS = new Set([
  "borrow",
  "return",
  "extend",
  "exchange",
]);

const DEFAULT_RESEND_FROM =
  '"CWB Div. - WILL.K.L.YEUNG" <cwbdiv_cpl_4821_@cwbambequip.app>';
const DEFAULT_CC_EMAILS = ["yklam121159@gmail.com"];

const INVALID_FCM_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

const parseCcList = (): string[] => {
  const raw = stripOuterQuotes(process.env.RESEND_CC_EMAILS || "");
  if (!raw) return DEFAULT_CC_EMAILS;
  const parsed = raw
    .split(/[,;\s]+/)
    .map((entry) => extractCleanEmail(entry))
    .filter((entry): entry is string => Boolean(entry));
  return parsed.length > 0 ? Array.from(new Set(parsed)) : DEFAULT_CC_EMAILS;
};

const sendResendEmailWithFallback = async (params: {
  apiKey: string;
  to: string[];
  cc: string[];
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: boolean; status?: number; error?: string; id?: string }> => {
  const fromConfig = normalizeFromAddress(
    process.env.RESEND_FROM_EMAIL || DEFAULT_RESEND_FROM,
  );
  const fromCandidates = Array.from(
    new Set([
      fromConfig.formatted,
      fromConfig.dotFreeFormatted,
      fromConfig.bareEmail,
    ]),
  );

  const attemptSend = async (from: string, ccList: string[]) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    const body: Record<string, unknown> = {
      from,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    };
    if (ccList.length > 0) body.cc = ccList;

    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));

    const data = (await resp.json().catch(() => ({}))) as any;
    return { ok: resp.ok, status: resp.status, data };
  };

  let lastError = "Resend delivery failed";
  let lastStatus = 502;

  for (const fromCandidate of fromCandidates) {
    try {
      const res = await attemptSend(fromCandidate, params.cc);
      if (res.ok) {
        return { ok: true, id: String(res.data?.id || "") };
      }
      lastStatus = res.status;
      lastError = sanitizeSingleLine(
        res.data?.message || res.data?.name || `HTTP ${res.status}`,
        180,
      );
      if (res.status !== 422) {
        break;
      }
    } catch (err: any) {
      lastError = sanitizeSingleLine(err?.message || "Network error", 160);
      break;
    }
  }

  // Final fallback without CC if 422 validation error persists
  if (lastStatus === 422 && params.cc.length > 0) {
    try {
      const retry = await attemptSend(fromConfig.bareEmail, []);
      if (retry.ok) {
        return { ok: true, id: String(retry.data?.id || "") };
      }
      lastStatus = retry.status;
      lastError = sanitizeSingleLine(
        retry.data?.message || retry.data?.name || `HTTP ${retry.status}`,
        180,
      );
    } catch (err: any) {
      lastError = sanitizeSingleLine(err?.message || "Network error", 160);
    }
  }

  return { ok: false, status: lastStatus, error: lastError };
};

const dispatchPushToUsers = async (
  userIds: string[],
  payload: {
    title: string;
    body: string;
    url: string;
    tab: string;
    tag: string;
  },
): Promise<{ sent: number; removed: number; totalTokens: number }> => {
  const uniqueIds = Array.from(new Set(userIds.filter((id) => isValidDocId(id))));
  if (uniqueIds.length === 0) return { sent: 0, removed: 0, totalTokens: 0 };

  const db = getAdminDb();
  const messaging = getAdminMessaging();
  let sent = 0;
  let removed = 0;
  let totalTokens = 0;

  const CHUNK_SIZE = 30;
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    const snap = await db
      .collection("push_tokens")
      .where("userId", "in", chunk)
      .get();

    totalTokens += snap.size;

    await Promise.all(
      snap.docs.map(async (tokenDoc) => {
        const fcmToken = String(tokenDoc.data()?.fcmToken || "").trim();
        if (!fcmToken) {
          await tokenDoc.ref.delete().catch(() => {});
          removed += 1;
          return;
        }

        try {
          await messaging.send({
            token: fcmToken,
            data: {
              title: payload.title,
              body: payload.body,
              url: payload.url,
              tab: payload.tab,
              tag: payload.tag,
            },
            webpush: {
              headers: { Urgency: "high" },
              fcmOptions: { link: payload.url },
            },
          });
          sent += 1;
        } catch (err: any) {
          const code = String(err?.code || "");
          if (INVALID_FCM_CODES.has(code)) {
            await tokenDoc.ref.delete().catch(() => {});
            removed += 1;
          } else {
            recordServerDiagnosticEvent({
              level: "warn",
              category: "fcm",
              message: `FCM send warning (${code || "unknown"})`,
            });
          }
        }
      }),
    );
  }

  return { sent, removed, totalTokens };
};

export const registerNotificationRoutes = (
  app: express.Express,
  sensitiveActionLimiter: express.RequestHandler,
): void => {
  // Structured Telegram event dispatch
  app.post(
    "/api/notifications/telegram",
    verifyFirebaseToken,
    sensitiveActionLimiter,
    async (req: AuthenticatedRequest, res: express.Response) => {
      const eventType = sanitizeSingleLine(req.body?.eventType, 40);
      const payload =
        req.body?.payload && typeof req.body.payload === "object"
          ? (req.body.payload as Record<string, unknown>)
          : {};

      const allowedTypes = new Set([
        "borrow",
        "return",
        "extend",
        "exchange",
        "uniform",
        "daily_summary",
      ]);
      if (!allowedTypes.has(eventType)) {
        res.status(400).json({ error: "Unsupported notification event type." });
        return;
      }

      if (eventType === "daily_summary") {
        if (req.user?.role !== "admin") {
          res.status(403).json({ error: "Admin access required for daily summary." });
          return;
        }
        const summary = await sendDailyBorrowedSummary(false);
        res.json({
          success: summary.sent || !summary.configured,
          sent: summary.sent,
          configured: summary.configured,
          count: summary.count,
        });
        return;
      }

      if (eventType === "uniform" && req.user?.role !== "admin") {
        res.status(403).json({ error: "Admin access required for uniform notifications." });
        return;
      }

      const actor = {
        displayName: req.user?.displayName || "Member",
        rank: req.user?.rank || "",
        memberNumber: req.user?.memberNumber || "",
      };

      const message = formatTelegramEventMessage(eventType, payload, actor);
      const result = await sendTelegramMessage(message);
      res.json({
        success: result.sent || !result.configured,
        sent: result.sent,
        configured: result.configured,
      });
    },
  );

  // User feedback / issue Telegram alert
  app.post(
    "/api/report-issue",
    verifyFirebaseToken,
    sensitiveActionLimiter,
    async (req: AuthenticatedRequest, res: express.Response) => {
      const issueId = sanitizeSingleLine(req.body?.issueId, 128);
      const category = sanitizeSingleLine(req.body?.category || "other", 40);
      const title = sanitizeSingleLine(req.body?.title, 180);
      const description = sanitizeMultiline(req.body?.description, 2000);

      if (!title || !description) {
        res.status(400).json({ error: "Title and description are required." });
        return;
      }

      const reporter = [
        req.user?.rank ? `[${escapeHtml(req.user.rank)}]` : "",
        escapeHtml(req.user?.displayName || "Member"),
        req.user?.memberNumber ? `(${escapeHtml(req.user.memberNumber)})` : "",
      ]
        .filter(Boolean)
        .join(" ");

      const hkTime = new Date().toLocaleString("zh-HK", {
        timeZone: "Asia/Hong_Kong",
        hour12: false,
      });
      const message = formatIssueReportMessage({
        reporter,
        category,
        issueId,
        title,
        description,
        hkTime,
      });

      const result = await sendTelegramMessage(message);
      res.json({ success: true, sent: result.sent, configured: result.configured });
    },
  );

  // Equipment action result email via Resend (equipment actions ONLY)
  app.post(
    "/api/equipment/notify-email",
    verifyFirebaseToken,
    sensitiveActionLimiter,
    async (req: AuthenticatedRequest, res: express.Response) => {
      const apiKey = stripOuterQuotes(process.env.RESEND_API_KEY || "");
      if (!apiKey) {
        res.json({ sent: false, configured: false });
        return;
      }

      const actionType = sanitizeSingleLine(req.body?.actionType, 20).toLowerCase();
      if (!EQUIPMENT_EMAIL_ACTIONS.has(actionType)) {
        res.status(400).json({
          sent: false,
          error: "Result emails are only supported for equipment actions.",
        });
        return;
      }

      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      if (items.length === 0) {
        res.status(400).json({ sent: false, error: "At least one equipment item is required." });
        return;
      }

      const recipientSet = new Set<string>();
      const callerEmail = extractCleanEmail(req.user?.email || "");
      if (callerEmail) recipientSet.add(callerEmail);

      // Include previous holder email on return/exchange if they have a valid account
      const previousHolderUid = sanitizeSingleLine(req.body?.previousHolderUid, 128);
      if (
        (actionType === "return" || actionType === "exchange") &&
        previousHolderUid &&
        previousHolderUid !== req.user?.uid &&
        isValidDocId(previousHolderUid)
      ) {
        try {
          const authUser = await getAdminAuth().getUser(previousHolderUid);
          const prevEmail = extractCleanEmail(authUser.email || "");
          if (prevEmail) recipientSet.add(prevEmail);
        } catch {
          // Fallback to Firestore user profile lookup
          try {
            const snap = await getAdminDb().collection("users").doc(previousHolderUid).get();
            const prevEmail = extractCleanEmail(snap.data()?.email || "");
            if (prevEmail) recipientSet.add(prevEmail);
          } catch {
            // Ignore missing previous holder email
          }
        }
      }

      const to = Array.from(recipientSet).filter((email) => isValidEmailAddress(email));
      if (to.length === 0) {
        res.status(400).json({
          sent: false,
          error: "No valid recipient email address found for this action.",
        });
        return;
      }

      const cc = parseCcList().filter(
        (email) => isValidEmailAddress(email) && !recipientSet.has(email),
      );

      const actionLabels: Record<string, { zh: string; en: string }> = {
        borrow: { zh: "借用裝備", en: "Borrow Equipment" },
        return: { zh: "歸還裝備", en: "Return Equipment" },
        extend: { zh: "續借裝備", en: "Extend Equipment" },
        exchange: { zh: "交收轉借裝備", en: "Exchange Equipment" },
      };
      const label = actionLabels[actionType];

      const actorDisplay = [
        req.user?.rank ? `[${req.user.rank}]` : "",
        req.user?.displayName || "Member",
        req.user?.memberNumber ? `(${req.user.memberNumber})` : "",
      ]
        .filter(Boolean)
        .join(" ");

      const dutyDate = sanitizeSingleLine(req.body?.dutyDate, 60);
      const dutyMatter = sanitizeSingleLine(req.body?.dutyMatter, 180);
      const returnDate = sanitizeSingleLine(req.body?.returnDate, 60);
      const previousHolder = sanitizeSingleLine(req.body?.previousHolder, 120);
      const resultingStatus = sanitizeSingleLine(req.body?.resultingStatus, 60);

      const hkNow = new Date().toLocaleString("zh-HK", {
        timeZone: "Asia/Hong_Kong",
        hour12: false,
      });

      const cleanItems = items.slice(0, 40).map((item: any) => ({
        name: sanitizeSingleLine(item?.name || "Equipment", 120),
        code: sanitizeSingleLine(item?.equipmentCode || item?.id || "", 50),
      }));

      const itemHtmlRows = cleanItems
        .map(
          (it) =>
            `<tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${escapeHtml(it.name)}</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-family:monospace;">${escapeHtml(it.code || "-")}</td></tr>`,
        )
        .join("");

      const itemTextLines = cleanItems
        .map((it) => `- ${it.name}${it.code ? ` (${it.code})` : ""}`)
        .join("\n");

      const subject = `[銅鑼灣支隊] 裝備操作結果通知：${label.zh} (${label.en})`;

      const html = `
        <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;color:#1f2937;">
          <div style="background:#0f172a;color:#ffffff;padding:20px 24px;border-radius:12px 12px 0 0;">
            <h2 style="margin:0;font-size:18px;">銅鑼灣支隊裝備管理系統</h2>
            <p style="margin:6px 0 0;font-size:13px;opacity:0.85;">${escapeHtml(label.zh)} / ${escapeHtml(label.en)}</p>
          </div>
          <div style="border:1px solid #e5e7eb;border-top:none;padding:24px;border-radius:0 0 12px 12px;">
            <p style="margin:0 0 16px;font-size:14px;">系統已成功記錄以下裝備操作：</p>
            <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;">
              <tr><td style="padding:6px 0;color:#6b7280;width:130px;">操作類型</td><td style="padding:6px 0;font-weight:bold;">${escapeHtml(label.zh)} (${escapeHtml(label.en)})</td></tr>
              <tr><td style="padding:6px 0;color:#6b7280;">操作人員</td><td style="padding:6px 0;">${escapeHtml(actorDisplay)}</td></tr>
              ${previousHolder ? `<tr><td style="padding:6px 0;color:#6b7280;">原持有人</td><td style="padding:6px 0;">${escapeHtml(previousHolder)}</td></tr>` : ""}
              ${dutyDate ? `<tr><td style="padding:6px 0;color:#6b7280;">值勤日期</td><td style="padding:6px 0;">${escapeHtml(dutyDate)}</td></tr>` : ""}
              ${dutyMatter ? `<tr><td style="padding:6px 0;color:#6b7280;">值勤事項</td><td style="padding:6px 0;">${escapeHtml(dutyMatter)}</td></tr>` : ""}
              ${returnDate ? `<tr><td style="padding:6px 0;color:#6b7280;">預計歸還</td><td style="padding:6px 0;">${escapeHtml(returnDate)}</td></tr>` : ""}
              ${resultingStatus ? `<tr><td style="padding:6px 0;color:#6b7280;">更新後狀態</td><td style="padding:6px 0;">${escapeHtml(resultingStatus)}</td></tr>` : ""}
              <tr><td style="padding:6px 0;color:#6b7280;">記錄時間</td><td style="padding:6px 0;">${escapeHtml(hkNow)} (HKT)</td></tr>
            </table>
            <h3 style="margin:0 0 8px;font-size:14px;">相關裝備清單</h3>
            <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;">
              <thead>
                <tr style="background:#f3f4f6;">
                  <th style="padding:8px 12px;text-align:left;border-bottom:1px solid #e5e7eb;">裝備名稱</th>
                  <th style="padding:8px 12px;text-align:left;border-bottom:1px solid #e5e7eb;">編號</th>
                </tr>
              </thead>
              <tbody>${itemHtmlRows}</tbody>
            </table>
            <p style="margin:20px 0 0;font-size:12px;color:#6b7280;">此電郵由系統自動發送，請勿直接回覆。</p>
          </div>
        </div>
      `;

      const text = [
        `銅鑼灣支隊裝備管理系統 — ${label.zh} (${label.en})`,
        `操作人員：${actorDisplay}`,
        previousHolder ? `原持有人：${previousHolder}` : "",
        dutyDate ? `值勤日期：${dutyDate}` : "",
        dutyMatter ? `值勤事項：${dutyMatter}` : "",
        returnDate ? `預計歸還：${returnDate}` : "",
        resultingStatus ? `更新後狀態：${resultingStatus}` : "",
        `記錄時間：${hkNow} (HKT)`,
        "",
        "相關裝備清單：",
        itemTextLines,
      ]
        .filter(Boolean)
        .join("\n");

      const sendResult = await sendResendEmailWithFallback({
        apiKey,
        to,
        cc,
        subject,
        html,
        text,
      });

      if (!sendResult.ok) {
        recordServerDiagnosticEvent({
          level: "error",
          category: "resend",
          status: sendResult.status,
          message: `Resend equipment email failed: ${sendResult.error}`,
        });
        res.status(502).json({
          sent: false,
          configured: true,
          error: sendResult.error || "Email delivery failed",
        });
        return;
      }

      res.json({
        sent: true,
        configured: true,
        recipient: to.join(", "),
        id: sendResult.id,
      });
    },
  );

  // Send Web Push notification via Firebase Admin FCM
  app.post(
    "/api/push/send",
    verifyFirebaseToken,
    sensitiveActionLimiter,
    async (req: AuthenticatedRequest, res: express.Response) => {
      const rawUserIds = Array.isArray(req.body?.userIds) ? req.body.userIds : [];
      const userIds: string[] = Array.from(
        new Set(
          rawUserIds
            .map((id: unknown) => sanitizeSingleLine(id, 128))
            .filter((id: string) => isValidDocId(id)),
        ),
      );

      if (userIds.length === 0) {
        res.status(400).json({ ok: false, error: "缺少目標使用者 ID" });
        return;
      }

      const isManager =
        req.user?.role === "admin" || req.user?.role === "duty_admin";
      const isSelfOnly = userIds.length === 1 && userIds[0] === req.user?.uid;
      if (!isManager && !isSelfOnly) {
        res.status(403).json({
          ok: false,
          error: "只有管理員或值勤管理員可以向其他隊員發送推播通知。",
        });
        return;
      }

      const title = sanitizeSingleLine(req.body?.title || "銅鑼灣支隊通知", 150);
      const body = sanitizeSingleLine(req.body?.body || "", 500);
      const rawUrl = sanitizeSingleLine(req.body?.url || "/?tab=duties", 200);
      const url = rawUrl.startsWith("/") ? rawUrl : "/?tab=duties";
      const tab =
        sanitizeSingleLine(req.body?.tab || "duties", 40).replace(
          /[^a-zA-Z0-9_-]/g,
          "",
        ) || "duties";
      const tag =
        sanitizeSingleLine(req.body?.tag || "cwb-div-push", 80).replace(
          /[^a-zA-Z0-9_-]/g,
          "",
        ) || "cwb-div-push";

      try {
        const result = await dispatchPushToUsers(userIds, {
          title,
          body,
          url,
          tab,
          tag,
        });
        res.json({ ok: true, ...result });
      } catch (err: any) {
        console.error("[push/send] error:", err?.message || err);
        res.status(500).json({
          ok: false,
          code: "FCM_SEND_FAILED",
          error: err?.message || "發送推播通知失敗",
        });
      }
    },
  );

  // Notify managers about a newly submitted duty request
  app.post(
    "/api/push/notify-duty-request",
    verifyFirebaseToken,
    sensitiveActionLimiter,
    async (req: AuthenticatedRequest, res: express.Response) => {
      const requestId = sanitizeSingleLine(req.body?.requestId, 128);
      if (!isValidDocId(requestId)) {
        res.status(400).json({ ok: false, error: "無效的當更請求 ID" });
        return;
      }

      try {
        const db = getAdminDb();
        const reqSnap = await db.collection("duty_requests").doc(requestId).get();
        if (!reqSnap.exists) {
          res.status(404).json({ ok: false, error: "找不到指定的當更請求" });
          return;
        }

        const data = reqSnap.data() || {};
        const isManager =
          req.user?.role === "admin" || req.user?.role === "duty_admin";
        if (data.userId !== req.user?.uid && !isManager) {
          res.status(403).json({ ok: false, error: "無權限觸發此通知" });
          return;
        }

        const managersSnap = await db
          .collection("users")
          .where("role", "in", ["admin", "duty_admin"])
          .get();

        const managerIds = managersSnap.docs
          .filter((d) => d.data()?.disabled !== true)
          .map((d) => String(d.data()?.uid || d.id || "").trim())
          .filter((id) => isValidDocId(id));

        if (managerIds.length === 0) {
          res.json({ ok: true, sent: 0, removed: 0, totalTokens: 0 });
          return;
        }

        const rank = sanitizeSingleLine(data.rank, 20).toUpperCase();
        const displayName = sanitizeSingleLine(data.displayName || "隊員", 80);
        const memberNumber = sanitizeSingleLine(data.memberNumber, 30);
        const applicant = `${rank ? `[${rank}] ` : ""}${displayName}${memberNumber ? ` (${memberNumber})` : ""}`;
        const dutyTitle = sanitizeSingleLine(data.dutyTitle || "值勤", 120);
        const dutyDate = sanitizeSingleLine(data.dutyDate, 40);
        const dutyStartTime = sanitizeSingleLine(data.dutyStartTime, 20);
        const dutyEndTime = sanitizeSingleLine(data.dutyEndTime, 20);

        const result = await dispatchPushToUsers(managerIds, {
          title: `新當更請求：${dutyTitle}`.slice(0, 150),
          body: `${applicant} 申請 ${dutyDate} ${dutyStartTime}–${dutyEndTime}`.slice(0, 500),
          url: "/?tab=duty-manage",
          tab: "duty-manage",
          tag: `duty-req-new-${requestId}`,
        });

        res.json({ ok: true, ...result });
      } catch (err: any) {
        console.error("[push/notify-duty-request] error:", err?.message || err);
        res.status(500).json({
          ok: false,
          error: err?.message || "發送管理員推播通知失敗",
        });
      }
    },
  );

  // Secured cron endpoint for daily borrowed equipment summary
  const handleCronDailySummary = async (
    _req: express.Request,
    res: express.Response,
  ) => {
    const result = await sendDailyBorrowedSummary(true);
    res.json(result);
  };
  app.post(
    "/api/cron/daily-summary",
    requireCronSecret,
    handleCronDailySummary,
  );
  app.post(
    "/api/cron/daily-borrowed-summary",
    requireCronSecret,
    handleCronDailySummary,
  );
};
