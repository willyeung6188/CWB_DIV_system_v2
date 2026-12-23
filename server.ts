import "dotenv/config";
import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { registerAdminAndGasRoutes } from "./server/routes/adminAndGas";
import { registerAuthAndMemberRoutes } from "./server/routes/authAndMembers";
import { registerNotificationRoutes } from "./server/routes/notifications";
import { sendDailyBorrowedSummary } from "./server/services/telegram";
import { recordServerDiagnosticEvent } from "./server/utils/diagnostics";
import { createRateLimiter } from "./server/utils/security";

function buildContentSecurityPolicy(isProduction: boolean): string {
  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    ...(isProduction ? [] : ["'unsafe-eval'"]),
    "https://www.gstatic.com",
    "https://apis.google.com",
    "https://www.google.com",
    "https://www.recaptcha.net",
  ].join(" ");

  const connectSrc = [
    "'self'",
    "https://*.googleapis.com",
    "https://*.firebaseio.com",
    "https://*.firebaseapp.com",
    "https://firestore.googleapis.com",
    "https://identitytoolkit.googleapis.com",
    "https://securetoken.googleapis.com",
    "https://fcmregistrations.googleapis.com",
    "https://firebaseinstallations.googleapis.com",
    "https://*.cloudfunctions.net",
    "https://*.run.app",
    "wss://*.firebaseio.com",
    ...(isProduction ? [] : ["ws:", "http://localhost:*"]),
  ].join(" ");

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https://*.googleusercontent.com https://*.gstatic.com",
    `connect-src ${connectSrc}`,
    "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://www.google.com https://www.recaptcha.net blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === "production";

  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  const cspHeader = buildContentSecurityPolicy(isProduction);

  // Security headers middleware
  app.use((req, res, next) => {
    res.setHeader("Content-Security-Policy", cspHeader);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    res.setHeader("X-XSS-Protection", "0");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
    if (isProduction || req.secure || req.headers["x-forwarded-proto"] === "https") {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

  // Strict JSON body limit for normal API routes
  app.use((req, res, next) => {
    if (req.path === "/api/uniform/gas-backup") {
      return express.json({ limit: "15mb" })(req, res, next);
    }
    return express.json({ limit: "256kb" })(req, res, next);
  });

  // Capture redacted API 4xx/5xx diagnostic events automatically
  app.use((req, res, next) => {
    if (!req.path.startsWith("/api/")) return next();
    const startMs = Date.now();
    res.on("finish", () => {
      if (
        res.statusCode >= 500 ||
        (res.statusCode >= 400 && !req.path.startsWith("/api/admin/diagnostics"))
      ) {
        recordServerDiagnosticEvent({
          level: res.statusCode >= 500 ? "error" : "warn",
          category: "http",
          method: req.method,
          path: req.path,
          status: res.statusCode,
          message: `${req.method} ${req.path} -> HTTP ${res.statusCode} (${Date.now() - startMs}ms)`,
        });
      }
    });
    next();
  });

  // Rate limiters
  const apiGeneralLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 60,
  });
  const sensitiveActionLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    max: 20,
  });
  app.use("/api/", apiGeneralLimiter);

  // Register modular API routes
  registerAuthAndMemberRoutes(app, sensitiveActionLimiter);
  registerNotificationRoutes(app, sensitiveActionLimiter);
  registerAdminAndGasRoutes(app, sensitiveActionLimiter);

  // Optional legacy in-memory cron (disabled by default; Cloud Functions handles daily 08:30 HKT schedule)
  if (process.env.ENABLE_IN_MEMORY_CRON === "true") {
    let lastDailyReportSentDate = "";
    const timer = setInterval(async () => {
      try {
        const now = new Date();
        const hkTimeStr = now.toLocaleString("en-US", { timeZone: "Asia/Hong_Kong" });
        const hkDate = new Date(hkTimeStr);
        const todayDateStr = hkDate.toISOString().split("T")[0];
        const hours = hkDate.getHours();
        const minutes = hkDate.getMinutes();

        if (hours === 8 && minutes >= 30 && minutes <= 35 && lastDailyReportSentDate !== todayDateStr) {
          lastDailyReportSentDate = todayDateStr;
          console.log(`[Cron] Triggering daily morning Telegram summary for ${todayDateStr} HKT...`);
          await sendDailyBorrowedSummary(true);
        }
      } catch (cronErr) {
        console.error("[Cron] Daily morning summary check error:", cronErr);
      }
    }, 60 * 1000);
    if (typeof timer.unref === "function") timer.unref();
  }

  // Vite middleware for development, static assets for production
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    recordServerDiagnosticEvent({
      level: "info",
      category: "boot",
      message: `Server started (${process.env.NODE_ENV || "development"}) on port ${PORT}`,
    });
  });
}

startServer();
