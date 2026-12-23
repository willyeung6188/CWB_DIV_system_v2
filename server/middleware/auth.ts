import type express from "express";
import {
  admin,
  adminAuth,
  getDb,
  isIdentityToolkitLimitationError,
  isVerifiedBootstrapAdmin,
  SESSION_MAX_AGE_SECONDS,
} from "../config/firebaseAdmin";
import { recordServerDiagnosticEvent } from "../utils/diagnostics";
import { stripOuterQuotes, timingSafeEqualString } from "../utils/security";

export const extractAndVerifyToken = async (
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
      decoded = await adminAuth.verifyIdToken(idToken, true);
    } catch (revokedErr: any) {
      if (!isIdentityToolkitLimitationError(revokedErr)) {
        throw revokedErr;
      }
      decoded = await adminAuth.verifyIdToken(idToken, false);
    }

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

export const verifyAnyUser = async (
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
    (req as any).userProfile = null;
    (req as any).isAdmin = false;
  }

  next();
};

export const verifyAdmin = async (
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

export const verifyDutyManager = async (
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

export const verifyCronOrAdmin = async (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) => {
  const configuredSecret = stripOuterQuotes(process.env.CRON_SECRET || "");
  const providedSecret = String(req.headers["x-cron-secret"] || "").trim();

  if (
    configuredSecret.length >= 16 &&
    providedSecret &&
    timingSafeEqualString(providedSecret, configuredSecret)
  ) {
    return next();
  }

  return verifyAdmin(req, res, next);
};
