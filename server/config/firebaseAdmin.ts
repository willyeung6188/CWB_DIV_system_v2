import fs from "fs";
import path from "path";
import { getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getMessaging, type Messaging } from "firebase-admin/messaging";
import { recordServerDiagnosticEvent } from "../utils/diagnostics.ts";

interface FirebaseAppletConfig {
  projectId: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

const DEFAULT_PROJECT_ID = "ai-studio-applet-webapp-fe633";
const DEFAULT_DATABASE_ID = "ai-studio-b7101f9b-df7d-4117-b4fb-198efe8332cc";

export const BOOTSTRAP_ADMIN_EMAIL = (
  process.env.BOOTSTRAP_ADMIN_EMAIL || "yklam121159@gmail.com"
)
  .trim()
  .toLowerCase();

let cachedConfig: FirebaseAppletConfig | null = null;
let cachedApp: App | null = null;
let cachedDb: Firestore | null = null;

export const getFirebaseConfig = (): FirebaseAppletConfig => {
  if (cachedConfig) return cachedConfig;

  let fileConfig: Partial<FirebaseAppletConfig> = {};
  try {
    const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(configPath)) {
      fileConfig = JSON.parse(fs.readFileSync(configPath, "utf8")) as Partial<FirebaseAppletConfig>;
    }
  } catch (err: any) {
    recordServerDiagnosticEvent({
      level: "warn",
      category: "firebase-config",
      message: `Failed reading firebase-applet-config.json: ${err?.message || "unknown"}`,
    });
  }

  cachedConfig = {
    projectId: (
      process.env.FIREBASE_PROJECT_ID ||
      fileConfig.projectId ||
      DEFAULT_PROJECT_ID
    ).trim(),
    apiKey: (process.env.FIREBASE_API_KEY || fileConfig.apiKey || "").trim(),
    authDomain: (process.env.FIREBASE_AUTH_DOMAIN || fileConfig.authDomain || "").trim(),
    firestoreDatabaseId: (
      process.env.FIREBASE_DATABASE_ID ||
      fileConfig.firestoreDatabaseId ||
      DEFAULT_DATABASE_ID
    ).trim(),
    appId: fileConfig.appId,
    storageBucket: fileConfig.storageBucket,
    messagingSenderId: fileConfig.messagingSenderId,
  };

  return cachedConfig;
};

export const getAdminApp = (): App => {
  if (cachedApp) return cachedApp;

  const existing = getApps();
  if (existing.length > 0) {
    cachedApp = existing[0];
    return cachedApp;
  }

  const config = getFirebaseConfig();
  cachedApp = initializeApp({
    projectId: config.projectId,
  });
  return cachedApp;
};

export const getAdminAuth = (): Auth => {
  return getAuth(getAdminApp());
};

export const getAdminDb = (): Firestore => {
  if (cachedDb) return cachedDb;
  const config = getFirebaseConfig();
  const app = getAdminApp();
  cachedDb = config.firestoreDatabaseId
    ? getFirestore(app, config.firestoreDatabaseId)
    : getFirestore(app);
  return cachedDb;
};

export const getAdminMessaging = (): Messaging => {
  return getMessaging(getAdminApp());
};

export const probeFirestoreAdmin = async (): Promise<{
  ok: boolean;
  latencyMs: number;
  error?: string;
}> => {
  const start = Date.now();
  try {
    const db = getAdminDb();
    await db.collection("users").limit(1).get();
    return {
      ok: true,
      latencyMs: Date.now() - start,
    };
  } catch (err: any) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err?.message || "Firestore connection failed",
    };
  }
};
