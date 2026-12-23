import crypto from "crypto";
import type express from "express";
import {
  admin,
  adminAuth,
  getDb,
  isIdentityToolkitLimitationError,
} from "../config/firebaseAdmin";
import { verifyAdmin, verifyAnyUser } from "../middleware/auth";
import {
  createRateLimiter,
  extractCleanEmail,
  isValidUidOrEmailParam,
  sanitizeSingleLine,
} from "../utils/security";

export function registerAuthAndMemberRoutes(
  app: express.Express,
  sensitiveActionLimiter: express.RequestHandler,
) {
  const memberVerifyLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 20,
  });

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

  // Admin API: Create User with Cryptographically Random Password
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
      const randomPassword = crypto.randomBytes(24).toString("base64url") + "A1!";
      const userRecord = await adminAuth.createUser({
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

  const setAccountDisabledState = async (
    uid: string,
    disabled: boolean,
  ): Promise<{ clientFirestoreSyncRequired: boolean }> => {
    try {
      await adminAuth.updateUser(uid, { disabled });
      if (disabled) {
        await adminAuth.revokeRefreshTokens(uid);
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
          const userAuth = await adminAuth.getUser(uid);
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
        console.warn(
          "Backend Firestore Admin credential unavailable; delegating flag update to authenticated admin client.",
        );
        return { clientFirestoreSyncRequired: true };
      }
      throw dbError;
    }
  };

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
}
