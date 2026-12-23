import type express from "express";
import {
  BOOTSTRAP_ADMIN_EMAIL,
  getAdminAuth,
  getAdminDb,
} from "../config/firebaseAdmin.ts";
import { timingSafeEqualString } from "../utils/security.ts";

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: string;
  disabled: boolean;
  displayName: string;
  rank: string;
  memberNumber: string;
  authTime: number;
}

export interface AuthenticatedRequest extends express.Request {
  user?: AuthenticatedUser;
}

export const getSessionMaxAgeSeconds = (): number => {
  const parsed = Number(process.env.SESSION_MAX_AGE_SECONDS);
  if (Number.isFinite(parsed) && parsed >= 300) {
    return Math.floor(parsed);
  }
  return 28800; // 8 hours default
};

const extractBearerToken = (req: express.Request): string => {
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
};

export const verifyDecodedFirebaseToken = async (
  req: express.Request,
): Promise<
  | {
      ok: true;
      decoded: {
        uid: string;
        email: string;
        emailVerified: boolean;
        name: string;
        authTime: number;
      };
    }
  | { ok: false; status: number; error: string }
> => {
  const token = extractBearerToken(req);
  if (!token) {
    return { ok: false, status: 401, error: "Missing Authorization Bearer token." };
  }

  let decoded: any;
  try {
    decoded = await getAdminAuth().verifyIdToken(token, true);
  } catch (err: any) {
    const code = String(err?.code || "");
    if (code === "auth/id-token-revoked" || code === "auth/id-token-expired") {
      return { ok: false, status: 401, error: "Session expired or revoked. Please sign in again." };
    }
    return { ok: false, status: 401, error: "Invalid Firebase ID token." };
  }

  const maxAge = getSessionMaxAgeSeconds();
  const authTime = Number(decoded.auth_time || 0);
  const nowSec = Math.floor(Date.now() / 1000);
  if (authTime > 0 && nowSec - authTime > maxAge) {
    return { ok: false, status: 401, error: "Session exceeded maximum duration. Please sign in again." };
  }

  return {
    ok: true,
    decoded: {
      uid: String(decoded.uid || ""),
      email: String(decoded.email || "").trim().toLowerCase(),
      emailVerified: Boolean(decoded.email_verified),
      name: String(decoded.name || "").trim(),
      authTime,
    },
  };
};

export const verifyFirebaseToken = async (
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction,
): Promise<void> => {
  const verified = await verifyDecodedFirebaseToken(req);
  if (verified.ok === false) {
    res.status(verified.status).json({ error: verified.error });
    return;
  }

  const { uid, email, emailVerified, name, authTime } = verified.decoded;

  try {
    const db = getAdminDb();
    const userDoc = await db.collection("users").doc(uid).get();
    const profile = userDoc.exists ? userDoc.data() || {} : {};

    const isBootstrapAdmin =
      emailVerified &&
      Boolean(BOOTSTRAP_ADMIN_EMAIL) &&
      email === BOOTSTRAP_ADMIN_EMAIL;

    const disabled = Boolean(profile.disabled) && !isBootstrapAdmin;
    if (disabled) {
      res.status(403).json({ error: "Account is disabled." });
      return;
    }

    const role = isBootstrapAdmin
      ? "admin"
      : String(profile.role || "user").trim();

    req.user = {
      uid,
      email: String(profile.email || email).trim().toLowerCase(),
      emailVerified,
      role,
      disabled: false,
      displayName: String(profile.displayName || name || email || "Member").trim(),
      rank: String(profile.rank || "").trim().toUpperCase(),
      memberNumber: String(profile.memberNumber || "").trim(),
      authTime,
    };

    next();
  } catch (err: any) {
    console.error("[Auth Middleware] Profile lookup error:", err?.message || err);
    res.status(500).json({ error: "Unable to verify user permissions." });
  }
};

export const requireAdmin = (
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction,
): void => {
  if (!req.user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  if (req.user.role !== "admin") {
    res.status(403).json({ error: "Admin access required." });
    return;
  }
  next();
};

export const requireDutyManagerOrAdmin = (
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction,
): void => {
  if (!req.user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  if (req.user.role !== "admin" && req.user.role !== "duty_admin") {
    res.status(403).json({ error: "Duty manager or admin access required." });
    return;
  }
  next();
};

export const requireCronSecret = (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void => {
  const configured = (process.env.CRON_SECRET || "").trim();
  if (!configured) {
    res.status(503).json({ error: "CRON_SECRET is not configured." });
    return;
  }

  const headerSecret = String(req.headers["x-cron-secret"] || "").trim();
  const bearer = extractBearerToken(req);
  const candidate = headerSecret || bearer;

  if (!candidate || !timingSafeEqualString(candidate, configured)) {
    res.status(401).json({ error: "Invalid cron secret." });
    return;
  }
  next();
};
