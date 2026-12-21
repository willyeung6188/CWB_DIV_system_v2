import "dotenv/config";
import crypto from "crypto";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";
import fs from "fs";
import { GoogleGenAI } from "@google/genai";
import { google } from "googleapis";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =========================================================================
// Security & Validation Helpers
// =========================================================================

const escapeHtml = (input: unknown): string => {
  const str = String(input ?? "");
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

const sanitizeSingleLine = (input: unknown, maxLen: number = 200): string => {
  return String(input ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, maxLen);
};

const sanitizeMultiline = (input: unknown, maxLen: number = 3000): string => {
  return String(input ?? "").trim().slice(0, maxLen);
};

const isValidDocId = (id: unknown): id is string => {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
};

const isValidUidOrEmailParam = (id: unknown): id is string => {
  return (
    typeof id === "string" &&
    id.length >= 1 &&
    id.length <= 128 &&
    !id.includes("/") &&
    !id.includes("..") &&
    /^[a-zA-Z0-9_@.\-]+$/.test(id)
  );
};

const isValidGasWebhookUrl = (url: string): boolean => {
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

const timingSafeEqualString = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

const stripOuterQuotes = (input: unknown): string => {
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

const isValidEmailAddress = (email: unknown): email is string => {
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

const extractCleanEmail = (input: unknown): string => {
  const raw = stripOuterQuotes(input);
  if (!raw) return "";
  const angleMatch = raw.match(/<([^<>]+)>/);
  const candidate = (angleMatch ? angleMatch[1] : raw).trim();
  return isValidEmailAddress(candidate) ? candidate : "";
};

const normalizeFromAddress = (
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

// In-memory sliding-window rate limiter middleware
interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const createRateLimiter = (options: {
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

// =========================================================================
// Server-Side Diagnostics Ring Buffer (Redacted, Admin-Only Readout)
// =========================================================================

interface ServerDiagnosticEvent {
  id: string;
  timestamp: string;
  level: "info" | "warn" | "error";
  category: string;
  method?: string;
  path?: string;
  status?: number;
  message: string;
}

const SERVER_DIAGNOSTICS_LIMIT = 50;
const serverDiagnosticsBuffer: ServerDiagnosticEvent[] = [];

const sanitizeDiagnosticText = (input: unknown, maxLen: number = 240): string => {
  const raw = sanitizeSingleLine(input, maxLen * 2);
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]")
    .replace(/https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/gi, "[GAS_URL_REDACTED]")
    .replace(/\b(AIza[A-Za-z0-9_-]{10,}|re_[A-Za-z0-9_]{10,}|bot\d+:[A-Za-z0-9_-]{10,})\b/g, "[SECRET_REDACTED]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[EMAIL_REDACTED]")
    .slice(0, maxLen);
};

const recordServerDiagnosticEvent = (
  event: Omit<ServerDiagnosticEvent, "id" | "timestamp">,
) => {
  serverDiagnosticsBuffer.push({
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    level: event.level,
    category: sanitizeSingleLine(event.category, 40) || "server",
    ...(event.method ? { method: sanitizeSingleLine(event.method, 10) } : {}),
    ...(event.path ? { path: sanitizeSingleLine(event.path, 120) } : {}),
    ...(typeof event.status === "number" ? { status: event.status } : {}),
    message: sanitizeDiagnosticText(event.message, 240),
  });
  if (serverDiagnosticsBuffer.length > SERVER_DIAGNOSTICS_LIMIT) {
    serverDiagnosticsBuffer.splice(0, serverDiagnosticsBuffer.length - SERVER_DIAGNOSTICS_LIMIT);
  }
};

// =========================================================================
// External Service Configuration (Env Vars Only)
// =========================================================================

const BOOTSTRAP_ADMIN_EMAIL = (
  process.env.BOOTSTRAP_ADMIN_EMAIL || "yklam121159@gmail.com"
)
  .trim()
  .toLowerCase();

const SPREADSHEET_ID = process.env.GOOGLE_SHEETS_ID || "";
const GOOGLE_SERVICE_ACCOUNT_EMAIL = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
const GOOGLE_PRIVATE_KEY = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");

const sheets = google.sheets("v4");

const getSheetsClient = async () => {
  if (!SPREADSHEET_ID || !GOOGLE_SERVICE_ACCOUNT_EMAIL || !GOOGLE_PRIVATE_KEY) {
    console.warn("Google Sheets configuration missing. Backup disabled.");
    return null;
  }

  const auth = new google.auth.JWT({
    email: GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: GOOGLE_PRIVATE_KEY,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });

  await auth.authorize();
  return auth;
};

async function appendToSheet(values: any[], sheetName: string = "Records") {
  const auth = await getSheetsClient();
  if (!auth) return;

  // Validate sheet name and use RAW to prevent Google Sheets formula injection
  if (!/^[A-Za-z0-9_ -]{1,50}$/.test(sheetName)) {
    throw new Error("Invalid sheetName");
  }
  const safeValues = values.slice(0, 50).map((v) => sanitizeSingleLine(v, 500));

  await sheets.spreadsheets.values.append({
    auth,
    spreadsheetId: SPREADSHEET_ID,
    range: `${sheetName}!A:Z`,
    valueInputOption: "RAW",
    requestBody: {
      values: [safeValues],
    },
  });
  console.log(`Successfully backed up to sheet: ${sheetName}`);
}

// Prioritize environment variables for production, fallback to config file
let firebaseConfig = {
  apiKey: process.env.FIREBASE_API_KEY,
  authDomain: process.env.FIREBASE_AUTH_DOMAIN,
  projectId: process.env.FIREBASE_PROJECT_ID,
  databaseId: process.env.FIREBASE_DATABASE_ID,
};

const configPath = path.join(process.cwd(), "firebase-applet-config.json");
if (fs.existsSync(configPath)) {
  try {
    const fileConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
    firebaseConfig = {
      apiKey: firebaseConfig.apiKey || fileConfig.apiKey,
      authDomain: firebaseConfig.authDomain || fileConfig.authDomain,
      projectId: firebaseConfig.projectId || fileConfig.projectId,
      databaseId: firebaseConfig.databaseId || fileConfig.firestoreDatabaseId,
    };
  } catch (err) {
    console.error("Error loading firebase-applet-config.json:", err);
  }
}

// Initialize Firebase Admin
if (!admin.apps.length) {
  const projectId = firebaseConfig.projectId || "ai-studio-applet-webapp-fe633";
  admin.initializeApp({
    projectId,
  });
}

const auth = admin.auth();

// Gemini AI Setup
const getGeminiAI = () => {
  const apiKey = stripOuterQuotes(process.env.GEMINI_API_KEY || "");
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
};

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Trust reverse proxy headers (Cloud Run / load balancers) for accurate rate limiting
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  // Security headers middleware (Helmet-equivalent baseline)
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    res.setHeader("X-XSS-Protection", "0");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
    if (process.env.NODE_ENV === "production" || req.secure || req.headers["x-forwarded-proto"] === "https") {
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
      if (res.statusCode >= 500 || (res.statusCode >= 400 && !req.path.startsWith("/api/admin/diagnostics"))) {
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

  // Global API rate limiter
  const apiGeneralLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 60,
  });
  const sensitiveActionLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    max: 20,
  });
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
  const memberVerifyLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 20,
  });

  app.use("/api/", apiGeneralLimiter);

  // Helper to get Firestore instance
  const getDb = () => {
    const dbId =
      process.env.FIREBASE_DATABASE_ID ||
      (firebaseConfig.databaseId && firebaseConfig.databaseId !== "(default)"
        ? firebaseConfig.databaseId
        : undefined);

    try {
      if (dbId) {
        return getFirestore(dbId);
      }
    } catch (e) {
      console.error(`Error initializing Firestore with databaseId ${dbId}, falling back to default`, e);
    }
    return getFirestore();
  };

  const isVerifiedBootstrapAdmin = (decodedToken: admin.auth.DecodedIdToken): boolean => {
    const email = decodedToken.email?.toLowerCase() || "";
    const emailVerified =
      decodedToken.email_verified === true ||
      decodedToken.firebase?.sign_in_provider === "google.com";
    return Boolean(BOOTSTRAP_ADMIN_EMAIL && email === BOOTSTRAP_ADMIN_EMAIL && emailVerified);
  };

  const SESSION_MAX_AGE_SECONDS = (() => {
    const raw = process.env.SESSION_MAX_AGE_SECONDS;
    if (raw === undefined || raw === "") return 8 * 60 * 60; // Default 8-hour absolute cap (paired with 30-min client idle timeout)
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 8 * 60 * 60;
  })();

  // Helper to detect AI Studio host / local runtime missing Identity Toolkit or ADC permissions
  const isIdentityToolkitLimitationError = (err: any): boolean => {
    const errorMsg = String(err?.message || "");
    const errorCode = String(err?.code || "");
    const errorStatus = String(err?.status || "");
    return (
      errorCode === "app/invalid-credential" ||
      errorCode === "auth/insufficient-permission" ||
      errorMsg.toUpperCase().includes("PERMISSION_DENIED") ||
      errorMsg.toUpperCase().includes("FORBIDDEN") ||
      errorMsg.includes("403") ||
      errorMsg.includes("Identity Toolkit API") ||
      errorMsg.includes("Could not load the default credentials") ||
      errorCode.includes("permission-denied") ||
      errorCode.includes("403") ||
      errorCode === "7" ||
      errorStatus === "403" ||
      errorStatus === "7"
    );
  };

  // Extract & verify Firebase ID token (with revocation check and server-side session max age)
  const extractAndVerifyToken = async (
    req: express.Request,
  ): Promise<{ decoded?: admin.auth.DecodedIdToken; status?: number; error?: string }> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return { status: 401, error: "Unauthorized: Missing or invalid authorization header" };
    }

    const idToken = authHeader.slice(7).trim();
    if (!idToken || idToken === "undefined" || idToken === "null" || idToken.length < 20) {
      return { status: 401, error: "Unauthorized: Invalid token format" };
    }

    try {
      let decoded: admin.auth.DecodedIdToken;
      try {
        // checkRevoked = true ensures revoked/disabled Auth accounts are immediately rejected when ADC/Identity Toolkit is available
        decoded = await auth.verifyIdToken(idToken, true);
      } catch (revokedErr: any) {
        if (!isIdentityToolkitLimitationError(revokedErr)) {
          throw revokedErr;
        }
        // Fallback for AI Studio preview host (project 103055773509) / local dev lacking Identity Toolkit IAM:
        // Still cryptographically verifies Firebase RS256 signature, issuer, audience, and expiry.
        decoded = await auth.verifyIdToken(idToken, false);
      }

      // Enforce server-side session timeout using signed Firebase auth_time claim
      if (SESSION_MAX_AGE_SECONDS > 0 && typeof decoded.auth_time === "number") {
        const nowSeconds = Math.floor(Date.now() / 1000);
        if (nowSeconds - decoded.auth_time > SESSION_MAX_AGE_SECONDS) {
          return {
            status: 401,
            error: "Unauthorized: Session expired. Please sign in again.",
          };
        }
      }

      return { decoded };
    } catch (error: any) {
      console.error("Token verification failed:", error.code || error.name);
      recordServerDiagnosticEvent({
        level: "warn",
        category: "auth",
        method: req.method,
        path: req.path,
        status: 401,
        message: `Token verification failed (${error?.code || error?.name || "invalid_token"})`,
      });
      return { status: 401, error: "Unauthorized: Authentication failed" };
    }
  };

  // Middleware to verify any active authenticated Firebase user (blocks Firestore-disabled users)
  const verifyAnyUser = async (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const { decoded, status, error } = await extractAndVerifyToken(req);
    if (!decoded) {
      return res.status(status || 401).json({ error });
    }
    (req as any).user = decoded;

    if (isVerifiedBootstrapAdmin(decoded)) {
      (req as any).isAdmin = true;
      return next();
    }

    // Check Firestore user profile for disabled flag (closes Firestore-only disable bypass)
    try {
      const db = getDb();
      const userDoc = await db.collection("users").doc(decoded.uid).get();
      if (userDoc.exists) {
        const userData = userDoc.data();
        if (userData?.disabled === true) {
          return res.status(403).json({ error: "Forbidden: Account is disabled" });
        }
        (req as any).userProfile = userData;
        (req as any).isAdmin = userData?.role === "admin";
      } else {
        (req as any).userProfile = null;
        (req as any).isAdmin = false;
      }
    } catch (err: any) {
      console.warn("VerifyAnyUser: Firestore profile lookup warning:", err.code || err.message);
      // Only allow fallback for non-privileged routes if Firestore read IAM is unavailable
      (req as any).userProfile = null;
      (req as any).isAdmin = false;
    }

    next();
  };

  // Middleware to verify active Admin ID Token
  const verifyAdmin = async (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const { decoded, status, error } = await extractAndVerifyToken(req);
    if (!decoded) {
      return res.status(status || 401).json({ error });
    }
    (req as any).user = decoded;

    if (isVerifiedBootstrapAdmin(decoded)) {
      (req as any).isAdmin = true;
      return next();
    }

    try {
      const db = getDb();
      const userDoc = await db.collection("users").doc(decoded.uid).get();

      if (!userDoc.exists) {
        return res.status(403).json({ error: "Forbidden: User profile not found" });
      }

      const userData = userDoc.data();
      if (userData?.disabled === true) {
        return res.status(403).json({ error: "Forbidden: Account is disabled" });
      }
      if (userData?.role !== "admin") {
        return res.status(403).json({ error: "Forbidden: Admin access required" });
      }

      (req as any).userProfile = userData;
      (req as any).isAdmin = true;
      next();
    } catch (err: any) {
      console.error("VerifyAdmin Firestore read error:", err.code || err.message);
      return res.status(403).json({ error: "Forbidden: Admin verification failed" });
    }
  };

  // Middleware to verify active Admin or Duty Admin ID Token
  const verifyDutyManager = async (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const { decoded, status, error } = await extractAndVerifyToken(req);
    if (!decoded) {
      return res.status(status || 401).json({ error });
    }
    (req as any).user = decoded;

    if (isVerifiedBootstrapAdmin(decoded)) {
      (req as any).isAdmin = true;
      (req as any).isDutyManager = true;
      return next();
    }

    try {
      const db = getDb();
      const userDoc = await db.collection("users").doc(decoded.uid).get();
      if (!userDoc.exists) {
        return res.status(403).json({ error: "Forbidden: User profile not found" });
      }
      const userData = userDoc.data();
      if (userData?.disabled === true) {
        return res.status(403).json({ error: "Forbidden: Account is disabled" });
      }
      if (userData?.role !== "admin" && userData?.role !== "duty_admin") {
        return res.status(403).json({ error: "Forbidden: Duty manager access required" });
      }
      (req as any).userProfile = userData;
      (req as any).isAdmin = userData?.role === "admin";
      (req as any).isDutyManager = true;
      next();
    } catch (err: any) {
      console.error("VerifyDutyManager Firestore read error:", err.code || err.message);
      return res.status(403).json({ error: "Forbidden: Duty manager verification failed" });
    }
  };

  // Middleware for Cron endpoints: accepts valid X-Cron-Secret OR verified Admin token
  const verifyCronOrAdmin = async (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const configuredSecret = stripOuterQuotes(process.env.CRON_SECRET || "");
    const providedSecret = String(req.headers["x-cron-secret"] || "").trim();

    if (configuredSecret.length >= 16 && providedSecret && timingSafeEqualString(providedSecret, configuredSecret)) {
      return next();
    }

    return verifyAdmin(req, res, next);
  };

  // =========================================================================
  // Auth Profile Claim & Member Verification APIs (Supports Strict Firestore PII Rules)
  // =========================================================================

  // Safely claim/migrate a pre-registered user profile on first login
  app.post("/api/auth/claim-profile", verifyAnyUser, sensitiveActionLimiter, async (req, res) => {
    const decoded = (req as any).user as admin.auth.DecodedIdToken;
    const email = decoded.email?.trim() || "";
    const emailVerified =
      decoded.email_verified === true ||
      decoded.firebase?.sign_in_provider === "google.com";

    if (!email || !emailVerified) {
      return res.json({ migrated: false, profile: (req as any).userProfile || null });
    }

    try {
      const db = getDb();
      const ownDocRef = db.collection("users").doc(decoded.uid);
      const ownDoc = await ownDocRef.get();
      if (ownDoc.exists) {
        const data = ownDoc.data();
        if (data?.disabled === true) {
          return res.status(403).json({ error: "Forbidden: Account is disabled" });
        }
        return res.json({ migrated: false, profile: data });
      }

      // Search for a pre-registered profile with matching email
      const preRegSnap = await db.collection("users").where("email", "==", email).limit(1).get();
      if (preRegSnap.empty) {
        return res.json({ migrated: false, profile: null });
      }

      const preRegDoc = preRegSnap.docs[0];
      const preRegData = preRegDoc.data();
      const newProfile = {
        uid: decoded.uid,
        displayName: sanitizeSingleLine(decoded.name || preRegData.displayName || "Anonymous", 100),
        email,
        role:
          preRegData.role === "admin"
            ? "admin"
            : preRegData.role === "duty_admin"
              ? "duty_admin"
              : "user",
        rank: sanitizeSingleLine(preRegData.rank || "", 20).toUpperCase(),
        memberNumber: sanitizeSingleLine(preRegData.memberNumber || "", 20),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        disabled: Boolean(preRegData.disabled),
      };

      const batch = db.batch();
      batch.set(ownDocRef, newProfile);
      if (preRegDoc.id !== decoded.uid) {
        batch.delete(preRegDoc.ref);
      }
      await batch.commit();

      if (newProfile.disabled) {
        return res.status(403).json({ error: "Forbidden: Account is disabled" });
      }

      return res.json({ migrated: true, profile: { ...newProfile, createdAt: null } });
    } catch (error: any) {
      console.error("Claim profile error:", error.code || error.message);
      return res.status(500).json({ error: "Failed to verify pre-registered profile" });
    }
  });

  // Verify member rank + memberNumber without exposing the full users collection or emails
  app.post("/api/members/verify", verifyAnyUser, memberVerifyLimiter, async (req, res) => {
    const cleanRank = sanitizeSingleLine(req.body?.rank, 20).toUpperCase();
    const cleanMemberNo = sanitizeSingleLine(req.body?.memberNumber, 20);

    if (!cleanRank || !cleanMemberNo) {
      return res.status(400).json({ valid: false, error: "Rank and memberNumber are required" });
    }

    try {
      const db = getDb();
      const snap = await db
        .collection("users")
        .where("memberNumber", "==", cleanMemberNo)
        .limit(10)
        .get();

      const matched = snap.docs.find((d) => {
        const data = d.data();
        return (
          data?.disabled !== true &&
          String(data?.rank || "").trim().toUpperCase() === cleanRank
        );
      });

      if (!matched) {
        return res.json({ valid: false });
      }

      const data = matched.data();
      // Return only non-PII operational identifiers (no email, no role)
      return res.json({
        valid: true,
        member: {
          uid: data.uid || matched.id,
          displayName: data.displayName || "",
          rank: String(data.rank || "").toUpperCase(),
          memberNumber: data.memberNumber || "",
        },
      });
    } catch (error: any) {
      console.error("Member verify error:", error.code || error.message);
      return res.status(500).json({ valid: false, error: "Member verification unavailable" });
    }
  });

  // =========================================================================
  // Admin User Management APIs
  // =========================================================================

  // Admin API: Create User with Cryptographically Random Password (Eliminates hardcoded default passwords)
  app.post("/api/admin/users/create", verifyAdmin, sensitiveActionLimiter, async (req, res) => {
    const email = extractCleanEmail(req.body?.email);
    const displayName = sanitizeSingleLine(req.body?.displayName, 100);
    const role =
      req.body?.role === "admin"
        ? "admin"
        : req.body?.role === "duty_admin"
          ? "duty_admin"
          : "user";
    const rank = sanitizeSingleLine(req.body?.rank || "", 20).toUpperCase();
    const memberNumber = sanitizeSingleLine(req.body?.memberNumber || "", 20);

    if (!email || !displayName) {
      return res.status(400).json({ error: "Valid email and displayName are required" });
    }

    try {
      // Generate strong random 24-byte password instead of hardcoded default
      const randomPassword = crypto.randomBytes(24).toString("base64url") + "A1!";
      const userRecord = await auth.createUser({
        email,
        password: randomPassword,
        displayName,
        disabled: false,
      });

      const db = getDb();
      await db.collection("users").doc(userRecord.uid).set({
        uid: userRecord.uid,
        displayName,
        email,
        role,
        rank,
        memberNumber,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        disabled: false,
      });

      return res.json({
        success: true,
        uid: userRecord.uid,
        email,
      });
    } catch (error: any) {
      console.error("Admin create user error:", error.code || error.message);
      if (error.code === "auth/email-already-exists") {
        return res.status(409).json({ error: "Email already exists" });
      }
      return res.status(500).json({ error: "Failed to create user" });
    }
  });

  const setAccountDisabledState = async (uid: string, disabled: boolean): Promise<{ clientFirestoreSyncRequired: boolean }> => {
    try {
      await auth.updateUser(uid, { disabled });
      if (disabled) {
        await auth.revokeRefreshTokens(uid);
      }
    } catch (authError: any) {
      const errorCode = String(authError?.code || "");
      if (errorCode === "auth/user-not-found") {
        console.log(`User ${uid} not found in Auth, updating Firestore flag only.`);
      } else if (isIdentityToolkitLimitationError(authError)) {
        console.warn("Identity Toolkit permission limited; falling back to Firestore disabled flag.");
      } else {
        throw authError;
      }
    }

    try {
      const db = getDb();
      const userRef = db.collection("users").doc(uid);
      const userDoc = await userRef.get();
      if (userDoc.exists) {
        await userRef.update({ disabled });
      } else {
        let emailToSearch = "";
        try {
          const userAuth = await auth.getUser(uid);
          emailToSearch = userAuth.email || "";
        } catch {
          if (uid.includes("@")) {
            emailToSearch = uid;
          }
        }
        if (emailToSearch) {
          const emailQuery = await db.collection("users").where("email", "==", emailToSearch).get();
          for (const d of emailQuery.docs) {
            await d.ref.update({ disabled });
          }
        }
      }
      return { clientFirestoreSyncRequired: false };
    } catch (dbError: any) {
      if (isIdentityToolkitLimitationError(dbError)) {
        console.warn("Backend Firestore Admin credential unavailable; delegating flag update to authenticated admin client.");
        return { clientFirestoreSyncRequired: true };
      }
      throw dbError;
    }
  };

  // Admin API: Disable User
  app.post("/api/admin/users/:uid/disable", verifyAdmin, sensitiveActionLimiter, async (req, res) => {
    const { uid } = req.params;
    const callerUid = (req as any).user?.uid;

    if (!isValidUidOrEmailParam(uid) || uid === "undefined" || uid === "null") {
      return res.status(400).json({ error: "Invalid UID provided" });
    }
    if (uid === callerUid) {
      return res.status(400).json({ error: "Administrators cannot disable their own account" });
    }

    try {
      const { clientFirestoreSyncRequired } = await setAccountDisabledState(uid, true);
      res.json({ message: "User disabled successfully", clientFirestoreSyncRequired });
    } catch (error: any) {
      console.error("Error disabling user:", error.code || error.message);
      res.status(500).json({ error: "Failed to disable user" });
    }
  });

  // Admin API: Enable User
  app.post("/api/admin/users/:uid/enable", verifyAdmin, sensitiveActionLimiter, async (req, res) => {
    const { uid } = req.params;

    if (!isValidUidOrEmailParam(uid) || uid === "undefined" || uid === "null") {
      return res.status(400).json({ error: "Invalid UID provided" });
    }

    try {
      const { clientFirestoreSyncRequired } = await setAccountDisabledState(uid, false);
      res.json({ message: "User enabled successfully", clientFirestoreSyncRequired });
    } catch (error: any) {
      console.error("Error enabling user:", error.code || error.message);
      res.status(500).json({ error: "Failed to enable user" });
    }
  });

  // =========================================================================
  // Admin-Protected Utility Endpoints (Previously Unauthenticated)
  // =========================================================================

  // Gemini API Chat Endpoint (Admin-only + rate limited + input validated)
  app.post("/api/chat", verifyAdmin, sensitiveActionLimiter, async (req, res) => {
    try {
      const message = req.body?.message;
      if (typeof message !== "string" || !message.trim() || message.length > 4000) {
        return res.status(400).json({ error: "A valid string message (1-4000 chars) is required" });
      }

      const ai = getGeminiAI();
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: message.trim(),
      });

      res.json({ reply: response.text ?? "" });
    } catch (error: any) {
      const errMsg = String(error?.message || "");
      console.error("Gemini API Error:", errMsg || error);
      if (errMsg.includes("GEMINI_API_KEY is not configured")) {
        return res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server" });
      }
      const statusCode = Number(error?.status || error?.statusCode);
      if (statusCode === 400 || statusCode === 403 || statusCode === 429) {
        return res.status(statusCode).json({ error: sanitizeDiagnosticText(errMsg || "AI service request failed", 200) });
      }
      res.status(500).json({ error: "AI service request failed" });
    }
  });

  // Google Sheets Backup Endpoint (Admin-only + rate limited + formula-injection safe)
  app.post("/api/backup/sheets", verifyAdmin, sensitiveActionLimiter, async (req, res) => {
    try {
      const { values, sheetName } = req.body || {};
      if (!values || !Array.isArray(values) || values.length === 0 || values.length > 50) {
        return res.status(400).json({ error: "Values array (1-50 entries) is required" });
      }

      const targetSheet = typeof sheetName === "string" && sheetName.trim() ? sheetName.trim() : "Records";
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

  // =========================================================================
  // Telegram Notification Helpers & Authenticated Endpoint (Server-Side Only)
  // =========================================================================

  const cleanTelegramTokenValue = (raw: string): string => {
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
    const tokenMatch = val.match(/(\d{6,15}:[A-Za-z0-9_-]{20,})/);
    return tokenMatch ? tokenMatch[1] : val;
  };

  const getServerTelegramConfig = (): {
    token: string;
    chatId: string;
    tokenSource: string;
    chatIdSource: string;
  } => {
    const primaryToken = cleanTelegramTokenValue(process.env.TELEGRAM_BOT_TOKEN || "");
    const legacyToken = cleanTelegramTokenValue(process.env.VITE_TELEGRAM_BOT_TOKEN || "");
    const tokenRegex = /^\d{6,15}:[A-Za-z0-9_-]{20,}$/;

    let token = primaryToken;
    let tokenSource = primaryToken ? "TELEGRAM_BOT_TOKEN" : "none";
    if ((!primaryToken || !tokenRegex.test(primaryToken)) && legacyToken && tokenRegex.test(legacyToken)) {
      token = legacyToken;
      tokenSource = "VITE_TELEGRAM_BOT_TOKEN";
    } else if (!primaryToken && legacyToken) {
      token = legacyToken;
      tokenSource = "VITE_TELEGRAM_BOT_TOKEN";
    }

    const primaryChat = stripOuterQuotes(process.env.TELEGRAM_CHAT_ID || "").replace(/[\r\n\s]+/g, "");
    const legacyChat = stripOuterQuotes(process.env.VITE_TELEGRAM_CHAT_ID || "").replace(/[\r\n\s]+/g, "");
    const chatId = primaryChat || legacyChat;
    const chatIdSource = primaryChat ? "TELEGRAM_CHAT_ID" : legacyChat ? "VITE_TELEGRAM_CHAT_ID" : "none";

    return { token, chatId, tokenSource, chatIdSource };
  };

  async function sendTelegramMessage(text: string): Promise<boolean> {
    const { token: cleanToken, chatId: cleanChatId } = getServerTelegramConfig();

    if (!cleanToken || !cleanChatId) {
      console.warn("Telegram API configuration missing or empty. Notification skipped.");
      recordServerDiagnosticEvent({
        level: "warn",
        category: "telegram",
        message: "Telegram notification skipped: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured",
      });
      return false;
    }

    try {
      const response = await fetch(`https://api.telegram.org/bot${cleanToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: cleanChatId,
          text,
          parse_mode: "HTML",
        }),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        console.error(`Telegram API error: ${response.status}`);
        recordServerDiagnosticEvent({
          level: "error",
          category: "telegram",
          status: response.status,
          message: `Telegram sendMessage failed (HTTP ${response.status}): ${errBody || "API error"}`,
        });
        return false;
      }
      return true;
    } catch (error: any) {
      console.error("Error sending Telegram message:", error);
      recordServerDiagnosticEvent({
        level: "error",
        category: "telegram",
        message: `Telegram sendMessage network error: ${error?.message || "unknown"}`,
      });
      return false;
    }
  }

  // Authenticated structured Telegram notification endpoint (replaces exposed client-side bot token)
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

  // Helper to get reconciled borrowed equipment
  async function getReconciledBorrowedItems() {
    const db = getDb();
    const borrowedMap = new Map<string, any>();

    try {
      const equipSnap = await db.collection("equipment").where("status", "==", "borrowed").get();
      equipSnap.docs.forEach((docSnap: any) => {
        const d = docSnap.data();
        borrowedMap.set(docSnap.id, {
          id: docSnap.id,
          name: d.name || "未知裝備",
          equipmentCode: d.equipmentCode || docSnap.id,
          currentBorrowerName: d.currentBorrowerName || "",
          currentBorrowerRank: d.currentBorrowerRank || "",
          currentBorrowerMemberNumber: d.currentBorrowerMemberNumber || "",
          currentBorrowerDutyDate: d.currentBorrowerDutyDate || "",
          currentBorrowerDutyMatter: d.currentBorrowerDutyMatter || "",
        });
      });
    } catch (e: any) {
      console.error("Error querying equipment for daily summary:", e.message);
    }

    try {
      const recordsSnap = await db.collection("records").where("status", "==", "borrowed").get();
      recordsSnap.docs.forEach((docSnap: any) => {
        const r = docSnap.data();
        if (!r.equipmentId) return;

        const existing = borrowedMap.get(r.equipmentId);
        if (!existing) {
          borrowedMap.set(r.equipmentId, {
            id: r.equipmentId,
            name: r.equipmentName || "未知裝備",
            equipmentCode: r.equipmentId,
            currentBorrowerName: r.borrowerName || "",
            currentBorrowerRank: r.rank || "",
            currentBorrowerMemberNumber: r.memberNumber || "",
            currentBorrowerDutyDate: r.dutyDate || "",
            currentBorrowerDutyMatter: r.dutyMatter || "",
          });
        } else if (
          r.isExchange ||
          !existing.currentBorrowerName ||
          existing.currentBorrowerName === "未知借用人"
        ) {
          if (r.borrowerName) existing.currentBorrowerName = r.borrowerName;
          if (r.rank) existing.currentBorrowerRank = r.rank;
          if (r.memberNumber) existing.currentBorrowerMemberNumber = r.memberNumber;
          if (r.dutyDate) existing.currentBorrowerDutyDate = r.dutyDate;
          if (r.dutyMatter) existing.currentBorrowerDutyMatter = r.dutyMatter;
        }
      });
    } catch (e: any) {
      console.error("Error querying active records for daily summary:", e.message);
    }

    return Array.from(borrowedMap.values());
  }

  // Generates and optionally sends the Telegram daily summary (with strict HTML escaping)
  async function sendDailyBorrowedSummary(forceSend: boolean = false) {
    const borrowedItems = await getReconciledBorrowedItems();
    const timeStr = escapeHtml(new Date().toLocaleDateString("zh-HK", { timeZone: "Asia/Hong_Kong" }));

    if (borrowedItems.length === 0) {
      const emptyMsg = `<b>📋 銅鑼灣支隊 - 每日借出裝備報告 (${timeStr})</b>\n\n現時沒有借出的裝備。`;
      const sent = forceSend ? await sendTelegramMessage(emptyMsg) : false;
      return { count: 0, message: emptyMsg, sent };
    }

    let msg = `<b>📋 銅鑼灣支隊 - 每日借出裝備報告 (${timeStr})</b>\n\n`;
    msg += `<b>現時共借出 ${borrowedItems.length} 項裝備：</b>\n`;

    borrowedItems.forEach((item: any, idx: number) => {
      const rank = item.currentBorrowerRank ? `[${escapeHtml(String(item.currentBorrowerRank).toUpperCase())}] ` : "";
      const num = item.currentBorrowerMemberNumber ? `(${escapeHtml(item.currentBorrowerMemberNumber)})` : "";
      const name = escapeHtml(item.currentBorrowerName || "未知借用人");
      const dutyDate = escapeHtml(item.currentBorrowerDutyDate || "未填寫");
      const dutyMatter = item.currentBorrowerDutyMatter ? ` (${escapeHtml(item.currentBorrowerDutyMatter)})` : "";
      const itemName = escapeHtml(item.name || "未知裝備");
      const equipCode = escapeHtml(item.equipmentCode || item.id);
      msg += `\n${idx + 1}. <b>${itemName}</b> [${equipCode}]\n`;
      msg += `   👤 借用人: ${name} ${rank}${num}\n`.trim() + "\n";
      msg += `   📅 值勤日期: ${dutyDate}${dutyMatter}\n`;
    });

    const sent = forceSend ? await sendTelegramMessage(msg) : false;
    return { count: borrowedItems.length, message: msg, sent };
  }

  // Automated Daily Morning Telegram Schedule (08:30 HKT)
  let lastDailyReportSentDate = "";
  setInterval(async () => {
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

  // =========================================================================
  // Issue Feedback Endpoint (Hardened against Path Injection, Spoofing & HTML Injection)
  // =========================================================================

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

      // Reject path traversal or malformed issue IDs
      if (issueId !== undefined && issueId !== null && issueId !== "" && !isValidDocId(issueId)) {
        return res.status(400).json({ error: "Invalid issueId format" });
      }

      // Use authoritative server-side profile fields rather than trusting client-submitted identity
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

  // =========================================================================
  // Admin-Only GAS PDF Backup Proxy (Validates URL & Avoids Blind no-cors)
  // =========================================================================

  const getServerGasWebhookUrl = (): string => {
    const primary = stripOuterQuotes(process.env.GAS_WEBHOOK_URL || "");
    if (primary && isValidGasWebhookUrl(primary)) return primary;
    // Backward compatibility if Cloud Run still uses VITE_GAS_URL
    const legacy = stripOuterQuotes(process.env.VITE_GAS_URL || "");
    if (legacy && isValidGasWebhookUrl(legacy)) return legacy;
    return "";
  };

  // Returns ONLY whether the backend has a valid GAS webhook configured (never leaks the URL)
  app.get("/api/uniform/gas-status", verifyAdmin, (_req, res) => {
    res.json({ configured: Boolean(getServerGasWebhookUrl()) });
  });

  app.post("/api/uniform/gas-backup", verifyAdmin, sensitiveActionLimiter, async (req, res) => {
    try {
      // Strictly server-controlled GAS URL — never accept client-supplied URLs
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
          error: sanitizeSingleLine(parsed?.message || `GAS responded with status ${response.status}`, 200),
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

  // =========================================================================
  // Admin-Only System Diagnostics & Live Probes (Never Exposes Secrets)
  // =========================================================================

  app.get("/api/admin/diagnostics", verifyAdmin, sensitiveActionLimiter, async (_req, res) => {
    const startMs = Date.now();
    let firestoreOk = false;
    let firestoreError = "";

    try {
      const db = getDb();
      await db.collection("users").limit(1).get();
      firestoreOk = true;
    } catch (err: any) {
      firestoreError = sanitizeDiagnosticText(err?.code || err?.message || "Firestore read failed", 140);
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
    const rawGeminiKey = stripOuterQuotes(process.env.GEMINI_API_KEY || "");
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
          configured: Boolean(SPREADSHEET_ID && GOOGLE_SERVICE_ACCOUNT_EMAIL && GOOGLE_PRIVATE_KEY),
        },
        geminiAi: {
          configured: Boolean(rawGeminiKey),
        },
        cronSecret: {
          configured: Boolean(rawCronSecret),
        },
      },
      recentEvents: serverDiagnosticsBuffer.slice().reverse(),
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
        const msg = sanitizeDiagnosticText(err?.code || err?.message || "Firestore probe failed", 160);
        recordServerDiagnosticEvent({ level: "error", category: "probe", method: "POST", path: "/api/admin/diagnostics/probe", status: 500, message: msg });
        return res.json({ target, ok: false, latencyMs: Date.now() - startMs, detail: msg });
      }
    }

    if (target === "gas") {
      const targetUrl = getServerGasWebhookUrl();
      if (!targetUrl) {
        return res.json({ target, ok: false, latencyMs: 0, detail: "GAS_WEBHOOK_URL is not configured on server" });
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
          recordServerDiagnosticEvent({ level: "warn", category: "probe", method: "POST", path: "/api/admin/diagnostics/probe", status: resp.status, message: msg });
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
        const msg = sanitizeDiagnosticText(err?.name === "AbortError" ? "GAS probe timed out (8s)" : err?.message || "GAS probe failed", 160);
        recordServerDiagnosticEvent({ level: "error", category: "probe", method: "POST", path: "/api/admin/diagnostics/probe", status: 502, message: msg });
        return res.json({ target, ok: false, latencyMs: Date.now() - startMs, detail: msg });
      }
    }

    if (target === "telegram") {
      const { token: rawToken, chatId: rawChatId, tokenSource, chatIdSource } = getServerTelegramConfig();
      if (!rawToken || !rawChatId) {
        return res.json({ target, ok: false, latencyMs: 0, detail: "TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured" });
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
          recordServerDiagnosticEvent({ level: "warn", category: "probe", method: "POST", path: "/api/admin/diagnostics/probe", status: resp.status, message: msg });
          return res.json({ target, ok: false, latencyMs, detail: msg });
        }
        const botName = parsed?.result?.username ? `@${sanitizeSingleLine(parsed.result.username, 64)}` : "Bot verified";

        // Also verify TELEGRAM_CHAT_ID is reachable by the bot (read-only getChat, sends no messages)
        const chatResp = await fetch(
          `https://api.telegram.org/bot${rawToken}/getChat?chat_id=${encodeURIComponent(rawChatId)}`,
          { method: "GET", signal: controller.signal },
        ).finally(() => clearTimeout(timeout));
        const latencyMs = Date.now() - startMs;
        const chatParsed = await chatResp.json().catch(() => null);
        if (!chatResp.ok || !chatParsed?.ok) {
          const chatErr = sanitizeDiagnosticText(chatParsed?.description || `HTTP ${chatResp.status}`, 120);
          const msg = `Bot ${botName} OK, but ${chatIdSource} failed: ${chatErr}`;
          recordServerDiagnosticEvent({ level: "warn", category: "probe", method: "POST", path: "/api/admin/diagnostics/probe", status: chatResp.status, message: msg });
          return res.json({ target, ok: false, latencyMs, detail: msg });
        }
        const chatLabel = sanitizeSingleLine(chatParsed?.result?.title || chatParsed?.result?.username || chatParsed?.result?.type || "chat", 48);
        return res.json({ target, ok: true, latencyMs, detail: `Telegram OK (${botName} -> ${chatLabel})` });
      } catch (err: any) {
        const msg = sanitizeDiagnosticText(err?.name === "AbortError" ? "Telegram probe timed out (8s)" : err?.message || "Telegram probe failed", 160);
        recordServerDiagnosticEvent({ level: "error", category: "probe", method: "POST", path: "/api/admin/diagnostics/probe", status: 502, message: msg });
        return res.json({ target, ok: false, latencyMs: Date.now() - startMs, detail: msg });
      }
    }

    return res.status(400).json({ error: "Unsupported diagnostic probe target" });
  });

  app.post("/api/admin/diagnostics/clear", verifyAdmin, sensitiveActionLimiter, (_req, res) => {
    serverDiagnosticsBuffer.length = 0;
    recordServerDiagnosticEvent({ level: "info", category: "diagnostics", method: "POST", path: "/api/admin/diagnostics/clear", status: 200, message: "Diagnostic log buffer cleared by admin" });
    res.json({ success: true });
  });

  // =========================================================================
  // Equipment Action Result Email Notification (Hardened Against Email Relay / Spoofing)
  // =========================================================================

  const DEFAULT_RESEND_FROM = '"CWB Div. - WILL.K.L.YEUNG" <cwbdiv_cpl_4821_@cwbambequip.app>';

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

  // =========================================================================
  // FCM Web Push Dispatch Endpoint (Duty Managers / Admins Only)
  // =========================================================================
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
        const snap = await db
          .collection("push_tokens")
          .where("userId", "in", chunk)
          .get();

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
          error: "本機或後端尚未設定 Firebase Admin 服務帳號憑證，無法經 Express API 發送 FCM（請改用已部署的 Cloud Functions 或 GAS 發送）。",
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
        const snap = await db
          .collection("push_tokens")
          .where("userId", "in", chunk)
          .get();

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

      // Resolve authoritative recipient & CC strictly from registered Firestore users or authenticated caller
      // (Never allow arbitrary client-supplied external email addresses)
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

      const fromNormalized = normalizeFromAddress(process.env.RESEND_FROM_EMAIL || DEFAULT_RESEND_FROM);

      // Configured default CC from env (or bootstrap admin email)
      const envCcRaw = stripOuterQuotes(process.env.RESEND_CC_EMAILS || "");
      const parsedEnvCc = envCcRaw
        ? envCcRaw.split(/[,;]+/).map(extractCleanEmail).filter(Boolean)
        : [];
      const fallbackCc = extractCleanEmail(BOOTSTRAP_ADMIN_EMAIL);
      const baseCcList = parsedEnvCc.length > 0 ? parsedEnvCc : fallbackCc ? [fallbackCc] : [];

      // For return/exchange, resolve the other registered party's email server-side from Firestore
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
      // If an exchange was initiated by a user transferring to another registered member, also CC the receiver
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

      // Prefer server-resolved profile identity over client-submitted fields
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
          const fallbackBaseCc = baseCcList.filter((e) => e.toLowerCase() !== cleanRecipient.toLowerCase());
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

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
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
