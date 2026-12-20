// CWB Division Equipment & Duty System - Firebase Cloud Messaging Service Worker
// Registered under scope "/firebase-cloud-messaging-push-scope" so it coexists cleanly
// with the app's offline cache service worker (/sw.js at scope "/").
// Public Firebase Web config only — NEVER put service account private keys here.

importScripts("https://www.gstatic.com/firebasejs/12.11.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/12.11.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyAFK3jFouFxM8fM5UJtwsJjVEF0wOEesJw",
  authDomain: "ai-studio-applet-webapp-fe633.firebaseapp.com",
  projectId: "ai-studio-applet-webapp-fe633",
  storageBucket: "ai-studio-applet-webapp-fe633.firebasestorage.app",
  messagingSenderId: "64492759442",
  appId: "1:64492759442:web:d0389676199e98b7cfb94b",
});

const messaging = firebase.messaging();

// Handle background push messages (supports data-only & notification payloads)
messaging.onBackgroundMessage((payload) => {
  const notif = (payload && payload.notification) || {};
  const data = (payload && payload.data) || {};

  const title = data.title || notif.title || "銅鑼灣支隊 - 系統通知";
  const body = data.body || notif.body || "您有新的值勤或裝備通知。";
  const url = data.url || "/?tab=duties";
  const tab = data.tab || "duties";
  const tag = data.tag || "cwb-div-push";

  return self.registration.showNotification(title, {
    body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag,
    renotify: true,
    data: { url, tab },
  });
});

// Handle notification click: focus existing PWA/tab and navigate, or open a new window
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const rawUrl = (event.notification.data && event.notification.data.url) || "/?tab=duties";
  const tab = (event.notification.data && event.notification.data.tab) || "duties";

  let targetUrl;
  try {
    const resolved = new URL(rawUrl, self.location.origin);
    targetUrl =
      resolved.origin === self.location.origin
        ? resolved.href
        : `${self.location.origin}/?tab=duties`;
  } catch {
    targetUrl = `${self.location.origin}/?tab=duties`;
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            client.postMessage({
              type: "PUSH_NAVIGATE",
              url: targetUrl,
              tab,
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});
