import * as React from "react";
import { parseISO } from "date-fns";
import { FileDown, Loader2, Printer, RotateCcw, X } from "lucide-react";
import { cn } from "../lib/utils";
import { Duty } from "../types";
import {
  RosterPeriodPreset,
  buildDefaultRosterSubtitle,
  formatDutyRemarksForPdfLines,
} from "../utils/dutyRosterPdf";

const WEEKDAYS_ZH = ["日", "一", "二", "三", "四", "五", "六"];

interface DutyRosterPdfModalProps {
  pdfPeriodPreset: RosterPeriodPreset;
  setPdfPeriodPreset: (preset: RosterPeriodPreset) => void;
  pdfDateBounds: { start: string; end: string };
  pdfCustomStart: string;
  setPdfCustomStart: (val: string) => void;
  pdfCustomEnd: string;
  setPdfCustomEnd: (val: string) => void;
  pdfSubtitle: string;
  setPdfSubtitle: (val: string) => void;
  setPdfSubtitleEdited: (val: boolean) => void;
  pdfIncludeCancelled: boolean;
  setPdfIncludeCancelled: (val: boolean) => void;
  pdfIncludeRemarks: boolean;
  setPdfIncludeRemarks: (val: boolean) => void;
  pdfDutiesForExport: Duty[];
  isGeneratingPdf: boolean;
  onPrint: () => void;
  onDownload: () => void;
  onClose: () => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

const DutyRosterPdfModal: React.FC<DutyRosterPdfModalProps> = ({
  pdfPeriodPreset,
  setPdfPeriodPreset,
  pdfDateBounds,
  pdfCustomStart,
  setPdfCustomStart,
  pdfCustomEnd,
  setPdfCustomEnd,
  pdfSubtitle,
  setPdfSubtitle,
  setPdfSubtitleEdited,
  pdfIncludeCancelled,
  setPdfIncludeCancelled,
  pdfIncludeRemarks,
  setPdfIncludeRemarks,
  pdfDutiesForExport,
  isGeneratingPdf,
  onPrint,
  onDownload,
  onClose,
  t,
}) => {
  return (
    <div className="fixed inset-0 bg-[#191c18]/45 backdrop-blur-[2px] z-[130] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-200">
      <div className="bg-m3-surface border border-m3-outline/15 rounded-t-[32px] rounded-b-none sm:rounded-[28px] shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-m3-outline/10 bg-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <FileDown size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-black text-m3-on-surface truncate">
                {t("duty_pdf_modal_title")}
              </h2>
              <p className="text-xs font-semibold text-m3-on-surface-variant">
                {pdfDateBounds.start} → {pdfDateBounds.end} ·{" "}
                {t("duty_pdf_preview_count", {
                  count: pdfDutiesForExport.length,
                })}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isGeneratingPdf}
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
                  {
                    id: "next_1_month",
                    label: t("duty_pdf_preset_next_month_rolling"),
                  },
                  {
                    id: "this_month",
                    label: t("duty_pdf_preset_this_month"),
                  },
                  {
                    id: "next_month",
                    label: t("duty_pdf_preset_next_month"),
                  },
                  {
                    id: "custom",
                    label: t("duty_pdf_preset_custom"),
                  },
                ] as { id: RosterPeriodPreset; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPdfPeriodPreset(opt.id)}
                  className={cn(
                    "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all",
                    pdfPeriodPreset === opt.id
                      ? "bg-m3-primary text-m3-on-primary shadow-xs"
                      : "text-m3-on-surface-variant hover:text-m3-on-surface",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 border border-emerald-200">
              {t("duty_pdf_preview_count", {
                count: pdfDutiesForExport.length,
              })}
            </span>
          </div>

          {pdfPeriodPreset === "custom" && (
            <div className="flex flex-wrap items-center gap-2.5 bg-white border border-m3-outline/15 rounded-2xl p-3">
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-m3-on-surface-variant whitespace-nowrap">
                  {t("duty_timeline_from")}
                </label>
                <input
                  type="date"
                  value={pdfCustomStart}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPdfCustomStart(val);
                    if (val && pdfCustomEnd && val > pdfCustomEnd) {
                      setPdfCustomEnd(val);
                    }
                  }}
                  className="bg-m3-surface-container border border-m3-outline/20 focus:border-m3-primary rounded-xl px-3 py-1.5 text-xs font-bold outline-none"
                />
              </div>
              <span className="text-m3-on-surface-variant/60 font-bold">—</span>
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-m3-on-surface-variant whitespace-nowrap">
                  {t("duty_timeline_to")}
                </label>
                <input
                  type="date"
                  min={pdfCustomStart || undefined}
                  value={pdfCustomEnd}
                  onChange={(e) => setPdfCustomEnd(e.target.value)}
                  className="bg-m3-surface-container border border-m3-outline/20 focus:border-m3-primary rounded-xl px-3 py-1.5 text-xs font-bold outline-none"
                />
              </div>
            </div>
          )}

          <div className="flex flex-col md:flex-row md:items-center gap-3">
            <div className="flex-1 flex items-center gap-2">
              <label className="text-xs font-bold text-m3-on-surface-variant whitespace-nowrap">
                {t("duty_pdf_subtitle_label")}
              </label>
              <input
                type="text"
                value={pdfSubtitle}
                onChange={(e) => {
                  setPdfSubtitle(e.target.value);
                  setPdfSubtitleEdited(true);
                }}
                className="flex-1 bg-white border border-m3-outline/20 focus:border-m3-primary rounded-xl px-3 py-1.5 text-xs font-bold outline-none"
              />
              <button
                type="button"
                title="重設預設副標題"
                onClick={() => {
                  setPdfSubtitleEdited(false);
                  setPdfSubtitle(
                    buildDefaultRosterSubtitle(
                      pdfPeriodPreset,
                      pdfDateBounds.start,
                      pdfDateBounds.end,
                    ),
                  );
                }}
                className="p-1.5 rounded-lg hover:bg-white text-m3-on-surface-variant border border-transparent hover:border-m3-outline/20"
              >
                <RotateCcw size={14} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-m3-on-surface-variant cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={pdfIncludeCancelled}
                  onChange={(e) => setPdfIncludeCancelled(e.target.checked)}
                  className="rounded border-m3-outline/40 text-amber-600 focus:ring-amber-500"
                />
                <span>{t("duty_pdf_include_cancelled")}</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-m3-on-surface-variant cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={pdfIncludeRemarks}
                  onChange={(e) => setPdfIncludeRemarks(e.target.checked)}
                  className="rounded border-m3-outline/40 text-m3-primary focus:ring-m3-primary"
                />
                <span>{t("duty_pdf_include_remarks")}</span>
              </label>
            </div>
          </div>
        </div>

        {/* Live Excel-Style Preview Table */}
        <div className="flex-1 overflow-auto bg-m3-surface-container-low p-4 sm:p-5">
          {pdfDutiesForExport.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <FileDown size={42} className="mx-auto text-m3-on-surface-variant/25" />
              <p className="text-sm font-bold text-m3-on-surface-variant">
                {t("duty_pdf_empty_notice")}
              </p>
            </div>
          ) : (
            <div className="keep-light bg-white p-4 rounded-xl shadow-sm space-y-2 min-w-[760px]">
              <div className="text-black leading-snug">
                <p className="text-sm font-bold">
                  香港聖約翰救傷隊 - HE 2聯隊銅鑼灣支隊
                </p>
                <p className="text-xs font-bold">{pdfSubtitle}</p>
              </div>
              <table className="w-full table-fixed border-collapse border border-black text-[0.6875rem] text-black">
                <colgroup>
                  <col style={{ width: "8%" }} />
                  <col style={{ width: "6.5%" }} />
                  <col style={{ width: "6.5%" }} />
                  <col style={{ width: "6.5%" }} />
                  <col
                    style={{
                      width: pdfIncludeRemarks ? "11.5%" : "16%",
                    }}
                  />
                  <col
                    style={{
                      width: pdfIncludeRemarks ? "15%" : "23.5%",
                    }}
                  />
                  <col style={{ width: "5%" }} />
                  <col
                    style={{
                      width: pdfIncludeRemarks ? "16%" : "28%",
                    }}
                  />
                  {pdfIncludeRemarks && <col style={{ width: "25%" }} />}
                </colgroup>
                <thead>
                  <tr className="bg-white">
                    <th colSpan={2} className="border border-black px-2 py-1.5 font-bold text-center">
                      日期
                    </th>
                    <th colSpan={2} className="border border-black px-2 py-1.5 font-bold text-center">
                      時間
                    </th>
                    <th className="border border-black px-2 py-1.5 font-bold text-center">
                      活動性質
                    </th>
                    <th className="border border-black px-2 py-1.5 font-bold text-center">
                      地點
                    </th>
                    <th className="border border-black px-2 py-1.5 font-bold text-center">
                      人數
                    </th>
                    <th className="border border-black px-2 py-1.5 font-bold text-center">
                      當值人員
                    </th>
                    {pdfIncludeRemarks && (
                      <th className="border border-black px-2 py-1.5 font-bold text-center">
                        備註
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {pdfDutiesForExport.map((duty) => {
                    const isCancelled = Boolean(duty.isCancelled);
                    const effEnd = duty.endDate || duty.date;
                    const isOvernight = effEnd > duty.date;
                    const assigned = duty.assignedMembers || [];
                    const headcount =
                      (duty.requiredCount || 0) > 0
                        ? String(duty.requiredCount)
                        : assigned.length > 0
                          ? String(assigned.length)
                          : "待定";
                    const startDt = (() => {
                      try {
                        return parseISO(duty.date);
                      } catch {
                        return null;
                      }
                    })();
                    const endDt = (() => {
                      try {
                        return parseISO(effEnd);
                      } catch {
                        return null;
                      }
                    })();
                    return (
                      <tr
                        key={duty.id}
                        className={isCancelled ? "bg-[#ffff00]" : "bg-white"}
                      >
                        <td className="border border-black px-2 py-1 text-center whitespace-nowrap">
                          <div>
                            {startDt
                              ? `${startDt.getMonth() + 1}月${startDt.getDate()}日`
                              : duty.date}
                          </div>
                          {isOvernight && endDt && (
                            <div className="text-[0.625rem]">
                              至 {endDt.getMonth() + 1}月{endDt.getDate()}日
                            </div>
                          )}
                        </td>
                        <td className="border border-black px-2 py-1 text-center whitespace-nowrap">
                          {startDt ? `星期${WEEKDAYS_ZH[startDt.getDay()]}` : ""}
                        </td>
                        <td className="border border-black px-2 py-1 text-center whitespace-nowrap">
                          {duty.startTime.replace(/^0(?=[1-9]:)/, "")}
                        </td>
                        <td className="border border-black px-2 py-1 text-center whitespace-nowrap">
                          {duty.endTime.replace(/^0(?=[1-9]:)/, "")}
                        </td>
                        <td className="border border-black px-2 py-1 text-center">
                          <div>{duty.title}</div>
                          {isCancelled && (
                            <div className="text-red-600 font-bold">
                              （已取消）
                            </div>
                          )}
                        </td>
                        <td className="border border-black px-2 py-1 text-center">
                          {duty.location}
                        </td>
                        <td className="border border-black px-2 py-1 text-center whitespace-nowrap">
                          {headcount}
                        </td>
                        <td className="border border-black p-0 text-center">
                          {assigned.length === 0 ? (
                            <div className="px-2 py-1 text-gray-500">—</div>
                          ) : (
                            assigned.map((m, idx) => (
                              <div
                                key={`${duty.id}-pv-${m.uid || idx}`}
                                className={cn(
                                  "px-2 py-0.5",
                                  idx > 0 && "border-t border-black/15",
                                )}
                              >
                                {m.memberNumber
                                  ? `${m.displayName}(${m.memberNumber})`
                                  : m.displayName}
                                {m.customTime?.trim()
                                  ? `(${m.customTime.trim()})`
                                  : ""}
                              </div>
                            ))
                          )}
                        </td>
                        {pdfIncludeRemarks && (
                          <td className="border border-black px-2 py-1 text-center break-words text-[0.625rem] leading-snug">
                            <div className="space-y-0.5">
                              {formatDutyRemarksForPdfLines(duty.remarks).map(
                                (line, idx) => (
                                  <div key={`${duty.id}-rm-${idx}`}>{line}</div>
                                ),
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-m3-outline/10 bg-white flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isGeneratingPdf}
            onClick={onClose}
            className="m3-button-secondary text-xs font-bold"
          >
            {t("cancel")}
          </button>
          <button
            type="button"
            disabled={isGeneratingPdf || pdfDutiesForExport.length === 0}
            onClick={onPrint}
            className="m3-button-tonal text-xs font-bold px-4 inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            <Printer size={15} />
            <span>{t("duty_pdf_print_btn")}</span>
          </button>
          <button
            type="button"
            disabled={isGeneratingPdf || pdfDutiesForExport.length === 0}
            onClick={onDownload}
            className="m3-button-primary text-xs font-bold px-6 inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            {isGeneratingPdf ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <FileDown size={15} />
            )}
            <span>
              {isGeneratingPdf
                ? t("duty_pdf_generating")
                : t("duty_pdf_download_btn")}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default DutyRosterPdfModal;
