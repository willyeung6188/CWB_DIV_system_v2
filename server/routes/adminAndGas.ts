import crypto from "crypto";
import type express from "express";
import { FieldValue } from "firebase-admin/firestore";
import {
  getAdminAuth,
  getAdminDb,
  getFirebaseConfig,
  probeFirestoreAdmin,
} from "../config/firebaseAdmin.ts";
import {
  type AuthenticatedRequest,
  getSessionMaxAgeSeconds,
  requireAdmin,
  verifyFirebaseToken,
} from "../middleware/auth.ts";
import { isGoogleSheetsConfigured } from "../services/sheets.ts";
import {
  isTelegramConfigured,
  probeTelegram,
} from "../services/telegram.ts";
import {
  clearServerDiagnosticEvents,
  getServerDiagnosticEvents,
  recordServerDiagnosticEvent,
} from "../utils/diagnostics.ts";
import {
  extractCleanEmail,
  isValidGasWebhookUrl,
  isValidUidOrEmailParam,
  sanitizeSingleLine,
  stripOuterQuotes,
} from "../utils/security.ts";

const getGasWebhookUrl = (): string => {
  const url = stripOuterQuotes(process.env.GAS_WEBHOOK_URL || "");
  return isValidGasWebhookUrl(url) ? url : "";
};

export const registerAdminAndGasRoutes = (
  app: express.Express,
  sensitiveActionLimiter: express.RequestHandler,
): void => {
  // Admin: create Auth user + Firestore profile with a strong random password
  app.post(
    "/api/admin/users/create",
    verifyFirebaseToken,
    requireAdmin,
    sensitiveActionLimiter,
    async (req: AuthenticatedRequest, res: express.Response) => {
      const email = extractCleanEmail(req.body?.email || "");
      const displayName = sanitizeSingleLine(req.body?.displayName, 100);
      const rawRole = sanitizeSingleLine(req.body?.role || "user", 20);
      const role =
        rawRole === "admin" || rawRole === "duty_admin" ? rawRole : "user";
      const rank = sanitizeSingleLine(req.body?.rank, 20).toUpperCase();
      const memberNumber = sanitizeSingleLine(req.body?.memberNumber, 40);

      if (!email || !displayName) {
        res.status(400).json({ error: "Valid email and displayName are required." });
        return;
      }

      try {
        const auth = getAdminAuth();
        const db = getAdminDb();

        let uid = "";
        try {
          const existing = await auth.getUserByEmail(email);
          uid = existing.uid;
        } catch (lookupErr: any) {
          if (lookupErr?.code !== "auth/user-not-found") throw lookupErr;
          const randomPassword = `${crypto.randomBytes(18).toString("base64url")}A1!`;
          const created = await auth.createUser({
            email,
            password: randomPassword,
            displayName,
            disabled: false,
          });
          uid = created.uid;
        }

        await db
          .collection("users")
          .doc(uid)
          .set(
            {
              uid,
              email,
              displayName,
              role,
              rank,
              memberNumber,
              disabled: false,
              createdAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );

        res.json({ success: true, uid, email, displayName, role });
      } catch (err: any) {
        console.error("[admin/users/create] error:", err?.message || err);
        res.status(500).json({ error: err?.message || "Failed to create user." });
      }
    },
  );

  // Admin: disable or enable a Firebase Auth user
  app.post(
    "/api/admin/users/:uid/:action",
    verifyFirebaseToken,
    requireAdmin,
    sensitiveActionLimiter,
    async (req: AuthenticatedRequest, res: express.Response) => {
      const targetUid = String(req.params.uid || "").trim();
      const action = String(req.params.action || "").trim().toLowerCase();

      if (!isValidUidOrEmailParam(targetUid)) {
        res.status(400).json({ error: "Invalid user identifier." });
        return;
      }
      if (action !== "disable" && action !== "enable") {
        res.status(400).json({ error: "Invalid action. Use enable or disable." });
        return;
      }
      if (action === "disable" && targetUid === req.user?.uid) {
        res.status(400).json({ error: "You cannot disable your own account." });
        return;
      }

      try {
        const disabled = action === "disable";
        await getAdminAuth().updateUser(targetUid, { disabled });
        if (disabled) {
          await getAdminAuth().revokeRefreshTokens(targetUid).catch(() => {});
        }
        res.json({ success: true, uid: targetUid, disabled });
      } catch (err: any) {
        if (err?.code === "auth/user-not-found") {
          res.status(404).json({ error: "User not found in Firebase Auth." });
          return;
        }
        console.error(`[admin/users/${action}] error:`, err?.message || err);
        res.status(500).json({ error: err?.message || `Failed to ${action} user.` });
      }
    },
  );

  // Admin: check whether server-side GAS webhook is configured
  app.get(
    "/api/uniform/gas-status",
    verifyFirebaseToken,
    requireAdmin,
    (_req: AuthenticatedRequest, res: express.Response) => {
      res.json({ configured: Boolean(getGasWebhookUrl()) });
    },
  );

  // Admin: proxy uniform PDF backup to validated Google Apps Script webhook
  app.post(
    "/api/uniform/gas-backup",
    verifyFirebaseToken,
    requireAdmin,
    sensitiveActionLimiter,
    async (req: AuthenticatedRequest, res: express.Response) => {
      const webhookUrl = getGasWebhookUrl();
      if (!webhookUrl) {
        res.status(503).json({
          success: false,
          error: "Server-side GAS_WEBHOOK_URL is not configured or invalid.",
        });
        return;
      }

      const payload = req.body?.payload;
      if (!payload || typeof payload !== "object") {
        res.status(400).json({ success: false, error: "Missing backup payload." });
        return;
      }

      try {
        const secret = stripOuterQuotes(process.env.GAS_WEBHOOK_SECRET || "");
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 25_000);
        const bodyData = secret ? { ...payload, secret } : payload;

        const resp = await fetch(webhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(secret ? { "X-GAS-Secret": secret } : {}),
          },
          body: JSON.stringify(bodyData),
          redirect: "follow",
          signal: controller.signal,
        }).finally(() => clearTimeout(timeout));

        const text = await resp.text().catch(() => "");
        if (!resp.ok) {
          recordServerDiagnosticEvent({
            level: "warn",
            category: "gas",
            status: resp.status,
            message: `GAS webhook HTTP ${resp.status}`,
          });
          res.status(502).json({
            success: false,
            error: `GAS webhook returned HTTP ${resp.status}`,
          });
          return;
        }

        let parsed: any = null;
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = null;
        }

        if (parsed && parsed.success === false) {
          res.status(502).json({
            success: false,
            error: sanitizeSingleLine(parsed.error || "GAS rejected backup", 160),
          });
          return;
        }

        res.json({ success: true });
      } catch (err: any) {
        recordServerDiagnosticEvent({
          level: "error",
          category: "gas",
          message: `GAS backup failed: ${err?.message || "network error"}`,
        });
        res.status(502).json({
          success: false,
          error: err?.message || "Failed to reach GAS webhook.",
        });
      }
    },
  );

  // Admin: server diagnostics snapshot (no secrets exposed)
  app.get(
    "/api/admin/diagnostics",
    verifyFirebaseToken,
    requireAdmin,
    async (_req: AuthenticatedRequest, res: express.Response) => {
      const fbConfig = getFirebaseConfig();
      const fbProbe = await probeFirestoreAdmin();

      res.json({
        server: {
          nodeVersion: process.version,
          nodeEnv: process.env.NODE_ENV || "development",
          uptimeSeconds: Math.floor(process.uptime()),
          serverTime: new Date().toISOString(),
          sessionMaxAgeSeconds: getSessionMaxAgeSeconds(),
          firebaseProjectId: fbConfig.projectId,
          firebaseDatabaseId: fbConfig.firestoreDatabaseId,
        },
        integrations: {
          firebaseAdmin: fbProbe,
          gasWebhook: {
            configured: Boolean(getGasWebhookUrl()),
            secretConfigured: Boolean((process.env.GAS_WEBHOOK_SECRET || "").trim()),
          },
          telegram: { configured: isTelegramConfigured() },
          resendEmail: {
            configured: Boolean(stripOuterQuotes(process.env.RESEND_API_KEY || "")),
          },
          googleSheets: { configured: isGoogleSheetsConfigured() },
          geminiAi: { configured: Boolean((process.env.GEMINI_API_KEY || "").trim()) },
          cronSecret: { configured: Boolean((process.env.CRON_SECRET || "").trim()) },
        },
        recentEvents: getServerDiagnosticEvents(),
      });
    },
  );

  // Admin: run live connectivity probe
  app.post(
    "/api/admin/diagnostics/probe",
    verifyFirebaseToken,
    requireAdmin,
    sensitiveActionLimiter,
    async (req: AuthenticatedRequest, res: express.Response) => {
      const target = sanitizeSingleLine(req.body?.target, 30);

      if (target === "firestore") {
        const result = await probeFirestoreAdmin();
        res.json({
          target,
          ok: result.ok,
          latencyMs: result.latencyMs,
          detail: result.ok ? "Firestore Admin read OK" : result.error || "Read failed",
        });
        return;
      }

      if (target === "telegram") {
        const result = await probeTelegram();
        res.json({ target, ...result });
        return;
      }

      if (target === "gas") {
        const start = Date.now();
        const url = getGasWebhookUrl();
        if (!url) {
          res.json({
            target,
            ok: false,
            latencyMs: Date.now() - start,
            detail: "GAS_WEBHOOK_URL not configured or invalid",
          });
          return;
        }
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 8_000);
          const resp = await fetch(url, {
            method: "HEAD",
            redirect: "follow",
            signal: controller.signal,
          }).finally(() => clearTimeout(timeout));
          res.json({
            target,
            ok: resp.status < 500,
            latencyMs: Date.now() - start,
            detail: `Reachable (HTTP ${resp.status})`,
          });
        } catch (err: any) {
          res.json({
            target,
            ok: false,
            latencyMs: Date.now() - start,
            detail: err?.message || "GAS probe failed",
          });
        }
        return;
      }

      res.status(400).json({ error: "Invalid probe target." });
    },
  );

  // Admin: clear in-memory diagnostic logs
  app.post(
    "/api/admin/diagnostics/clear",
    verifyFirebaseToken,
    requireAdmin,
    (_req: AuthenticatedRequest, res: express.Response) => {
      clearServerDiagnosticEvents();
      res.json({ ok: true });
    },
  );
};
