import { format } from "date-fns";
import type { jsPDF as JsPDFType } from "jspdf";
import { UniformRecord, UniformRecordItem } from "../types";
import { escapeHtml, sanitizeSignatureDataUrl } from "../lib/sanitize";

export const getUniformRecordItems = (rec: any): UniformRecordItem[] => {
  if (!rec) return [];
  if (Array.isArray(rec.items) && rec.items.length > 0) return rec.items;
  if (Array.isArray(rec.recordItems) && rec.recordItems.length > 0) return rec.recordItems;
  if (Array.isArray(rec.exchangeItems) && rec.exchangeItems.length > 0) return rec.exchangeItems;
  if (Array.isArray(rec.details) && rec.details.length > 0) return rec.details;
  if (rec.returnedItems || rec.reissuedItems) {
    const ret = Array.isArray(rec.returnedItems)
      ? rec.returnedItems.map((i: any) => ({ ...i, exchangeType: "return" }))
      : [];
    const iss = Array.isArray(rec.reissuedItems)
      ? rec.reissuedItems.map((i: any) => ({ ...i, exchangeType: "issue" }))
      : [];
    return [...ret, ...iss];
  }
  if (rec.items && typeof rec.items === "object") {
    return Object.values(rec.items);
  }
  return [];
};

export const isReturnItem = (item: any): boolean => {
  const ex = (item.exchangeType || item.type || item.action || item.category || "")
    .toString()
    .trim()
    .toLowerCase();
  const qty = typeof item.quantity === "number" ? item.quantity : parseFloat(item.quantity) || 0;
  return (
    ex === "return" ||
    ex === "returned" ||
    ex === "退回" ||
    ex === "收回" ||
    qty < 0
  );
};

export const isIssueItem = (item: any): boolean => {
  const ex = (item.exchangeType || item.type || item.action || item.category || "")
    .toString()
    .trim()
    .toLowerCase();
  const qty = typeof item.quantity === "number" ? item.quantity : parseFloat(item.quantity) || 0;
  return (
    ex === "issue" ||
    ex === "issued" ||
    ex === "reissue" ||
    ex === "re-issue" ||
    ex === "派發" ||
    ex === "更換" ||
    (qty > 0 && !isReturnItem(item))
  );
};

export const parseSafeDate = (dateVal: any): Date | null => {
  if (!dateVal) return null;
  try {
    let d: Date;
    if (typeof dateVal?.toDate === "function") {
      d = dateVal.toDate();
    } else if (typeof dateVal?.seconds === "number") {
      d = new Date(dateVal.seconds * 1000);
    } else if (dateVal instanceof Date) {
      d = dateVal;
    } else {
      d = new Date(dateVal);
    }
    return isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
};

export const formatRecordDateTime = (dateVal: any): string => {
  const d = parseSafeDate(dateVal);
  if (!d) return "-";
  try {
    return format(d, "yyyy-MM-dd HH:mm");
  } catch {
    return "-";
  }
};

export const formatSafeDateSlug = (dateVal: any): string => {
  const d = parseSafeDate(dateVal) || new Date();
  try {
    return format(d, "yyyyMMdd");
  } catch {
    return format(new Date(), "yyyyMMdd");
  }
};

const getTransactionTypeText = (type: string, t: (k: string) => string): string => {
  switch (type) {
    case "issue":
      return t("issue_label");
    case "exchange":
      return t("exchange_label");
    case "return":
      return t("return_label");
    case "reversal":
      return t("reversal_label");
    case "restock":
      return t("restock_label");
    default:
      return t("backorder_label");
  }
};

const getTransactionTypeStyle = (
  type: string,
): { color: string; bg: string; border: string; labelEn: string } => {
  switch (type) {
    case "issue":
      return { color: "#166534", bg: "#dcfce7", border: "#86efac", labelEn: "ISSUE" };
    case "reversal":
      return { color: "#92400e", bg: "#fef3c7", border: "#fcd34d", labelEn: "REVERSAL" };
    case "exchange":
      return { color: "#1e40af", bg: "#dbeafe", border: "#93c5fd", labelEn: "EXCHANGE" };
    case "return":
      return { color: "#991b1b", bg: "#fee2e2", border: "#fca5a5", labelEn: "RETURN" };
    case "restock":
      return { color: "#3730a3", bg: "#e0e7ff", border: "#a5b4fc", labelEn: "RESTOCK" };
    default:
      return { color: "#92400e", bg: "#fef3c7", border: "#fcd34d", labelEn: "BACKORDER" };
  }
};

const renderItemsTable = (
  items: UniformRecordItem[],
  translate: (k: string, vars?: any) => string,
  accentColor: string = "#1b6d34",
  emptyText?: string,
  preserveSign: boolean = false,
): string => {
  let totalQty = 0;
  let totalPending = 0;
  let totalLoaned = 0;

  const formatSignedQty = (val: number) => (val < 0 ? `${val}` : `x${val}`);

  const rowsHtml =
    items.length === 0
      ? `<tr><td colspan="7" class="empty-cell">- ${escapeHtml(emptyText || translate("no_items"))} -</td></tr>`
      : items
          .map((item, idx) => {
            const qty = Math.abs(Number(item.quantity) || 0);
            const rawPending = Number(item.secondaryQuantity) || 0;
            const rawLoaned = Number(item.loanedQuantity) || 0;
            const pending = preserveSign ? rawPending : Math.abs(rawPending);
            const loaned = preserveSign ? rawLoaned : Math.abs(rawLoaned);
            totalQty += qty;
            totalPending += pending;
            totalLoaned += loaned;

            return `
              <tr class="${idx % 2 === 1 ? "row-alt" : ""}">
                <td class="col-idx num">${idx + 1}</td>
                <td class="col-name">${escapeHtml(item.itemName || (item as any).name || "Unknown")}</td>
                <td class="col-size">${escapeHtml(item.size || "-")}</td>
                <td class="col-qty num" style="color: ${accentColor};">x${qty}</td>
                <td class="col-pending num">${pending !== 0 ? `<span class="pill-pending"${pending < 0 ? ' style="background:#fee2e2;color:#b91c1c;border-color:#fca5a5;"' : ""}>${formatSignedQty(pending)}</span>` : "-"}</td>
                <td class="col-loaned num">${loaned !== 0 ? `<span class="pill-loaned"${loaned < 0 ? ' style="background:#fee2e2;color:#b91c1c;border-color:#fca5a5;"' : ""}>${formatSignedQty(loaned)}</span>` : "-"}</td>
                <td class="col-remarks">${escapeHtml(item.remarks || "-")}</td>
              </tr>
            `;
          })
          .join("");

  const totalRowHtml =
    items.length > 0
      ? `
        <tfoot>
          <tr class="total-row">
            <td colspan="3" class="total-label">合計 Total（共 ${items.length} 項 / ${items.length} item${items.length > 1 ? "s" : ""}）</td>
            <td class="col-qty num" style="color: ${accentColor};">x${totalQty}</td>
            <td class="col-pending num">${totalPending !== 0 ? formatSignedQty(totalPending) : "-"}</td>
            <td class="col-loaned num">${totalLoaned !== 0 ? formatSignedQty(totalLoaned) : "-"}</td>
            <td class="col-remarks"></td>
          </tr>
        </tfoot>
      `
      : "";

  return `
    <table class="voucher-table">
      <colgroup>
        <col style="width: 5%;" />
        <col style="width: 30%;" />
        <col style="width: 10%;" />
        <col style="width: 9%;" />
        <col style="width: 14%;" />
        <col style="width: 14%;" />
        <col style="width: 18%;" />
      </colgroup>
      <thead>
        <tr>
          <th class="th-center">#</th>
          <th class="th-left">${escapeHtml(translate("header_items"))}</th>
          <th class="th-center">${escapeHtml(translate("size"))}</th>
          <th class="th-center">${escapeHtml(translate("quantity"))}</th>
          <th class="th-center">${escapeHtml(translate("header_pending"))}</th>
          <th class="th-center">${escapeHtml(translate("header_loaned"))}</th>
          <th class="th-left th-remarks">${escapeHtml(translate("header_remarks"))}</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
      ${totalRowHtml}
    </table>
  `;
};

const renderDeclarationAndSignatures = (
  picSigLabel: string,
  memberSigLabel: string,
  picSig?: string,
  memberSig?: string,
  dateStr?: string,
): string => {
  const safePicSig = sanitizeSignatureDataUrl(picSig);
  const safeMemberSig = sanitizeSignatureDataUrl(memberSig);
  const displayDate = escapeHtml(dateStr || formatRecordDateTime(new Date()));

  return `
    <div class="declaration-box">
      <div class="declaration-title">確認聲明 ACKNOWLEDGEMENT &amp; DECLARATION</div>
      <p class="declaration-zh">
        本人確認上述制服／裝備項目之數量、尺碼及狀態核對無誤，並承諾按支隊規定妥善保管及於離隊／更換時依規退還。
      </p>
      <p class="declaration-en">
        I confirm that the quantities, sizes, and condition of the uniform/equipment items listed above have been verified as accurate, and I undertake to safeguard them in accordance with Brigade regulations and return them upon resignation or exchange.
      </p>
    </div>

    <div class="sig-grid">
      <div class="sig-card">
        <div class="sig-area">
          ${safePicSig ? `<img src="${safePicSig}" class="signature-img" alt="PIC Signature" />` : `<div class="sig-placeholder">（待簽署 Pending Signature）</div>`}
        </div>
        <div class="sig-line"></div>
        <div class="sig-label">${escapeHtml(picSigLabel)}</div>
        <div class="sig-date">日期 Date: ${displayDate}</div>
      </div>
      <div class="sig-card">
        <div class="sig-area">
          ${safeMemberSig ? `<img src="${safeMemberSig}" class="signature-img" alt="Member Signature" />` : `<div class="sig-placeholder">（待簽署 Pending Signature）</div>`}
        </div>
        <div class="sig-line"></div>
        <div class="sig-label">${escapeHtml(memberSigLabel)}</div>
        <div class="sig-date">日期 Date: ${displayDate}</div>
      </div>
    </div>
  `;
};

export const generateSingleRecordVoucherHTML = (
  record: UniformRecord,
  picSig?: string,
  memberSig?: string,
  t?: (key: string, vars?: any) => string,
): string => {
  const translate = t || ((k: string) => k);
  const rawItems = getUniformRecordItems(record);
  const isExchange = record.transactionType === "exchange";
  let selectedItemsHtml = "";

  if (isExchange) {
    let returned = rawItems.filter(isReturnItem);
    let reissued = rawItems.filter(isIssueItem);

    if (returned.length === 0 && reissued.length === 0 && rawItems.length > 0) {
      reissued = rawItems;
    }

    const handledSet = new Set([...returned, ...reissued]);
    const otherItems = rawItems.filter((i) => !handledSet.has(i));

    selectedItemsHtml = `
      <div class="section">
        <div class="section-header" style="border-left-color: #dc2626;">
          <span class="section-title" style="color: #991b1b;">${escapeHtml(translate("returned_items_title"))} (${returned.length})</span>
        </div>
        ${renderItemsTable(returned, translate, "#dc2626")}
      </div>

      <div class="section">
        <div class="section-header" style="border-left-color: #2563eb;">
          <span class="section-title" style="color: #1e40af;">${escapeHtml(translate("reissued_items_title"))} (${reissued.length})</span>
        </div>
        ${renderItemsTable(reissued, translate, "#2563eb")}
      </div>

      ${
        otherItems.length > 0
          ? `
        <div class="section">
          <div class="section-header" style="border-left-color: #4b5563;">
            <span class="section-title">${escapeHtml(translate("other_exchanged_items_title"))} (${otherItems.length})</span>
          </div>
          ${renderItemsTable(otherItems, translate, "#1f2937")}
        </div>
      `
          : ""
      }
    `;
  } else {
    selectedItemsHtml = `
      <div class="section">
        <div class="section-header">
          <span class="section-title">${escapeHtml(translate("selected_transaction_title"))} (${rawItems.length})</span>
        </div>
        ${renderItemsTable(
          rawItems,
          translate,
          "#1b6d34",
          undefined,
          record.transactionType === "restock" || record.transactionType === "reversal",
        )}
      </div>
    `;
  }

  const typeStyle = getTransactionTypeStyle(record.transactionType);
  const typeText = getTransactionTypeText(record.transactionType, translate);
  const shortVoucherNo = record.id ? record.id.slice(0, 12).toUpperCase() : "DRAFT";
  const generatedStr = formatRecordDateTime(new Date());

  return `
    <div class="voucher-banner">
      <div class="banner-left">
        <div class="banner-org">ST. JOHN AMBULANCE BRIGADE · HONG KONG</div>
        <h1 class="banner-title-zh">${escapeHtml(translate("st_john_title"))}</h1>
        <div class="banner-subtitle">${escapeHtml(translate("single_record_voucher_title"))}</div>
      </div>
      <div class="banner-right">
        <div class="banner-badge" style="background-color: ${typeStyle.bg}; color: ${typeStyle.color}; border: 1px solid ${typeStyle.border};">
          ${escapeHtml(typeText)} · ${escapeHtml(typeStyle.labelEn)}
        </div>
        <div class="banner-doc-id">憑證編號 VOUCHER NO.</div>
        <div class="banner-doc-code">#${escapeHtml(shortVoucherNo)}</div>
      </div>
    </div>

    <div class="meta-grid">
      <div class="meta-card">
        <div class="meta-card-title">${escapeHtml(translate("officer_member_info"))}</div>
        <div class="meta-rows">
          <div class="meta-item">
            <span class="field-label">${escapeHtml(translate("name_label"))}</span>
            <span class="field-value">${escapeHtml(record.userName || "-")}</span>
          </div>
          <div class="meta-item">
            <span class="field-label">${escapeHtml(translate("member_no_label"))}</span>
            <span class="field-value mono">${escapeHtml(record.userMemberNo || "-")}</span>
          </div>
          <div class="meta-item">
            <span class="field-label">${escapeHtml(translate("rank_label"))}</span>
            <span class="field-value">${escapeHtml((record.userRank || "").toUpperCase() || "-")}</span>
          </div>
          <div class="meta-item">
            <span class="field-label">${escapeHtml(translate("gender_label"))} / 支隊</span>
            <span class="field-value">${escapeHtml(record.userGender || "-")} / ${escapeHtml(record.userDivision || "-")}</span>
          </div>
        </div>
      </div>

      <div class="meta-card">
        <div class="meta-card-title">${escapeHtml(translate("record_details_title"))}</div>
        <div class="meta-rows">
          <div class="meta-item">
            <span class="field-label">${escapeHtml(translate("date_label"))}</span>
            <span class="field-value mono">${escapeHtml(formatRecordDateTime(record.timestamp))}</span>
          </div>
          <div class="meta-item">
            <span class="field-label">${escapeHtml(translate("type_label"))}</span>
            <span class="field-value" style="color: ${typeStyle.color};">${escapeHtml(typeText)}${record.isReversed ? ` (${escapeHtml(translate("reversed_tag"))})` : ""}</span>
          </div>
          <div class="meta-item meta-span-2">
            <span class="field-label">紀錄編號 Record ID</span>
            <span class="field-value mono small">${escapeHtml(record.id || "-")}</span>
          </div>
          <div class="meta-item meta-span-2">
            <span class="field-label">${escapeHtml(translate("report_generated"))}</span>
            <span class="field-value mono small">${escapeHtml(generatedStr)}</span>
          </div>
          ${
            record.remarks
              ? `
            <div class="meta-item meta-span-2">
              <span class="field-label">${escapeHtml(translate("remarks_label"))}</span>
              <span class="field-value remarks-text">${escapeHtml(record.remarks)}</span>
            </div>
          `
              : ""
          }
        </div>
      </div>
    </div>

    ${selectedItemsHtml}

    ${renderDeclarationAndSignatures(
      translate("pic_signature_label"),
      translate("member_signature_label"),
      picSig,
      memberSig,
      generatedStr,
    )}

    <div class="footer">
      <span>© ${new Date().getFullYear()} ${escapeHtml(translate("receipt_footer"))}</span>
      <span class="mono">ID: ${escapeHtml(record.id || "-")}</span>
    </div>
  `;
};

export const generateMemberHistoryHTML = (
  record: UniformRecord,
  userRecords: UniformRecord[],
  picSig?: string,
  memberSig?: string,
  t?: (key: string, vars?: any) => string,
): string => {
  const translate = t || ((k: string) => k);

  // Calculate current holdings summary
  const activeItemsMap = new Map<
    string,
    {
      name: string;
      size: string;
      quantity: number;
      loanedQty: number;
      pendingQty: number;
      netQty: number;
    }
  >();

  userRecords.forEach((r) => {
    if (r.isReversed || r.transactionType === "reversal") return;
    const rItems = getUniformRecordItems(r);
    rItems.forEach((item) => {
      const key = `${item.itemName || (item as any).name || "Unknown"}___${item.size || "N/A"}`;
      const existing = activeItemsMap.get(key) || {
        name: item.itemName || (item as any).name || "Unknown",
        size: item.size || "-",
        quantity: 0,
        loanedQty: 0,
        pendingQty: 0,
        netQty: 0,
      };
      if (r.transactionType === "restock") {
        // Restock records use signed secondaryQuantity/loanedQuantity to offset prior requests.
        if (item.loanedQuantity) existing.loanedQty += Number(item.loanedQuantity) || 0;
        if (item.secondaryQuantity) existing.pendingQty += Number(item.secondaryQuantity) || 0;
      } else {
        // Keep Math.abs for issue/exchange/backorder/return so legacy isOOS records (saved negative) still count as pending.
        if (item.loanedQuantity) existing.loanedQty += Math.abs(item.loanedQuantity);
        if (item.secondaryQuantity) existing.pendingQty += Math.abs(item.secondaryQuantity);
      }

      const qty = Math.abs(item.quantity || 0);
      if (r.transactionType === "issue" || r.transactionType === "backorder") {
        existing.quantity += qty;
      } else if (r.transactionType === "return") {
        existing.quantity -= qty;
      } else if (r.transactionType === "exchange") {
        if (isIssueItem(item)) existing.quantity += qty;
        if (isReturnItem(item)) existing.quantity -= qty;
      }
      activeItemsMap.set(key, existing);
    });
  });

  activeItemsMap.forEach((existing) => {
    existing.netQty =
      existing.quantity >= 0
        ? Math.max(0, existing.quantity - Math.max(0, existing.pendingQty))
        : existing.quantity;
  });

  const activeHoldingList = Array.from(activeItemsMap.values()).filter(
    (item) => item.quantity !== 0 || item.netQty !== 0 || item.loanedQty !== 0 || item.pendingQty !== 0,
  );

  // All related uniform records table
  const allRecordsRowsHtml =
    userRecords.length === 0
      ? `<tr><td colspan="6" class="empty-cell">- ${escapeHtml(translate("no_other_records"))} -</td></tr>`
      : userRecords
          .map((r, idx) => {
            const rStyle = getTransactionTypeStyle(r.transactionType);
            const rText = getTransactionTypeText(r.transactionType, translate);

            const rItems = getUniformRecordItems(r);
            const itemsDetail = rItems
              .map((i) => {
                const extra: string[] = [];
                const preserveRecordSign =
                  r.transactionType === "restock" || r.transactionType === "reversal";
                const formatSigned = (val: number) => (val < 0 ? `${val}` : `x${val}`);
                if (i.loanedQuantity) {
                  const val = preserveRecordSign
                    ? Number(i.loanedQuantity) || 0
                    : Math.abs(i.loanedQuantity);
                  extra.push(
                    `<span style="color: ${val < 0 ? "#b91c1c" : "#4f46e5"}; font-weight: bold;">${escapeHtml(translate("loaned_label"))}: ${formatSigned(val)}</span>`,
                  );
                }
                if (i.secondaryQuantity) {
                  const val = preserveRecordSign
                    ? Number(i.secondaryQuantity) || 0
                    : Math.abs(i.secondaryQuantity);
                  extra.push(
                    `<span style="color: ${val < 0 ? "#b91c1c" : "#d97706"}; font-weight: bold;">${escapeHtml(translate("pending_label"))}: ${formatSigned(val)}</span>`,
                  );
                }
                if (r.transactionType === "exchange") {
                  const isRet = isReturnItem(i);
                  extra.push(
                    `<span style="color: ${isRet ? "#dc2626" : "#16a34a"}; font-weight: bold;">[${escapeHtml(isRet ? translate("return_action") : translate("issue_action"))}]</span>`,
                  );
                }
                const extraStr = extra.length > 0 ? ` (${extra.join(", ")})` : "";
                const sizeStr = i.size && i.size !== "N/A" ? ` [${escapeHtml(i.size)}]` : "";
                return `<div style="margin-bottom: 3px;">• <strong>${escapeHtml(i.itemName || (i as any).name || "Unknown")}</strong>${sizeStr} x${Math.abs(i.quantity || 0)}${extraStr}</div>`;
              })
              .join("");

            const isCurrent = r.id === record.id;

            return `
              <tr class="${isCurrent ? "row-highlight" : idx % 2 === 1 ? "row-alt" : ""}">
                <td class="col-center mono" style="font-size: 9.5px; white-space: nowrap;">
                  ${escapeHtml(formatRecordDateTime(r.timestamp))}
                  ${isCurrent ? `<span class="target-tag">[指定紀錄 TARGET]</span>` : ""}
                </td>
                <td class="col-center">
                  <span class="type-pill" style="background-color: ${rStyle.bg}; color: ${rStyle.color}; border: 1px solid ${rStyle.border};">
                    ${escapeHtml(rText)}
                  </span>
                </td>
                <td style="font-size: 10.5px;">${itemsDetail || '<span style="color: #9ca3af;">-</span>'}</td>
                <td class="col-center">
                  ${
                    r.isReversed
                      ? `<span class="status-reversed">${escapeHtml(translate("reversed_tag"))}</span>`
                      : `<span class="status-active">${escapeHtml(translate("active_status"))}</span>`
                  }
                </td>
                <td class="col-center mono" style="font-size: 9px; color: #4b5563;">${escapeHtml(r.id)}</td>
                <td class="col-remarks" style="font-size: 10px;">${escapeHtml(r.remarks || "-")}</td>
              </tr>
            `;
          })
          .join("");

  const holdingRowsHtml =
    activeHoldingList.length === 0
      ? `<tr><td colspan="6" class="empty-cell">- 暫無現時持有或借出項目 -</td></tr>`
      : activeHoldingList
          .map(
            (h, idx) => `
        <tr class="${idx % 2 === 1 ? "row-alt" : ""}">
          <td class="col-name">${escapeHtml(h.name)}</td>
          <td class="col-size">${escapeHtml(h.size)}</td>
          <td class="col-center num" style="font-weight: 700;">x${h.quantity}</td>
          <td class="col-pending num">${h.pendingQty !== 0 ? `<span class="pill-pending"${h.pendingQty < 0 ? ' style="background:#fee2e2;color:#b91c1c;border-color:#fca5a5;"' : ""}>${h.pendingQty < 0 ? h.pendingQty : `x${h.pendingQty}`}</span>` : "-"}</td>
          <td class="col-center num" style="font-weight: 800; color: ${h.netQty > 0 ? "#166534" : h.netQty < 0 ? "#dc2626" : "#4b5563"};">x${h.netQty}</td>
          <td class="col-loaned num">${h.loanedQty !== 0 ? `<span class="pill-loaned"${h.loanedQty < 0 ? ' style="background:#fee2e2;color:#b91c1c;border-color:#fca5a5;"' : ""}>${h.loanedQty < 0 ? h.loanedQty : `x${h.loanedQty}`}</span>` : "-"}</td>
        </tr>
      `,
          )
          .join("");

  const generatedStr = formatRecordDateTime(new Date());
  const statementRef = record.userMemberNo || (record.id ? record.id.slice(0, 10).toUpperCase() : "STATEMENT");

  return `
    <div class="voucher-banner">
      <div class="banner-left">
        <div class="banner-org">ST. JOHN AMBULANCE BRIGADE · HONG KONG</div>
        <h1 class="banner-title-zh">${escapeHtml(translate("st_john_title"))}</h1>
        <div class="banner-subtitle">${escapeHtml(translate("member_history_voucher_title"))}</div>
      </div>
      <div class="banner-right">
        <div class="banner-badge" style="background-color: #fef3c7; color: #92400e; border: 1px solid #fcd34d;">
          完整往來對帳單 · STATEMENT
        </div>
        <div class="banner-doc-id">隊員編號 / 參考號 REF</div>
        <div class="banner-doc-code">#${escapeHtml(statementRef)}</div>
      </div>
    </div>

    <div class="meta-card">
      <div class="meta-card-title">${escapeHtml(translate("officer_member_info"))}</div>
      <div class="meta-rows meta-rows-3">
        <div class="meta-item">
          <span class="field-label">${escapeHtml(translate("name_label"))}</span>
          <span class="field-value">${escapeHtml(record.userName || "-")}</span>
        </div>
        <div class="meta-item">
          <span class="field-label">${escapeHtml(translate("member_no_label"))}</span>
          <span class="field-value mono">${escapeHtml(record.userMemberNo || "-")}</span>
        </div>
        <div class="meta-item">
          <span class="field-label">${escapeHtml(translate("rank_label"))}</span>
          <span class="field-value">${escapeHtml((record.userRank || "").toUpperCase() || "-")}</span>
        </div>
        <div class="meta-item">
          <span class="field-label">${escapeHtml(translate("gender_label"))} / 支隊</span>
          <span class="field-value">${escapeHtml(record.userGender || "-")} / ${escapeHtml(record.userDivision || "-")}</span>
        </div>
        <div class="meta-item">
          <span class="field-label">${escapeHtml(translate("total_records_count"))}</span>
          <span class="field-value" style="color: #1b6d34;">${userRecords.length} 筆</span>
        </div>
        <div class="meta-item">
          <span class="field-label">${escapeHtml(translate("report_generated"))}</span>
          <span class="field-value mono small">${escapeHtml(generatedStr)}</span>
        </div>
      </div>
    </div>

    <div class="section">
      <div class="section-header">
        <span class="section-title">${escapeHtml(translate("current_holding_summary"))} (${activeHoldingList.length})</span>
      </div>
      <table class="voucher-table">
        <colgroup>
          <col style="width: 30%;" />
          <col style="width: 10%;" />
          <col style="width: 14%;" />
          <col style="width: 14%;" />
          <col style="width: 18%;" />
          <col style="width: 14%;" />
        </colgroup>
        <thead>
          <tr>
            <th class="th-left">${escapeHtml(translate("header_items"))}</th>
            <th class="th-center">${escapeHtml(translate("size"))}</th>
            <th class="th-center">${escapeHtml(translate("header_quantity") || translate("quantity"))}</th>
            <th class="th-center">${escapeHtml(translate("header_pending"))}</th>
            <th class="th-center">${escapeHtml(translate("net_holding_qty"))}</th>
            <th class="th-center">${escapeHtml(translate("header_loaned"))}</th>
          </tr>
        </thead>
        <tbody>
          ${holdingRowsHtml}
        </tbody>
      </table>
    </div>

    <div class="section">
      <div class="section-header" style="border-left-color: #39656b;">
        <span class="section-title">${escapeHtml(translate("all_member_uniform_history"))} (${userRecords.length})</span>
      </div>
      <table class="voucher-table">
        <colgroup>
          <col style="width: 16%;" />
          <col style="width: 10%;" />
          <col style="width: 35%;" />
          <col style="width: 12%;" />
          <col style="width: 12%;" />
          <col style="width: 15%;" />
        </colgroup>
        <thead>
          <tr>
            <th class="th-center">${escapeHtml(translate("header_date"))}</th>
            <th class="th-center">${escapeHtml(translate("header_type"))}</th>
            <th class="th-left">${escapeHtml(translate("header_items"))}</th>
            <th class="th-center">${escapeHtml(translate("status_header"))}</th>
            <th class="th-center">ID</th>
            <th class="th-left th-remarks">${escapeHtml(translate("header_remarks"))}</th>
          </tr>
        </thead>
        <tbody>
          ${allRecordsRowsHtml}
        </tbody>
      </table>
    </div>

    ${renderDeclarationAndSignatures(
      translate("verifier_signature_label"),
      translate("member_confirm_signature_label"),
      picSig,
      memberSig,
      generatedStr,
    )}

    <div class="footer">
      <span>© ${new Date().getFullYear()} ${escapeHtml(translate("receipt_footer"))}</span>
      <span class="mono">TOTAL RECORDS: ${userRecords.length}</span>
    </div>
  `;
};

export const generateAllUniformRecordsReportHTML = (
  records: UniformRecord[],
  translate: (k: string, vars?: any) => string,
): string => {
  const generatedStr = formatRecordDateTime(new Date());

  const recordsHtml =
    records.length === 0
      ? `<tr><td colspan="5" class="empty-cell">- ${escapeHtml(translate("no_records_found"))} -</td></tr>`
      : records
          .map((record, idx) => {
            const rStyle = getTransactionTypeStyle(record.transactionType);
            const rText = getTransactionTypeText(record.transactionType, translate);
            const items = getUniformRecordItems(record);

            return `
              <tr class="${idx % 2 === 1 ? "row-alt" : ""}">
                <td class="mono" style="font-size: 10px; white-space: nowrap;">${escapeHtml(formatRecordDateTime(record.timestamp))}</td>
                <td class="col-center">
                  <span class="type-pill" style="background-color: ${rStyle.bg}; color: ${rStyle.color}; border: 1px solid ${rStyle.border};">
                    ${escapeHtml(rText)}
                  </span>
                </td>
                <td style="font-size: 11px;">
                  <div style="font-weight: 700; color: #111827;">${escapeHtml(record.userName || "-")}</div>
                  <div class="mono" style="font-size: 9.5px; color: #6b7280;">${escapeHtml((record.userRank || "").toUpperCase() || "-")} | ${escapeHtml(record.userMemberNo || "-")}</div>
                </td>
                <td style="font-size: 10.5px;">
                  ${items
                    .map(
                      (item) => `
                    <div style="margin-bottom: 2px; color: ${
                      item.exchangeType === "return"
                        ? "#dc2626"
                        : item.exchangeType === "issue"
                          ? "#2563eb"
                          : "#111827"
                    };">
                      • <strong>${escapeHtml(item.itemName || (item as any).name || "Unknown")}</strong> x${Math.abs(Number(item.quantity) || 0)} ${item.size ? `(${escapeHtml(item.size)})` : ""}
                      ${item.exchangeType ? `[${escapeHtml(item.exchangeType === "return" ? translate("return_action") : translate("issue_action"))}]` : ""}
                    </div>
                  `,
                    )
                    .join("")}
                </td>
                <td class="col-remarks" style="font-size: 10px;">${escapeHtml(record.remarks || "-")}</td>
              </tr>
            `;
          })
          .join("");

  return `
    <div class="voucher-banner">
      <div class="banner-left">
        <div class="banner-org">ST. JOHN AMBULANCE BRIGADE · HONG KONG</div>
        <h1 class="banner-title-zh">${escapeHtml(translate("st_john_title"))}</h1>
        <div class="banner-subtitle">${escapeHtml(translate("uniform_report_title"))}</div>
      </div>
      <div class="banner-right">
        <div class="banner-badge" style="background-color: #dcfce7; color: #166534; border: 1px solid #86efac;">
          總紀錄報表 · SUMMARY REPORT
        </div>
        <div class="banner-doc-id">${escapeHtml(translate("report_generated"))}</div>
        <div class="banner-doc-code">${escapeHtml(generatedStr)}</div>
      </div>
    </div>

    <div class="section">
      <div class="section-header">
        <span class="section-title">${escapeHtml(translate("history_report_title"))} (${records.length})</span>
      </div>
      <table class="voucher-table">
        <colgroup>
          <col style="width: 17%;" />
          <col style="width: 12%;" />
          <col style="width: 20%;" />
          <col style="width: 35%;" />
          <col style="width: 16%;" />
        </colgroup>
        <thead>
          <tr>
            <th class="th-left">${escapeHtml(translate("time_label"))}</th>
            <th class="th-center">${escapeHtml(translate("category"))}</th>
            <th class="th-left">${escapeHtml(translate("member_info_label"))}</th>
            <th class="th-left">${escapeHtml(translate("nav_inventory"))}</th>
            <th class="th-left th-remarks">${escapeHtml(translate("remarks_label"))}</th>
          </tr>
        </thead>
        <tbody>
          ${recordsHtml}
        </tbody>
      </table>
    </div>

    <div class="footer">
      <span>© ${new Date().getFullYear()} ${escapeHtml(translate("receipt_footer"))}</span>
      <span class="mono">* END OF REPORT *</span>
    </div>
  `;
};

export const getCommonVoucherStyles = (): string => `
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #191c18;
    font-family: "Inter", "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", Arial, sans-serif;
    font-variant-numeric: tabular-nums;
    line-height: 1.45;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .voucher-page {
    width: 100%;
    max-width: 794px;
    margin: 0 auto;
    padding: 24px 28px 28px;
    background: #ffffff;
  }
  .mono { font-family: inherit; font-variant-numeric: tabular-nums; }
  .num { font-variant-numeric: tabular-nums; }
  .small { font-size: 11px !important; }

  /* Official Deep Green Header Banner (No generic cross SVG) */
  .voucher-banner {
    background-color: #1b6d34;
    color: #ffffff;
    border-radius: 14px;
    padding: 20px 24px;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    margin-bottom: 18px;
  }
  .banner-left { flex: 1; min-width: 0; }
  .banner-org {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 1.6px;
    color: #d4e8d0;
    text-transform: uppercase;
    margin-bottom: 4px;
  }
  .banner-title-zh {
    margin: 0;
    font-size: 20px;
    font-weight: 800;
    letter-spacing: 0.5px;
    color: #ffffff;
  }
  .banner-subtitle {
    margin-top: 4px;
    font-size: 12px;
    font-weight: 600;
    color: #e8f5e9;
  }
  .banner-right {
    text-align: right;
    flex-shrink: 0;
  }
  .banner-badge {
    display: inline-block;
    padding: 4px 12px;
    border-radius: 9999px;
    font-size: 10.5px;
    font-weight: 800;
    line-height: 1.35;
    letter-spacing: 0.4px;
    margin-bottom: 8px;
    vertical-align: middle;
  }
  .banner-doc-id {
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 1px;
    color: #cde6cf;
    text-transform: uppercase;
  }
  .banner-doc-code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
    font-weight: 800;
    color: #ffffff;
    margin-top: 2px;
  }

  /* Meta Info Grid */
  .meta-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
    margin-bottom: 16px;
  }
  .meta-card {
    border: 1px solid #d7e0d4;
    border-radius: 12px;
    padding: 14px 16px;
    background-color: #fafcf9;
    margin-bottom: 4px;
    page-break-inside: avoid;
  }
  .meta-card-title {
    font-size: 10px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 1px;
    color: #1b6d34;
    border-bottom: 1px solid #e3ebe0;
    padding-bottom: 6px;
    margin-bottom: 10px;
  }
  .meta-rows {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px 12px;
  }
  .meta-rows-3 {
    grid-template-columns: repeat(3, 1fr);
  }
  .meta-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .meta-span-2 { grid-column: span 2; }
  .field-label {
    font-size: 9.5px;
    font-weight: 700;
    color: #5c665a;
    text-transform: uppercase;
    letter-spacing: 0.4px;
  }
  .field-value {
    font-size: 12.5px;
    font-weight: 700;
    color: #191c18;
    word-break: break-word;
  }
  .remarks-text {
    font-size: 11px;
    font-weight: 500;
    color: #374151;
    background: #ffffff;
    border: 1px solid #e5ebe2;
    border-radius: 6px;
    padding: 6px 8px;
  }

  /* Table Sections */
  .section {
    margin-top: 14px;
    border: 1px solid #d7e0d4;
    border-radius: 12px;
    overflow: hidden;
    background: #ffffff;
  }
  .section-header {
    padding: 10px 14px;
    background-color: #f3f7f1;
    border-bottom: 1px solid #dfe7dc;
    border-left: 4px solid #1b6d34;
    line-height: 1.3;
  }
  .section-title {
    font-size: 11px;
    font-weight: 800;
    line-height: 1.3;
    text-transform: uppercase;
    letter-spacing: 0.7px;
    color: #191c18;
    display: block;
  }

  .voucher-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  .voucher-table thead,
  .voucher-table thead tr {
    background-color: #1b6d34;
  }
  .voucher-table thead th {
    background-color: #1b6d34;
    border: 0;
    color: #ffffff;
    font-size: 9.5px;
    font-weight: 700;
    line-height: 1.3;
    text-transform: uppercase;
    letter-spacing: 0.4px;
    padding: 9px 8px;
    vertical-align: middle;
  }
  .voucher-table thead th:not(:last-child) {
    box-shadow: 1px 0 0 0 #1b6d34;
  }
  .th-left { text-align: left; }
  .th-center { text-align: center; }
  .th-remarks { padding-left: 14px !important; }
  .voucher-table tbody td {
    padding: 9px 8px;
    border-bottom: 1px solid #e8eee5;
    font-size: 11px;
    color: #191c18;
    vertical-align: middle;
    word-break: break-word;
  }
  .voucher-table tbody tr {
    page-break-inside: avoid;
  }
  .row-alt { background-color: #f8faf7; }
  .row-highlight { background-color: #ecfdf5; }
  .col-idx { text-align: center; color: #6b7280; font-weight: 700; }
  .col-name { text-align: left; font-weight: 700; color: #111827; }
  .col-size { text-align: center; font-weight: 600; color: #374151; }
  .col-center { text-align: center; }
  .col-qty { text-align: center; font-weight: 800; }
  .col-pending { text-align: center; font-weight: 700; color: #d97706; }
  .col-loaned { text-align: center; font-weight: 700; color: #4f46e5; }
  .col-remarks { text-align: left; font-size: 10.5px; color: #4b5563; padding-left: 14px !important; }
  .empty-cell { text-align: center; color: #9ca3af; padding: 16px !important; font-style: italic; }

  .pill-pending {
    display: inline-block;
    padding: 2px 7px;
    border-radius: 6px;
    background-color: #fef3c7;
    color: #92400e;
    font-weight: 700;
    line-height: 1.35;
    vertical-align: middle;
  }
  .pill-loaned {
    display: inline-block;
    padding: 2px 7px;
    border-radius: 6px;
    background-color: #e0e7ff;
    color: #3730a3;
    font-weight: 700;
    line-height: 1.35;
    vertical-align: middle;
  }
  .type-pill {
    display: inline-block;
    padding: 2px 9px;
    border-radius: 9999px;
    font-size: 9.5px;
    font-weight: 800;
    line-height: 1.35;
    white-space: nowrap;
    vertical-align: middle;
  }
  .target-tag {
    display: block;
    font-size: 8.5px;
    color: #15803d;
    font-weight: 800;
    margin-top: 2px;
  }
  .status-active { color: #15803d; font-weight: 800; font-size: 10px; }
  .status-reversed { color: #dc2626; font-weight: 800; font-size: 10px; }

  .total-row td {
    background-color: #f0f5ee;
    border-top: 2px solid #1b6d34;
    padding: 9px 8px;
    font-size: 11px;
    font-weight: 800;
    color: #191c18;
    vertical-align: middle;
  }
  .total-label { text-align: left; color: #1b6d34; padding-left: 12px !important; }

  /* Declaration & Dual Signatures */
  .declaration-box {
    margin-top: 18px;
    padding: 12px 16px;
    border: 1px solid #d7e0d4;
    border-left: 4px solid #1b6d34;
    border-radius: 8px;
    background-color: #fafcf9;
    page-break-inside: avoid;
  }
  .declaration-title {
    font-size: 9.5px;
    font-weight: 800;
    letter-spacing: 0.9px;
    color: #1b6d34;
    margin-bottom: 4px;
  }
  .declaration-zh {
    margin: 0 0 3px 0;
    font-size: 11px;
    font-weight: 600;
    color: #1f2937;
  }
  .declaration-en {
    margin: 0;
    font-size: 9.5px;
    color: #4b5563;
  }

  .sig-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 28px;
    margin-top: 18px;
    page-break-inside: avoid;
  }
  .sig-card {
    border: 1px solid #e3ebe0;
    border-radius: 10px;
    padding: 12px 16px;
    background-color: #ffffff;
    text-align: center;
  }
  .sig-area {
    height: 76px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .signature-img {
    max-height: 72px;
    max-width: 100%;
    object-fit: contain;
  }
  .sig-placeholder {
    font-size: 10px;
    color: #9ca3af;
    font-style: italic;
  }
  .sig-line {
    border-top: 1.5px solid #191c18;
    margin: 6px 0 8px 0;
  }
  .sig-label {
    font-size: 10px;
    font-weight: 800;
    color: #191c18;
    text-transform: uppercase;
    letter-spacing: 0.4px;
  }
  .sig-date {
    margin-top: 3px;
    font-size: 9.5px;
    color: #6b7280;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  .footer {
    margin-top: 20px;
    padding-top: 10px;
    border-top: 1px solid #e5ebe2;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 9px;
    color: #6b7280;
  }

  @page {
    size: A4 portrait;
    margin: 12mm;
  }
  @media print {
    html, body { background: #ffffff; }
    .voucher-page { max-width: 100%; padding: 0; }
  }
`;

export const buildFullVoucherHtmlDocument = (title: string, bodyContent: string): string => `
<!DOCTYPE html>
<html lang="zh-HK">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
    <style>${getCommonVoucherStyles()}</style>
  </head>
  <body>
    <div class="voucher-page">
      ${bodyContent}
    </div>
  </body>
</html>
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

  const imgs = Array.from(doc.querySelectorAll("img"));
  if (imgs.length > 0) {
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete) return resolve();
            const timer = setTimeout(resolve, 1500);
            img.onload = () => {
              clearTimeout(timer);
              resolve();
            };
            img.onerror = () => {
              clearTimeout(timer);
              resolve();
            };
          }),
      ),
    );
  }

  await new Promise((r) => setTimeout(r, 120));
};

/**
 * Prints an HTML voucher using a completely isolated hidden iframe.
 * Never triggers browser popup blockers (even after async operations or in PWA standalone mode).
 */
export const printHtmlViaIframe = async (
  title: string,
  bodyContent: string,
  onError?: (msg: string) => void,
): Promise<void> => {
  if (typeof document === "undefined") return;

  const fullHtml = buildFullVoucherHtmlDocument(title, bodyContent);
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "794px";
  iframe.style.height = "1123px";
  iframe.style.opacity = "0.001";
  iframe.style.pointerEvents = "none";
  iframe.style.border = "0";
  iframe.style.zIndex = "-9999";

  document.body.appendChild(iframe);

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

    // Fallback cleanup in case afterprint does not fire in some embedded webviews
    setTimeout(() => {
      if (document.body.contains(iframe)) {
        document.body.removeChild(iframe);
      }
    }, 60_000);
  } catch (err: any) {
    cleanup();
    console.error("Print iframe error:", err);
    if (onError) {
      onError(err?.message || "列印啟動失敗，請嘗試直接下載正式 PDF 檔案。");
    }
  }
};

export const printSingleRecordVoucher = async (
  record: UniformRecord,
  picSig?: string,
  memberSig?: string,
  t?: (k: string, vars?: any) => string,
  onError?: (msg: string) => void,
): Promise<void> => {
  const translate = t || ((k: string) => k);
  const dateTitle = formatSafeDateSlug(record.timestamp);
  const bodyContent = generateSingleRecordVoucherHTML(record, picSig, memberSig, translate);
  await printHtmlViaIframe(
    `Uniform Voucher - ${record.userName || "Member"} - ${dateTitle}`,
    bodyContent,
    onError,
  );
};

export const printMemberHistoryVoucher = async (
  record: UniformRecord,
  userRecords: UniformRecord[],
  picSig?: string,
  memberSig?: string,
  t?: (k: string, vars?: any) => string,
  onError?: (msg: string) => void,
): Promise<void> => {
  const translate = t || ((k: string) => k);
  const dateTitle = formatSafeDateSlug(record.timestamp);
  const bodyContent = generateMemberHistoryHTML(record, userRecords, picSig, memberSig, translate);
  await printHtmlViaIframe(
    `Member Uniform Statement - ${record.userName || "Member"} - ${dateTitle}`,
    bodyContent,
    onError,
  );
};

export const printAllUniformRecordsReport = async (
  records: UniformRecord[],
  t?: (k: string, vars?: any) => string,
  onError?: (msg: string) => void,
): Promise<void> => {
  const translate = t || ((k: string) => k);
  const dateTitle = formatSafeDateSlug(new Date());
  const bodyContent = generateAllUniformRecordsReportHTML(records, translate);
  await printHtmlViaIframe(
    `Uniform History Report - ${dateTitle}`,
    bodyContent,
    onError,
  );
};

/**
 * Renders HTML inside an isolated iframe (immune to Tailwind v4 oklch() stylesheets)
 * and slices the resulting canvas cleanly into paginated A4 PDF pages.
 */
const renderVoucherToPdf = async (
  title: string,
  bodyContent: string,
  fileName: string,
): Promise<{
  base64: string;
  pdf: JsPDFType;
  blob: Blob;
  fileName: string;
}> => {
  const [{ default: html2canvas }, jspdfModule] = await Promise.all([
    import("html2canvas"),
    import("jspdf"),
  ]);
  const JsPDFCtor = (jspdfModule as any).jsPDF || (jspdfModule as any).default;

  const fullHtml = buildFullVoucherHtmlDocument(title, bodyContent);
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.left = "-10000px";
  iframe.style.top = "0";
  iframe.style.width = "794px";
  iframe.style.height = "1123px";
  iframe.style.opacity = "0.001";
  iframe.style.pointerEvents = "none";
  iframe.style.border = "0";
  iframe.style.zIndex = "-9999";

  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      throw new Error("無法初始化 PDF 渲染環境");
    }

    doc.open();
    doc.write(fullHtml);
    doc.close();

    await waitForIframeReady(doc);

    const contentEl = (doc.querySelector(".voucher-page") as HTMLElement) || doc.body;
    const totalHeight = Math.max(1123, doc.body.scrollHeight + 24);
    iframe.style.height = `${totalHeight}px`;

    const canvas = await html2canvas(contentEl, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: "#ffffff",
      width: contentEl.scrollWidth || 794,
      windowWidth: 794,
    });

    const pdf = new JsPDFCtor("p", "mm", "a4") as JsPDFType;
    const pageWidthMm = 210;
    const pageHeightMm = 297;
    const marginXMm = 8;
    const marginTopMm = 8;
    const marginBottomMm = 12;
    const contentWidthMm = pageWidthMm - marginXMm * 2;
    const contentHeightMm = pageHeightMm - marginTopMm - marginBottomMm;

    // Slice canvas page-by-page so each PDF page stays crisp with clean margins
    const pxPerMm = canvas.width / contentWidthMm;
    const sliceHeightPx = Math.floor(contentHeightMm * pxPerMm);
    const totalPages = Math.max(1, Math.ceil(canvas.height / sliceHeightPx));

    for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
      if (pageIdx > 0) pdf.addPage();

      const srcY = pageIdx * sliceHeightPx;
      const currentSlicePx = Math.min(sliceHeightPx, canvas.height - srcY);
      const pageCanvas = document.createElement("canvas");
      pageCanvas.width = canvas.width;
      pageCanvas.height = currentSlicePx;

      const ctx = pageCanvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        ctx.drawImage(
          canvas,
          0,
          srcY,
          canvas.width,
          currentSlicePx,
          0,
          0,
          canvas.width,
          currentSlicePx,
        );
      }

      const sliceImgData = pageCanvas.toDataURL("image/jpeg", 0.95);
      const renderedHeightMm = currentSlicePx / pxPerMm;
      pdf.addImage(sliceImgData, "JPEG", marginXMm, marginTopMm, contentWidthMm, renderedHeightMm);

      // Subtle footer page number
      pdf.setFontSize(8);
      pdf.setTextColor(120, 128, 118);
      pdf.text(
        `Page ${pageIdx + 1} / ${totalPages}`,
        pageWidthMm / 2,
        pageHeightMm - 5,
        { align: "center" },
      );
    }

    const blob = pdf.output("blob");
    let base64String = pdf.output("datauristring");
    if (base64String.indexOf("base64,") !== -1) {
      base64String = base64String.split("base64,")[1];
    }

    return {
      base64: base64String,
      pdf,
      blob,
      fileName,
    };
  } finally {
    if (document.body.contains(iframe)) {
      document.body.removeChild(iframe);
    }
  }
};

export const createSingleRecordPDF = async (
  record: UniformRecord,
  picSig?: string,
  memberSig?: string,
  t?: (k: string, vars?: any) => string,
): Promise<{
  base64: string;
  pdf: JsPDFType;
  blob: Blob;
  fileName: string;
}> => {
  const translate = t || ((k: string) => k);
  const safeName = (record.userName || "Member").replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, "_");
  const memberNo = record.userMemberNo || "";
  const recordIdStr = record.id ? record.id.substring(0, 8) : Date.now().toString().slice(-6);
  const fileName = `Uniform_Voucher_${memberNo ? memberNo + "_" : ""}${safeName}_${recordIdStr}.pdf`;

  const bodyContent = generateSingleRecordVoucherHTML(record, picSig, memberSig, translate);
  return renderVoucherToPdf(`Uniform Voucher - ${record.userName || "Member"}`, bodyContent, fileName);
};

export const createMemberHistoryPDF = async (
  record: UniformRecord,
  userRecords: UniformRecord[],
  picSig?: string,
  memberSig?: string,
  t?: (k: string, vars?: any) => string,
): Promise<{
  base64: string;
  pdf: JsPDFType;
  blob: Blob;
  fileName: string;
}> => {
  const translate = t || ((k: string) => k);
  const safeName = (record.userName || "Member").replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, "_");
  const memberNo = record.userMemberNo || "";
  const dateSlug = formatSafeDateSlug(new Date());
  const fileName = `Uniform_History_${memberNo ? memberNo + "_" : ""}${safeName}_${dateSlug}.pdf`;

  const bodyContent = generateMemberHistoryHTML(record, userRecords, picSig, memberSig, translate);
  return renderVoucherToPdf(`Member Uniform Statement - ${record.userName || "Member"}`, bodyContent, fileName);
};
