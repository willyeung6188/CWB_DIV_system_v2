import * as React from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Hand,
  Loader2,
  MapPin,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { cn } from "../lib/utils";
import { Duty, DutyRequest } from "../types";
import {
  formatRequestAttendanceSummary,
  type MemberConflictResult,
} from "../utils/dutyConflictHelpers";

export type RequestSubTab = "pending" | "processed";

interface DutyRequestsPanelProps {
  requestSubTab: RequestSubTab;
  setRequestSubTab: (sub: RequestSubTab) => void;
  pendingRequests: DutyRequest[];
  processedRequests: DutyRequest[];
  visibleRequests: DutyRequest[];
  duties: Duty[];
  processingRequestId: string | null;
  getRequestMemberConflicts: (req: DutyRequest) => MemberConflictResult;
  formatReqTimestamp: (val: any) => string;
  onApproveRequest: (req: DutyRequest) => void;
  onOpenRejectModal: (req: DutyRequest) => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

export const DutyRequestsPanel: React.FC<DutyRequestsPanelProps> = ({
  requestSubTab,
  setRequestSubTab,
  pendingRequests,
  processedRequests,
  visibleRequests,
  duties,
  processingRequestId,
  getRequestMemberConflicts,
  formatReqTimestamp,
  onApproveRequest,
  onOpenRejectModal,
  t,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        {(["pending", "processed"] as RequestSubTab[]).map((sub) => {
          const count =
            sub === "pending" ? pendingRequests.length : processedRequests.length;
          return (
            <button
              key={sub}
              type="button"
              onClick={() => setRequestSubTab(sub)}
              className={cn(
                "px-4 py-1.5 rounded-full text-xs font-bold border transition-all inline-flex items-center gap-1.5",
                requestSubTab === sub
                  ? "bg-m3-primary text-m3-on-primary border-m3-primary shadow-xs"
                  : "bg-white text-m3-on-surface-variant border-m3-outline/15 hover:bg-m3-surface-container",
              )}
            >
              <span>
                {sub === "pending"
                  ? t("duty_req_subtab_pending")
                  : t("duty_req_subtab_processed")}
              </span>
              <span
                className={cn(
                  "px-1.5 py-0.5 rounded-full text-[0.625rem] font-black leading-none",
                  requestSubTab === sub
                    ? "bg-m3-on-primary/20 text-m3-on-primary"
                    : "bg-m3-surface-container text-m3-on-surface-variant",
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {visibleRequests.length === 0 ? (
        <div className="py-20 text-center bg-white rounded-[32px] border border-dashed border-m3-outline/20 space-y-3">
          <Hand size={44} className="mx-auto text-m3-on-surface-variant/25" />
          <p className="text-sm font-bold text-m3-on-surface-variant">
            {requestSubTab === "pending"
              ? t("duty_req_no_pending")
              : t("duty_req_no_processed")}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleRequests.map((req) => {
            const liveDuty = duties.find((d) => d.id === req.dutyId);
            const liveAssigned = liveDuty
              ? (liveDuty.assignedMembers || []).length
              : 0;
            const liveRequired = liveDuty?.requiredCount || 0;
            const isFull =
              Boolean(liveDuty) &&
              liveRequired > 0 &&
              liveAssigned >= liveRequired;
            const isOvernight =
              Boolean(req.dutyEndDate) &&
              (req.dutyEndDate || req.dutyDate) > req.dutyDate;
            const attSummary = formatRequestAttendanceSummary(req, t);
            const reqConflicts = getRequestMemberConflicts(req);

            return (
              <div
                key={req.id}
                className={cn(
                  "bg-white rounded-[28px] border p-5 md:p-6 shadow-sm space-y-4",
                  req.status === "pending"
                    ? "border-amber-200"
                    : req.status === "approved"
                      ? "border-emerald-200/80"
                      : "border-rose-200/80",
                )}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-black bg-m3-primary-container text-m3-on-primary-container">
                        {req.rank ? `[${req.rank}] ` : ""}
                        {req.displayName}
                        {req.memberNumber ? ` (${req.memberNumber})` : ""}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-bold border",
                          attSummary.isPartial
                            ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200",
                        )}
                      >
                        <Clock size={11} />
                        {attSummary.label}
                        {attSummary.isPartial ? ` (${attSummary.timeRange})` : ""}
                      </span>
                      {req.status === "pending" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          <Clock size={11} />
                          {t("duty_req_subtab_pending")}
                        </span>
                      ) : req.status === "approved" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 size={11} />
                          {t("duty_req_status_approved")}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          <XCircle size={11} />
                          {t("duty_req_status_rejected")}
                        </span>
                      )}
                      {!liveDuty ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[0.6875rem] font-bold bg-gray-100 text-gray-600">
                          {t("duty_req_duty_deleted_error")}
                        </span>
                      ) : liveRequired === 0 ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                          <Users size={11} />
                          {t("duty_assigned_only_badge", {
                            count: liveAssigned,
                          })}{" "}
                          · {t("duty_headcount_tbd")}
                        </span>
                      ) : (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-bold border",
                            isFull
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-m3-surface-container text-m3-on-surface border-m3-outline/10",
                          )}
                        >
                          <Users size={11} />
                          {liveAssigned} / {liveRequired}
                          {isFull ? ` · ${t("duty_full_badge")}` : ""}
                        </span>
                      )}
                    </div>

                    <h3 className="text-base md:text-lg font-black text-m3-on-surface">
                      {req.dutyTitle}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-m3-on-surface-variant">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock size={13} className="text-m3-primary" />
                        {isOvernight
                          ? `${req.dutyDate} ${req.dutyStartTime} – ${req.dutyEndDate} ${req.dutyEndTime}`
                          : `${req.dutyDate} · ${req.dutyStartTime} – ${req.dutyEndTime}`}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin size={13} className="text-m3-primary" />
                        {req.dutyLocation}
                      </span>
                      {formatReqTimestamp(req.createdAt) && (
                        <span className="opacity-70">
                          {formatReqTimestamp(req.createdAt)}
                        </span>
                      )}
                    </div>

                    {req.note && (
                      <div className="bg-m3-surface-container/70 border border-m3-outline/10 rounded-2xl px-3.5 py-2 text-xs font-medium text-m3-on-surface-variant flex items-start gap-2">
                        <FileText
                          size={13}
                          className="shrink-0 mt-0.5 opacity-60"
                        />
                        <span className="whitespace-pre-wrap break-words">
                          {req.note}
                        </span>
                      </div>
                    )}

                    {req.status === "pending" && reqConflicts.hasConflict && (
                      <div
                        className={cn(
                          "rounded-2xl border px-3.5 py-2.5 text-xs space-y-1.5",
                          reqConflicts.hasOverlap
                            ? "bg-rose-50 border-rose-300 text-rose-900"
                            : "bg-amber-50 border-amber-300 text-amber-900",
                        )}
                      >
                        <div className="flex items-center gap-1.5 font-black">
                          <AlertTriangle
                            size={14}
                            className={
                              reqConflicts.hasOverlap
                                ? "text-rose-600 shrink-0"
                                : "text-amber-600 shrink-0"
                            }
                          />
                          <span>
                            {reqConflicts.hasOverlap
                              ? t("duty_conflict_overlap_title")
                              : t("duty_conflict_sameday_title")}
                          </span>
                        </div>
                        <div className="space-y-1 pl-5">
                          {[...reqConflicts.overlaps, ...reqConflicts.sameDay].map(
                            (c) => (
                              <div
                                key={`${c.source}-${c.dutyId}`}
                                className="text-[0.6875rem] font-semibold"
                              >
                                <span
                                  className={cn(
                                    "inline-block mr-1.5 px-1.5 py-0.5 rounded text-[0.625rem] font-black",
                                    c.severity === "overlap"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-amber-100 text-amber-800",
                                  )}
                                >
                                  {c.source === "assigned"
                                    ? t("duty_conflict_source_assigned")
                                    : t("duty_conflict_source_pending")}
                                  {" · "}
                                  {c.severity === "overlap"
                                    ? t("duty_conflict_badge_overlap")
                                    : t("duty_conflict_badge_sameday")}
                                </span>
                                <span>
                                  {c.title} · {c.date} ({c.timeRange}) ·{" "}
                                  {c.location}
                                </span>
                              </div>
                            ),
                          )}
                        </div>
                      </div>
                    )}

                    {req.status === "rejected" && req.rejectionReason && (
                      <div className="bg-rose-50/80 border border-rose-200 rounded-2xl px-3.5 py-2 text-xs text-rose-800 space-y-0.5">
                        <p className="font-bold break-words">
                          {t("duty_req_rejection_reason_label")}：
                          {req.rejectionReason}
                        </p>
                      </div>
                    )}

                    {req.status !== "pending" && req.reviewedByName && (
                      <p className="text-[0.6875rem] font-medium text-m3-on-surface-variant/75">
                        {t("duty_req_reviewed_by", {
                          name: req.reviewedByName,
                        })}
                        {formatReqTimestamp(req.reviewedAt)
                          ? ` · ${formatReqTimestamp(req.reviewedAt)}`
                          : ""}
                      </p>
                    )}
                  </div>

                  {req.status === "pending" && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={processingRequestId === req.id || !liveDuty}
                        onClick={() => onApproveRequest(req)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-xs"
                      >
                        {processingRequestId === req.id ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Check size={14} strokeWidth={2.5} />
                        )}
                        <span>{t("duty_req_approve_btn")}</span>
                      </button>
                      <button
                        type="button"
                        disabled={processingRequestId === req.id}
                        onClick={() => onOpenRejectModal(req)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-all"
                      >
                        <XCircle size={14} />
                        <span>{t("duty_req_reject_btn")}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface RejectDutyRequestModalProps {
  rejectingRequest: DutyRequest;
  rejectReason: string;
  setRejectReason: (val: string) => void;
  isRejecting: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

export const RejectDutyRequestModal: React.FC<RejectDutyRequestModalProps> = ({
  rejectingRequest,
  rejectReason,
  setRejectReason,
  isRejecting,
  onClose,
  onSubmit,
  t,
}) => {
  return (
    <div className="fixed inset-0 bg-[#191c18]/45 backdrop-blur-[2px] z-[130] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-200">
      <div className="bg-m3-surface border border-m3-outline/15 rounded-t-[32px] rounded-b-none sm:rounded-[28px] shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-m3-outline/10 bg-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center">
              <XCircle size={20} />
            </div>
            <h2 className="text-lg font-black text-m3-on-surface">
              {t("duty_req_reject_modal_title")}
            </h2>
          </div>
          <button
            type="button"
            disabled={isRejecting}
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-m3-surface-container text-m3-on-surface-variant"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-6 space-y-4">
          <div className="bg-white rounded-2xl border border-m3-outline/15 p-4 space-y-1">
            <p className="font-black text-sm text-m3-on-surface">
              {rejectingRequest.rank ? `[${rejectingRequest.rank}] ` : ""}
              {rejectingRequest.displayName}
              {rejectingRequest.memberNumber
                ? ` (${rejectingRequest.memberNumber})`
                : ""}
            </p>
            <p className="text-xs font-semibold text-m3-on-surface-variant">
              {rejectingRequest.dutyTitle} · {rejectingRequest.dutyDate}{" "}
              {rejectingRequest.dutyStartTime}–{rejectingRequest.dutyEndTime}
            </p>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
              {t("duty_req_rejection_reason_label")} *
            </label>
            <div className="flex flex-wrap gap-1.5">
              {[
                t("duty_req_quick_reason_1"),
                t("duty_req_quick_reason_2"),
                t("duty_req_quick_reason_3"),
                t("duty_req_quick_reason_conflict"),
              ].map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setRejectReason(reason)}
                  className="px-2.5 py-1 rounded-full text-[0.6875rem] font-bold bg-m3-surface-container hover:bg-rose-50 hover:text-rose-700 border border-m3-outline/15 transition-colors"
                >
                  {reason}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              required
              maxLength={500}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={t("duty_req_reject_reason_placeholder")}
              className="w-full bg-white border border-m3-outline/20 focus:border-rose-500 focus:ring-1 focus:ring-rose-500 rounded-2xl px-4 py-3 text-sm font-medium outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={isRejecting}
              onClick={onClose}
              className="m3-button-secondary text-xs font-bold"
            >
              {t("cancel")}
            </button>
            <button
              type="submit"
              disabled={isRejecting || !rejectReason.trim()}
              className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-sm"
            >
              {isRejecting && <Loader2 size={14} className="animate-spin" />}
              <span>{t("duty_req_reject_confirm_btn")}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default DutyRequestsPanel;
