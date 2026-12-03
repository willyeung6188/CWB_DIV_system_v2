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

export const formatRecordDateTime = (dateVal: any): string => {
  if (!dateVal) return "-";
  try {
    const d = dateVal?.toDate ? dateVal.toDate() : new Date(dateVal);
    if (isNaN(d.getTime())) return "-";
    return format(d, "yyyy-MM-dd HH:mm");
  } catch {
    return "-";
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

const getTransactionTypeColor = (type: string): string => {
  switch (type) {
    case "issue":
    case "reversal":
      return "#10b981";
    case "exchange":
      return "#3b82f6";
    case "return":
      return "#ef4444";
    default:
      return "#f59e0b";
  }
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
        <div class="section-title" style="color: #ef4444;">${escapeHtml(translate("returned_items_title"))} (${returned.length})</div>
        <table>
          <thead>
            <tr>
              <th style="width: 35%;">${escapeHtml(translate("header_items"))}</th>
              <th style="width: 12%;">${escapeHtml(translate("quantity"))}</th>
              <th style="width: 13%;">${escapeHtml(translate("header_pending"))}</th>
              <th style="width: 13%;">${escapeHtml(translate("header_loaned"))}</th>
              <th style="width: 12%;">${escapeHtml(translate("size"))}</th>
              <th style="width: 15%;">${escapeHtml(translate("header_remarks"))}</th>
            </tr>
          </thead>
          <tbody>
            ${
              returned.length === 0
                ? `<tr><td colspan="6" style="text-align: center; color: #999; padding: 12px;">- ${escapeHtml(translate("no_items"))} -</td></tr>`
                : returned
                    .map(
                      (item) => `
                  <tr>
                    <td style="font-weight: bold;">${escapeHtml(item.itemName || (item as any).name || "Unknown")}</td>
                    <td style="font-weight: bold; color: #ef4444;">x${Math.abs(item.quantity || 0)}</td>
                    <td style="color: #f59e0b; font-weight: bold;">${item.secondaryQuantity ? `x${Math.abs(item.secondaryQuantity)}` : "-"}</td>
                    <td style="color: #6366f1; font-weight: bold;">${item.loanedQuantity ? `x${Math.abs(item.loanedQuantity)}` : "-"}</td>
                    <td>${escapeHtml(item.size || "-")}</td>
                    <td>${escapeHtml(item.remarks || "-")}</td>
                  </tr>
                `,
                    )
                    .join("")
            }
          </tbody>
        </table>
      </div>
      <div class="section" style="margin-top: 15px;">
        <div class="section-title" style="color: #3b82f6;">${escapeHtml(translate("reissued_items_title"))} (${reissued.length})</div>
        <table>
          <thead>
            <tr>
              <th style="width: 35%;">${escapeHtml(translate("header_items"))}</th>
              <th style="width: 12%;">${escapeHtml(translate("quantity"))}</th>
              <th style="width: 13%;">${escapeHtml(translate("header_pending"))}</th>
              <th style="width: 13%;">${escapeHtml(translate("header_loaned"))}</th>
              <th style="width: 12%;">${escapeHtml(translate("size"))}</th>
              <th style="width: 15%;">${escapeHtml(translate("header_remarks"))}</th>
            </tr>
          </thead>
          <tbody>
            ${
              reissued.length === 0
                ? `<tr><td colspan="6" style="text-align: center; color: #999; padding: 12px;">- ${escapeHtml(translate("no_items"))} -</td></tr>`
                : reissued
                    .map(
                      (item) => `
                  <tr>
                    <td style="font-weight: bold;">${escapeHtml(item.itemName || (item as any).name || "Unknown")}</td>
                    <td style="font-weight: bold; color: #3b82f6;">x${Math.abs(item.quantity || 0)}</td>
                    <td style="color: #f59e0b; font-weight: bold;">${item.secondaryQuantity ? `x${Math.abs(item.secondaryQuantity)}` : "-"}</td>
                    <td style="color: #6366f1; font-weight: bold;">${item.loanedQuantity ? `x${Math.abs(item.loanedQuantity)}` : "-"}</td>
                    <td>${escapeHtml(item.size || "-")}</td>
                    <td>${escapeHtml(item.remarks || "-")}</td>
                  </tr>
                `,
                    )
                    .join("")
            }
          </tbody>
        </table>
      </div>
      ${
        otherItems.length > 0
          ? `
        <div class="section" style="margin-top: 15px;">
          <div class="section-title">${escapeHtml(translate("other_exchanged_items_title"))} (${otherItems.length})</div>
          <table>
            <thead>
              <tr>
                <th style="width: 35%;">${escapeHtml(translate("header_items"))}</th>
                <th style="width: 12%;">${escapeHtml(translate("quantity"))}</th>
                <th style="width: 13%;">${escapeHtml(translate("header_pending"))}</th>
                <th style="width: 13%;">${escapeHtml(translate("header_loaned"))}</th>
                <th style="width: 12%;">${escapeHtml(translate("size"))}</th>
                <th style="width: 15%;">${escapeHtml(translate("header_remarks"))}</th>
              </tr>
            </thead>
            <tbody>
              ${otherItems
                .map(
                  (item) => `
                <tr>
                  <td style="font-weight: bold;">${escapeHtml(item.itemName || (item as any).name || "Unknown")}</td>
                  <td>x${Math.abs(item.quantity || 0)}</td>
                  <td style="color: #f59e0b; font-weight: bold;">${item.secondaryQuantity ? `x${Math.abs(item.secondaryQuantity)}` : "-"}</td>
                  <td style="color: #6366f1; font-weight: bold;">${item.loanedQuantity ? `x${Math.abs(item.loanedQuantity)}` : "-"}</td>
                  <td>${escapeHtml(item.size || "-")}</td>
                  <td>${escapeHtml(item.remarks || "-")}</td>
                </tr>
              `,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `
          : ""
      }
    `;
  } else {
    selectedItemsHtml = `
      <div class="section">
        <div class="section-title">${escapeHtml(translate("selected_transaction_title"))}</div>
        <table>
          <thead>
            <tr>
              <th style="width: 35%;">${escapeHtml(translate("header_items"))}</th>
              <th style="width: 12%;">${escapeHtml(translate("quantity"))}</th>
              <th style="width: 13%;">${escapeHtml(translate("header_pending"))}</th>
              <th style="width: 13%;">${escapeHtml(translate("header_loaned"))}</th>
              <th style="width: 12%;">${escapeHtml(translate("size"))}</th>
              <th style="width: 15%;">${escapeHtml(translate("header_remarks"))}</th>
            </tr>
          </thead>
          <tbody>
            ${
              rawItems.length === 0
                ? `<tr><td colspan="6" style="text-align: center; color: #999; padding: 12px;">- ${escapeHtml(translate("no_items"))} -</td></tr>`
                : rawItems
                    .map(
                      (item) => `
                  <tr>
                    <td style="font-weight: bold;">${escapeHtml(item.itemName || (item as any).name || "Unknown")}</td>
                    <td>x${Math.abs(item.quantity || 0)}</td>
                    <td style="color: #f59e0b; font-weight: bold;">${item.secondaryQuantity ? `x${Math.abs(item.secondaryQuantity)}` : "-"}</td>
                    <td style="color: #6366f1; font-weight: bold;">${item.loanedQuantity ? `x${Math.abs(item.loanedQuantity)}` : "-"}</td>
                    <td>${escapeHtml(item.size || "-")}</td>
                    <td>${escapeHtml(item.remarks || "-")}</td>
                  </tr>
                `,
                    )
                    .join("")
            }
          </tbody>
        </table>
      </div>
    `;
  }

  const typeColor = getTransactionTypeColor(record.transactionType);
  const typeText = getTransactionTypeText(record.transactionType, translate);
  const safePicSig = sanitizeSignatureDataUrl(picSig);
  const safeMemberSig = sanitizeSignatureDataUrl(memberSig);

  return `
    <div class="header">
      <h1>${escapeHtml(translate("st_john_title"))}</h1>
      <p>${escapeHtml(translate("single_record_voucher_title"))}</p>
    </div>
    
    <div class="grid">
       <div class="section" style="margin-top: 0;">
          <div class="section-title">${escapeHtml(translate("officer_member_info"))}</div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
            <div>
              <div class="field-label">${escapeHtml(translate("name_label"))}</div>
              <div class="field-value">${escapeHtml(record.userName)}</div>
            </div>
            <div>
              <div class="field-label">${escapeHtml(translate("member_no_label"))}</div>
              <div class="field-value">${escapeHtml(record.userMemberNo || "-")}</div>
            </div>
            <div>
              <div class="field-label">${escapeHtml(translate("rank_label"))}</div>
              <div class="field-value">${escapeHtml((record.userRank || "").toUpperCase() || "-")}</div>
            </div>
            <div>
              <div class="field-label">${escapeHtml(translate("gender_label"))} / 支隊</div>
              <div class="field-value">${escapeHtml(record.userGender || "-")} / ${escapeHtml(record.userDivision || "-")}</div>
            </div>
            <div style="grid-column: span 2;">
              <div class="field-label">${escapeHtml(translate("report_generated"))}</div>
              <div class="field-value" style="font-size: 11px;">${escapeHtml(formatRecordDateTime(new Date()))}</div>
            </div>
          </div>
       </div>
       <div class="section" style="margin-top: 0;">
          <div class="section-title">${escapeHtml(translate("record_details_title"))}</div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
            <div>
              <div class="field-label">${escapeHtml(translate("date_label"))}</div>
              <div class="field-value">${escapeHtml(formatRecordDateTime(record.timestamp))}</div>
            </div>
            <div>
              <div class="field-label">${escapeHtml(translate("type_label"))}</div>
              <div class="field-value" style="color: ${typeColor};">${escapeHtml(typeText)}</div>
            </div>
            <div style="grid-column: span 2;">
              <div class="field-label">紀錄編號 ID</div>
              <div class="field-value" style="font-family: monospace; font-size: 11px;">${escapeHtml(record.id)}</div>
            </div>
            ${
              record.remarks
                ? `
              <div style="grid-column: span 2;">
                <div class="field-label">${escapeHtml(translate("remarks_label"))}</div>
                <div class="field-value" style="font-size: 11px; font-weight: normal; color: #4b5563;">${escapeHtml(record.remarks)}</div>
              </div>
            `
                : ""
            }
          </div>
       </div>
    </div>

    ${selectedItemsHtml}

    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 40px;">
      <div class="signature-box">
        ${safePicSig ? `<img src="${safePicSig}" class="signature-img" />` : `<div style="height: 60px;"></div>`}
        <div class="field-label">${escapeHtml(translate("pic_signature_label"))}</div>
      </div>
      <div class="signature-box">
        ${safeMemberSig ? `<img src="${safeMemberSig}" class="signature-img" />` : `<div style="height: 60px;"></div>`}
        <div class="field-label">${escapeHtml(translate("member_signature_label"))}</div>
      </div>
    </div>

    <div class="footer">
      © ${new Date().getFullYear()} ${escapeHtml(translate("receipt_footer"))}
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
      if (item.loanedQuantity) existing.loanedQty += Math.abs(item.loanedQuantity);
      if (item.secondaryQuantity) existing.pendingQty += Math.abs(item.secondaryQuantity);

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
        ? Math.max(0, existing.quantity - existing.pendingQty)
        : existing.quantity;
  });

  const activeHoldingList = Array.from(activeItemsMap.values()).filter(
    (item) => item.quantity !== 0 || item.netQty !== 0 || item.loanedQty > 0 || item.pendingQty > 0,
  );

  // All related uniform records table
  const allRecordsRowsHtml = userRecords
    .map((r) => {
      const rColor = getTransactionTypeColor(r.transactionType);
      const rText = getTransactionTypeText(r.transactionType, translate);

      const rItems = getUniformRecordItems(r);
      const itemsDetail = rItems
        .map((i) => {
          const extra: string[] = [];
          if (i.loanedQuantity)
            extra.push(
              `<span style="color: #6366f1; font-weight: bold;">${escapeHtml(translate("loaned_label"))}: x${Math.abs(i.loanedQuantity)}</span>`,
            );
          if (i.secondaryQuantity)
            extra.push(
              `<span style="color: #f59e0b; font-weight: bold;">${escapeHtml(translate("pending_label"))}: x${Math.abs(i.secondaryQuantity)}</span>`,
            );
          if (r.transactionType === "exchange") {
            const isRet = isReturnItem(i);
            extra.push(
              `<span style="color: ${isRet ? "#ef4444" : "#10b981"}; font-weight: bold;">[${escapeHtml(isRet ? translate("return_action") : translate("issue_action"))}]</span>`,
            );
          }
          const extraStr = extra.length > 0 ? ` (${extra.join(", ")})` : "";
          const sizeStr = i.size && i.size !== "N/A" ? ` [${escapeHtml(i.size)}]` : "";
          return `<div style="margin-bottom: 3px;">• <strong>${escapeHtml(i.itemName || (i as any).name || "Unknown")}</strong>${sizeStr} x${Math.abs(i.quantity || 0)}${extraStr}</div>`;
        })
        .join("");

      const isCurrent = r.id === record.id;

      return `
        <tr style="${isCurrent ? "background-color: #f0fdf4;" : ""}">
          <td style="font-size: 11px; white-space: nowrap;">
            ${escapeHtml(formatRecordDateTime(r.timestamp))}
            ${isCurrent ? `<span style="display: block; font-size: 9px; color: #10b981; font-weight: bold;">[指定紀錄 TARGET]</span>` : ""}
          </td>
          <td>
            <span style="font-weight: bold; color: ${rColor};">
              ${escapeHtml(rText)}
            </span>
          </td>
          <td style="font-size: 11px;">${itemsDetail || '<span style="color: #999;">-</span>'}</td>
          <td>
            ${
              r.isReversed
                ? `<span style="color: #ef4444; font-weight: bold; font-size: 10px;">${escapeHtml(translate("reversed_tag"))}</span>`
                : `<span style="color: #10b981; font-weight: bold; font-size: 10px;">${escapeHtml(translate("active_status"))}</span>`
            }
          </td>
          <td style="font-size: 10px; font-family: monospace; color: #666;">${escapeHtml(r.id)}</td>
          <td style="font-size: 11px; color: #666;">${escapeHtml(r.remarks || "-")}</td>
        </tr>
      `;
    })
    .join("");

  const holdingRowsHtml =
    activeHoldingList.length === 0
      ? `<tr><td colspan="6" style="text-align: center; color: #999; padding: 15px;">- 暫無現時持有或借出項目 -</td></tr>`
      : activeHoldingList
          .map(
            (h) => `
        <tr>
          <td style="font-weight: bold;">${escapeHtml(h.name)}</td>
          <td>${escapeHtml(h.size)}</td>
          <td style="font-weight: bold;">x${h.quantity}</td>
          <td style="color: #f59e0b; font-weight: bold;">${h.pendingQty > 0 ? `x${h.pendingQty}` : "-"}</td>
          <td style="font-weight: bold; color: ${h.netQty > 0 ? "#10b981" : h.netQty < 0 ? "#ef4444" : "#666"};">x${h.netQty}</td>
          <td style="color: #6366f1; font-weight: bold;">${h.loanedQty > 0 ? `x${h.loanedQty}` : "-"}</td>
        </tr>
      `,
          )
          .join("");

  const safePicSig = sanitizeSignatureDataUrl(picSig);
  const safeMemberSig = sanitizeSignatureDataUrl(memberSig);

  return `
    <div class="header">
      <h1>${escapeHtml(translate("st_john_title"))}</h1>
      <p>${escapeHtml(translate("member_history_voucher_title"))}</p>
    </div>
    
    <div class="section" style="margin-top: 0;">
      <div class="section-title">${escapeHtml(translate("officer_member_info"))}</div>
      <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px;">
        <div>
          <div class="field-label">${escapeHtml(translate("name_label"))}</div>
          <div class="field-value">${escapeHtml(record.userName)}</div>
        </div>
        <div>
          <div class="field-label">${escapeHtml(translate("member_no_label"))}</div>
          <div class="field-value">${escapeHtml(record.userMemberNo || "-")}</div>
        </div>
        <div>
          <div class="field-label">${escapeHtml(translate("rank_label"))}</div>
          <div class="field-value">${escapeHtml((record.userRank || "").toUpperCase() || "-")}</div>
        </div>
        <div>
          <div class="field-label">${escapeHtml(translate("gender_label"))} / 支隊</div>
          <div class="field-value">${escapeHtml(record.userGender || "-")} / ${escapeHtml(record.userDivision || "-")}</div>
        </div>
        <div>
          <div class="field-label">${escapeHtml(translate("total_records_count"))}</div>
          <div class="field-value" style="color: #3b82f6;">${userRecords.length} 筆</div>
        </div>
        <div>
          <div class="field-label">${escapeHtml(translate("report_generated"))}</div>
          <div class="field-value" style="font-size: 11px;">${escapeHtml(formatRecordDateTime(new Date()))}</div>
        </div>
      </div>
    </div>

    <!-- 現時借用及持有狀態總結 -->
    <div class="section">
      <div class="section-title">${escapeHtml(translate("current_holding_summary"))}</div>
      <table>
        <thead>
          <tr>
            <th style="width: 32%;">${escapeHtml(translate("header_items"))}</th>
            <th style="width: 12%;">${escapeHtml(translate("size"))}</th>
            <th style="width: 14%;">${escapeHtml(translate("header_quantity") || translate("quantity"))}</th>
            <th style="width: 14%;">${escapeHtml(translate("header_pending"))}</th>
            <th style="width: 14%;">${escapeHtml(translate("net_holding_qty"))}</th>
            <th style="width: 14%;">${escapeHtml(translate("header_loaned"))}</th>
          </tr>
        </thead>
        <tbody>
          ${holdingRowsHtml}
        </tbody>
      </table>
    </div>

    <!-- 該隊員所有相關制服借還往來紀錄 -->
    <div class="section">
      <div class="section-title">
        ${escapeHtml(translate("all_member_uniform_history"))} (${userRecords.length})
      </div>
      <table>
        <thead>
          <tr>
            <th style="width: 18%;">${escapeHtml(translate("header_date"))}</th>
            <th style="width: 12%;">${escapeHtml(translate("header_type"))}</th>
            <th style="width: 40%;">${escapeHtml(translate("header_items"))}</th>
            <th style="width: 10%;">${escapeHtml(translate("status_header"))}</th>
            <th style="width: 10%;">ID</th>
            <th style="width: 10%;">${escapeHtml(translate("header_remarks"))}</th>
          </tr>
        </thead>
        <tbody>
          ${allRecordsRowsHtml}
        </tbody>
      </table>
    </div>

    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 40px;">
      <div class="signature-box">
        ${safePicSig ? `<img src="${safePicSig}" class="signature-img" />` : `<div style="height: 60px;"></div>`}
        <div class="field-label">${escapeHtml(translate("verifier_signature_label"))}</div>
      </div>
      <div class="signature-box">
        ${safeMemberSig ? `<img src="${safeMemberSig}" class="signature-img" />` : `<div style="height: 60px;"></div>`}
        <div class="field-label">${escapeHtml(translate("member_confirm_signature_label"))}</div>
      </div>
    </div>

    <div class="footer">
      © ${new Date().getFullYear()} ${escapeHtml(translate("receipt_footer"))}
    </div>
  `;
};

const getCommonStyles = () => `
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; padding: 35px 40px; color: #141414; background: #fff; line-height: 1.5; }
  .header { text-align: center; border-bottom: 3px solid #141414; padding-bottom: 18px; margin-bottom: 22px; }
  .header h1 { margin: 0; font-size: 22px; text-transform: uppercase; letter-spacing: 2px; }
  .header p { margin: 4px 0 0; font-size: 12px; font-weight: bold; opacity: 0.6; }
  .section { margin-top: 20px; border: 1px solid #e5e7eb; padding: 16px; border-radius: 10px; background: #fff; }
  .section-title { font-size: 11px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px; color: #4b5563; margin-bottom: 10px; border-bottom: 1px solid #f3f4f6; padding-bottom: 5px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .field-label { font-size: 10px; font-weight: bold; color: #6b7280; margin-bottom: 3px; text-transform: uppercase; }
  .field-value { font-size: 13px; font-weight: bold; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th { text-align: left; background: #f9fafb; padding: 9px 8px; font-size: 10px; text-transform: uppercase; letter-spacing: 1px; border-bottom: 2px solid #141414; color: #374151; }
  td { padding: 9px 8px; border-bottom: 1px solid #e5e7eb; font-size: 11px; vertical-align: middle; }
  .footer { margin-top: 35px; border-top: 1px solid #eee; padding-top: 10px; font-size: 9px; color: #999; text-align: right; }
  .signature-box { border-top: 1px solid #141414; padding-top: 10px; text-align: center; position: relative; min-height: 80px; }
  .signature-img { max-height: 75px; max-width: 100%; object-fit: contain; }
  @media print {
    .no-print { display: none; }
    body { padding: 15px; }
  }
`;

export const printSingleRecordVoucher = (
  record: UniformRecord,
  picSig?: string,
  memberSig?: string,
  t?: (k: string, vars?: any) => string,
  onError?: (msg: string) => void,
) => {
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    if (onError) {
      onError("瀏覽器封鎖了彈出列印視窗，請在瀏覽器網址列設定中允許彈出視窗，或直接點選「產生並下載正式憑證」下載 PDF 檔案。");
    }
    return;
  }

  const translate = t || ((k: string) => k);
  const dateTitle = record.timestamp
    ? format(new Date(record.timestamp), "yyyyMMdd")
    : format(new Date(), "yyyyMMdd");

  const bodyContent = generateSingleRecordVoucherHTML(record, picSig, memberSig, translate);

  printWindow.document.open();
  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Uniform Voucher - ${escapeHtml(record.userName)} - ${escapeHtml(dateTitle)}</title>
        <meta charset="utf-8" />
        <style>${getCommonStyles()}</style>
      </head>
      <body>
        <div class="no-print" style="position: fixed; top: 20px; right: 20px; z-index: 999;">
          <button onclick="window.print()" style="padding: 10px 24px; background: #141414; color: white; border: none; font-weight: bold; cursor: pointer; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);">
            ${escapeHtml(translate("print_or_pdf"))}
          </button>
        </div>
        ${bodyContent}
      </body>
    </html>
  `);
  printWindow.document.close();
  printWindow.focus();
};

export const printMemberHistoryVoucher = (
  record: UniformRecord,
  userRecords: UniformRecord[],
  picSig?: string,
  memberSig?: string,
  t?: (k: string, vars?: any) => string,
  onError?: (msg: string) => void,
) => {
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    if (onError) {
      onError("瀏覽器封鎖了彈出列印視窗，請在瀏覽器網址列設定中允許彈出視窗。");
    }
    return;
  }

  const translate = t || ((k: string) => k);
  const dateTitle = record.timestamp
    ? format(new Date(record.timestamp), "yyyyMMdd")
    : format(new Date(), "yyyyMMdd");

  const bodyContent = generateMemberHistoryHTML(record, userRecords, picSig, memberSig, translate);

  printWindow.document.open();
  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Member Uniform Statement - ${escapeHtml(record.userName)} - ${escapeHtml(dateTitle)}</title>
        <meta charset="utf-8" />
        <style>${getCommonStyles()}</style>
      </head>
      <body>
        <div class="no-print" style="position: fixed; top: 20px; right: 20px; z-index: 999;">
          <button onclick="window.print()" style="padding: 10px 24px; background: #141414; color: white; border: none; font-weight: bold; cursor: pointer; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);">
            ${escapeHtml(translate("print_or_pdf"))}
          </button>
        </div>
        ${bodyContent}
      </body>
    </html>
  `);
  printWindow.document.close();
  printWindow.focus();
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
  const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
    import("html2canvas"),
    import("jspdf"),
  ]);
  const translate = t || ((k: string) => k);
  const container = document.createElement("div");
  container.style.position = "fixed";
  container.style.left = "0px";
  container.style.top = "0px";
  container.style.width = "800px";
  container.style.zIndex = "-9999";
  container.style.opacity = "0.01";
  container.style.pointerEvents = "none";
  container.style.background = "#ffffff";
  container.style.padding = "35px";
  container.style.color = "#141414";
  container.style.fontFamily = "sans-serif";

  container.innerHTML = `
    <style>${getCommonStyles()}</style>
    ${generateSingleRecordVoucherHTML(record, picSig, memberSig, translate)}
  `;

  document.body.appendChild(container);

  try {
    await new Promise((resolve) => setTimeout(resolve, 300));

    const canvas = await html2canvas(container, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: "#ffffff",
      windowWidth: 1000,
      x: 0,
      y: 0,
    });

    const imgData = canvas.toDataURL("image/jpeg", 0.95);
    const pdf = new jsPDF("p", "mm", "a4");
    const imgWidth = 210;
    const pageHeight = 297;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;
    let heightLeft = imgHeight;
    let position = 0;

    pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;

    while (heightLeft > 2) {
      position = heightLeft - imgHeight;
      pdf.addPage();
      pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;
    }

    const blob = pdf.output("blob");
    let base64String = pdf.output("datauristring");
    if (base64String.indexOf("base64,") !== -1) {
      base64String = base64String.split("base64,")[1];
    }

    const safeName = (record.userName || "Member").replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, "_");
    const memberNo = record.userMemberNo || "";
    const recordIdStr = record.id ? record.id.substring(0, 8) : Date.now().toString().slice(-6);
    const fileName = `Uniform_Voucher_${memberNo ? memberNo + "_" : ""}${safeName}_${recordIdStr}.pdf`;

    return {
      base64: base64String,
      pdf,
      blob,
      fileName,
    };
  } finally {
    if (document.body.contains(container)) {
      document.body.removeChild(container);
    }
  }
};
