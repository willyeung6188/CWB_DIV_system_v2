import { getAdminDb } from "../config/firebaseAdmin.ts";
import { recordServerDiagnosticEvent } from "../utils/diagnostics.ts";
import {
  escapeHtml,
  sanitizeMultiline,
  sanitizeSingleLine,
} from "../utils/security.ts";

export const isTelegramConfigured = (): boolean => {
  return Boolean(
    (process.env.TELEGRAM_BOT_TOKEN || "").trim() &&
      (process.env.TELEGRAM_CHAT_ID || "").trim(),
  );
};

export const sendTelegramMessage = async (
  htmlText: string,
): Promise<{ sent: boolean; configured: boolean; error?: string }> => {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || "").trim();

  if (!token || !chatId) {
    return { sent: false, configured: false };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: htmlText,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      recordServerDiagnosticEvent({
        level: "warn",
        category: "telegram",
        status: resp.status,
        message: `Telegram API HTTP ${resp.status}: ${errText.slice(0, 140)}`,
      });
      return {
        sent: false,
        configured: true,
        error: `Telegram HTTP ${resp.status}`,
      };
    }

    return { sent: true, configured: true };
  } catch (err: any) {
    recordServerDiagnosticEvent({
      level: "error",
      category: "telegram",
      message: `Telegram send failed: ${err?.message || "network error"}`,
    });
    return {
      sent: false,
      configured: true,
      error: err?.message || "Telegram network error",
    };
  }
};

export const formatTelegramEventMessage = (
  eventType: string,
  payload: Record<string, unknown>,
  actor: { displayName: string; rank?: string; memberNumber?: string },
): string => {
  const actorLabel = [
    actor.rank ? `[${escapeHtml(sanitizeSingleLine(actor.rank, 20))}]` : "",
    escapeHtml(sanitizeSingleLine(actor.displayName, 80)),
    actor.memberNumber ? `(${escapeHtml(sanitizeSingleLine(actor.memberNumber, 30))})` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  const itemLines = rawItems
    .slice(0, 25)
    .map((item: any) => {
      if (typeof item === "string") {
        return `• ${escapeHtml(sanitizeSingleLine(item, 120))}`;
      }
      const name = escapeHtml(sanitizeSingleLine(item?.name || item?.itemName || "Item", 120));
      const code = item?.equipmentCode
        ? ` (${escapeHtml(sanitizeSingleLine(item.equipmentCode, 40))})`
        : item?.size
          ? ` [${escapeHtml(sanitizeSingleLine(item.size, 30))}]`
          : "";
      const qty = typeof item?.quantity === "number" ? ` x${item.quantity}` : "";
      return `• ${name}${code}${qty}`;
    })
    .join("\n");

  const dutyDate = sanitizeSingleLine(payload.dutyDate, 60);
  const dutyMatter = sanitizeSingleLine(payload.dutyMatter, 160);
  const returnDate = sanitizeSingleLine(payload.returnDate, 60);
  const remarks = sanitizeMultiline(payload.remarks, 400);

  const headerMap: Record<string, string> = {
    borrow: "📦 <b>裝備借用通知 Equipment Borrow</b>",
    return: "✅ <b>裝備歸還通知 Equipment Return</b>",
    extend: "⏱ <b>裝備續借通知 Equipment Extend</b>",
    exchange: "🔄 <b>裝備交收通知 Equipment Exchange</b>",
    uniform: "👔 <b>制服紀錄通知 Uniform Record</b>",
  };

  const lines = [
    headerMap[eventType] || `ℹ️ <b>系統通知 (${escapeHtml(eventType)})</b>`,
    `操作人員：${actorLabel}`,
  ];

  if (payload.previousHolder) {
    lines.push(`原持有人：${escapeHtml(sanitizeSingleLine(payload.previousHolder, 100))}`);
  }
  if (payload.memberName) {
    lines.push(`對象隊員：${escapeHtml(sanitizeSingleLine(payload.memberName, 100))}`);
  }
  if (dutyDate) lines.push(`日期：${escapeHtml(dutyDate)}`);
  if (dutyMatter) lines.push(`事項：${escapeHtml(dutyMatter)}`);
  if (returnDate) lines.push(`預計歸還：${escapeHtml(returnDate)}`);
  if (itemLines) lines.push(`\n<b>項目清單：</b>\n${itemLines}`);
  if (remarks) lines.push(`\n備註：${escapeHtml(remarks)}`);

  return lines.join("\n");
};

export const sendDailyBorrowedSummary = async (
  onlyIfBorrowed: boolean = true,
): Promise<{ sent: boolean; configured: boolean; count: number; error?: string }> => {
  try {
    const db = getAdminDb();
    const snap = await db
      .collection("equipment")
      .where("status", "==", "borrowed")
      .get();

    const count = snap.size;
    if (onlyIfBorrowed && count === 0) {
      return { sent: false, configured: isTelegramConfigured(), count: 0 };
    }

    const lines = snap.docs.slice(0, 40).map((d) => {
      const data = d.data() || {};
      const name = escapeHtml(sanitizeSingleLine(data.name || d.id, 80));
      const code = data.equipmentCode
        ? ` (${escapeHtml(sanitizeSingleLine(data.equipmentCode, 30))})`
        : "";
      const holder = escapeHtml(
        sanitizeSingleLine(data.currentHolder || data.borrowerName || "-", 60),
      );
      const due = data.returnDate
        ? ` | 預計歸還：${escapeHtml(sanitizeSingleLine(data.returnDate, 40))}`
        : "";
      return `• ${name}${code} — ${holder}${due}`;
    });

    const hkDateStr = new Date().toLocaleDateString("zh-HK", {
      timeZone: "Asia/Hong_Kong",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    const message = [
      `📋 <b>每日借出裝備摘要 (${escapeHtml(hkDateStr)})</b>`,
      `目前借出總數：<b>${count}</b> 件`,
      lines.length > 0 ? `\n${lines.join("\n")}` : "\n目前沒有未歸還裝備。",
      count > 40 ? `\n...其餘 ${count - 40} 件請登入系統查看` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const res = await sendTelegramMessage(message);
    return { ...res, count };
  } catch (err: any) {
    recordServerDiagnosticEvent({
      level: "error",
      category: "telegram",
      message: `Daily summary failed: ${err?.message || "unknown"}`,
    });
    return {
      sent: false,
      configured: isTelegramConfigured(),
      count: 0,
      error: err?.message || "Failed to compile daily summary",
    };
  }
};

export const probeTelegram = async (): Promise<{
  ok: boolean;
  latencyMs: number;
  detail: string;
}> => {
  const start = Date.now();
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || "").trim();
  if (!token || !chatId) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      detail: "TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured",
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    const resp = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));
    const data = (await resp.json().catch(() => null)) as any;
    if (resp.ok && data?.ok) {
      return {
        ok: true,
        latencyMs: Date.now() - start,
        detail: `Connected (@${data.result?.username || "bot"})`,
      };
    }
    return {
      ok: false,
      latencyMs: Date.now() - start,
      detail: `Telegram HTTP ${resp.status}`,
    };
  } catch (err: any) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      detail: err?.message || "Telegram probe failed",
    };
  }
};
