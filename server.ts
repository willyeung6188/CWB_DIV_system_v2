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

// Google Sheets Configuration
const SPREADSHEET_ID = process.env.GOOGLE_SHEETS_ID || '11tetZ1bqkXV6qmd8AF935Om0E7tE23RLhaQ8vZ93FN4';
const GOOGLE_SERVICE_ACCOUNT_EMAIL = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
const GOOGLE_PRIVATE_KEY = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n');

const sheets = google.sheets('v4');

const getSheetsClient = async () => {
  if (!GOOGLE_SERVICE_ACCOUNT_EMAIL || !GOOGLE_PRIVATE_KEY) {
    console.warn('Google Sheets credentials missing. Backup disabled.');
    return null;
  }

  const auth = new google.auth.JWT({
    email: GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: GOOGLE_PRIVATE_KEY,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });

  await auth.authorize();
  return auth;
};

async function appendToSheet(values: any[], sheetName: string = 'Sheet1') {
  const auth = await getSheetsClient();
  if (!auth) return;

  try {
    await sheets.spreadsheets.values.append({
      auth,
      spreadsheetId: SPREADSHEET_ID,
      range: `${sheetName}!A:Z`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [values],
      },
    });
    console.log(`Successfully backed up to sheet: ${sheetName}`);
  } catch (error) {
    console.error('Error appending to Google Sheet:', error);
  }
}

/**
 * SECURITY BEST PRACTICE: Setting Environment Variables in Google Cloud Run
 * -------------------------------------------------------------------------
 * When deploying to Cloud Run, do not include sensitive keys in your source code or JSON files.
 * 1. Go to the Google Cloud Console -> Cloud Run.
 * 2. Select your service -> "EDIT & DEPLOY NEW REVISION".
 * 3. Go to the "Variables & Secrets" tab.
 * 4. Add the following environment variables:
 *    - FIREBASE_API_KEY
 *    - FIREBASE_AUTH_DOMAIN
 *    - FIREBASE_PROJECT_ID
 *    - FIREBASE_DATABASE_ID (Optional, if using a named database)
 *    - GEMINI_API_KEY
 * 5. Click "DEPLOY".
 */

// Prioritize environment variables for production, fallback to config file
let firebaseConfig = {
  apiKey: process.env.FIREBASE_API_KEY,
  authDomain: process.env.FIREBASE_AUTH_DOMAIN,
  projectId: process.env.FIREBASE_PROJECT_ID,
  databaseId: process.env.FIREBASE_DATABASE_ID,
};

// Load from config file if available and env vars are missing
const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
if (fs.existsSync(configPath)) {
  try {
    const fileConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    firebaseConfig = {
      apiKey: firebaseConfig.apiKey || fileConfig.apiKey,
      authDomain: firebaseConfig.authDomain || fileConfig.authDomain,
      projectId: firebaseConfig.projectId || fileConfig.projectId,
      databaseId: firebaseConfig.databaseId || fileConfig.firestoreDatabaseId,
    };
    console.log('Final Firebase Config:', {
      projectId: firebaseConfig.projectId,
      hasDatabaseId: !!firebaseConfig.databaseId,
      databaseId: firebaseConfig.databaseId
    });
  } catch (err) {
    console.error('Error loading firebase-applet-config.json:', err);
  }
}

// Initialize Firebase Admin
if (!admin.apps.length) {
  const projectId = firebaseConfig.projectId || 'ai-studio-applet-webapp-fe633';
  console.log('Initializing Firebase Admin with Project ID:', projectId);
  
  // Note: project 103055773509 is the host project for AI Studio and may lack Identity Toolkit API access.
  // We explicitly use the user-provided projectId to target their specific resources.
  admin.initializeApp({
    projectId: projectId,
  });
}

const auth = admin.auth();

// Gemini AI Setup
const getGeminiAI = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is missing");
  }
  return new GoogleGenAI({ apiKey });
};

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Helper to get Firestore instance
  const getDb = () => {
    // Prefer environment variable, then config file
    const dbId = process.env.FIREBASE_DATABASE_ID || (firebaseConfig.databaseId && firebaseConfig.databaseId !== '(default)' 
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

  // Middleware to verify Admin ID Token
  const verifyAdmin = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.log(`VerifyAdmin: Request to ${req.method} ${req.url}`);
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.warn('VerifyAdmin: Missing or invalid Authorization header');
      return res.status(401).json({ error: 'Unauthorized: Missing or invalid token' });
    }

    const idToken = authHeader.split('Bearer ')[1];
    
    if (!idToken || idToken === 'undefined' || idToken === 'null' || idToken.length < 10) {
      console.warn(`VerifyAdmin: Invalid ID token format. Token: ${idToken ? (idToken.substring(0, 10) + '...') : 'empty'}`);
      return res.status(401).json({ error: 'Unauthorized: Invalid token format' });
    }

    try {
      console.log('VerifyAdmin: Verifying ID Token...');
      const decodedToken = await auth.verifyIdToken(idToken);
      (req as any).user = decodedToken;
      
      const email = decodedToken.email?.toLowerCase();
      console.log('VerifyAdmin: Decoded Token Email:', email);
      console.log('VerifyAdmin: Decoded Token UID:', decodedToken.uid);

      const isBootstrapAdmin = email === 'yklam121159@gmail.com';
      
      if (isBootstrapAdmin) {
        console.log('VerifyAdmin: Bypass for Bootstrap Admin');
        return next();
      }

      const db = getDb();
      let userDoc;
      try {
        userDoc = await db.collection('users').doc(decodedToken.uid).get();
      } catch (err: any) {
        console.error('VerifyAdmin: Firestore read error:', err.message);
        return res.status(403).json({ error: 'Forbidden: Admin check failed. ' + err.message });
      }

      if (!userDoc || !userDoc.exists) {
        return res.status(403).json({ error: 'Forbidden: User profile not found' });
      }

      const userData = userDoc.data();
      if (userData?.role !== 'admin') {
        return res.status(403).json({ error: 'Forbidden: Admin access required' });
      }
      
      console.log('VerifyAdmin: Success');
      next();
    } catch (error: any) {
      console.error('VerifyAdmin Error Detail:', {
        name: error.name,
        code: error.code,
        message: error.message
      });
      res.status(403).json({ error: `Forbidden: Authentication failed. ${error.message}` });
    }
  };

  // Admin API: Disable User
  app.post("/api/admin/users/:uid/disable", verifyAdmin, async (req, res) => {
    const { uid } = req.params;
    console.log("正在處理的 UID (Disable):", uid);
    
    if (!uid || uid === 'undefined' || uid === 'null') {
      return res.status(400).json({ error: 'Invalid UID provided' });
    }

    try {
      // Try to disable in Auth (it might fail if current project has Identity Toolkit disabled)
      try {
        await auth.updateUser(uid, { disabled: true });
        await auth.revokeRefreshTokens(uid);
        console.log(`Successfully disabled UID ${uid} in Auth.`);
      } catch (authError: any) {
        const errorMsg = String(authError.message || '');
        const errorCode = String(authError.code || '');
        const errorStatus = String(authError.status || '');
        
        console.warn(`Auth Disable Warning for UID ${uid}:`, {
          message: errorMsg,
          code: errorCode,
          status: errorStatus
        });

        if (errorCode === 'auth/user-not-found') {
          console.log(`User ${uid} not found in Auth, skipping Auth disable.`);
        } else if (
          errorMsg.toUpperCase().includes('PERMISSION_DENIED') || 
          errorMsg.toUpperCase().includes('FORBIDDEN') ||
          errorMsg.includes('403') ||
          errorMsg.includes('Identity Toolkit API') ||
          errorCode.includes('permission-denied') || 
          errorCode.includes('403') ||
          errorCode === '7' ||
          errorStatus === '403' ||
          errorStatus === '7'
        ) {
          console.error(`Identity Toolkit API or Permission Issue for UID ${uid} (Disable):`, errorMsg);
          console.warn('Proceeding with Firestore-only disable.');
        } else {
          throw authError;
        }
      }
      
      // Always update Firestore
      const db = getDb();
      const userRef = db.collection('users').doc(uid);
      
      try {
        const userDoc = await userRef.get();
        if (userDoc.exists) {
          await userRef.update({ disabled: true });
        } else {
          // Fallback: If not found by document ID, try finding by email
          let emailToSearch = '';
          try {
            const userAuth = await auth.getUser(uid);
            emailToSearch = userAuth.email || '';
          } catch (e: any) {
            if (uid.includes('@')) {
              emailToSearch = uid;
            }
          }
          
          if (emailToSearch) {
            const emailQuery = await db.collection('users').where('email', '==', emailToSearch).get();
            if (!emailQuery.empty) {
              await emailQuery.docs[0].ref.update({ disabled: true });
            }
          }
        }
      } catch (dbError: any) {
        console.error(`Firestore update failed for UID ${uid} (Disable):`, dbError);
        throw new Error(`Firestore Permission Issue: ${dbError.message}`);
      }
      
      res.json({ message: 'User disabled successfully' });
    } catch (error: any) {
      console.error('Error disabling user (Final Catch):', error);
      res.status(500).json({ error: `Failed to disable user: ${error.message}` });
    }
  });

  // Admin API: Enable User
  app.post("/api/admin/users/:uid/enable", verifyAdmin, async (req, res) => {
    const { uid } = req.params;
    console.log("正在處理的 UID (Enable):", uid);

    if (!uid || uid === 'undefined' || uid === 'null') {
      return res.status(400).json({ error: 'Invalid UID provided' });
    }

    try {
      // Try to enable in Auth
      try {
        await auth.updateUser(uid, { disabled: false });
        console.log(`Successfully enabled UID ${uid} in Auth.`);
      } catch (authError: any) {
        const errorMsg = String(authError.message || '');
        const errorCode = String(authError.code || '');
        const errorStatus = String(authError.status || '');
        
        console.warn(`Auth Enable Warning for UID ${uid}:`, {
          message: errorMsg,
          code: errorCode,
          status: errorStatus
        });

        if (errorCode === 'auth/user-not-found') {
          console.log(`User ${uid} not found in Auth, skipping Auth enable.`);
        } else if (
          errorMsg.toUpperCase().includes('PERMISSION_DENIED') || 
          errorMsg.toUpperCase().includes('FORBIDDEN') ||
          errorMsg.includes('403') ||
          errorMsg.includes('Identity Toolkit API') ||
          errorCode.includes('permission-denied') || 
          errorCode.includes('403') ||
          errorCode === '7' ||
          errorStatus === '403' ||
          errorStatus === '7'
        ) {
          console.error(`Identity Toolkit API or Permission Issue for UID ${uid} (Enable):`, errorMsg);
          console.warn('Proceeding with Firestore-only enable.');
        } else {
          throw authError;
        }
      }
      
      // Always update Firestore
      const db = getDb();
      const userRef = db.collection('users').doc(uid);
      
      try {
        const userDoc = await userRef.get();
        if (userDoc.exists) {
          await userRef.update({ disabled: false });
        } else {
          // Fallback: If not found by document ID, try finding by email
          let emailToSearch = '';
          try {
            const userAuth = await auth.getUser(uid);
            emailToSearch = userAuth.email || '';
          } catch (e: any) {
            if (uid.includes('@')) {
              emailToSearch = uid;
            }
          }
          
          if (emailToSearch) {
            const emailQuery = await db.collection('users').where('email', '==', emailToSearch).get();
            if (!emailQuery.empty) {
              await emailQuery.docs[0].ref.update({ disabled: false });
            }
          }
        }
      } catch (dbError: any) {
        console.error(`Firestore update failed for UID ${uid} (Enable):`, dbError);
        throw new Error(`Firestore Permission Issue: ${dbError.message}`);
      }
      
      res.json({ message: 'User enabled successfully' });
    } catch (error: any) {
      console.error('Error enabling user (Final Catch):', error);
      res.status(500).json({ error: `Failed to enable user: ${error.message}` });
    }
  });

  // Gemini API Chat Endpoint
  app.post("/api/chat", async (req, res) => {
    try {
      const { message } = req.body;
      if (!message) {
        return res.status(400).json({ error: "Message is required" });
      }

      const ai = getGeminiAI();
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: message,
      });

      res.json({ reply: response.text });
    } catch (error: any) {
      console.error("Gemini API Error:", error);
      res.status(500).json({ error: error.message || "Internal Server Error" });
    }
  });

  // Google Sheets Backup Endpoint
  app.post("/api/backup/sheets", async (req, res) => {
    try {
      const { values, sheetName } = req.body;
      if (!values || !Array.isArray(values)) {
        return res.status(400).json({ error: "Values array is required" });
      }

      await appendToSheet(values, sheetName || 'Records');
      res.json({ success: true });
    } catch (error: any) {
      console.error("Backup Error:", error);
      res.status(500).json({ error: error.message || "Internal Server Error" });
    }
  });

  // Helper to verify any authenticated Firebase user
  const verifyAnyUser = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.log(`VerifyAnyUser: Request to ${req.method} ${req.url}`);
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.warn('VerifyAnyUser: Missing or invalid Authorization header');
      return res.status(401).json({ error: 'Unauthorized: Missing or invalid token' });
    }

    const idToken = authHeader.split('Bearer ')[1];
    if (!idToken || idToken === 'undefined' || idToken === 'null' || idToken.length < 10) {
      return res.status(401).json({ error: 'Unauthorized: Invalid token format' });
    }

    try {
      const decodedToken = await auth.verifyIdToken(idToken);
      (req as any).user = decodedToken;
      next();
    } catch (error: any) {
      console.error('VerifyAnyUser Error:', error.message);
      res.status(401).json({ error: `Unauthorized: Authentication failed. ${error.message}` });
    }
  };

  // Function to send Telegram Message via Bot API
  async function sendTelegramMessage(text: string) {
    const rawToken = process.env.TELEGRAM_BOT_TOKEN;
    const rawChatId = process.env.TELEGRAM_CHAT_ID;

    if (!rawToken || !rawChatId) {
      console.warn('Telegram API Configuration missing. Notification skipped.');
      return;
    }

    // Advanced Robust Sanitization to prevent Telegram 404 / Bad Request errors
    let cleanToken = rawToken.trim();
    if ((cleanToken.startsWith('"') && cleanToken.endsWith('"')) || (cleanToken.startsWith("'") && cleanToken.endsWith("'"))) {
      cleanToken = cleanToken.slice(1, -1).trim();
    }
    // Extract token in case a full Telegram URL was accidentally pasted
    if (cleanToken.includes("api.telegram.org/bot")) {
      const parts = cleanToken.split("api.telegram.org/bot");
      if (parts.length > 1) {
        cleanToken = parts[1].split("/")[0].trim();
      }
    } else if (cleanToken.includes("/bot")) {
      const parts = cleanToken.split("/bot");
      if (parts.length > 1) {
        cleanToken = parts[1].split("/")[0].trim();
      }
    }
    // Strip "bot" prefix if it was included in the environment variable (since we prepend "bot" in the URL)
    if (cleanToken.toLowerCase().startsWith("bot")) {
      cleanToken = cleanToken.slice(3).trim();
    }

    let cleanChatId = rawChatId.trim();
    if ((cleanChatId.startsWith('"') && cleanChatId.endsWith('"')) || (cleanChatId.startsWith("'") && cleanChatId.endsWith("'"))) {
      cleanChatId = cleanChatId.slice(1, -1).trim();
    }

    if (!cleanToken || !cleanChatId) {
      console.warn('Telegram API configuration is empty post-sanitization. Notification skipped.');
      return;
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
        const errText = await response.text();
        console.error(`Telegram API error: ${response.status} ${errText}`);
      } else {
        console.log('Telegram notification sent successfully.');
      }
    } catch (error) {
      console.error('Error sending Telegram message:', error);
    }
  }

  // Helper to get reconciled borrowed equipment (combines equipment status with active borrow records)
  // Guarantees exchanged equipment and newly assigned borrowers are accurately included
  async function getReconciledBorrowedItems() {
    const db = getDb();
    const borrowedMap = new Map<string, any>();

    // 1. Fetch from equipment collection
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

    // 2. Fetch from active records collection (ensures exchanged, extended, or newly recorded items are never omitted)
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
        } else {
          // If record is an exchange or has receiver info, update with latest active record data
          if (r.isExchange || !existing.currentBorrowerName || existing.currentBorrowerName === "未知借用人") {
            if (r.borrowerName) existing.currentBorrowerName = r.borrowerName;
            if (r.rank) existing.currentBorrowerRank = r.rank;
            if (r.memberNumber) existing.currentBorrowerMemberNumber = r.memberNumber;
            if (r.dutyDate) existing.currentBorrowerDutyDate = r.dutyDate;
            if (r.dutyMatter) existing.currentBorrowerDutyMatter = r.dutyMatter;
          }
        }
      });
    } catch (e: any) {
      console.error("Error querying active records for daily summary:", e.message);
    }

    return Array.from(borrowedMap.values());
  }

  // Generates and optionally sends the Telegram daily summary
  async function sendDailyBorrowedSummary(forceSend: boolean = false) {
    const borrowedItems = await getReconciledBorrowedItems();
    const timeStr = new Date().toLocaleDateString("zh-HK", { timeZone: "Asia/Hong_Kong" });

    if (borrowedItems.length === 0) {
      const emptyMsg = `<b>📋 銅鑼灣支隊 - 每日借出裝備報告 (${timeStr})</b>\n\n現時沒有借出的裝備。`;
      if (forceSend) {
        await sendTelegramMessage(emptyMsg);
      }
      return { count: 0, message: emptyMsg };
    }

    let msg = `<b>📋 銅鑼灣支隊 - 每日借出裝備報告 (${timeStr})</b>\n\n`;
    msg += `<b>現時共借出 ${borrowedItems.length} 項裝備：</b>\n`;

    borrowedItems.forEach((item: any, idx: number) => {
      const rank = item.currentBorrowerRank ? `[${item.currentBorrowerRank.toUpperCase()}] ` : "";
      const num = item.currentBorrowerMemberNumber ? `(${item.currentBorrowerMemberNumber})` : "";
      const name = item.currentBorrowerName || "未知借用人";
      const dutyDate = item.currentBorrowerDutyDate || "未填寫";
      const dutyMatter = item.currentBorrowerDutyMatter ? ` (${item.currentBorrowerDutyMatter})` : "";
      msg += `\n${idx + 1}. <b>${item.name}</b> [${item.equipmentCode || item.id}]\n`;
      msg += `   👤 借用人: ${name} ${rank}${num}\n`.trim() + "\n";
      msg += `   📅 值勤日期: ${dutyDate}${dutyMatter}\n`;
    });

    if (forceSend) {
      await sendTelegramMessage(msg);
    }
    return { count: borrowedItems.length, message: msg };
  }

  // Automated Daily Morning Telegram Schedule (Asia/Hong_Kong timezone: runs at 08:30 HKT every day)
  let lastDailyReportSentDate = "";
  setInterval(async () => {
    try {
      const now = new Date();
      const hkTimeStr = now.toLocaleString("en-US", { timeZone: "Asia/Hong_Kong" });
      const hkDate = new Date(hkTimeStr);
      const todayDateStr = hkDate.toISOString().split("T")[0];
      const hours = hkDate.getHours();
      const minutes = hkDate.getMinutes();

      // Automatically trigger morning report between 08:30 and 08:35 HKT once per day
      if (hours === 8 && minutes >= 30 && minutes <= 35 && lastDailyReportSentDate !== todayDateStr) {
        lastDailyReportSentDate = todayDateStr;
        console.log(`[Cron] Triggering daily morning Telegram summary for ${todayDateStr} at ${hours}:${minutes} HKT...`);
        await sendDailyBorrowedSummary(true);
      }
    } catch (cronErr) {
      console.error("[Cron] Daily morning summary check error:", cronErr);
    }
  }, 60 * 1000);

  // Daily Borrowed Equipment Summary Endpoint (can be called by Cloud Scheduler, cron, or admin dashboard)
  app.get("/api/cron/daily-borrowed-summary", async (req, res) => {
    try {
      const shouldSend = req.query.send !== "false"; // Default to send unless explicitly send=false
      const result = await sendDailyBorrowedSummary(shouldSend);
      res.json({ success: true, count: result.count, message: result.message, sent: shouldSend });
    } catch (err: any) {
      console.error("Daily summary error:", err);
      res.status(500).json({ error: err.message || "Failed to generate daily summary" });
    }
  });

  // Issue Feedback Collection Endpoint
  app.post("/api/report-issue", verifyAnyUser, async (req, res) => {
    try {
      const { issueId, category, title, description, userProfile } = req.body;
      const uid = (req as any).user.uid;

      if (!title || !description) {
        return res.status(400).json({ error: "Title and description are required" });
      }

      const db = getDb();
      let finalIssueId = issueId || "";
      let storedInFirestore = false;

      // Wrap Firestore write in a resilient try-catch fail-safe block.
      // This allows the app to succeed even if the backend environment's service action
      // doesn't have sufficient IAM credentials to write to Firestore, since the client has
      // already securely written to it.
      try {
        const issueRef = db.collection('issues').doc(finalIssueId || undefined);
        finalIssueId = issueRef.id;

        const docSnap = await issueRef.get();
        if (!docSnap.exists) {
          const issueData = {
            id: finalIssueId,
            userId: uid,
            category: category || 'other',
            title,
            description,
            displayName: userProfile?.displayName || 'Anonymous',
            email: userProfile?.email || (req as any).user.email || '',
            memberNumber: userProfile?.memberNumber || '',
            rank: userProfile?.rank || '',
            status: 'pending',
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
          };

          await issueRef.set(issueData);
          console.log(`Issue stored in Firestore by server. ID: ${finalIssueId}`);
        } else {
          console.log(`Issue document ${finalIssueId} already stored by client. Skipping server write.`);
        }
        storedInFirestore = true;
      } catch (firestoreError: any) {
        console.warn(`[Fail-Safe] Backend Firestore write failed/skipped:`, firestoreError.message || firestoreError);
        console.log(`Resiliently proceeding to send Telegram message as the client has already persisted this issue.`);
      }

      // 2. Format Telegram Notification Message
      const timeStr = new Date().toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' });
      const categoryLabel = 
        category === 'bug' ? '🔴 系統故障 (Bug)' : 
        category === 'suggest' ? '💡 改善建議' : '❓ 其他問題';

      const telegramMsg = [
        `<b>⚠️ 系統收到新的問題回報!</b>\n`,
        `<b>👤 回報者:</b> ${userProfile?.rank ? `[${userProfile?.rank}] ` : ''}${userProfile?.displayName || 'Anonymous'} (${userProfile?.memberNumber || '無編號'})`,
        `<b>📧 電子郵件:</b> ${userProfile?.email || (req as any).user.email || '無'}`,
        `<b>📁 問題類型:</b> ${categoryLabel}`,
        `<b>📋 主題:</b> ${title}\n`,
        `<b>📝 描述:</b>`,
        `${description}\n`,
        `<i>🕒 時間: ${timeStr} (HKT)</i>`
      ].join('\n');

      // 3. Send Telegram notification asynchronously
      await sendTelegramMessage(telegramMsg);

      res.json({ success: true, issueId: finalIssueId });
    } catch (error: any) {
      console.error("Report Issue API Error:", error);
      res.status(500).json({ error: error.message || "Internal Server Error" });
    }
  });

  // Equipment Action Result Email Notification Helpers (Resend API)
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

  const stripOuterQuotes = (input: unknown): string => {
    let str = String(input ?? "").trim();
    while (
      str.length >= 2 &&
      ((str.startsWith('"') && str.endsWith('"')) ||
        (str.startsWith("'") && str.endsWith("'")))
    ) {
      // Keep `"Display Name" <email@domain>` intact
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

  const normalizeFromAddress = (input: string): { formatted: string; bareEmail: string; dotFreeFormatted: string } => {
    const cleaned = stripOuterQuotes(input).replace(/[\r\n]+/g, " ").trim();
    const angleMatch = cleaned.match(/^(.*?)<([^<>]+)>$/);
    if (angleMatch) {
      const rawName = angleMatch[1].trim().replace(/^["']+|["']+$/g, "").replace(/"/g, "").trim();
      const emailPart = angleMatch[2].trim();
      if (isValidEmailAddress(emailPart)) {
        if (!rawName) {
          return { formatted: emailPart, bareEmail: emailPart, dotFreeFormatted: emailPart };
        }
        // RFC 5322: quote display names containing periods or special punctuation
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

  const DEFAULT_RESEND_FROM = '"CWB Div. - WILL.K.L.YEUNG" <cwbdiv_cpl_4821_@cwbambequip.app>';
  const DEFAULT_RESEND_CC = ["yklam121159@gmail.com"];

  app.post("/api/equipment/notify-email", verifyAnyUser, async (req, res) => {
    try {
      const {
        actionType,
        recipientEmail,
        extraCcEmails,
        actorName,
        actorRank,
        actorMemberNumber,
        previousHolder,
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

      const cleanRecipient = extractCleanEmail(recipientEmail);
      if (!cleanRecipient) {
        return res.status(400).json({ error: "A valid recipientEmail is required" });
      }

      if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
        return res.status(400).json({ error: "Items array (1-50 items) is required" });
      }

      const cleanResendKey = stripOuterQuotes(process.env.RESEND_API_KEY || "");

      if (!cleanResendKey) {
        console.warn("RESEND_API_KEY is not configured. Equipment result email skipped.");
        return res.json({
          success: true,
          sent: false,
          configured: false,
          recipient: cleanRecipient,
          message: "RESEND_API_KEY is not configured on the server.",
        });
      }

      const fromNormalized = normalizeFromAddress(process.env.RESEND_FROM_EMAIL || DEFAULT_RESEND_FROM);

      // Build deduplicated CC list (configured defaults + optional extra CCs, excluding primary recipient)
      const envCcRaw = stripOuterQuotes(process.env.RESEND_CC_EMAILS || "");
      const parsedEnvCc = envCcRaw
        ? envCcRaw.split(/[,;]+/).map(extractCleanEmail).filter(Boolean)
        : [];
      const baseCcList = parsedEnvCc.length > 0 ? parsedEnvCc : DEFAULT_RESEND_CC;

      const extraCcList = Array.isArray(extraCcEmails)
        ? extraCcEmails.slice(0, 10).map(extractCleanEmail).filter(Boolean)
        : [];

      const ccSet = new Set<string>();
      const ccList: string[] = [];
      for (const cc of [...baseCcList, ...extraCcList]) {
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

      const cleanActorName = sanitizeSingleLine(actorName || "Member", 120);
      const cleanActorRank = sanitizeSingleLine(actorRank, 30).toUpperCase();
      const cleanActorMemberNo = sanitizeSingleLine(actorMemberNumber, 30);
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

      // Automatic recovery for Resend 422 format validation issues on `from` or `cc`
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
          if (fallbackBaseCc.length > 0 && extraCcList.length > 0) {
            retryPayload.cc = fallbackBaseCc;
          } else {
            delete retryPayload.cc;
          }
          ({ resp: resendResp, data: resendData } = await sendViaResend(retryPayload));
        }
      }

      if (!resendResp.ok) {
        const detailMsg = String(resendData?.message || resendData?.name || `Status ${resendResp.status}`);
        console.warn(`Resend API rejected email (${resendResp.status}): ${detailMsg} [to=${cleanRecipient}, ccCount=${ccList.length}]`);
        return res.json({
          success: false,
          sent: false,
          configured: true,
          recipient: cleanRecipient,
          statusCode: resendResp.status,
          error: detailMsg,
        });
      }

      console.log(`Equipment result email (${actionType}) sent via Resend to ${cleanRecipient}. ID: ${resendData?.id || "n/a"}`);
      res.json({
        success: true,
        sent: true,
        configured: true,
        recipient: cleanRecipient,
        emailId: resendData?.id || null,
      });
    } catch (error: any) {
      console.error("Equipment Notify Email Error:", error);
      res.status(500).json({
        success: false,
        sent: false,
        configured: true,
        error: error.message || "Failed to send equipment notification email",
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
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
