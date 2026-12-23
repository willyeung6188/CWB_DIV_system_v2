import { getDb } from "../config/firebaseAdmin";
import { recordServerDiagnosticEvent } from "../utils/diagnostics";
import { escapeHtml, stripOuterQuotes } from "../utils/security";

export const cleanTelegramTokenValue = (raw: string): string => {
  let val = stripOuterQuotes(raw).replace(/[\r\n\s]+/g, "");
  if (!val) return "";
  if (val.includes("api.telegram.org/bot")) {
    const parts = val.split("api.telegram.org/bot");
    if (parts.length > 1) val = parts[1].split("/")[0];
  } else if (val.includes("/bot")) {
    const parts = val.split("/bot");
    if (parts.length > 1) val = parts[1].split("/")[0];
  }
  if (val.toLowerCase().startsWith("bot") && /^\d+:/.test(val.slice(3))) {
    val = val.slice(3);
  }
  const tokenMatch = val.match(/(\d{6,15}:[A-Za-z0-9_-]{20,})/);
  return tokenMatch ? tokenMatch[1] : val;
};

export const getServerTelegramConfig = (): {
  token: string;
  chatId: string;
  tokenSource: string;
  chatIdSource: string;
} => {
  const primaryToken = cleanTelegramTokenValue(process.env.TELEGRAM_BOT_TOKEN || "");
  const legacyToken = cleanTelegramTokenValue(process.env.VITE_TELEGRAM_BOT_TOKEN || "");
  const tokenRegex = /^\d{6,15}:[A-Za-z0-9_-]{20,}$/;

  let token = primaryToken;
  let tokenSource = primaryToken ? "TELEGRAM_BOT_TOKEN" : "none";
  if ((!primaryToken || !tokenRegex.test(primaryToken)) && legacyToken && tokenRegex.test(legacyToken)) {
    token = legacyToken;
    tokenSource = "VITE_TELEGRAM_BOT_TOKEN";
  } else if (!primaryToken && legacyToken) {
    token = legacyToken;
    tokenSource = "VITE_TELEGRAM_BOT_TOKEN";
  }

  const primaryChat = stripOuterQuotes(process.env.TELEGRAM_CHAT_ID || "").replace(/[\r\n\s]+/g, "");
  const legacyChat = stripOuterQuotes(process.env.VITE_TELEGRAM_CHAT_ID || "").replace(/[\r\n\s]+/g, "");
  const chatId = primaryChat || legacyChat;
  const chatIdSource = primaryChat
    ? "TELEGRAM_CHAT_ID"
    : legacyChat
      ? "VITE_TELEGRAM_CHAT_ID"
      : "none";

  return { token, chatId, tokenSource, chatIdSource };
};

export async function sendTelegramMessage(text: string): Promise<boolean> {
  const { token: cleanToken, chatId: cleanChatId } = getServerTelegramConfig();

  if (!cleanToken || !cleanChatId) {
    console.warn("Telegram API configuration missing or empty. Notification skipped.");
    recordServerDiagnosticEvent({
      level: "warn",
      category: "telegram",
      message: "Telegram notification skipped: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured",
    });
    return false;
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
      const errBody = await response.text().catch(() => "");
      console.error(`Telegram API error: ${response.status}`);
      recordServerDiagnosticEvent({
        level: "error",
        category: "telegram",
        status: response.status,
        message: `Telegram sendMessage failed (HTTP ${response.status}): ${errBody || "API error"}`,
      });
      return false;
    }
    return true;
  } catch (error: any) {
    console.error("Error sending Telegram message:", error);
    recordServerDiagnosticEvent({
      level: "error",
      category: "telegram",
      message: `Telegram sendMessage network error: ${error?.message || "unknown"}`,
    });
    return false;
  }
}

export async function getReconciledBorrowedItems() {
  const db = getDb();
  const borrowedMap = new Map<string, any>();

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
      } else if (
        r.isExchange ||
        !existing.currentBorrowerName ||
        existing.currentBorrowerName === "未知借用人"
      ) {
        if (r.borrowerName) existing.currentBorrowerName = r.borrowerName;
        if (r.rank) existing.currentBorrowerRank = r.rank;
        if (r.memberNumber) existing.currentBorrowerMemberNumber = r.memberNumber;
        if (r.dutyDate) existing.currentBorrowerDutyDate = r.dutyDate;
        if (r.dutyMatter) existing.currentBorrowerDutyMatter = r.dutyMatter;
      }
    });
  } catch (e: any) {
    console.error("Error querying active records for daily summary:", e.message);
  }

  return Array.from(borrowedMap.values());
}

export async function sendDailyBorrowedSummary(forceSend: boolean = false) {
  const borrowedItems = await getReconciledBorrowedItems();
  const timeStr = escapeHtml(
    new Date().toLocaleDateString("zh-HK", { timeZone: "Asia/Hong_Kong" }),
  );

  if (borrowedItems.length === 0) {
    const emptyMsg = `<b>📋 銅鑼灣支隊 - 每日借出裝備報告 (${timeStr})</b>\n\n現時沒有借出的裝備。`;
    const sent = forceSend ? await sendTelegramMessage(emptyMsg) : false;
    return { count: 0, message: emptyMsg, sent };
  }

  let msg = `<b>📋 銅鑼灣支隊 - 每日借出裝備報告 (${timeStr})</b>\n\n`;
  msg += `<b>現時共借出 ${borrowedItems.length} 項裝備：</b>\n`;

  borrowedItems.forEach((item: any, idx: number) => {
    const rank = item.currentBorrowerRank
      ? `[${escapeHtml(String(item.currentBorrowerRank).toUpperCase())}] `
      : "";
    const num = item.currentBorrowerMemberNumber
      ? `(${escapeHtml(item.currentBorrowerMemberNumber)})`
      : "";
    const name = escapeHtml(item.currentBorrowerName || "未知借用人");
    const dutyDate = escapeHtml(item.currentBorrowerDutyDate || "未填寫");
    const dutyMatter = item.currentBorrowerDutyMatter
      ? ` (${escapeHtml(item.currentBorrowerDutyMatter)})`
      : "";
    const itemName = escapeHtml(item.name || "未知裝備");
    const equipCode = escapeHtml(item.equipmentCode || item.id);
    msg += `\n${idx + 1}. <b>${itemName}</b> [${equipCode}]\n`;
    msg += `   👤 借用人: ${name} ${rank}${num}\n`.trim() + "\n";
    msg += `   📅 值勤日期: ${dutyDate}${dutyMatter}\n`;
  });

  const sent = forceSend ? await sendTelegramMessage(msg) : false;
  return { count: borrowedItems.length, message: msg, sent };
}
