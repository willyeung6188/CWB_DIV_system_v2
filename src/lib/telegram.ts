import { auth } from "../firebase";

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
): Promise<{ success: boolean; sent: boolean; count?: number }> {
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) {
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
      console.warn(`Telegram notification API returned ${response.status}`);
      return { success: false, sent: false };
    }

    const data = await response.json().catch(() => ({}));
    return {
      success: Boolean(data.success),
      sent: Boolean(data.sent),
      count: typeof data.count === "number" ? data.count : undefined,
    };
  } catch (error) {
    console.error("Failed to dispatch server-side Telegram notification:", error);
    return { success: false, sent: false };
  }
}
