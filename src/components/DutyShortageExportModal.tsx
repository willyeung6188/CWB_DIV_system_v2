import * as React from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  RotateCcw,
  Share2,
  X,
} from "lucide-react";
import { cn } from "../lib/utils";
import { Duty } from "../types";

interface DutyShortageExportModalProps {
  exportPeriodLabel: string;
  shortageDutiesForExport: Duty[];
  exportScope: "this_month" | "next_month" | "all";
  setExportScope: (scope: "this_month" | "next_month" | "all") => void;
  exportIncludeTbd: boolean;
  setExportIncludeTbd: (val: boolean) => void;
  exportIncludeRemarks: boolean;
  setExportIncludeRemarks: (val: boolean) => void;
  exportTextDraft: string;
  setExportTextDraft: (val: string) => void;
  copiedShortageText: boolean;
  onResetText: () => void;
  onDownloadTxt: () => void;
  onCopyText: () => void;
  onClose: () => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

const DutyShortageExportModal: React.FC<DutyShortageExportModalProps> = ({
  exportPeriodLabel,
  shortageDutiesForExport,
  exportScope,
  setExportScope,
  exportIncludeTbd,
  setExportIncludeTbd,
  exportIncludeRemarks,
  setExportIncludeRemarks,
  exportTextDraft,
  setExportTextDraft,
  copiedShortageText,
  onResetText,
  onDownloadTxt,
  onCopyText,
  onClose,
  t,
}) => {
  return (
    <div className="fixed inset-0 bg-[#191c18]/45 backdrop-blur-[2px] z-[130] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-200">
      <div className="bg-m3-surface border border-m3-outline/15 rounded-t-[32px] rounded-b-none sm:rounded-[28px] shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-m3-outline/10 bg-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Share2 size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-black text-m3-on-surface truncate">
                {t("duty_export_shortage_title")}
              </h2>
              <p className="text-xs font-semibold text-m3-on-surface-variant">
                {exportPeriodLabel} ·{" "}
                {t("duty_export_found_count", {
                  count: shortageDutiesForExport.length,
                })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-m3-surface-container text-m3-on-surface-variant shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        {/* Controls */}
        <div className="px-6 py-4 bg-m3-surface-container/60 border-b border-m3-outline/10 space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5 bg-white p-1 rounded-2xl border border-m3-outline/10">
              {(
                [
                  { id: "this_month", label: t("duty_export_scope_this_month") },
                  { id: "next_month", label: t("duty_export_scope_next_month") },
                  { id: "all", label: t("duty_export_scope_all_upcoming") },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setExportScope(opt.id)}
                  className={cn(
                    "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all",
                    exportScope === opt.id
                      ? "bg-amber-500 text-white shadow-xs"
                      : "text-m3-on-surface-variant hover:text-m3-on-surface",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-200">
              {t("duty_export_found_count", {
                count: shortageDutiesForExport.length,
              })}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-m3-on-surface-variant cursor-pointer select-none">
              <input
                type="checkbox"
                checked={exportIncludeTbd}
                onChange={(e) => setExportIncludeTbd(e.target.checked)}
                className="rounded border-m3-outline/40 text-amber-600 focus:ring-amber-500"
              />
              <span>{t("duty_export_include_tbd")}</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-m3-on-surface-variant cursor-pointer select-none">
              <input
                type="checkbox"
                checked={exportIncludeRemarks}
                onChange={(e) => setExportIncludeRemarks(e.target.checked)}
                className="rounded border-m3-outline/40 text-amber-600 focus:ring-amber-500"
              />
              <span>{t("duty_export_include_remarks")}</span>
            </label>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 flex-1 overflow-y-auto bg-white">
          {shortageDutiesForExport.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <CheckCircle2
                size={44}
                className="mx-auto text-emerald-500/70"
              />
              <p className="text-sm font-bold text-m3-on-surface-variant">
                {t("duty_export_none_found")}
              </p>
            </div>
          ) : (
            <textarea
              rows={14}
              value={exportTextDraft}
              onChange={(e) => setExportTextDraft(e.target.value)}
              className="w-full bg-m3-surface-container/50 border border-m3-outline/20 focus:bg-white focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl px-4 py-3 text-xs sm:text-sm font-medium leading-relaxed text-m3-on-surface outline-none resize-y"
            />
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-m3-outline/10 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            disabled={shortageDutiesForExport.length === 0}
            onClick={onResetText}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-m3-on-surface-variant hover:bg-m3-surface-container disabled:opacity-40 transition-colors"
          >
            <RotateCcw size={14} />
            <span>{t("duty_export_reset_text")}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!exportTextDraft.trim()}
              onClick={onDownloadTxt}
              className="m3-button-tonal text-xs font-bold px-4 inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <FileDown size={15} />
              <span>{t("duty_export_download_txt")}</span>
            </button>
            <button
              type="button"
              disabled={!exportTextDraft.trim()}
              onClick={onCopyText}
              className={cn(
                "px-5 py-2.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-all shadow-sm disabled:opacity-40",
                copiedShortageText
                  ? "bg-emerald-600 text-white"
                  : "bg-m3-primary text-m3-on-primary hover:opacity-95",
              )}
            >
              {copiedShortageText ? (
                <Check size={15} strokeWidth={2.5} />
              ) : (
                <Copy size={15} />
              )}
              <span>
                {copiedShortageText
                  ? t("duty_export_copied_btn")
                  : t("duty_export_copy_btn")}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DutyShortageExportModal;
