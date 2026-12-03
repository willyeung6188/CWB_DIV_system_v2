/**
 * Telegram Notification Utility for Client-side Direct Sending
 */

export async function sendTelegramNotification(message: string): Promise<boolean> {
  const rawBotToken = import.meta.env.VITE_TELEGRAM_BOT_TOKEN || "";
  const rawChatId = import.meta.env.VITE_TELEGRAM_CHAT_ID || "";

  // Advanced Robust Client-Side Sanitization
  let cleanBotToken = rawBotToken.trim();
  if ((cleanBotToken.startsWith('"') && cleanBotToken.endsWith('"')) || (cleanBotToken.startsWith("'") && cleanBotToken.endsWith("'"))) {
    cleanBotToken = cleanBotToken.slice(1, -1).trim();
  }
  if (cleanBotToken.includes("api.telegram.org/bot")) {
    const parts = cleanBotToken.split("api.telegram.org/bot");
    if (parts.length > 1) {
      cleanBotToken = parts[1].split("/")[0].trim();
    }
  } else if (cleanBotToken.includes("/bot")) {
    const parts = cleanBotToken.split("/bot");
    if (parts.length > 1) {
      cleanBotToken = parts[1].split("/")[0].trim();
    }
  }
  if (cleanBotToken.toLowerCase().startsWith("bot")) {
    cleanBotToken = cleanBotToken.slice(3).trim();
  }

  let cleanChatId = rawChatId.trim();
  if ((cleanChatId.startsWith('"') && cleanChatId.endsWith('"')) || (cleanChatId.startsWith("'") && cleanChatId.endsWith("'"))) {
    cleanChatId = cleanChatId.slice(1, -1).trim();
  }

  console.log("Direct Client-side Telegram Dispatch:", {
    hasToken: !!cleanBotToken,
    chatId: cleanChatId,
  });

  if (!cleanBotToken || !cleanChatId) {
    console.warn("Telegram configuration missing. Notification not sent.");
    return false;
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${cleanBotToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: cleanChatId,
        text: message,
        parse_mode: "HTML",
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error(`Telegram API error: ${response.status} ${errText}`);
      throw new Error(`Telegram API error: ${response.status} ${errText}`);
    }

    return true;
  } catch (error) {
    console.error("Failed to send Telegram notification:", error);
    throw error;
  }
}
