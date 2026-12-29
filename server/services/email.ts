import {
  escapeHtml,
  extractCleanEmail,
  normalizeFromAddress,
  sanitizeSingleLine,
  stripOuterQuotes,
} from "../utils/security.ts";

export const DEFAULT_RESEND_FROM =
  '"CWB Div. - WILL.K.L.YEUNG" <cwbdiv_cpl_4821_@cwbambequip.app>';
export const DEFAULT_CC_EMAILS = ["yklam121159@gmail.com"];

export const parseCcList = (rawEnv: string = process.env.RESEND_CC_EMAILS || ""): string[] => {
  const raw = stripOuterQuotes(rawEnv);
  if (!raw) return DEFAULT_CC_EMAILS;
  const parsed = raw
    .split(/[,;\s]+/)
    .map((entry) => extractCleanEmail(entry))
    .filter((entry): entry is string => Boolean(entry));
  return parsed.length > 0 ? Array.from(new Set(parsed)) : DEFAULT_CC_EMAILS;
};

export const sanitizeAppOriginUrl = (input: unknown): string => {
  const raw = stripOuterQuotes(input);
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:") {
      return parsed.origin;
    }
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return parsed.origin;
    }
    return "";
  } catch {
    return "";
  }
};

const sanitizeResetLinkUrl = (input: unknown): string => {
  const raw = String(input ?? "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
};

export interface WelcomeEmailParams {
  displayName: string;
  email: string;
  resetLink: string;
  role?: string;
  rank?: string;
  memberNumber?: string;
  appUrl?: string;
}

const formatRoleLabel = (role?: string): { zh: string; en: string } => {
  if (role === "admin") return { zh: "系統管理員", en: "Admin" };
  if (role === "duty_admin") return { zh: "值勤管理員", en: "Duty Admin" };
  return { zh: "一般使用者", en: "User" };
};

export const buildWelcomeEmailContent = (
  params: WelcomeEmailParams,
): { subject: string; html: string; text: string } => {
  const displayName = sanitizeSingleLine(params.displayName, 100) || "隊員";
  const email = extractCleanEmail(params.email) || sanitizeSingleLine(params.email, 254);
  const resetLink = sanitizeResetLinkUrl(params.resetLink);
  const rank = sanitizeSingleLine(params.rank, 20).toUpperCase();
  const memberNumber = sanitizeSingleLine(params.memberNumber, 40);
  const roleLabel = formatRoleLabel(params.role);
  const appUrl = sanitizeAppOriginUrl(params.appUrl);

  const memberBadge = [rank ? `[${rank}]` : "", memberNumber]
    .filter(Boolean)
    .join(" ");

  const subject = "[銅鑼灣支隊] 歡迎使用銅鑼灣支隊管理系統 — 帳號啟用與密碼重設";

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;color:#1f2937;line-height:1.6;">
      <div style="background:#0f172a;color:#ffffff;padding:20px 24px;border-radius:12px 12px 0 0;">
        <h2 style="margin:0;font-size:18px;">銅鑼灣支隊管理系統</h2>
        <p style="margin:6px 0 0;font-size:13px;opacity:0.85;">Welcome to Causeway Bay Division Management System</p>
      </div>
      <div style="border:1px solid #e5e7eb;border-top:none;padding:24px;border-radius:0 0 12px 12px;background:#ffffff;">
        <p style="margin:0 0 14px;font-size:15px;font-weight:bold;">您好，${escapeHtml(displayName)}：</p>
        <p style="margin:0 0 18px;font-size:14px;">
          歡迎使用<strong>銅鑼灣支隊管理系統</strong>！管理員已為您建立系統帳號。請先使用下方按鈕設定您的登入密碼，完成後即可登入使用系統。
        </p>
        <p style="margin:0 0 18px;font-size:13px;color:#4b5563;">
          Welcome to the Causeway Bay Division Management System. An administrator has created your account. Please use the button below to set your password before signing in.
        </p>

        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:22px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
          <tr>
            <td style="padding:10px 14px;color:#64748b;width:150px;border-bottom:1px solid #e2e8f0;">使用者名稱 (Username)</td>
            <td style="padding:10px 14px;font-weight:bold;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(displayName)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;color:#64748b;border-bottom:1px solid #e2e8f0;">登入電郵 (Login Email)</td>
            <td style="padding:10px 14px;font-family:monospace;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(email)}</td>
          </tr>
          ${
            memberBadge
              ? `<tr>
            <td style="padding:10px 14px;color:#64748b;border-bottom:1px solid #e2e8f0;">階級 / 隊員編號</td>
            <td style="padding:10px 14px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(memberBadge)}</td>
          </tr>`
              : ""
          }
          <tr>
            <td style="padding:10px 14px;color:#64748b;${appUrl ? "border-bottom:1px solid #e2e8f0;" : ""}">權限角色 (Role)</td>
            <td style="padding:10px 14px;color:#0f172a;${appUrl ? "border-bottom:1px solid #e2e8f0;" : ""}">${escapeHtml(roleLabel.zh)} (${escapeHtml(roleLabel.en)})</td>
          </tr>
          ${
            appUrl
              ? `<tr>
            <td style="padding:10px 14px;color:#64748b;">系統網址 (System URL)</td>
            <td style="padding:10px 14px;"><a href="${escapeHtml(appUrl)}" style="color:#0f766e;text-decoration:underline;">${escapeHtml(appUrl)}</a></td>
          </tr>`
              : ""
          }
        </table>

        ${
          resetLink
            ? `<div style="text-align:center;margin:24px 0;">
          <a href="${escapeHtml(resetLink)}" style="display:inline-block;background:#0f766e;color:#ffffff;font-weight:bold;font-size:14px;text-decoration:none;padding:12px 28px;border-radius:10px;">
            重設密碼 / Reset Password
          </a>
        </div>
        <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px 14px;margin-bottom:18px;">
          <p style="margin:0 0 6px;font-size:12px;color:#4b5563;">如按鈕無法點擊，請複製以下連結至瀏覽器開啟（If the button does not work, copy and paste this link）：</p>
          <p style="margin:0;font-size:11px;font-family:monospace;word-break:break-all;color:#0f172a;">${escapeHtml(resetLink)}</p>
        </div>`
            : ""
        }

        <p style="margin:18px 0 0;font-size:12px;color:#6b7280;">
          安全提示：此重設密碼連結僅供您本人使用且具時效性，請勿轉寄予他人。如連結已過期，請於系統登入畫面點擊「忘記密碼」重新申請。<br/>
          Security Notice: This password reset link is personal and time-limited. Do not forward this email. If the link expires, use "Forgot Password" on the login page to request a new one.
        </p>
        <p style="margin:12px 0 0;font-size:12px;color:#9ca3af;">此電郵由系統自動發送，請勿直接回覆。</p>
      </div>
    </div>
  `.trim();

  const text = [
    "銅鑼灣支隊管理系統 — 歡迎加入 (Welcome to Causeway Bay Division Management System)",
    "",
    `您好，${displayName}：`,
    "歡迎使用銅鑼灣支隊管理系統！管理員已為您建立系統帳號。",
    "請先點擊以下重設密碼連結設定您的登入密碼，完成後即可登入使用系統。",
    "",
    `使用者名稱 (Username)：${displayName}`,
    `登入電郵 (Login Email)：${email}`,
    memberBadge ? `階級 / 隊員編號：${memberBadge}` : "",
    `權限角色 (Role)：${roleLabel.zh} (${roleLabel.en})`,
    appUrl ? `系統網址 (System URL)：${appUrl}` : "",
    "",
    resetLink ? `重設密碼連結 (Reset Password Link)：\n${resetLink}` : "",
    "",
    "安全提示：此重設密碼連結僅供您本人使用且具時效性，請勿轉寄予他人。如連結已過期，請於登入畫面點擊「忘記密碼」重新申請。",
    "此電郵由系統自動發送，請勿直接回覆。",
  ]
    .filter((line, idx, arr) => !(line === "" && (idx === 0 || arr[idx - 1] === "")))
    .join("\n");

  return { subject, html, text };
};

export const sendResendEmailWithFallback = async (params: {
  apiKey: string;
  to: string[];
  cc: string[];
  subject: string;
  html: string;
  text: string;
  fromEnv?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status?: number; error?: string; id?: string }> => {
  const fetchFn = params.fetchImpl || fetch;
  const fromConfig = normalizeFromAddress(
    params.fromEnv ?? (process.env.RESEND_FROM_EMAIL || DEFAULT_RESEND_FROM),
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

    const resp = await fetchFn("https://api.resend.com/emails", {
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
