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

export interface DailyBorrowedItem {
  id: string;
  name: string;
  equipmentCode: string;
  currentBorrowerName: string;
  currentBorrowerRank: string;
  currentBorrowerMemberNumber: string;
  currentBorrowerDutyDate: string;
  currentBorrowerDutyMatter: string;
}

export const formatMemberDisplay = (
  rank?: unknown,
  name?: unknown,
  memberNumber?: unknown,
): string => {
  const cleanRank = sanitizeSingleLine(rank, 20).toUpperCase();
  const cleanName = sanitizeSingleLine(name, 80);
  const cleanNumber = sanitizeSingleLine(memberNumber, 30);
  return [
    cleanRank ? `[${cleanRank}]` : "",
    cleanName,
    cleanNumber ? `(${cleanNumber})` : "",
  ]
    .filter(Boolean)
    .join(" ");
};

const extractLegacyTransactionLabel = (title: unknown): string => {
  const raw = sanitizeSingleLine(title, 120);
  if (!raw) return "";
  const match = raw.match(/\(([^()]+)\)\s*$/);
  return match ? match[1].trim() : raw;
};

export const formatTelegramEventMessage = (
  eventType: string,
  payload: Record<string, unknown>,
  actor: { displayName: string; rank?: string; memberNumber?: string },
): string => {
  const actorLabel = escapeHtml(
    formatMemberDisplay(actor.rank, actor.displayName, actor.memberNumber),
  );

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  let itemLines = rawItems
    .slice(0, 25)
    .map((item: any) => {
      if (typeof item === "string") {
        return `• ${escapeHtml(sanitizeSingleLine(item, 200))}`;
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

  if (!itemLines && payload.equipmentName) {
    const equipName = sanitizeSingleLine(payload.equipmentName, 120);
    if (equipName) {
      const equipCode = sanitizeSingleLine(payload.equipmentCode, 40);
      itemLines = `• ${escapeHtml(equipName)}${equipCode ? ` (${escapeHtml(equipCode)})` : ""}`;
    }
  }

  const memberName = sanitizeSingleLine(
    payload.memberName ||
      payload.applicant ||
      payload.newReceiver ||
      payload.returner ||
      payload.memberInfo,
    150,
  );
  const previousHolder = sanitizeSingleLine(
    payload.previousHolder || payload.originalBorrower,
    150,
  );
  const dutyDate = sanitizeSingleLine(payload.dutyDate || payload.newDutyDate, 60);
  const dutyMatter = sanitizeSingleLine(payload.dutyMatter || payload.newDutyMatter, 160);
  const returnDate = sanitizeSingleLine(payload.returnDate, 60);
  const rawStatus = sanitizeSingleLine(payload.resultingStatus, 60);
  const transactionLabel = sanitizeSingleLine(
    payload.transactionLabel || extractLegacyTransactionLabel(payload.title),
    80,
  );
  const remarks = sanitizeMultiline(payload.remarks, 400);

  let lines: string[];

  switch (eventType) {
    case "borrow": {
      lines = [
        "📦 <b>裝備借用通知 Equipment Borrow</b>",
        `操作人員：${actorLabel}`,
      ];
      if (memberName) lines.push(`借用隊員：${escapeHtml(memberName)}`);
      if (dutyDate) lines.push(`值勤日期：${escapeHtml(dutyDate)}`);
      if (dutyMatter) lines.push(`值勤事項：${escapeHtml(dutyMatter)}`);
      break;
    }
    case "return": {
      lines = [
        "✅ <b>裝備歸還通知 Equipment Return</b>",
        `操作人員：${actorLabel}`,
      ];
      if (memberName) lines.push(`歸還人員：${escapeHtml(memberName)}`);
      if (previousHolder) lines.push(`原借用人：${escapeHtml(previousHolder)}`);
      if (returnDate) lines.push(`歸還時間：${escapeHtml(returnDate)}`);
      if (rawStatus) {
        const statusLabel =
          rawStatus === "maintenance"
            ? "需要維修檢查"
            : rawStatus === "available"
              ? "可供借用"
              : escapeHtml(rawStatus);
        lines.push(`歸還狀態：${statusLabel}`);
      }
      break;
    }
    case "extend": {
      lines = [
        "⏱ <b>裝備續借通知 Equipment Extend</b>",
        `操作人員：${actorLabel}`,
      ];
      if (memberName) lines.push(`續借申請人：${escapeHtml(memberName)}`);
      if (dutyDate) lines.push(`新值勤日期：${escapeHtml(dutyDate)}`);
      if (dutyMatter) lines.push(`新值勤事項：${escapeHtml(dutyMatter)}`);
      break;
    }
    case "exchange": {
      lines = [
        "🔄 <b>裝備交收通知 Equipment Exchange</b>",
        `操作人員：${actorLabel}`,
      ];
      if (previousHolder) lines.push(`原持有人：${escapeHtml(previousHolder)}`);
      if (memberName) lines.push(`新接收人：${escapeHtml(memberName)}`);
      if (dutyDate) lines.push(`值勤日期：${escapeHtml(dutyDate)}`);
      if (dutyMatter) lines.push(`值勤事項：${escapeHtml(dutyMatter)}`);
      break;
    }
    case "uniform": {
      const header = transactionLabel
        ? `👔 <b>制服紀錄通知 — ${escapeHtml(transactionLabel)}</b>`
        : "👔 <b>制服紀錄通知 Uniform Record</b>";
      lines = [header, `操作人員：${actorLabel}`];
      if (memberName) lines.push(`對象隊員：${escapeHtml(memberName)}`);
      break;
    }
    default: {
      lines = [
        `ℹ️ <b>系統通知 (${escapeHtml(eventType)})</b>`,
        `操作人員：${actorLabel}`,
      ];
      if (previousHolder) lines.push(`原持有人：${escapeHtml(previousHolder)}`);
      if (memberName) lines.push(`對象隊員：${escapeHtml(memberName)}`);
      if (dutyDate) lines.push(`日期：${escapeHtml(dutyDate)}`);
      if (dutyMatter) lines.push(`事項：${escapeHtml(dutyMatter)}`);
      if (returnDate) lines.push(`歸還時間：${escapeHtml(returnDate)}`);
      break;
    }
  }

  if (itemLines) lines.push(`\n<b>項目清單：</b>\n${itemLines}`);
  if (remarks) lines.push(`\n備註：${escapeHtml(remarks)}`);

  return lines.join("\n");
};

export const formatIssueReportMessage = (params: {
  reporter: string;
  category: string;
  issueId?: string;
  title: string;
  description: string;
  hkTime: string;
}): string => {
  const cleanCategory = sanitizeSingleLine(params.category, 40).toLowerCase();
  const categoryMap: Record<string, string> = {
    bug: "🔴 系統故障 (Bug)",
    suggest: "💡 改善建議 (Suggestion)",
    other: "❓ 其他問題 (Other)",
  };
  const categoryLabel =
    categoryMap[cleanCategory] || escapeHtml(sanitizeSingleLine(params.category, 40));

  const issueId = sanitizeSingleLine(params.issueId, 128);
  const title = sanitizeSingleLine(params.title, 180);
  const description = sanitizeMultiline(params.description, 2000);
  const hkTime = sanitizeSingleLine(params.hkTime, 60);

  return [
    "🛠 <b>系統問題回報 / 意見反饋</b>",
    `回報人：${params.reporter}`,
    `類別：${categoryLabel}`,
    issueId ? `單號：<code>${escapeHtml(issueId)}</code>` : "",
    hkTime ? `時間：${escapeHtml(hkTime)} (HKT)` : "",
    `主題：<b>${escapeHtml(title)}</b>`,
    `\n詳情：\n${escapeHtml(description)}`,
  ]
    .filter(Boolean)
    .join("\n");
};

export const formatDailyBorrowedSummaryMessage = (
  items: DailyBorrowedItem[],
  hkDateStr: string,
): string => {
  const count = items.length;
  const header = [
    `📋 <b>銅鑼灣支隊 - 每日借出裝備摘要 (${escapeHtml(hkDateStr)})</b>`,
    `目前借出總數：<b>${count}</b> 件`,
  ].join("\n");

  if (count === 0) {
    return `${header}\n\n目前沒有未歸還裝備。`;
  }

  const formattedBlocks = items.slice(0, 40).map((item, idx) => {
    const itemName = escapeHtml(sanitizeSingleLine(item.name || item.id || "未知裝備", 80));
    const code = sanitizeSingleLine(item.equipmentCode, 40);
    const codeSuffix = code ? ` (${escapeHtml(code)})` : "";
    const borrowerDisplay = escapeHtml(
      formatMemberDisplay(
        item.currentBorrowerRank,
        item.currentBorrowerName,
        item.currentBorrowerMemberNumber,
      ) || "未知借用人",
    );
    const dutyDate = escapeHtml(sanitizeSingleLine(item.currentBorrowerDutyDate, 40) || "未填寫");
    const dutyMatter = sanitizeSingleLine(item.currentBorrowerDutyMatter, 120);
    const matterSuffix = dutyMatter ? ` (${escapeHtml(dutyMatter)})` : "";

    return [
      `${idx + 1}. <b>${itemName}</b>${codeSuffix}`,
      `   👤 借用人：${borrowerDisplay}`,
      `   📅 值勤日期：${dutyDate}${matterSuffix}`,
    ].join("\n");
  });

  const parts = [header, `\n${formattedBlocks.join("\n\n")}`];
  if (count > 40) {
    parts.push(`\n...其餘 ${count - 40} 件請登入系統查看`);
  }
  return parts.join("\n");
};

export const sendDailyBorrowedSummary = async (
  onlyIfBorrowed: boolean = true,
): Promise<{ sent: boolean; configured: boolean; count: number; error?: string }> => {
  try {
    const db = getAdminDb();
    const [equipSnap, recordsSnap] = await Promise.all([
      db.collection("equipment").where("status", "==", "borrowed").get(),
      db.collection("records").where("status", "==", "borrowed").get(),
    ]);

    const borrowedMap = new Map<string, DailyBorrowedItem>();

    equipSnap.docs.forEach((docSnap) => {
      const data = docSnap.data() || {};
      borrowedMap.set(docSnap.id, {
        id: docSnap.id,
        name: String(data.name || docSnap.id || "未知裝備"),
        equipmentCode: String(data.equipmentCode || docSnap.id || ""),
        currentBorrowerName: String(
          data.currentBorrowerName || data.currentHolder || data.borrowerName || "",
        ),
        currentBorrowerRank: String(data.currentBorrowerRank || ""),
        currentBorrowerMemberNumber: String(data.currentBorrowerMemberNumber || ""),
        currentBorrowerDutyDate: String(data.currentBorrowerDutyDate || ""),
        currentBorrowerDutyMatter: String(data.currentBorrowerDutyMatter || ""),
      });
    });

    recordsSnap.docs.forEach((docSnap) => {
      const rec = docSnap.data() || {};
      const equipmentId = String(rec.equipmentId || "");
      if (!equipmentId) return;

      const existing = borrowedMap.get(equipmentId);
      if (!existing) {
        borrowedMap.set(equipmentId, {
          id: equipmentId,
          name: String(rec.equipmentName || equipmentId || "未知裝備"),
          equipmentCode: equipmentId,
          currentBorrowerName: String(rec.borrowerName || ""),
          currentBorrowerRank: String(rec.rank || ""),
          currentBorrowerMemberNumber: String(rec.memberNumber || ""),
          currentBorrowerDutyDate: String(rec.dutyDate || ""),
          currentBorrowerDutyMatter: String(rec.dutyMatter || ""),
        });
      } else if (
        rec.isExchange ||
        !existing.currentBorrowerName ||
        existing.currentBorrowerName === "未知借用人"
      ) {
        if (rec.borrowerName) existing.currentBorrowerName = String(rec.borrowerName);
        if (rec.rank) existing.currentBorrowerRank = String(rec.rank);
        if (rec.memberNumber) existing.currentBorrowerMemberNumber = String(rec.memberNumber);
        if (rec.dutyDate) existing.currentBorrowerDutyDate = String(rec.dutyDate);
        if (rec.dutyMatter) existing.currentBorrowerDutyMatter = String(rec.dutyMatter);
      }
    });

    const borrowedItems = Array.from(borrowedMap.values());
    const count = borrowedItems.length;
    if (onlyIfBorrowed && count === 0) {
      return { sent: false, configured: isTelegramConfigured(), count: 0 };
    }

    const hkDateStr = new Date().toLocaleDateString("zh-HK", {
      timeZone: "Asia/Hong_Kong",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    const message = formatDailyBorrowedSummaryMessage(borrowedItems, hkDateStr);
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
