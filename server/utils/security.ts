import crypto from "crypto";
import type express from "express";

export const escapeHtml = (input: unknown): string => {
  const str = String(input ?? "");
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

export const sanitizeSingleLine = (input: unknown, maxLen: number = 200): string => {
  return String(input ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, maxLen);
};

export const sanitizeMultiline = (input: unknown, maxLen: number = 3000): string => {
  return String(input ?? "").trim().slice(0, maxLen);
};

export const isValidDocId = (id: unknown): id is string => {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
};

export const isValidUidOrEmailParam = (id: unknown): id is string => {
  return (
    typeof id === "string" &&
    id.length >= 1 &&
    id.length <= 128 &&
    !id.includes("/") &&
    !id.includes("..") &&
    /^[a-zA-Z0-9_@.\-]+$/.test(id)
  );
};

export const isValidGasWebhookUrl = (url: string): boolean => {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "script.google.com" &&
      /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(parsed.pathname)
    );
  } catch {
    return false;
  }
};

export const timingSafeEqualString = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

export const stripOuterQuotes = (input: unknown): string => {
  let str = String(input ?? "").trim();
  while (
    str.length >= 2 &&
    ((str.startsWith('"') && str.endsWith('"')) ||
      (str.startsWith("'") && str.endsWith("'")))
  ) {
    if (/^"[^"]+"\s*<[^<>]+>$/.test(str)) break;
    str = str.slice(1, -1).trim();
  }
  return str;
};

export const isValidEmailAddress = (email: unknown): email is string => {
  if (typeof email !== "string") return false;
  const trimmed = stripOuterQuotes(email);
  if (trimmed.length < 5 || trimmed.length > 254) return false;
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0 || atIndex !== trimmed.lastIndexOf("@")) return false;
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  if (domain.startsWith(".") || domain.endsWith(".") || domain.includes("..")) return false;
  return /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(trimmed);
};

export const extractCleanEmail = (input: unknown): string => {
  const raw = stripOuterQuotes(input);
  if (!raw) return "";
  const angleMatch = raw.match(/<([^<>]+)>/);
  const candidate = (angleMatch ? angleMatch[1] : raw).trim();
  return isValidEmailAddress(candidate) ? candidate : "";
};

export const normalizeFromAddress = (
  input: string,
): { formatted: string; bareEmail: string; dotFreeFormatted: string } => {
  const cleaned = stripOuterQuotes(input).replace(/[\r\n]+/g, " ").trim();
  const angleMatch = cleaned.match(/^(.*?)<([^<>]+)>$/);
  if (angleMatch) {
    const rawName = angleMatch[1].trim().replace(/^["']+|["']+$/g, "").replace(/"/g, "").trim();
    const emailPart = angleMatch[2].trim();
    if (isValidEmailAddress(emailPart)) {
      if (!rawName) {
        return { formatted: emailPart, bareEmail: emailPart, dotFreeFormatted: emailPart };
      }
      const needsQuotes = /[.,:;<>@\\()[\]]/.test(rawName);
      const formatted = needsQuotes ? `"${rawName}" <${emailPart}>` : `${rawName} <${emailPart}>`;
      const dotFreeName = rawName.replace(/[.,:;<>@\\()[\]]+/g, " ").replace(/\s+/g, " ").trim();
      const dotFreeFormatted = dotFreeName ? `${dotFreeName} <${emailPart}>` : emailPart;
      return { formatted, bareEmail: emailPart, dotFreeFormatted };
    }
  }
  if (isValidEmailAddress(cleaned)) {
    return { formatted: cleaned, bareEmail: cleaned, dotFreeFormatted: cleaned };
  }
  const fallbackBare = "cwbdiv_cpl_4821_@cwbambequip.app";
  return {
    formatted: `"CWB Div. - WILL.K.L.YEUNG" <${fallbackBare}>`,
    bareEmail: fallbackBare,
    dotFreeFormatted: `CWB Div - WILL K L YEUNG <${fallbackBare}>`,
  };
};

export const sanitizeDiagnosticText = (input: unknown, maxLen: number = 240): string => {
  const raw = sanitizeSingleLine(input, maxLen * 2);
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]")
    .replace(/https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/gi, "[GAS_URL_REDACTED]")
    .replace(/\b(AIza[A-Za-z0-9_-]{10,}|re_[A-Za-z0-9_]{10,}|bot\d+:[A-Za-z0-9_-]{10,})\b/g, "[SECRET_REDACTED]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[EMAIL_REDACTED]")
    .slice(0, maxLen);
};

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export const createRateLimiter = (options: {
  windowMs: number;
  max: number;
  keyGenerator?: (req: express.Request) => string;
  message?: string;
}) => {
  const store = new Map<string, RateLimitEntry>();
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of store.entries()) {
      if (v.resetAt <= now) store.delete(k);
    }
  }, Math.max(options.windowMs, 60_000));
  if (typeof cleanupTimer.unref === "function") {
    cleanupTimer.unref();
  }

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const key =
      options.keyGenerator?.(req) ||
      (req as any).user?.uid ||
      req.ip ||
      req.socket.remoteAddress ||
      "unknown";
    const entry = store.get(key);

    if (!entry || entry.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }

    if (entry.count >= options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        error: options.message || "Too many requests. Please try again later.",
      });
    }

    entry.count += 1;
    next();
  };
};

export interface ContentSecurityPolicyOptions {
  isProduction: boolean;
  isAiStudioPreview?: boolean;
  strictFrameDeny?: boolean;
}

export const buildContentSecurityPolicy = (
  options: ContentSecurityPolicyOptions,
): string => {
  const allowRelaxedDev = !options.isProduction || Boolean(options.isAiStudioPreview);

  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    ...(allowRelaxedDev ? ["'unsafe-eval'"] : []),
    "blob:",
    "https://*.gstatic.com",
    "https://apis.google.com",
    "https://www.google.com",
    "https://www.recaptcha.net",
    "https://aistudio.google.com",
    "https://*.usercontent.goog",
    "https://*.googleusercontent.com",
  ].join(" ");

  const connectSrc = [
    "'self'",
    "https://*.googleapis.com",
    "https://*.firebaseio.com",
    "https://*.firebaseapp.com",
    "https://*.firebasestorage.app",
    "https://firestore.googleapis.com",
    "https://identitytoolkit.googleapis.com",
    "https://securetoken.googleapis.com",
    "https://fcmregistrations.googleapis.com",
    "https://firebaseinstallations.googleapis.com",
    "https://*.cloudfunctions.net",
    "https://*.run.app",
    "https://aistudio.google.com",
    "https://*.usercontent.goog",
    "https://*.googleusercontent.com",
    "wss:",
    ...(allowRelaxedDev ? ["ws:", "http://localhost:*"] : []),
  ].join(" ");

  const frameAncestors =
    options.strictFrameDeny && !options.isAiStudioPreview
      ? "frame-ancestors 'none'"
      : "frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com https://*.google.com https://*.googleusercontent.com https://*.usercontent.goog";

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data: blob:",
    "img-src 'self' data: blob: https:",
    `connect-src ${connectSrc}`,
    "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://www.google.com https://www.recaptcha.net https://*.usercontent.goog blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    frameAncestors,
  ].join("; ");
};

export interface SecurityHeaderPolicy {
  isProduction: boolean;
  isAiStudioPreview: boolean;
  cspHeaderName: "Content-Security-Policy" | "Content-Security-Policy-Report-Only";
  cspValue: string;
  sendXFrameOptionsDeny: boolean;
}

export const resolveSecurityHeaderPolicy = (
  env: NodeJS.ProcessEnv,
): SecurityHeaderPolicy => {
  const isProduction = env.NODE_ENV === "production";
  const isAiStudioEditor = env.DISABLE_HMR === "true";
  const isAiStudioPreview =
    isAiStudioEditor ||
    env.ALLOW_IFRAME_PREVIEW === "true" ||
    /aistudio|usercontent\.goog|run\.app/i.test(env.APP_URL || "");
  const strictFrameDeny = env.STRICT_FRAME_DENY === "true";
  const cspHeaderName = isAiStudioEditor
    ? "Content-Security-Policy-Report-Only"
    : "Content-Security-Policy";
  const cspValue = buildContentSecurityPolicy({
    isProduction,
    isAiStudioPreview,
    strictFrameDeny,
  });
  const sendXFrameOptionsDeny = strictFrameDeny && !isAiStudioPreview;

  return {
    isProduction,
    isAiStudioPreview,
    cspHeaderName,
    cspValue,
    sendXFrameOptionsDeny,
  };
};
