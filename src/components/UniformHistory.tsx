import * as React from "react";
import { 
  History, Search, FileSpreadsheet, FileDown, CheckCircle2, AlertCircle, 
  Plus, ArrowRightLeft, RotateCcw, Clock, Printer, FileText 
} from "lucide-react";
import { format } from "date-fns";
import { UniformRecord } from "../types";
import { cn } from "../lib/utils";
import { escapeHtml } from "../lib/sanitize";
import { exportRowsToExcel } from "../lib/excelExport";

interface UniformHistoryProps {
  uniformRecords: UniformRecord[];
  uniformHistorySearch: string;
  setUniformHistorySearch: (val: string) => void;
  quickActionResult: { type: "success" | "error" | "info"; message: string } | null;
  formatDateTime: (date: any) => string;
  setSelectedUniformRecord: (record: UniformRecord) => void;
  setPicSignatureData: (val: string | null) => void;
  setMemberSignatureData: (val: string | null) => void;
  setShowSignatureModal: (val: boolean) => void;
  handleReverseUniformRecord: (record: UniformRecord) => void;
  handleExportSingleRecordPDF: (record: UniformRecord, picSig?: string, memberSig?: string) => void;
  handleExportMemberHistoryPDF?: (record: UniformRecord, picSig?: string, memberSig?: string) => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

const UniformHistory: React.FC<UniformHistoryProps> = ({
  uniformRecords,
  uniformHistorySearch,
  setUniformHistorySearch,
  quickActionResult,
  formatDateTime,
  setSelectedUniformRecord,
  setPicSignatureData,
  setMemberSignatureData,
  setShowSignatureModal,
  handleReverseUniformRecord,
  handleExportSingleRecordPDF,
  handleExportMemberHistoryPDF,
  t,
}) => {

  const handleExportUniformHistoryExcel = async () => {
    const filteredRecords = uniformRecords.filter(
      (record) =>
        !uniformHistorySearch ||
        record.userName
          ?.toLowerCase()
          .includes(uniformHistorySearch.toLowerCase()) ||
        record.userMemberNo
          ?.toLowerCase()
          .includes(uniformHistorySearch.toLowerCase()),
    );

    const data = filteredRecords.flatMap((record) =>
      record.items.map((item) => ({
        [t("timestamp")]: formatDateTime(record.timestamp),
        [t("member_name")]: record.userName,
        [t("member_no")]: record.userMemberNo,
        [t("rank")]: record.userRank,
        [t("category")]:
          record.transactionType === "issue"
            ? t("issue_label")
            : record.transactionType === "exchange"
              ? t("exchange_label")
              : record.transactionType === "return"
                ? t("return_label")
                : record.transactionType === "reversal"
                  ? t("reversal_label")
                  : record.transactionType === "restock"
                    ? t("restock_label")
                    : t("backorder_label"),
        [t("item_name")]: item.itemName,
        [t("size")]: item.size || "-",
        [t("quantity")]: item.quantity,
        [t("action_label")]: item.exchangeType === "return" ? t("return_action") : t("issue_action"),
        [t("remarks_label")]: record.remarks || "",
      })),
    );

    await exportRowsToExcel(
      data,
      "Uniform History",
      `${t("export_uniform_filename")}_${format(new Date(), "yyyyMMdd")}.xlsx`,
    );
  };

  const handleExportUniformHistoryPDF = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const filteredRecords = uniformRecords.filter(
      (record) =>
        !uniformHistorySearch ||
        record.userName
          ?.toLowerCase()
          .includes(uniformHistorySearch.toLowerCase()) ||
        record.userMemberNo
          ?.toLowerCase()
          .includes(uniformHistorySearch.toLowerCase()),
    );

    const recordsHtml = filteredRecords
      .map(
        (record) => `
      <tr style="border-bottom: 1px solid #eee;">
        <td style="padding: 10px; font-size: 11px;">${escapeHtml(formatDateTime(record.timestamp))}</td>
        <td style="padding: 10px; font-size: 11px;">
          <span style="font-weight: bold; color: ${
            record.transactionType === "issue" ||
            record.transactionType === "reversal"
              ? "#10b981"
              : record.transactionType === "exchange"
                ? "#3b82f6"
                : record.transactionType === "return"
                  ? "#ef4444"
                  : "#f59e0b"
          }">
            ${escapeHtml(
              record.transactionType === "issue"
                ? t("issue_label")
                : record.transactionType === "exchange"
                  ? t("exchange_label")
                  : record.transactionType === "return"
                    ? t("return_label")
                    : record.transactionType === "reversal"
                      ? t("reversal_label")
                      : record.transactionType === "restock"
                        ? t("restock_label")
                        : t("backorder_label"),
            )}
          </span>
        </td>
        <td style="padding: 10px; font-size: 11px;">
          <div style="font-weight: bold;">${escapeHtml(record.userName)}</div>
          <div style="font-size: 9px; color: #666;">${escapeHtml(record.userRank)} | ${escapeHtml(record.userMemberNo)}</div>
        </td>
        <td style="padding: 10px; font-size: 11px;">
          ${record.items
            .map(
              (item) => `
            <div style="${
              item.exchangeType === "return"
                ? "color: #ef4444;"
                : item.exchangeType === "issue"
                  ? "color: #3b82f6;"
                  : ""
            }">
              ${escapeHtml(item.itemName)} x${escapeHtml(item.quantity)} ${item.size ? `(${escapeHtml(item.size)})` : ""}
              ${item.exchangeType ? `[${escapeHtml(item.exchangeType === "return" ? t("return_action") : t("issue_action"))}]` : ""}
            </div>
          `,
            )
            .join("")}
        </td>
        <td style="padding: 10px; font-size: 10px; color: #666;">${escapeHtml(record.remarks || "-")}</td>
      </tr>
    `,
      )
      .join("");

    printWindow.document.write(`
      <html>
        <head>
          <title>${escapeHtml(t("history_report_title"))}</title>
          <style>
            body { font-family: sans-serif; padding: 40px; color: #333; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th { text-align: left; background: #f8f9fa; padding: 12px 10px; font-size: 10px; text-transform: uppercase; border-bottom: 2px solid #ddd; }
            .header { border-bottom: 3px solid #141414; padding-bottom: 20px; margin-bottom: 30px; }
            .date { font-family: monospace; font-size: 12px; color: #666; }
            @media print {
              .no-print { display: none !important; }
              body { padding: 0; }
            }
          </style>
        </head>
        <body>
          <div class="no-print" style="position: fixed; top: 20px; right: 20px; z-index: 999;">
            <button onclick="window.print()" style="padding: 10px 24px; background: #141414; color: white; border: none; font-weight: bold; cursor: pointer; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);">
              ${escapeHtml(t("print_or_pdf"))}
            </button>
          </div>
          <div class="header">
            <h1 style="margin: 0; font-size: 24px;">${escapeHtml(t("st_john_title"))}</h1>
            <h2 style="margin: 5px 0 0 0; font-size: 18px; color: #666;">${escapeHtml(t("uniform_report_title"))}</h2>
            <div class="date">${escapeHtml(t("report_generated"))} ${escapeHtml(format(new Date(), "yyyy-MM-dd HH:mm:ss"))}</div>
          </div>
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(t("time_label"))}</th>
                <th>${escapeHtml(t("category"))}</th>
                <th>${escapeHtml(t("member_info_label"))}</th>
                <th>${escapeHtml(t("nav_inventory"))}</th>
                <th>${escapeHtml(t("remarks_label"))}</th>
              </tr>
            </thead>
            <tbody>
              ${recordsHtml}
            </tbody>
          </table>
          <div style="margin-top: 50px; text-align: right; font-size: 10px; color: #aaa;">
            * END OF REPORT *
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in duration-500 pb-20">
      {quickActionResult && (
        <div
          className={cn(
            "p-6 rounded-3xl border-2 flex items-center gap-4 animate-in fade-in slide-in-from-top-4 duration-300",
            quickActionResult.type === "success"
              ? "bg-green-50 border-green-200 text-green-700"
              : "bg-red-50 border-red-200 text-red-700",
          )}
        >
          {quickActionResult.type === "success" ? (
            <CheckCircle2 size={24} />
          ) : (
            <AlertCircle size={24} />
          )}
          <p className="font-bold">{quickActionResult.message}</p>
        </div>
      )}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-purple-50 rounded-2xl flex items-center justify-center text-purple-600">
            <History size={24} />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-black tracking-tight">
              {t("nav_uniform_records")}
            </h1>
            <p className="text-xs font-mono font-bold opacity-40 uppercase tracking-widest">
              {t("history_report_title")}
            </p>
          </div>
        </div>

        <div className="w-full md:w-auto flex flex-wrap gap-2">
          <div className="relative flex-grow">
            <Search
              className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"
              size={20}
            />
            <input
              type="text"
              placeholder={t("search_placeholder")}
              value={uniformHistorySearch || ""}
              onChange={(e) => setUniformHistorySearch(e.target.value)}
              className="w-full bg-white border-2 border-gray-100 focus:border-purple-500 rounded-2xl pl-12 pr-6 py-3 font-bold transition-all outline-none shadow-sm"
            />
          </div>
          <button
            onClick={handleExportUniformHistoryExcel}
            className="flex items-center gap-2 px-6 py-3 bg-green-600 text-white rounded-2xl text-sm font-bold shadow-lg hover:shadow-xl transition-all hover:bg-green-700 shrink-0"
          >
            <FileSpreadsheet size={18} />
            <span>{t("export_excel")}</span>
          </button>
          <button
            onClick={handleExportUniformHistoryPDF}
            className="flex items-center gap-2 px-6 py-3 bg-[#141414] text-white rounded-2xl text-sm font-bold shadow-lg hover:shadow-xl transition-all hover:bg-[#333] shrink-0"
          >
            <FileDown size={18} />
            <span>{t("export_pdf_all")}</span>
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {uniformRecords
          .filter(
            (record) =>
              !uniformHistorySearch ||
              record.userName
                ?.toLowerCase()
                .includes(uniformHistorySearch.toLowerCase()) ||
              record.userMemberNo
                ?.toLowerCase()
                .includes(uniformHistorySearch.toLowerCase()),
          )
          .map((record, rIdx) => (
            <div
              key={record.id || `uniform-rec-${rIdx}`}
              className="p-8 rounded-[32px] border border-gray-100 bg-white shadow-[0px_20px_50px_rgba(0,0,0,0.02)] hover:shadow-[0px_20px_50px_rgba(0,0,0,0.05)] transition-all group overflow-hidden relative"
            >
              <div
                className="absolute top-0 left-0 w-2 h-full transition-all group-hover:w-3"
                style={{
                  backgroundColor:
                    record.transactionType === "issue"
                      ? "#10b981"
                      : record.transactionType === "reversal"
                        ? "#f59e0b"
                        : record.transactionType === "exchange"
                          ? "#3b82f6"
                          : record.transactionType === "return"
                            ? "#ef4444"
                            : "#f59e0b",
                }}
              />

              <div className="flex flex-col md:flex-row justify-between gap-8">
                <div className="flex items-start gap-6">
                  <div
                    className={cn(
                      "w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 shadow-sm",
                      record.transactionType === "issue"
                        ? "bg-green-50 text-green-600"
                        : record.transactionType === "reversal"
                          ? "bg-amber-50 text-amber-600"
                          : record.transactionType === "exchange"
                            ? "bg-blue-50 text-blue-600"
                            : record.transactionType === "return"
                              ? "bg-red-50 text-red-600"
                              : "bg-amber-50 text-amber-600",
                    )}
                  >
                    {record.transactionType === "issue" ? (
                      <Plus size={32} />
                    ) : record.transactionType === "exchange" ? (
                      <ArrowRightLeft size={32} />
                    ) : record.transactionType === "return" ? (
                      <RotateCcw size={32} />
                    ) : record.transactionType === "reversal" ? (
                      <RotateCcw size={32} />
                    ) : (
                      <Clock size={32} />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-3 mb-2">
                      <span
                        className={cn(
                          "text-xs font-black uppercase tracking-widest px-3 py-1 rounded-full",
                          record.transactionType === "issue"
                            ? "bg-green-100 text-green-700"
                            : record.transactionType === "exchange"
                              ? "bg-blue-100 text-blue-700"
                              : record.transactionType === "return"
                                ? "bg-red-100 text-red-700"
                                : record.transactionType === "reversal"
                                  ? "bg-amber-100 text-amber-900"
                                  : "bg-amber-100 text-amber-700",
                        )}
                      >
                        {record.transactionType === "issue"
                          ? t("issue_label")
                          : record.transactionType === "exchange"
                            ? t("exchange_label")
                            : record.transactionType === "return"
                              ? t("return_label")
                              : record.transactionType === "reversal"
                                ? t("reversal_label")
                                : record.transactionType === "restock"
                                  ? t("restock_label")
                                  : t("backorder_label")}
                      </span>
                      {record.isReversed && (
                        <span className="text-xs font-black uppercase tracking-widest px-3 py-1 rounded-full bg-gray-100 text-gray-500">
                          {t("reversed_tag")}
                        </span>
                      )}
                      <span className="text-xs font-mono font-bold text-gray-300">
                        {formatDateTime(record.timestamp)}
                      </span>
                    </div>
                    <h4 className="text-2xl font-black text-[#141414] mb-1">
                      {record.userName}
                    </h4>
                    <div className="flex items-center gap-2 text-xs font-bold text-gray-400">
                      <span className="bg-gray-100 px-2 py-0.5 rounded-md">
                        {(record.userRank || "").toUpperCase()}
                      </span>
                      <span>•</span>
                      <span>{record.userMemberNo}</span>
                      <span>•</span>
                      <span>{record.userGender}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col md:items-end justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* 列印當次紀錄憑證 */}
                    <button
                      type="button"
                      onClick={() => handleExportSingleRecordPDF(record)}
                      className="flex items-center gap-1.5 px-3 py-1.5 md:py-2 bg-blue-50 text-blue-800 rounded-xl text-xs md:text-sm font-black hover:bg-blue-100 transition-all border border-blue-200 shadow-sm"
                      title={t("print_single_voucher")}
                    >
                      <Printer size={14} className="text-blue-600" />
                      <span>{t("print_single_voucher_short")}</span>
                    </button>

                    {/* 列印隊員完整往來歷史 */}
                    {handleExportMemberHistoryPDF && (
                      <button
                        type="button"
                        onClick={() => handleExportMemberHistoryPDF(record)}
                        className="flex items-center gap-1.5 px-3 py-1.5 md:py-2 bg-amber-50 text-amber-900 rounded-xl text-xs md:text-sm font-black hover:bg-amber-100 transition-all border border-amber-200 shadow-sm"
                        title={t("print_member_history")}
                      >
                        <History size={14} className="text-amber-700" />
                        <span>{t("print_member_history_short")}</span>
                      </button>
                    )}

                    {/* 簽名與憑證對話框 */}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUniformRecord(record);
                        setPicSignatureData(null);
                        setMemberSignatureData(null);
                        setShowSignatureModal(true);
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 md:py-2 bg-purple-50 text-purple-800 rounded-xl text-xs md:text-sm font-black hover:bg-purple-100 transition-all border border-purple-200 shadow-sm"
                      title={t("sign_and_voucher")}
                    >
                      <FileText size={14} className="text-purple-600" />
                      <span>{t("sign_and_voucher")}</span>
                    </button>

                    {/* 沖賬按鈕 */}
                    <button
                      type="button"
                      onClick={() => handleReverseUniformRecord(record)}
                      disabled={
                        record.isReversed ||
                        record.transactionType === "reversal"
                      }
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 md:py-2 rounded-xl text-xs md:text-sm font-black transition-all border",
                        record.isReversed ||
                          record.transactionType === "reversal"
                          ? "bg-gray-50 text-gray-400 border-gray-100 cursor-not-allowed opacity-50"
                          : "bg-red-50 text-red-600 border-red-100 hover:bg-red-100",
                      )}
                    >
                      <RotateCcw size={14} />
                      <span>
                        {record.isReversed
                          ? t("reversed_status")
                          : t("reversal_status")}
                      </span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {(record.items || []).map((item, i) => {
                      const isRet =
                        item.exchangeType === "return" ||
                        (typeof item.quantity === "number" && item.quantity < 0);

                      return (
                        <div
                          key={item.itemId ? `${record.id || "r"}-${item.itemId}-${item.exchangeType || ""}-${i}` : `${record.id || "r"}-item-${i}`}
                          className="flex items-center gap-3 md:justify-end"
                        >
                          {record.transactionType === "exchange" && (
                            <span
                              className={cn(
                                "text-[9px] font-black uppercase px-2 py-0.5 rounded shadow-xs",
                                isRet
                                  ? "bg-red-100 text-red-700 border border-red-200"
                                  : "bg-blue-100 text-blue-700 border border-blue-200",
                              )}
                            >
                              {isRet ? t("return_tag") : t("issue_tag")}
                            </span>
                          )}
                          <div className="text-sm font-bold text-gray-700">
                            {item.itemName}
                          </div>
                          <div
                            className={cn(
                              "px-2 py-0.5 rounded text-xs font-black",
                              isRet
                                ? "bg-red-50 text-red-600 border border-red-100"
                                : "bg-gray-100 text-[#141414]",
                            )}
                          >
                            x{Math.abs(item.quantity || 0)}
                          </div>
                          {item.size && (
                            <div className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded text-[10px] font-black">
                              {item.size}
                            </div>
                          )}
                          {item.secondaryQuantity ? (
                            <div className="bg-amber-50 text-amber-700 px-2 py-0.5 rounded text-[10px] font-black">
                              {t("pending_label")}: {Math.abs(item.secondaryQuantity)}
                            </div>
                          ) : null}
                          {item.loanedQuantity ? (
                            <div className="bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded text-[10px] font-black">
                              {t("loaned_label")}: {Math.abs(item.loanedQuantity)}
                            </div>
                          ) : null}
                          {item.remarks && (
                            <span className="text-[10px] text-gray-400 italic">
                              ({item.remarks})
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {record.remarks && (
                    <div className="text-xs text-gray-400 italic bg-gray-50 p-4 rounded-2xl border border-gray-100">
                      <span className="font-bold uppercase tracking-widest text-[9px] block mb-1 opacity-50">
                        {t("remarks_bilingual")}
                      </span>
                      {record.remarks}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}

        {uniformRecords.length === 0 && (
          <div className="py-40 text-center bg-white rounded-[40px] border-2 border-dashed border-gray-100">
            <History size={64} className="mx-auto text-gray-100 mb-6" />
            <p className="text-gray-300 text-xl font-black uppercase tracking-widest">
              {t("no_records_found")}
            </p>
            <p className="text-gray-400 font-bold mt-2">
              {t("no_uniform_records")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default UniformHistory;
