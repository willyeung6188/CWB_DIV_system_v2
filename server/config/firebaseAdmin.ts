import fs from "fs";
import path from "path";
import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";

export const BOOTSTRAP_ADMIN_EMAIL = (
  process.env.BOOTSTRAP_ADMIN_EMAIL || "yklam121159@gmail.com"
)
  .trim()
  .toLowerCase();

export const SESSION_MAX_AGE_SECONDS = (() => {
  const raw = process.env.SESSION_MAX_AGE_SECONDS;
  if (raw === undefined || raw === "") return 8 * 60 * 60; // Default 8-hour absolute cap
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 8 * 60 * 60;
})();

export let firebaseConfig = {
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

if (!admin.apps.length) {
  const projectId = firebaseConfig.projectId || "ai-studio-applet-webapp-fe633";
  admin.initializeApp({
    projectId,
  });
}

export const adminAuth = admin.auth();
export { admin };

export const getDb = () => {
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
    console.error(
      `Error initializing Firestore with databaseId ${dbId}, falling back to default`,
      e,
    );
  }
  return getFirestore();
};

export const isVerifiedBootstrapAdmin = (
  decodedToken: admin.auth.DecodedIdToken,
): boolean => {
  const email = decodedToken.email?.toLowerCase() || "";
  const emailVerified =
    decodedToken.email_verified === true ||
    decodedToken.firebase?.sign_in_provider === "google.com";
  return Boolean(
    BOOTSTRAP_ADMIN_EMAIL && email === BOOTSTRAP_ADMIN_EMAIL && emailVerified,
  );
};

export const isIdentityToolkitLimitationError = (err: any): boolean => {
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
