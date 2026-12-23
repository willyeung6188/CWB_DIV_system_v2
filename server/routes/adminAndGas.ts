import type express from "express";
import { firebaseConfig, getDb, SESSION_MAX_AGE_SECONDS } from "../config/firebaseAdmin";
import { verifyAdmin } from "../middleware/auth";
import { appendToSheet, isGoogleSheetsConfigured } from "../services/sheets";
import { getServerTelegramConfig } from "../services/telegram";
import {
  clearServerDiagnosticEvents,
  getRecentServerDiagnosticEvents,
  recordServerDiagnosticEvent,
} from "../utils/diagnostics";
import {
  isValidGasWebhookUrl,
  sanitizeDiagnosticText,
  sanitizeSingleLine,
  stripOuterQuotes,
} from "../utils/security";

const getServerGasWebhookUrl = (): string => {
  const primary = stripOuterQuotes(process.env.GAS_WEBHOOK_URL || "");
  if (primary && isValidGasWebhookUrl(primary)) return primary;
  const legacy = stripOuterQuotes(process.env.VITE_GAS_URL || "");
  if (legacy && isValidGasWebhookUrl(legacy)) return legacy;
  return "";
};

export function registerAdminAndGasRoutes(
  app: express.Express,
  sensitiveActionLimiter: express.RequestHandler,
) {
  // Google Sheets Backup Endpoint
  app.post("/api/backup/sheets", verifyAdmin, sensitiveActionLimiter, async (req, res) => {
    try {
      const { values, sheetName } = req.body || {};
      if (!values || !Array.isArray(values) || values.length === 0 || values.length > 50) {
        return res.status(400).json({ error: "Values array (1-50 entries) is required" });
      }

      const targetSheet =
        typeof sheetName === "string" && sheetName.trim() ? sheetName.trim() : "Records";
      if (!/^[A-Za-z0-9_ -]{1,50}$/.test(targetSheet)) {
        return res.status(400).json({ error: "Invalid sheetName" });
      }

      await appendToSheet(values, targetSheet);
      res.json({ success: true });
    } catch (error: any) {
      console.error("Backup Error:", error.message || error);
      res.status(500).json({ error: "Backup operation failed" });
    }
  });

  // Returns ONLY whether the backend has a valid GAS webhook configured
  app.get("/api/uniform/gas-status", verifyAdmin, (_req, res) => {
    res.json({ configured: Boolean(getServerGasWebhookUrl()) });
  });

  app.post("/api/uniform/gas-backup", verifyAdmin, sensitiveActionLimiter, async (req, res) => {
    try {
      const targetUrl = getServerGasWebhookUrl();

      if (!targetUrl) {
        return res.status(503).json({
          success: false,
          configured: false,
          error: "GAS_WEBHOOK_URL is not configured on the server",
        });
      }

      const payload = req.body?.payload;
      if (!payload || typeof payload !== "object") {
        return res.status(400).json({ error: "Backup payload is required" });
      }

      const headers: Record<string, string> = {
        "Content-Type": "text/plain;charset=utf-8",
      };
      const gasSecret = stripOuterQuotes(process.env.GAS_WEBHOOK_SECRET || "");
      if (gasSecret) {
        headers["X-Webhook-Secret"] = gasSecret;
      }

      const response = await fetch(targetUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });

      const responseText = await response.text();
      let parsed: any = null;
      try {
        parsed = JSON.parse(responseText);
      } catch {
        parsed = null;
      }

      if (!response.ok || parsed?.status === "error") {
        recordServerDiagnosticEvent({
          level: "error",
          category: "gas",
          method: "POST",
          path: "/api/uniform/gas-backup",
          status: response.status,
          message: parsed?.message || `GAS responded with status ${response.status}`,
        });
        return res.status(502).json({
          success: false,
          error: sanitizeSingleLine(
            parsed?.message || `GAS responded with status ${response.status}`,
            200,
          ),
        });
      }

      return res.json({ success: true, result: parsed });
    } catch (error: any) {
      console.error("GAS backup proxy error:", error.message || error);
      recordServerDiagnosticEvent({
        level: "error",
        category: "gas",
        method: "POST",
        path: "/api/uniform/gas-backup",
        status: 502,
        message: error?.message || "GAS backup delivery failed",
      });
      return res.status(502).json({ success: false, error: "GAS backup delivery failed" });
    }
  });

  // Admin-Only System Diagnostics & Live Probes (Never Exposes Secrets)
  app.get("/api/admin/diagnostics", verifyAdmin, sensitiveActionLimiter, async (_req, res) => {
    const startMs = Date.now();
    let firestoreOk = false;
    let firestoreError = "";

    try {
      const db = getDb();
      await db.collection("users").limit(1).get();
      firestoreOk = true;
    } catch (err: any) {
      firestoreError = sanitizeDiagnosticText(
        err?.code || err?.message || "Firestore read failed",
        140,
      );
      recordServerDiagnosticEvent({
        level: "error",
        category: "firestore",
        method: "GET",
        path: "/api/admin/diagnostics",
        status: 500,
        message: firestoreError,
      });
    }

    const firestoreLatencyMs = Date.now() - startMs;
    const { token: rawTelegramToken, chatId: rawTelegramChat } = getServerTelegramConfig();
    const rawResendKey = stripOuterQuotes(process.env.RESEND_API_KEY || "");
    const rawCronSecret = stripOuterQuotes(process.env.CRON_SECRET || "");
    const rawGasSecret = stripOuterQuotes(process.env.GAS_WEBHOOK_SECRET || "");

    res.json({
      server: {
        nodeVersion: process.version,
        nodeEnv: process.env.NODE_ENV || "development",
        uptimeSeconds: Math.floor(process.uptime()),
        serverTime: new Date().toISOString(),
        sessionMaxAgeSeconds: SESSION_MAX_AGE_SECONDS,
        firebaseProjectId: firebaseConfig.projectId || "default",
        firebaseDatabaseId: firebaseConfig.databaseId || "(default)",
      },
      integrations: {
        firebaseAdmin: {
          ok: firestoreOk,
          latencyMs: firestoreLatencyMs,
          ...(firestoreError ? { error: firestoreError } : {}),
        },
        gasWebhook: {
          configured: Boolean(getServerGasWebhookUrl()),
          secretConfigured: Boolean(rawGasSecret),
        },
        telegram: {
          configured: Boolean(rawTelegramToken && rawTelegramChat),
        },
        resendEmail: {
          configured: Boolean(rawResendKey),
        },
        googleSheets: {
          configured: isGoogleSheetsConfigured(),
        },
        cronSecret: {
          configured: Boolean(rawCronSecret),
        },
      },
      recentEvents: getRecentServerDiagnosticEvents(),
    });
  });

  app.post("/api/admin/diagnostics/probe", verifyAdmin, sensitiveActionLimiter, async (req, res) => {
    const target = sanitizeSingleLine(req.body?.target, 32);
    const startMs = Date.now();

    if (target === "firestore") {
      try {
        const db = getDb();
        const snap = await db.collection("users").limit(1).get();
        return res.json({
          target,
          ok: true,
          latencyMs: Date.now() - startMs,
          detail: `Firestore reachable (sample docs: ${snap.size})`,
        });
      } catch (err: any) {
        const msg = sanitizeDiagnosticText(
          err?.code || err?.message || "Firestore probe failed",
          160,
        );
        recordServerDiagnosticEvent({
          level: "error",
          category: "probe",
          method: "POST",
          path: "/api/admin/diagnostics/probe",
          status: 500,
          message: msg,
        });
        return res.json({ target, ok: false, latencyMs: Date.now() - startMs, detail: msg });
      }
    }

    if (target === "gas") {
      const targetUrl = getServerGasWebhookUrl();
      if (!targetUrl) {
        return res.json({
          target,
          ok: false,
          latencyMs: 0,
          detail: "GAS_WEBHOOK_URL is not configured on server",
        });
      }
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        const headers: Record<string, string> = { "Content-Type": "text/plain;charset=utf-8" };
        const gasSecret = stripOuterQuotes(process.env.GAS_WEBHOOK_SECRET || "");
        if (gasSecret) headers["X-Webhook-Secret"] = gasSecret;

        const resp = await fetch(targetUrl, {
          method: "POST",
          headers,
          body: JSON.stringify({ action: "ping" }),
          signal: controller.signal,
        }).finally(() => clearTimeout(timeout));

        const latencyMs = Date.now() - startMs;
        if (!resp.ok) {
          const msg = `GAS responded with HTTP ${resp.status}`;
          recordServerDiagnosticEvent({
            level: "warn",
            category: "probe",
            method: "POST",
            path: "/api/admin/diagnostics/probe",
            status: resp.status,
            message: msg,
          });
          return res.json({ target, ok: false, latencyMs, status: resp.status, detail: msg });
        }
        return res.json({
          target,
          ok: true,
          latencyMs,
          status: resp.status,
          detail: `GAS Webhook reachable (HTTP ${resp.status})`,
        });
      } catch (err: any) {
        const msg = sanitizeDiagnosticText(
          err?.name === "AbortError"
            ? "GAS probe timed out (8s)"
            : err?.message || "GAS probe failed",
          160,
        );
        recordServerDiagnosticEvent({
          level: "error",
          category: "probe",
          method: "POST",
          path: "/api/admin/diagnostics/probe",
          status: 502,
          message: msg,
        });
        return res.json({ target, ok: false, latencyMs: Date.now() - startMs, detail: msg });
      }
    }

    if (target === "telegram") {
      const { token: rawToken, chatId: rawChatId, tokenSource, chatIdSource } =
        getServerTelegramConfig();
      if (!rawToken || !rawChatId) {
        return res.json({
          target,
          ok: false,
          latencyMs: 0,
          detail: "TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured",
        });
      }
      const validTokenShape = /^\d{6,15}:[A-Za-z0-9_-]{20,}$/.test(rawToken);
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        const resp = await fetch(`https://api.telegram.org/bot${rawToken}/getMe`, {
          method: "GET",
          signal: controller.signal,
        });
        const parsed = await resp.json().catch(() => null);
        if (!resp.ok || !parsed?.ok) {
          clearTimeout(timeout);
          const latencyMs = Date.now() - startMs;
          const shapeHint = validTokenShape
            ? `Token format OK (${tokenSource}, len=${rawToken.length}) — please verify/regenerate token in @BotFather`
            : `Invalid token format in ${tokenSource} (expected <digits>:<secret>, len=${rawToken.length})`;
          const msg = `Telegram Bot token error (HTTP ${resp.status}): ${sanitizeDiagnosticText(parsed?.description || "getMe failed", 100)}. ${shapeHint}`;
          recordServerDiagnosticEvent({
            level: "warn",
            category: "probe",
            method: "POST",
            path: "/api/admin/diagnostics/probe",
            status: resp.status,
            message: msg,
          });
          return res.json({ target, ok: false, latencyMs, detail: msg });
        }
        const botName = parsed?.result?.username
          ? `@${sanitizeSingleLine(parsed.result.username, 64)}`
          : "Bot verified";

        const chatResp = await fetch(
          `https://api.telegram.org/bot${rawToken}/getChat?chat_id=${encodeURIComponent(rawChatId)}`,
          { method: "GET", signal: controller.signal },
        ).finally(() => clearTimeout(timeout));
        const latencyMs = Date.now() - startMs;
        const chatParsed = await chatResp.json().catch(() => null);
        if (!chatResp.ok || !chatParsed?.ok) {
          const chatErr = sanitizeDiagnosticText(
            chatParsed?.description || `HTTP ${chatResp.status}`,
            120,
          );
          const msg = `Bot ${botName} OK, but ${chatIdSource} failed: ${chatErr}`;
          recordServerDiagnosticEvent({
            level: "warn",
            category: "probe",
            method: "POST",
            path: "/api/admin/diagnostics/probe",
            status: chatResp.status,
            message: msg,
          });
          return res.json({ target, ok: false, latencyMs, detail: msg });
        }
        const chatLabel = sanitizeSingleLine(
          chatParsed?.result?.title ||
            chatParsed?.result?.username ||
            chatParsed?.result?.type ||
            "chat",
          48,
        );
        return res.json({
          target,
          ok: true,
          latencyMs,
          detail: `Telegram OK (${botName} -> ${chatLabel})`,
        });
      } catch (err: any) {
        const msg = sanitizeDiagnosticText(
          err?.name === "AbortError"
            ? "Telegram probe timed out (8s)"
            : err?.message || "Telegram probe failed",
          160,
        );
        recordServerDiagnosticEvent({
          level: "error",
          category: "probe",
          method: "POST",
          path: "/api/admin/diagnostics/probe",
          status: 502,
          message: msg,
        });
        return res.json({ target, ok: false, latencyMs: Date.now() - startMs, detail: msg });
      }
    }

    return res.status(400).json({ error: "Unsupported diagnostic probe target" });
  });

  app.post("/api/admin/diagnostics/clear", verifyAdmin, sensitiveActionLimiter, (_req, res) => {
    clearServerDiagnosticEvents();
    recordServerDiagnosticEvent({
      level: "info",
      category: "diagnostics",
      method: "POST",
      path: "/api/admin/diagnostics/clear",
      status: 200,
      message: "Diagnostic log buffer cleared by admin",
    });
    res.json({ success: true });
  });
}
