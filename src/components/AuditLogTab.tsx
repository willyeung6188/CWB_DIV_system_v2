import * as React from "react";
import { Loader2, Send, ShieldCheck } from "lucide-react";
import { cn } from "../lib/utils";
import { AuditLog } from "../types";

type AuditActionFilter =
  | "all"
  | "extend"
  | "borrow"
  | "return"
  | "exchange"
  | "uniform"
  | "other";

interface AuditLogTabProps {
  filteredAuditLogs: AuditLog[];
  auditActionFilter: AuditActionFilter;
  setAuditActionFilter: (filter: AuditActionFilter) => void;
  auditFilterCounts: Record<AuditActionFilter, number>;
  currentlyBorrowedCount: number;
  isSendingTelegramBorrowed: boolean;
  onExportBorrowedToTelegram: () => void;
  formatDateTime: (date: any) => string;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

const getAuditBadgeClasses = (action: string): string => {
  if (action.includes("延長") || action.includes("Extend")) {
    return "bg-purple-50 text-purple-700";
  }
  if (action.includes("值勤") || action.includes("Duty")) {
    return "bg-indigo-50 text-indigo-700";
  }
  if (action.includes("交換") || action.includes("Exchange")) {
    return "bg-amber-50 text-amber-700";
  }
  if (action.includes("制服") || action.includes("Uniform")) {
    return "bg-emerald-50 text-emerald-700";
  }
  if (action.includes("反饋") || action.includes("Feedback")) {
    return "bg-cyan-50 text-cyan-700";
  }
  if (action.includes("借用") || action.includes("Borrow")) {
    return "bg-blue-50 text-blue-600";
  }
  if (action.includes("歸還") || action.includes("Return")) {
    return "bg-green-50 text-green-600";
  }
  if (action.includes("刪除") || action.includes("Delete")) {
    return "bg-red-50 text-red-600";
  }
  if (action.includes("新增") || action.includes("Add")) {
    return "bg-purple-50 text-purple-600";
  }
  return "bg-gray-100 text-gray-600";
};

const AuditLogTab: React.FC<AuditLogTabProps> = ({
  filteredAuditLogs,
  auditActionFilter,
  setAuditActionFilter,
  auditFilterCounts,
  currentlyBorrowedCount,
  isSendingTelegramBorrowed,
  onExportBorrowedToTelegram,
  formatDateTime,
  t,
}) => {
  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in duration-500 pb-20">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-orange-50 rounded-2xl flex items-center justify-center text-orange-600">
            <ShieldCheck size={24} />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-black tracking-tight">
              {t("audit_log_title")}
            </h1>
            <p className="text-xs font-mono font-bold opacity-40 uppercase tracking-widest">
              {t("system_audit_subtitle")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto">
          <button
            onClick={onExportBorrowedToTelegram}
            disabled={isSendingTelegramBorrowed}
            className="w-full md:w-auto px-5 py-3 rounded-2xl bg-[#0088cc] hover:bg-[#0077b5] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            title="即時匯出現時已借出裝備清單到 Telegram"
          >
            {isSendingTelegramBorrowed ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Send size={16} />
            )}
            <span>匯出借出清單到 Telegram</span>
            <span className="bg-white/20 text-white text-[0.625rem] px-2 py-0.5 rounded-full font-mono font-bold">
              {currentlyBorrowedCount}
            </span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "all", label: "全部" },
            { id: "extend", label: "延長借用" },
            { id: "borrow", label: "借用" },
            { id: "return", label: "歸還" },
            { id: "exchange", label: "交換" },
            { id: "uniform", label: "制服" },
            { id: "other", label: "其他" },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setAuditActionFilter(opt.id)}
            className={cn(
              "px-3.5 py-2 rounded-2xl text-xs font-bold transition-all border flex items-center gap-1.5",
              auditActionFilter === opt.id
                ? "bg-m3-primary text-m3-on-primary border-m3-primary shadow-sm"
                : "bg-white text-m3-on-surface-variant border-m3-outline/15 hover:bg-m3-surface-container",
            )}
          >
            <span>{opt.label}</span>
            <span
              className={cn(
                "px-1.5 py-0.5 rounded-full text-[0.625rem] font-bold tabular-nums",
                auditActionFilter === opt.id
                  ? "bg-m3-on-primary/15 text-m3-on-primary"
                  : "bg-gray-100 text-gray-500",
              )}
            >
              {auditFilterCounts[opt.id]}
            </span>
          </button>
        ))}
      </div>

      <div className="bg-white rounded-[32px] border border-gray-100 shadow-sm overflow-hidden">
        <div className="md:hidden space-y-4 p-4">
          {filteredAuditLogs.map((log) => (
            <div
              key={log.id}
              className="bg-gray-50 border border-gray-100 rounded-[24px] p-5 shadow-sm"
            >
              <div className="flex justify-between items-start mb-3">
                <div className="font-bold text-sm text-m3-on-surface">
                  {log.userName}
                </div>
                <span
                  className={cn(
                    "px-2.5 py-0.5 rounded-full text-[0.5625rem] font-black uppercase tracking-wider",
                    getAuditBadgeClasses(log.action),
                  )}
                >
                  {log.action}
                </span>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-[0.625rem]">
                  <span className="text-gray-400 font-bold uppercase tracking-widest">
                    {t("target_label")}
                  </span>
                  <span className="font-bold">{log.targetName}</span>
                </div>
                <div className="flex justify-between text-[0.625rem]">
                  <span className="text-gray-400 font-bold uppercase tracking-widest">
                    {t("time_label")}
                  </span>
                  <span className="font-mono text-gray-500">
                    {formatDateTime(log.timestamp)}
                  </span>
                </div>
                <div className="pt-2 border-t border-gray-100 mt-2 text-[0.625rem] text-gray-500 line-clamp-2">
                  {log.details || "-"}
                </div>
              </div>
            </div>
          ))}
          {filteredAuditLogs.length === 0 && (
            <div className="py-10 text-center text-gray-400 font-bold uppercase tracking-widest text-xs">
              {t("no_logs_found")}
            </div>
          )}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                <th className="px-5 py-3.5 text-xs font-black uppercase tracking-widest text-gray-400">
                  {t("timestamp")}
                </th>
                <th className="px-5 py-3.5 text-xs font-black uppercase tracking-widest text-gray-400">
                  {t("operator_label")}
                </th>
                <th className="px-5 py-3.5 text-xs font-black uppercase tracking-widest text-gray-400">
                  {t("action_label")}
                </th>
                <th className="px-5 py-3.5 text-xs font-black uppercase tracking-widest text-gray-400">
                  {t("target_label")}
                </th>
                <th className="px-5 py-3.5 text-xs font-black uppercase tracking-widest text-gray-400">
                  {t("details_label")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filteredAuditLogs.map((log) => (
                <tr
                  key={log.id}
                  className="hover:bg-gray-50/50 transition-colors"
                >
                  <td className="px-5 py-3.5 font-mono text-xs text-gray-500 whitespace-nowrap">
                    {formatDateTime(log.timestamp)}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="font-bold text-sm text-m3-on-surface">
                      {log.userName}
                    </div>
                    <div className="text-[0.625rem] text-gray-400 font-mono">
                      {log.userId.substring(0, 8)}...
                    </div>
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={cn(
                        "px-3 py-1 rounded-full text-[0.625rem] font-black uppercase tracking-wider whitespace-nowrap",
                        getAuditBadgeClasses(log.action),
                      )}
                    >
                      {log.action}
                    </span>
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="font-bold text-sm text-m3-on-surface">
                      {log.targetName}
                    </div>
                    <div className="text-[0.625rem] text-gray-400 font-mono">
                      {log.targetId}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-sm text-gray-500 max-w-sm break-words">
                    {log.details || "-"}
                  </td>
                </tr>
              ))}
              {filteredAuditLogs.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="py-20 text-center text-gray-400 font-bold uppercase tracking-widest"
                  >
                    No audit logs found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default AuditLogTab;
