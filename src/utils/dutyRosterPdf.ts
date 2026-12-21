import { endOfMonth, format, parseISO, startOfMonth } from "date-fns";
import type { jsPDF as JsPDFType } from "jspdf";
import { Duty } from "../types";
import { escapeHtml } from "../lib/sanitize";
import { formatDutyRemarksForDisplay } from "./dutyExcelParser";

const DEFAULT_ORG_TITLE = "香港聖約翰救傷隊 - HE 2聯隊銅鑼灣支隊";
const WEEKDAYS_ZH = ["日", "一", "二", "三", "四", "五", "六"];

export type RosterPeriodPreset =
  | "next_1_month"
  | "this_month"
  | "next_month"
  | "custom";

export interface DutyRosterPdfOptions {
  duties: Duty[];
  orgTitle?: string;
  subtitle: string;
  includeCancelled: boolean;
  includeRemarks: boolean;
  fileName?: string;
}

export function buildDefaultRosterSubtitle(
  _rangeMode: RosterPeriodPreset,
  startDate: string,
  endDate: string,
  now: Date = new Date(),
): string {
  const updatedTag = `${now.getDate()}/${now.getMonth() + 1} UPDATED`;
  if (!startDate || !endDate) {
    return `${now.getMonth() + 1}月份當值值勤表 (${updatedTag})`;
  }

  try {
    const start = parseISO(startDate);
    const end = parseISO(endDate);
    const isFullSingleMonth =
      startDate === format(startOfMonth(start), "yyyy-MM-dd") &&
      endDate === format(endOfMonth(start), "yyyy-MM-dd");

    if (isFullSingleMonth) {
      return `${start.getMonth() + 1}月份當值值勤表 (${updatedTag})`;
    }

    if (start.getFullYear() === end.getFullYear()) {
      return `${start.getMonth() + 1}月${start.getDate()}日 至 ${end.getMonth() + 1}月${end.getDate()}日 當值值勤表 (${updatedTag})`;
    }

    return `${start.getFullYear()}年${start.getMonth() + 1}月${start.getDate()}日 至 ${end.getFullYear()}年${end.getMonth() + 1}月${end.getDate()}日 當值值勤表 (${updatedTag})`;
  } catch {
    return `${startDate} 至 ${endDate} 當值值勤表 (${updatedTag})`;
  }
}

const formatExcelDate = (dateStr: string): string => {
  try {
    const d = parseISO(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  } catch {
    return dateStr;
  }
};

const formatExcelWeekday = (dateStr: string): string => {
  try {
    const d = parseISO(dateStr);
    if (Number.isNaN(d.getTime())) return "";
    return `星期${WEEKDAYS_ZH[d.getDay()] || ""}`;
  } catch {
    return "";
  }
};

const formatExcelTime = (timeStr: string): string => {
  const trimmed = (timeStr || "").trim();
  return trimmed.replace(/^0(?=[1-9]:)/, "");
};

export const formatDutyRemarksForPdfLines = (remarks?: string): string[] => {
  const cleaned = formatDutyRemarksForDisplay(remarks);
  if (!cleaned) return [];
  return cleaned
    .split(/\s*(?:\r?\n|\|)\s*/)
    .map((line) => line.trim())
    .filter(Boolean);
};

const prepareSortedDuties = (options: DutyRosterPdfOptions): Duty[] => {
  const filtered = options.includeCancelled
    ? options.duties
    : options.duties.filter((d) => !d.isCancelled);
  return [...filtered].sort((a, b) =>
    `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`),
  );
};

const buildColGroupHtml = (includeRemarks: boolean): string => {
  if (includeRemarks) {
    return `
      <colgroup>
        <col style="width: 8%;" />
        <col style="width: 6.5%;" />
        <col style="width: 6.5%;" />
        <col style="width: 6.5%;" />
        <col style="width: 11.5%;" />
        <col style="width: 15%;" />
        <col style="width: 5%;" />
        <col style="width: 16%;" />
        <col style="width: 25%;" />
      </colgroup>
    `;
  }
  return `
    <colgroup>
      <col style="width: 8%;" />
      <col style="width: 6.5%;" />
      <col style="width: 6.5%;" />
      <col style="width: 6.5%;" />
      <col style="width: 16%;" />
      <col style="width: 23.5%;" />
      <col style="width: 5%;" />
      <col style="width: 28%;" />
    </colgroup>
  `;
};

const buildTableHeaderHtml = (includeRemarks: boolean): string => `
  <thead>
    <tr>
      <th colspan="2">日期</th>
      <th colspan="2">時間</th>
      <th>活動性質</th>
      <th>地點</th>
      <th>人數</th>
      <th>當值人員</th>
      ${includeRemarks ? "<th>備註</th>" : ""}
    </tr>
  </thead>
`;

const buildDutyRowHtml = (
  duty: Duty,
  includeRemarks: boolean,
  rowIdx: number,
): string => {
  const isCancelled = Boolean(duty.isCancelled);
  const effectiveEndDate = duty.endDate || duty.date;
  const isOvernight = effectiveEndDate > duty.date;
  const assigned = duty.assignedMembers || [];
  const headcountText =
    (duty.requiredCount || 0) > 0
      ? String(duty.requiredCount)
      : assigned.length > 0
        ? String(assigned.length)
        : "待定";

  const membersHtml =
    assigned.length === 0
      ? `<div class="member-empty">—</div>`
      : assigned
          .map((m, idx) => {
            const namePart = m.memberNumber
              ? `${m.displayName}(${m.memberNumber})`
              : m.displayName;
            const customTimePart = m.customTime?.trim()
              ? `(${m.customTime.trim()})`
              : "";
            return `<div class="member-line${idx > 0 ? " member-line-sep" : ""}">${escapeHtml(namePart)}${escapeHtml(customTimePart)}</div>`;
          })
          .join("");

  const remarkLines = includeRemarks
    ? formatDutyRemarksForPdfLines(duty.remarks)
    : [];
  const remarksHtml = remarkLines
    .map(
      (line, idx) =>
        `<div class="remark-line${idx > 0 ? " remark-line-gap" : ""}">${escapeHtml(line)}</div>`,
    )
    .join("");

  return `
    <tr data-row-idx="${rowIdx}" class="${isCancelled ? "row-cancelled" : ""}">
      <td class="cell-center cell-nowrap">
        <div>${escapeHtml(formatExcelDate(duty.date))}</div>
        ${isOvernight ? `<div class="overnight-end">至 ${escapeHtml(formatExcelDate(effectiveEndDate))}</div>` : ""}
      </td>
      <td class="cell-center cell-nowrap">${escapeHtml(formatExcelWeekday(duty.date))}</td>
      <td class="cell-center cell-nowrap">${escapeHtml(formatExcelTime(duty.startTime))}</td>
      <td class="cell-center cell-nowrap">${escapeHtml(formatExcelTime(duty.endTime))}</td>
      <td class="cell-center">
        <div>${escapeHtml(duty.title)}</div>
        ${isCancelled ? `<div class="cancelled-text">（已取消）</div>` : ""}
      </td>
      <td class="cell-center">${escapeHtml(duty.location)}</td>
      <td class="cell-center cell-nowrap">${escapeHtml(headcountText)}</td>
      <td class="cell-members">${membersHtml}</td>
      ${includeRemarks ? `<td class="cell-remarks">${remarksHtml}</td>` : ""}
    </tr>
  `;
};

const getRosterStyles = (): string => `
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #000000;
    font-family: "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", "PMingLiU", "MingLiU", Arial, sans-serif;
    font-variant-numeric: tabular-nums;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    -webkit-font-smoothing: antialiased;
    text-rendering: geometricPrecision;
  }
  .roster-page {
    width: 1060px;
    padding: 20px 24px 18px;
    background: #ffffff;
    margin: 0;
  }
  .roster-header {
    text-align: left;
    margin-bottom: 10px;
    line-height: 1.35;
  }
  .roster-org {
    font-size: 17px;
    font-weight: 700;
    color: #000000;
    margin: 0;
  }
  .roster-subtitle {
    font-size: 14px;
    font-weight: 700;
    color: #000000;
    margin: 2px 0 0 0;
  }
  .roster-header-compact {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 8px;
    padding-bottom: 4px;
    border-bottom: 1px solid #d1d5db;
    font-size: 11px;
    font-weight: 700;
    color: #374151;
  }
  table.roster-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    border: 1px solid #000000;
  }
  table.roster-table thead th {
    border: 1px solid #000000;
    background-color: #ffffff;
    color: #000000;
    font-size: 13px;
    font-weight: 700;
    text-align: center;
    vertical-align: middle;
    padding: 7px 6px;
    line-height: 1.25;
  }
  table.roster-table tbody td {
    border: 1px solid #000000;
    color: #000000;
    font-size: 12px;
    vertical-align: middle;
    padding: 5px 6px;
    line-height: 1.35;
    word-break: break-word;
  }
  table.roster-table tbody tr.row-cancelled td {
    background-color: #ffff00 !important;
  }
  table.roster-table tbody tr {
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .cell-center {
    text-align: center;
  }
  .cell-nowrap {
    white-space: nowrap;
  }
  .overnight-end {
    font-size: 10px;
    margin-top: 2px;
    color: #111827;
  }
  .cancelled-text {
    color: #dc2626;
    font-weight: 700;
    margin-top: 2px;
  }
  .cell-members {
    padding: 0 !important;
    text-align: center;
  }
  .member-line {
    padding: 4px 6px;
    line-height: 1.3;
    word-break: break-word;
  }
  .member-line-sep {
    border-top: 1px solid rgba(0, 0, 0, 0.14);
  }
  .member-empty {
    padding: 6px;
    color: #6b7280;
  }
  .cell-remarks {
    text-align: center;
    word-break: break-word;
    font-size: 11px;
    line-height: 1.35;
  }
  .remark-line {
    line-height: 1.35;
  }
  .remark-line-gap {
    margin-top: 2px;
  }
  .roster-empty {
    padding: 28px 12px;
    text-align: center;
    font-size: 12px;
    color: #6b7280;
  }
  .roster-footer {
    margin-top: 8px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 10px;
    color: #4b5563;
  }
  @page {
    size: A4 landscape;
    margin: 10mm;
  }
  @media print {
    html, body {
      background: #ffffff;
    }
    .roster-page {
      width: 100%;
      padding: 0;
    }
    table.roster-table thead {
      display: table-header-group;
    }
  }
`;

const waitForIframeReady = async (doc: Document): Promise<void> => {
  try {
    if ((doc as any).fonts?.ready) {
      await Promise.race([
        (doc as any).fonts.ready,
        new Promise((r) => setTimeout(r, 400)),
      ]);
    }
  } catch {
    // Ignore font readiness errors
  }
  await new Promise((r) => setTimeout(r, 100));
};

const createHiddenIframe = (widthPx: number, heightPx: number): HTMLIFrameElement => {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.left = "-10000px";
  iframe.style.top = "0";
  iframe.style.width = `${widthPx}px`;
  iframe.style.height = `${heightPx}px`;
  iframe.style.opacity = "0.001";
  iframe.style.pointerEvents = "none";
  iframe.style.border = "0";
  iframe.style.zIndex = "-9999";
  document.body.appendChild(iframe);
  return iframe;
};

/**
 * Generates and downloads an A4 Landscape Excel-style Duty Roster PDF.
 * Uses row-aware pagination inside an isolated hidden iframe (immune to Tailwind v4 oklch()).
 */
export async function exportDutyRosterPdf(
  options: DutyRosterPdfOptions,
): Promise<{ fileName: string; pageCount: number; dutyCount: number }> {
  const sortedDuties = prepareSortedDuties(options);
  const orgTitle = options.orgTitle?.trim() || DEFAULT_ORG_TITLE;
  const subtitle = options.subtitle.trim();
  const includeRemarks = options.includeRemarks;
  const colSpanCount = includeRemarks ? 9 : 8;
  const safeFileName = (
    options.fileName?.trim() ||
    `CWB_值勤表_${format(new Date(), "yyyyMMdd_HHmm")}.pdf`
  ).replace(/[\\/:*?"<>|]/g, "_");
  const fileName = safeFileName.endsWith(".pdf") ? safeFileName : `${safeFileName}.pdf`;

  const [{ default: html2canvas }, jspdfModule] = await Promise.all([
    import("html2canvas"),
    import("jspdf"),
  ]);
  const JsPDFCtor = (jspdfModule as any).jsPDF || (jspdfModule as any).default;

  const iframe = createHiddenIframe(1060, 794);
  try {
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      throw new Error("無法初始化 PDF 渲染環境");
    }

    const rowHtmlList = sortedDuties.map((duty, idx) =>
      buildDutyRowHtml(duty, includeRemarks, idx),
    );

    const measurementBody =
      rowHtmlList.length > 0
        ? rowHtmlList.join("")
        : `<tr><td colspan="${colSpanCount}" class="roster-empty">此期間內暫無值勤紀錄</td></tr>`;

    const measureHtml = `<!DOCTYPE html>
<html lang="zh-HK">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(subtitle)}</title>
    <style>${getRosterStyles()}</style>
  </head>
  <body>
    <div class="roster-page" id="measure-page">
      <div class="roster-header" id="measure-header">
        <div class="roster-org">${escapeHtml(orgTitle)}</div>
        <div class="roster-subtitle">${escapeHtml(subtitle)}</div>
      </div>
      <div class="roster-header-compact" id="measure-header-compact">
        <span>${escapeHtml(orgTitle)}</span>
        <span>${escapeHtml(subtitle)}</span>
      </div>
      <table class="roster-table" id="measure-table">
        ${buildColGroupHtml(includeRemarks)}
        ${buildTableHeaderHtml(includeRemarks)}
        <tbody>${measurementBody}</tbody>
      </table>
      <div class="roster-footer" id="measure-footer">
        <span>更新時間：${escapeHtml(format(new Date(), "yyyy-MM-dd HH:mm"))}</span>
        <span>第 1 / 1 頁</span>
      </div>
    </div>
  </body>
</html>`;

    doc.open();
    doc.write(measureHtml);
    doc.close();
    await waitForIframeReady(doc);

    // A4 Landscape usable height inside 1060px-wide container (281mm x 194mm ratio => ~731px)
    const MAX_PAGE_HEIGHT_PX = 720;
    const PAGE_VERTICAL_PADDING_PX = 38; // 20px top + 18px bottom
    const headerHeight =
      (doc.getElementById("measure-header")?.getBoundingClientRect().height || 52) + 10;
    const compactHeaderHeight =
      (doc.getElementById("measure-header-compact")?.getBoundingClientRect().height || 24) + 8;
    const theadHeight =
      doc.querySelector("#measure-table thead")?.getBoundingClientRect().height || 34;
    const footerHeight =
      (doc.getElementById("measure-footer")?.getBoundingClientRect().height || 18) + 8;

    const pageBuckets: number[][] = [];
    if (sortedDuties.length === 0) {
      pageBuckets.push([]);
    } else {
      let currentBucket: number[] = [];
      let currentUsed =
        PAGE_VERTICAL_PADDING_PX + headerHeight + theadHeight + footerHeight + 6;

      const rowNodes = Array.from(
        doc.querySelectorAll("#measure-table tbody tr[data-row-idx]"),
      );
      rowNodes.forEach((node, idx) => {
        const rowHeight = Math.ceil(node.getBoundingClientRect().height);
        if (currentBucket.length > 0 && currentUsed + rowHeight > MAX_PAGE_HEIGHT_PX) {
          pageBuckets.push(currentBucket);
          currentBucket = [idx];
          currentUsed =
            PAGE_VERTICAL_PADDING_PX +
            compactHeaderHeight +
            theadHeight +
            footerHeight +
            6 +
            rowHeight;
        } else {
          currentBucket.push(idx);
          currentUsed += rowHeight;
        }
      });
      if (currentBucket.length > 0) {
        pageBuckets.push(currentBucket);
      }
    }

    const totalPages = pageBuckets.length;
    const generatedAtStr = format(new Date(), "yyyy-MM-dd HH:mm");

    const pagesHtml = pageBuckets
      .map((bucket, pageIdx) => {
        const isFirstPage = pageIdx === 0;
        const headerHtml = isFirstPage
          ? `
            <div class="roster-header">
              <div class="roster-org">${escapeHtml(orgTitle)}</div>
              <div class="roster-subtitle">${escapeHtml(subtitle)}</div>
            </div>
          `
          : `
            <div class="roster-header-compact">
              <span>${escapeHtml(orgTitle)}</span>
              <span>${escapeHtml(subtitle)}</span>
            </div>
          `;

        const tbodyHtml =
          bucket.length > 0
            ? bucket.map((rIdx) => rowHtmlList[rIdx]).join("")
            : `<tr><td colspan="${colSpanCount}" class="roster-empty">此期間內暫無值勤紀錄</td></tr>`;

        return `
          <div class="roster-page" id="roster-page-${pageIdx}">
            ${headerHtml}
            <table class="roster-table">
              ${buildColGroupHtml(includeRemarks)}
              ${buildTableHeaderHtml(includeRemarks)}
              <tbody>${tbodyHtml}</tbody>
            </table>
            <div class="roster-footer">
              <span>更新時間：${escapeHtml(generatedAtStr)}（共 ${sortedDuties.length} 項值勤）</span>
              <span>第 ${pageIdx + 1} / ${totalPages} 頁</span>
            </div>
          </div>
        `;
      })
      .join("");

    const finalHtml = `<!DOCTYPE html>
<html lang="zh-HK">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(subtitle)}</title>
    <style>${getRosterStyles()}</style>
  </head>
  <body>${pagesHtml}</body>
</html>`;

    doc.open();
    doc.write(finalHtml);
    doc.close();
    await waitForIframeReady(doc);

    iframe.style.height = `${Math.max(794, doc.body.scrollHeight + 40)}px`;

    const pdf = new JsPDFCtor({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
      compress: true,
    }) as JsPDFType;
    const marginXMm = 8;
    const marginYMm = 8;
    const maxWidthMm = 297 - marginXMm * 2; // 281mm
    const maxHeightMm = 210 - marginYMm * 2; // 194mm

    for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
      if (pageIdx > 0) pdf.addPage("a4", "l");
      const pageEl = doc.getElementById(`roster-page-${pageIdx}`) as HTMLElement | null;
      if (!pageEl) continue;

      const pageWidth = 1060;
      const pageHeight = Math.max(
        1,
        Math.ceil(pageEl.getBoundingClientRect().height || 720),
      );
      const maxScaleByEdge = Math.min(4096 / pageWidth, 4096 / pageHeight);
      const maxScaleByArea = Math.sqrt(15_000_000 / (pageWidth * pageHeight));
      const renderScale = Math.max(
        2.5,
        Math.min(3.8, Number(Math.min(maxScaleByEdge, maxScaleByArea).toFixed(2))),
      );

      const canvas = await html2canvas(pageEl, {
        scale: renderScale,
        useCORS: true,
        logging: false,
        backgroundColor: "#ffffff",
        width: pageWidth,
        height: pageHeight,
        windowWidth: pageWidth,
        scrollX: 0,
        scrollY: 0,
      });

      const imgData = canvas.toDataURL("image/png");
      const naturalWidthMm = maxWidthMm;
      const naturalHeightMm = (canvas.height / canvas.width) * maxWidthMm;

      let drawWidthMm = naturalWidthMm;
      let drawHeightMm = naturalHeightMm;
      if (drawHeightMm > maxHeightMm) {
        const shrink = maxHeightMm / drawHeightMm;
        drawWidthMm *= shrink;
        drawHeightMm = maxHeightMm;
      }
      const offsetX = marginXMm + (maxWidthMm - drawWidthMm) / 2;

      pdf.addImage(
        imgData,
        "PNG",
        offsetX,
        marginYMm,
        drawWidthMm,
        drawHeightMm,
        undefined,
        "FAST",
      );
    }

    pdf.save(fileName);

    return {
      fileName,
      pageCount: totalPages,
      dutyCount: sortedDuties.length,
    };
  } finally {
    if (document.body.contains(iframe)) {
      document.body.removeChild(iframe);
    }
  }
}

/**
 * Opens the browser native print dialog (Save as vector PDF) via an isolated hidden iframe.
 */
export async function printDutyRosterViaIframe(
  options: DutyRosterPdfOptions,
  onError?: (msg: string) => void,
): Promise<void> {
  if (typeof document === "undefined") return;

  const sortedDuties = prepareSortedDuties(options);
  const orgTitle = options.orgTitle?.trim() || DEFAULT_ORG_TITLE;
  const subtitle = options.subtitle.trim();
  const includeRemarks = options.includeRemarks;
  const colSpanCount = includeRemarks ? 9 : 8;

  const rowsHtml =
    sortedDuties.length > 0
      ? sortedDuties.map((d, idx) => buildDutyRowHtml(d, includeRemarks, idx)).join("")
      : `<tr><td colspan="${colSpanCount}" class="roster-empty">此期間內暫無值勤紀錄</td></tr>`;

  const fullHtml = `<!DOCTYPE html>
<html lang="zh-HK">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subtitle)}</title>
    <style>${getRosterStyles()}</style>
  </head>
  <body>
    <div class="roster-page">
      <div class="roster-header">
        <div class="roster-org">${escapeHtml(orgTitle)}</div>
        <div class="roster-subtitle">${escapeHtml(subtitle)}</div>
      </div>
      <table class="roster-table">
        ${buildColGroupHtml(includeRemarks)}
        ${buildTableHeaderHtml(includeRemarks)}
        <tbody>${rowsHtml}</tbody>
      </table>
      <div class="roster-footer">
        <span>更新時間：${escapeHtml(format(new Date(), "yyyy-MM-dd HH:mm"))}（共 ${sortedDuties.length} 項值勤）</span>
        <span>${escapeHtml(orgTitle)}</span>
      </div>
    </div>
  </body>
</html>`;

  const iframe = createHiddenIframe(1060, 794);
  const cleanup = () => {
    setTimeout(() => {
      if (document.body.contains(iframe)) {
        document.body.removeChild(iframe);
      }
    }, 1500);
  };

  try {
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      throw new Error("無法建立列印畫框 (Unable to access print iframe)");
    }

    doc.open();
    doc.write(fullHtml);
    doc.close();
    await waitForIframeReady(doc);

    win.addEventListener("afterprint", cleanup, { once: true });
    win.focus();
    win.print();

    setTimeout(() => {
      if (document.body.contains(iframe)) {
        document.body.removeChild(iframe);
      }
    }, 60_000);
  } catch (err: any) {
    cleanup();
    console.error("Duty roster print error:", err);
    if (onError) {
      onError(err?.message || "列印啟動失敗，請嘗試直接下載 PDF 檔案。");
    }
  }
}
