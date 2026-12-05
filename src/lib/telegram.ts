import { auth } from "../firebase";
import { recordClientDiagnostic } from "./clientDiagnostics";

export type TelegramEventType =
  | "borrow"
  | "return"
  | "extend"
  | "exchange"
  | "uniform"
  | "daily_summary";

/**
 * Dispatches structured Telegram notifications through the authenticated backend API.
 * Never exposes TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID in client-side bundles.
 */
export async function sendTelegramEvent(
  eventType: TelegramEventType,
  payload: Record<string, unknown> = {},
): Promise<{ success: boolean; sent: boolean; configured?: boolean; count?: number }> {
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) {
      recordClientDiagnostic({
        level: "warn",
        category: "telegram",
        message: `Telegram (${eventType}) skipped: missing Firebase ID token`,
      });
      return { success: false, sent: false };
    }

    const response = await fetch("/api/notifications/telegram", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ eventType, payload }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      console.warn(`Telegram notification API returned ${response.status}`);
      recordClientDiagnostic({
        level: "warn",
        category: "telegram",
        message: `Telegram (${eventType}) HTTP ${response.status}: ${errData?.error || "failed"}`,
      });
      return { success: false, sent: false };
    }

    const data = await response.json().catch(() => ({}));
    if (!data.sent) {
      recordClientDiagnostic({
        level: "warn",
        category: "telegram",
        message: `Telegram (${eventType}) not delivered (configured=${String(data.configured ?? "unknown")})`,
      });
    }
    return {
      success: Boolean(data.success),
      sent: Boolean(data.sent),
      configured: typeof data.configured === "boolean" ? data.configured : undefined,
      count: typeof data.count === "number" ? data.count : undefined,
    };
  } catch (error: any) {
    console.error("Failed to dispatch server-side Telegram notification:", error);
    recordClientDiagnostic({
      level: "error",
      category: "telegram",
      message: `Telegram (${eventType}) exception: ${error?.message || "network error"}`,
    });
    return { success: false, sent: false };
  }
}
