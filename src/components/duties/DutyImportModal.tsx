import * as React from "react";
import { AlertTriangle, Loader2, MapPin, Upload, Users, X } from "lucide-react";
import { cn } from "../../lib/utils";
import {
  DutyImportParseResult,
  ParsedDutyImportRow,
  formatDutyRemarksForDisplay,
} from "../../utils/dutyExcelParser";

interface DutyImportModalProps {
  importFileName: string;
  importParseResult: DutyImportParseResult;
  visibleImportRows: ParsedDutyImportRow[];
  selectedImportRows: ParsedDutyImportRow[];
  selectedCreateCount: number;
  selectedUpdateCount: number;
  mpColumnsDisplay: string;
  unmatchedMpTotal: number;
  importHidePast: boolean;
  setImportHidePast: (val: boolean) => void;
  isImportingDuties: boolean;
  onClose: () => void;
  onSelectAllVisible: (selected: boolean) => void;
  onToggleRow: (rowNumber: number) => void;
  onUpdateRequiredCount: (rowNumber: number, value: string) => void;
  onConfirm: () => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

const DutyImportModal: React.FC<DutyImportModalProps> = ({
  importFileName,
  importParseResult,
  visibleImportRows,
  selectedImportRows,
  selectedCreateCount,
  selectedUpdateCount,
  mpColumnsDisplay,
  unmatchedMpTotal,
  importHidePast,
  setImportHidePast,
  isImportingDuties,
  onClose,
  onSelectAllVisible,
  onToggleRow,
  onUpdateRequiredCount,
  onConfirm,
  t,
}) => {
  return (
    <div className="fixed inset-0 bg-[#191c18]/45 backdrop-blur-[2px] z-[125] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-200">
      <div className="bg-m3-surface border border-m3-outline/15 rounded-t-[32px] rounded-b-none sm:rounded-[28px] shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-m3-outline/10 flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-m3-primary-container text-m3-primary flex items-center justify-center shrink-0">
              <Upload size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-black text-m3-on-surface truncate">
                {t("duty_import_modal_title")}
              </h2>
              <p className="text-xs font-semibold text-m3-on-surface-variant truncate">
                {importFileName}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isImportingDuties}
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-m3-surface-container text-m3-on-surface-variant shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        {/* Summary & Controls */}
        <div className="px-6 py-4 bg-m3-surface-container/60 border-b border-m3-outline/10 space-y-3 shrink-0">
          <div className="text-xs font-bold text-m3-on-surface bg-white border border-m3-outline/15 rounded-2xl px-4 py-2.5">
            {t("duty_import_summary", {
              total: importParseResult.totalRows,
              matched: importParseResult.rows.length,
              notAssigned: importParseResult.ignoredNotAssigned,
              nonCwb: importParseResult.ignoredNonCwb,
            })}
          </div>

          {mpColumnsDisplay && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] font-semibold text-indigo-800 bg-indigo-50/80 border border-indigo-200/70 rounded-2xl px-4 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <Users size={14} className="shrink-0 text-indigo-600" />
                <span>
                  {t("duty_import_mp_detected", { cols: mpColumnsDisplay })}
                </span>
              </div>
              {unmatchedMpTotal > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-bold shrink-0">
                  <AlertTriangle size={12} />
                  {t("duty_import_mp_unmatched_summary", {
                    count: unmatchedMpTotal,
                  })}
                </span>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-m3-on-surface-variant cursor-pointer select-none">
              <input
                type="checkbox"
                checked={importHidePast}
                onChange={(e) => setImportHidePast(e.target.checked)}
                className="rounded border-m3-outline/40 text-m3-primary focus:ring-m3-primary"
              />
              <span>{t("duty_import_hide_past")}</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectAllVisible(true)}
                className="px-3 py-1.5 rounded-xl bg-white border border-m3-outline/15 text-xs font-bold text-m3-on-surface hover:bg-m3-surface-container transition-all"
              >
                {t("duty_import_select_all")}
              </button>
              <button
                type="button"
                onClick={() => onSelectAllVisible(false)}
                className="px-3 py-1.5 rounded-xl bg-white border border-m3-outline/15 text-xs font-bold text-m3-on-surface-variant hover:bg-m3-surface-container transition-all"
              >
                {t("duty_import_deselect_all")}
              </button>
            </div>
          </div>
        </div>

        {/* Preview Table */}
        <div className="flex-1 overflow-auto bg-white">
          {visibleImportRows.length === 0 ? (
            <div className="py-16 text-center text-sm font-bold text-m3-on-surface-variant">
              {t("duty_no_duties")}
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead className="sticky top-0 bg-m3-surface-container text-[0.6875rem] font-black uppercase tracking-wider text-m3-on-surface-variant border-b border-m3-outline/15 z-10">
                <tr>
                  <th className="w-12 px-4 py-3 text-center">#</th>
                  <th className="px-3 py-3 whitespace-nowrap">
                    {t("duty_field_date")} / 時間
                  </th>
                  <th className="px-3 py-3">
                    {t("duty_field_title")} / {t("duty_field_location")}
                  </th>
                  <th className="w-56 px-3 py-3">
                    {t("duty_import_col_manpower")}
                  </th>
                  <th className="w-28 px-3 py-3 text-center whitespace-nowrap">
                    {t("duty_field_required")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-m3-outline/10 text-xs">
                {visibleImportRows.map((row) => (
                  <tr
                    key={row.rowNumber}
                    className={cn(
                      "transition-colors",
                      row.selected
                        ? "bg-m3-primary-container/20"
                        : "hover:bg-m3-surface-container/40",
                      row.existingDutyId &&
                        !row.canUpdateRoster &&
                        "opacity-70",
                    )}
                  >
                    <td className="px-4 py-3 text-center align-top">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={() => onToggleRow(row.rowNumber)}
                        className="w-4 h-4 rounded border-m3-outline/40 text-m3-primary focus:ring-m3-primary mt-0.5 cursor-pointer"
                      />
                    </td>
                    <td className="px-3 py-3 align-top whitespace-nowrap">
                      <div className="font-black text-m3-on-surface">
                        {row.isOvernight
                          ? `${row.date} → ${row.endDate}`
                          : row.date}
                      </div>
                      <div className="text-m3-on-surface-variant font-semibold mt-0.5">
                        {row.startTime} – {row.endTime}
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {!row.existingDutyId ? (
                          <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            {t("duty_import_badge_new")}
                          </span>
                        ) : row.canUpdateRoster ? (
                          <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {t("duty_import_badge_update_roster")}
                          </span>
                        ) : row.hasMpInput &&
                          !row.hasRosterChanges &&
                          row.unmatchedMpValues.length === 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                            {t("duty_import_badge_unchanged")}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            {t("duty_import_duplicate_badge")}
                          </span>
                        )}
                        {row.isOvernight && (
                          <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {t("duty_overnight_badge")}
                          </span>
                        )}
                        {row.isPast && (
                          <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-gray-100 text-gray-600">
                            {t("duty_import_past_badge")}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-m3-on-surface">
                          {row.title}
                        </span>
                        {row.isMultiDivision && (
                          <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                            {t("duty_import_multidiv_hint")}
                          </span>
                        )}
                      </div>
                      <div className="text-m3-on-surface-variant font-medium mt-0.5 flex items-center gap-1">
                        <MapPin size={12} className="shrink-0 opacity-60" />
                        <span>{row.location}</span>
                      </div>
                      {(() => {
                        const displayRowRemarks = formatDutyRemarksForDisplay(
                          row.remarks,
                        );
                        return displayRowRemarks ? (
                          <div className="text-[0.6875rem] text-m3-on-surface-variant/70 mt-1 break-words">
                            {displayRowRemarks}
                          </div>
                        ) : null;
                      })()}
                    </td>
                    <td className="px-3 py-3 align-top">
                      {!row.hasMpInput ? (
                        <span className="text-[0.6875rem] font-medium text-m3-on-surface-variant/60 italic">
                          {row.existingDutyId
                            ? t("duty_import_mp_keep_existing", {
                                count: row.existingAssignedCount,
                              })
                            : t("duty_import_mp_pending")}
                        </span>
                      ) : (
                        <div className="space-y-1.5">
                          {row.existingDutyId && row.canUpdateRoster && (
                            <div className="text-[0.625rem] font-bold text-indigo-700">
                              {t("duty_import_mp_diff", {
                                from: row.existingAssignedCount,
                                to: row.matchedMembers.length,
                              })}
                            </div>
                          )}
                          {row.matchedMembers.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {row.matchedMembers.map((m) => (
                                <span
                                  key={m.uid}
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200"
                                >
                                  {m.rank ? `[${m.rank}] ` : ""}
                                  {m.displayName}
                                  {m.memberNumber ? ` (${m.memberNumber})` : ""}
                                </span>
                              ))}
                            </div>
                          )}
                          {row.unmatchedMpValues.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {row.unmatchedMpValues.map((val, idx) => (
                                <span
                                  key={`${row.rowNumber}-unmatched-${idx}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-amber-50 text-amber-800 border border-amber-300"
                                >
                                  <AlertTriangle size={10} />
                                  {t("duty_import_mp_not_found", {
                                    value: val,
                                  })}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center align-top">
                      <input
                        type="number"
                        min={0}
                        max={200}
                        placeholder={t("duty_headcount_tbd_placeholder")}
                        value={row.requiredCount > 0 ? row.requiredCount : ""}
                        onChange={(e) =>
                          onUpdateRequiredCount(row.rowNumber, e.target.value)
                        }
                        className="w-24 text-center bg-m3-surface border border-m3-outline/20 focus:border-m3-primary rounded-xl px-2 py-1.5 font-bold outline-none"
                      />
                      {row.requiredCount === 0 && (
                        <div className="text-[0.625rem] font-bold text-slate-500 mt-1">
                          {t("duty_headcount_tbd")}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-m3-outline/10 bg-white flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            disabled={isImportingDuties}
            onClick={onClose}
            className="m3-button-secondary text-xs font-bold"
          >
            {t("cancel")}
          </button>
          <button
            type="button"
            disabled={isImportingDuties || selectedImportRows.length === 0}
            onClick={onConfirm}
            className="m3-button-primary text-xs font-bold px-6 inline-flex items-center gap-2"
          >
            {isImportingDuties && (
              <Loader2 size={14} className="animate-spin" />
            )}
            <span>
              {selectedCreateCount > 0 && selectedUpdateCount > 0
                ? t("duty_import_confirm_mixed", {
                    created: selectedCreateCount,
                    updated: selectedUpdateCount,
                  })
                : selectedUpdateCount > 0
                  ? t("duty_import_confirm_update_only", {
                      updated: selectedUpdateCount,
                    })
                  : t("duty_import_confirm_btn", {
                      count: selectedCreateCount,
                    })}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default DutyImportModal;
