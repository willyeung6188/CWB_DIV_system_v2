# PWA + Firebase Cloud Messaging (FCM) Web Push 設定及實測指南

本文件說明如何為「銅鑼灣支隊管理系統」啟用無伺服器手機推播通知（配合 **Google AI Studio** 靜態部署，專案 ID：`ai-studio-applet-webapp-fe633`，具名 Firestore 資料庫：`ai-studio-b7101f9b-df7d-4117-b4fb-198efe8332cc`）。

---

## 一、申請並設定 Web Push Certificates (VAPID Key)

1. 前往 [Firebase Console](https://console.firebase.google.com/project/ai-studio-applet-webapp-fe633/settings/cloudmessaging)
2. 左側選單：**專案設定（齒輪圖示 Project Settings）** → 切換至 **Cloud Messaging** 分頁
3. 向下捲動至 **Web 設定（Web configuration）** → **Web 推播憑證（Web Push certificates）**
4. 點按 **「產生金鑰組（Generate key pair）」**
5. 複製產生的公開金鑰字串（`BP...` 開頭，這屬於**公開**設定，不是私鑰）
6. 在 **Google AI Studio / 本機 `.env`** 加入環境變數：
   ```env
   VITE_FIREBASE_VAPID_KEY=你複製的VAPID公開金鑰
   ```
7. 重新建置／重新部署前端網站即可生效。

---

## 二、後端觸發方式 A：Firebase Cloud Functions v2（推薦自動化）

已預先建立範例程式碼於 `functions/src/index.ts`，包含：
- `onDutyAssignedNotify`：監聽 `duties/{dutyId}`，新加入的值勤隊員即時收到推播。
- `onDutyRequestReviewedNotify`：監聽 `duty_requests/{requestId}`，當更請求被**接受／拒絕（附原因）**時即時通知該隊員。
- `sendTestPushNotification`：供登入用戶測試自己裝置推播。
- 自動偵測 `UNREGISTERED` / `INVALID` Token 並從 `push_tokens` 刪除。

> ⚠️ **注意**：部署 Cloud Functions v2 需把 Firebase 專案升級至 **Blaze（隨付隨用）方案**（每月有免費額度）。

部署指令（於 `CWB_DIV_system/` 目錄執行）：
```bash
cd functions
npm install
npm run build
cd ..
npx -y firebase-tools@latest deploy --only functions --project ai-studio-applet-webapp-fe633
```

---

## 三、後端觸發方式 B：Google Apps Script（暫不啟用 Cloud Functions 的替代方案）

如暫時不想升級 Blaze 啟用 Cloud Functions，可直接把以下程式碼貼到你現有的 **Google Apps Script**（`專案設定 > 指令碼屬性 Script Properties` 加入服務帳號私鑰資訊）：

- `SA_CLIENT_EMAIL`：Firebase Admin Service Account `client_email`
- `SA_PRIVATE_KEY`：Firebase Admin Service Account `private_key`（保留 `\n`）

> ⚠️ **安全提醒**：私鑰只可放在 Google Apps Script 的「指令碼屬性（Script Properties）」，**切勿貼進 React 前端程式碼或 GitHub**。

```javascript
const PROJECT_ID = "ai-studio-applet-webapp-fe633";
const DATABASE_ID = "ai-studio-b7101f9b-df7d-4117-b4fb-198efe8332cc";

/**
 * 透過 Service Account 產生 Google OAuth2 Access Token（支援 Firestore REST + FCM HTTP v1）
 */
function getGoogleAccessToken_() {
  const props = PropertiesService.getScriptProperties();
  const clientEmail = props.getProperty("SA_CLIENT_EMAIL");
  const privateKey = (props.getProperty("SA_PRIVATE_KEY") || "").replace(/\\n/g, "\n");

  const now = Math.floor(Date.now() / 1000);
  const header = Utilities.base64EncodeWebSafe(JSON.stringify({ alg: "RS256", typ: "JWT" })).replace(/=+$/, "");
  const claim = Utilities.base64EncodeWebSafe(
    JSON.stringify({
      iss: clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    }),
  ).replace(/=+$/, "");

  const signatureInput = header + "." + claim;
  const sigBytes = Utilities.computeRsaSha256Signature(signatureInput, privateKey);
  const signature = Utilities.base64EncodeWebSafe(sigBytes).replace(/=+$/, "");
  const jwt = signatureInput + "." + signature;

  const res = UrlFetchApp.fetch("https://oauth2.googleapis.com/token", {
    method: "post",
    payload: {
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    },
    muteHttpExceptions: true,
  });

  const data = JSON.parse(res.getContentText());
  if (!data.access_token) {
    throw new Error("OAuth2 Token 取得失敗：" + res.getContentText());
  }
  return data.access_token;
}

/**
 * 發送 FCM Web Push 通知給指定 userId（自動讀取具名資料庫 push_tokens 並清除失效 token）
 */
function sendPushToUser(userId, title, body, url, tab) {
  const accessToken = getGoogleAccessToken_();
  const baseDbUrl =
    "https://firestore.googleapis.com/v1/projects/" +
    PROJECT_ID +
    "/databases/" +
    DATABASE_ID +
    "/documents";

  const queryRes = UrlFetchApp.fetch(baseDbUrl + ":runQuery", {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + accessToken },
    payload: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "push_tokens" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "userId" },
            op: "EQUAL",
            value: { stringValue: userId },
          },
        },
      },
    }),
    muteHttpExceptions: true,
  });

  const rows = JSON.parse(queryRes.getContentText());
  const fcmUrl = "https://fcm.googleapis.com/v1/projects/" + PROJECT_ID + "/messages:send";

  rows.forEach(function (row) {
    if (!row.document || !row.document.fields || !row.document.fields.fcmToken) return;
    const token = row.document.fields.fcmToken.stringValue;
    const docName = row.document.name;

    const sendRes = UrlFetchApp.fetch(fcmUrl, {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + accessToken },
      payload: JSON.stringify({
        message: {
          token: token,
          data: {
            title: String(title),
            body: String(body),
            url: String(url || "/?tab=duties"),
            tab: String(tab || "duties"),
            tag: "cwb-div-gas",
          },
          webpush: {
            headers: { Urgency: "high" },
          },
        },
      }),
      muteHttpExceptions: true,
    });

    const code = sendRes.getResponseCode();
    if (code === 404 || code === 400) {
      const errText = sendRes.getContentText();
      if (errText.indexOf("UNREGISTERED") !== -1 || errText.indexOf("INVALID_ARGUMENT") !== -1) {
        UrlFetchApp.fetch("https://firestore.googleapis.com/v1/" + docName, {
          method: "delete",
          headers: { Authorization: "Bearer " + accessToken },
          muteHttpExceptions: true,
        });
      }
    }
  });
}

/**
 * 測試函式：把 USER_UID 換成你在 Firestore users 集合中的 uid 後直接執行
 */
function testSendPushFromGas() {
  sendPushToUser(
    "USER_UID",
    "銅鑼灣支隊 - GAS 測試通知",
    "您的手機推播通道已運作正常！",
    "/?tab=duties",
    "duties"
  );
}
```

---

## 四、部署至 Google AI Studio 後實測步驟

### 事前準備
1. 確保已設定 `VITE_FIREBASE_VAPID_KEY` 並重新部署到 **Google AI Studio**（必須為 `https://` 網址）。
2. 確保 Firestore 安全規則已部署（包含 `push_tokens` 集合）。
3. 開啟 Firebase Console → **Authentication** → **Settings** → **Authorized domains**，確認 AI Studio 部署網域已加入白名單。

### iPhone / iPad 實測（需 iOS / iPadOS 16.4 或以上）
1. 用 **Safari**（不要用 Chrome 或內建瀏覽器）打開已部署的 HTTPS 網址並登入帳號。
2. 頁面會顯示藍色提示：**「請先點按 Safari 下方「分享」→「加入主畫面」…」**
3. 點按 Safari 下方「**分享**」圖示 → 選擇 **「加入主畫面」** → 點按「**新增**」。
4. 關閉 Safari，**從主畫面新圖示開啟 App**（此時會進入 `standalone` 模式）。
5. 到「值勤安排」頁面或左側選單底部，點按 **「開啟手機通知」** → 系統彈出通知權限時按 **「允許」**。
6. 檢查 Firestore 的 `push_tokens` 集合，應出現一筆 `deviceType: "ios-pwa"` 的文件。
7. 將 App 退到背景／鎖屏，然後觸發值勤指派、當更請求批核，或執行 `sendTestPushNotification` / `testSendPushFromGas()`，確認收到鎖屏通知，且點擊後會跳轉到「值勤安排」頁面。

### Android 實測（Chrome）
1. 用 **Chrome** 打開已部署的 HTTPS 網址並登入帳號（可選擇直接啟用，或安裝至主畫面後以 PWA 模式啟用）。
2. 到「值勤安排」頁面或左側選單底部，點按 **「開啟手機通知」** → 按 **「允許」**。
3. 檢查 Firestore 的 `push_tokens` 集合，應出現一筆 `deviceType: "android-pwa"` 或 `"android-web"` 的文件。
4. 將 Chrome 退到背景／關閉分頁後觸發測試推播，確認收到系統通知並可點擊跳轉至對應頁面。
