import type express from "express";
import { FieldValue } from "firebase-admin/firestore";
import {
  BOOTSTRAP_ADMIN_EMAIL,
  getAdminDb,
} from "../config/firebaseAdmin.ts";
import {
  type AuthenticatedRequest,
  verifyDecodedFirebaseToken,
  verifyFirebaseToken,
} from "../middleware/auth.ts";
import { sanitizeSingleLine } from "../utils/security.ts";

export const registerAuthAndMemberRoutes = (
  app: express.Express,
  sensitiveActionLimiter: express.RequestHandler,
): void => {
  // Claim a pre-registered profile matching the verified user's email
  app.post(
    "/api/auth/claim-profile",
    sensitiveActionLimiter,
    async (req: express.Request, res: express.Response) => {
      const verified = await verifyDecodedFirebaseToken(req);
      if (verified.ok === false) {
        res.status(verified.status).json({ error: verified.error });
        return;
      }

      const { uid, email, emailVerified, name } = verified.decoded;
      if (!uid) {
        res.status(400).json({ error: "Invalid user identity." });
        return;
      }

      try {
        const db = getAdminDb();
        const uidRef = db.collection("users").doc(uid);
        const existingSnap = await uidRef.get();

        if (existingSnap.exists) {
          const data = existingSnap.data() || {};
          if (data.disabled) {
            res.status(403).json({ error: "Account is disabled." });
            return;
          }
          res.json({ profile: { ...data, uid } });
          return;
        }

        if (!email) {
          res.json({ profile: null });
          return;
        }

        const isBootstrapAdmin =
          emailVerified &&
          Boolean(BOOTSTRAP_ADMIN_EMAIL) &&
          email === BOOTSTRAP_ADMIN_EMAIL;

        // Only claim pre-registered docs when email is verified (or matching doc exists with no password bypass)
        let matchedDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;
        if (emailVerified) {
          const emailSnap = await db
            .collection("users")
            .where("email", "==", email)
            .limit(5)
            .get();

          matchedDoc =
            emailSnap.docs.find((d) => d.id === email) ||
            emailSnap.docs.find((d) => d.id !== uid) ||
            null;
        }

        if (!matchedDoc) {
          if (isBootstrapAdmin) {
            const adminProfile = {
              uid,
              displayName: sanitizeSingleLine(name || email, 100),
              email,
              role: "admin",
              rank: "",
              memberNumber: "",
              disabled: false,
              createdAt: FieldValue.serverTimestamp(),
            };
            await uidRef.set(adminProfile, { merge: true });
            res.json({ profile: { ...adminProfile, createdAt: new Date().toISOString() } });
            return;
          }
          res.json({ profile: null });
          return;
        }

        const legacy = matchedDoc.data() || {};
        if (legacy.disabled && !isBootstrapAdmin) {
          res.status(403).json({ error: "Account is disabled." });
          return;
        }

        const allowedRole =
          isBootstrapAdmin
            ? "admin"
            : legacy.role === "admin" || legacy.role === "duty_admin"
              ? legacy.role
              : "user";

        const claimedProfile = {
          ...legacy,
          uid,
          email,
          displayName: sanitizeSingleLine(
            legacy.displayName || name || email,
            100,
          ),
          role: allowedRole,
          disabled: false,
          claimedAt: FieldValue.serverTimestamp(),
        };

        await uidRef.set(claimedProfile, { merge: true });
        if (matchedDoc.id !== uid) {
          await matchedDoc.ref.delete().catch(() => {});
        }

        res.json({
          profile: {
            ...claimedProfile,
            claimedAt: new Date().toISOString(),
          },
        });
      } catch (err: any) {
        console.error("[claim-profile] error:", err?.message || err);
        res.status(500).json({ error: "Failed to claim user profile." });
      }
    },
  );

  // Verify another member's rank + memberNumber without exposing the full user directory
  app.post(
    "/api/members/verify",
    verifyFirebaseToken,
    sensitiveActionLimiter,
    async (req: AuthenticatedRequest, res: express.Response) => {
      const cleanRank = sanitizeSingleLine(req.body?.rank, 20).toUpperCase();
      const cleanMemberNo = sanitizeSingleLine(req.body?.memberNumber, 40);

      if (!cleanRank || !cleanMemberNo) {
        res.status(400).json({ valid: false, error: "Rank and member number are required." });
        return;
      }

      try {
        const db = getAdminDb();
        const snap = await db
          .collection("users")
          .where("memberNumber", "==", cleanMemberNo)
          .limit(10)
          .get();

        const match = snap.docs.find((d) => {
          const data = d.data() || {};
          return (
            !data.disabled &&
            String(data.rank || "").trim().toUpperCase() === cleanRank
          );
        });

        if (!match) {
          res.json({ valid: false });
          return;
        }

        const data = match.data() || {};
        res.json({
          valid: true,
          member: {
            uid: String(data.uid || match.id),
            displayName: sanitizeSingleLine(data.displayName || "", 100),
            rank: cleanRank,
            memberNumber: cleanMemberNo,
          },
        });
      } catch (err: any) {
        console.error("[members/verify] error:", err?.message || err);
        res.status(500).json({ valid: false, error: "Member verification failed." });
      }
    },
  );
};
