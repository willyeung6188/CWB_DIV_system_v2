import * as React from "react";
import { useState } from "react";
import {
  Bell,
  CalendarDays,
  Clock,
  MapPin,
  Package,
  AlertTriangle,
  CheckCircle2,
  X,
  ArrowRight,
} from "lucide-react";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { Duty, Equipment } from "../types";
import { cn } from "../lib/utils";
import {
  formatDutyRemarksForDisplay,
  isJointDivisionDuty,
} from "../utils/dutyExcelParser";
import { getEquipmentReturnDeadline } from "../utils/equipmentHelpers";

interface LoginTodoModalProps {
  isOpen: boolean;
  onClose: (dontShowToday: boolean) => void;
  upcomingMyDuties7d: Duty[];
  myBorrowedEquipment: Equipment[];
  understaffedDuties7d: Duty[];
  canManageDuties: boolean;
  onNavigate: (tab: "duties" | "return" | "duty-manage") => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

const LoginTodoModal: React.FC<LoginTodoModalProps> = ({
  isOpen,
  onClose,
  upcomingMyDuties7d,
  myBorrowedEquipment,
  understaffedDuties7d,
  canManageDuties,
  onNavigate,
  t,
}) => {
  const [dontShowToday, setDontShowToday] = useState(false);

  if (!isOpen) return null;

  const todayStr = format(new Date(), "yyyy-MM-dd");

  const getRelativeDayLabel = (dateStr: string, endDateStr?: string): string => {
    const effectiveEnd = endDateStr || dateStr;
    if (dateStr <= todayStr && effectiveEnd >= todayStr) return t("todo_today");
    try {
      const diff = differenceInCalendarDays(
        parseISO(dateStr),
        parseISO(todayStr),
      );
      if (diff === 0) return t("todo_today");
      if (diff === 1) return t("todo_tomorrow");
      if (diff > 1) return t("todo_in_days", { days: diff });
    } catch {
      return dateStr;
    }
    return dateStr;
  };

  const hasManagerAlert = canManageDuties && understaffedDuties7d.length > 0;
  const isAllEmpty =
    upcomingMyDuties7d.length === 0 &&
    myBorrowedEquipment.length === 0 &&
    !hasManagerAlert;

  const handleClose = () => {
    onClose(dontShowToday);
    setDontShowToday(false);
  };

  const handleNav = (tab: "duties" | "return" | "duty-manage") => {
    onClose(dontShowToday);
    setDontShowToday(false);
    onNavigate(tab);
  };

  return (
    <div className="fixed inset-0 bg-[#191c18]/45 backdrop-blur-[2px] z-[130] flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-m3-surface border border-m3-outline/15 rounded-[28px] shadow-2xl max-w-xl w-full max-h-[86vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-m3-primary text-white px-6 py-5 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              <Bell size={22} />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-black leading-tight truncate">
                {t("todo_modal_title")}
              </h2>
              <p className="text-xs font-medium text-white/80 mt-0.5 truncate">
                {t("todo_modal_subtitle")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {isAllEmpty ? (
            <div className="py-12 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-full bg-m3-primary-container text-m3-primary flex items-center justify-center">
                <CheckCircle2 size={28} />
              </div>
              <p className="text-sm font-bold text-m3-on-surface-variant max-w-xs mx-auto">
                {t("todo_empty_all")}
              </p>
            </div>
          ) : (
            <>
              {/* Section 1: Next 7 Days My Duties */}
              {upcomingMyDuties7d.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-m3-primary flex items-center gap-1.5">
                      <CalendarDays size={15} />
                      <span>
                        {t("todo_section_duties")} ({upcomingMyDuties7d.length})
                      </span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleNav("duties")}
                      className="text-xs font-bold text-m3-primary hover:underline inline-flex items-center gap-1"
                    >
                      <span>{t("todo_go_duties")}</span>
                      <ArrowRight size={12} />
                    </button>
                  </div>
                  <div className="space-y-2">
                    {upcomingMyDuties7d.map((duty) => {
                      const effectiveEndDate = duty.endDate || duty.date;
                      const isOvernight = effectiveEndDate > duty.date;
                      const isJoint = isJointDivisionDuty(duty);
                      const displayRemarks = formatDutyRemarksForDisplay(
                        duty.remarks,
                      );
                      const rel = getRelativeDayLabel(duty.date, duty.endDate);
                      return (
                        <div
                          key={duty.id}
                          className="bg-white rounded-2xl border border-m3-primary/20 p-3.5 space-y-1.5 shadow-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span className="font-black text-sm text-m3-on-surface">
                                {duty.title}
                              </span>
                              {duty.lastChangeSummary && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                                  <AlertTriangle
                                    size={11}
                                    className="text-amber-600 fill-amber-200 shrink-0"
                                  />
                                  {t("duty_changed_badge")}
                                </span>
                              )}
                              {isJoint && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                                  {t("duty_joint_badge")}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {isOvernight && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                  {t("duty_overnight_badge")}
                                </span>
                              )}
                              <span
                                className={cn(
                                  "px-2.5 py-0.5 rounded-full text-[11px] font-bold",
                                  rel === t("todo_today")
                                    ? "bg-m3-primary text-white"
                                    : "bg-m3-primary-container/70 text-m3-on-primary-container",
                                )}
                              >
                                {rel}
                              </span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-m3-on-surface-variant">
                            <span className="inline-flex items-center gap-1">
                              <Clock size={12} className="text-m3-primary" />
                              {isOvernight
                                ? `${duty.date} ${duty.startTime} – ${effectiveEndDate} ${duty.endTime}`
                                : `${duty.date} · ${duty.startTime}–${duty.endTime}`}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin size={12} className="text-m3-primary" />
                              {duty.location}
                            </span>
                          </div>
                          {duty.lastChangeSummary && (
                            <p className="text-[11px] font-bold text-amber-900 bg-amber-50 border border-amber-300/80 rounded-xl px-2.5 py-1.5 flex items-start gap-1.5">
                              <AlertTriangle
                                size={13}
                                className="text-amber-600 fill-amber-200 shrink-0 mt-0.5"
                              />
                              <span className="break-words">
                                {duty.lastChangeSummary}
                              </span>
                            </p>
                          )}
                          {displayRemarks && (
                            <p className="text-xs text-m3-on-surface-variant/80 bg-m3-surface-container/70 rounded-xl px-2.5 py-1.5">
                              {displayRemarks}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Section 2: Unreturned Borrowed Equipment */}
              {myBorrowedEquipment.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-amber-700 flex items-center gap-1.5">
                      <Package size={15} />
                      <span>
                        {t("todo_section_equipment")} (
                        {myBorrowedEquipment.length})
                      </span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleNav("return")}
                      className="text-xs font-bold text-amber-700 hover:underline inline-flex items-center gap-1"
                    >
                      <span>{t("todo_go_return")}</span>
                      <ArrowRight size={12} />
                    </button>
                  </div>
                  <div className="space-y-2">
                    {myBorrowedEquipment.map((eq) => {
                      const deadlineInfo = getEquipmentReturnDeadline(
                        eq.currentBorrowerDutyDate,
                      );
                      const isOverdue = Boolean(
                        deadlineInfo && deadlineInfo.daysRemaining < 0,
                      );
                      const isDueToday = Boolean(
                        deadlineInfo && deadlineInfo.daysRemaining === 0,
                      );
                      const overdueDays =
                        deadlineInfo && deadlineInfo.daysRemaining < 0
                          ? Math.abs(deadlineInfo.daysRemaining)
                          : 0;
                      return (
                        <div
                          key={eq.id}
                          className={cn(
                            "bg-white rounded-2xl border p-3.5 flex items-start justify-between gap-3 shadow-xs",
                            isOverdue ? "border-red-200" : "border-amber-200/80",
                          )}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-black text-sm text-m3-on-surface">
                              {eq.name}
                            </p>
                            <p className="text-xs font-semibold text-m3-on-surface-variant">
                              {eq.equipmentCode}
                              {eq.currentBorrowerDutyDate
                                ? ` · ${eq.currentBorrowerDutyDate}`
                                : ""}
                              {eq.currentBorrowerDutyMatter
                                ? ` · ${eq.currentBorrowerDutyMatter}`
                                : ""}
                            </p>
                            {deadlineInfo && (
                              <p
                                className={cn(
                                  "text-[11px] font-bold",
                                  isOverdue
                                    ? "text-m3-error"
                                    : "text-amber-700",
                                )}
                              >
                                {t("todo_return_deadline", {
                                  date: deadlineInfo.deadlineStr,
                                })}
                              </p>
                            )}
                          </div>
                          {isOverdue ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-m3-error-container text-m3-error shrink-0">
                              {overdueDays > 0
                                ? t("todo_overdue_days", { days: overdueDays })
                                : t("todo_overdue")}
                            </span>
                          ) : isDueToday ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 shrink-0">
                              {t("todo_due_today")}
                            </span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Section 3: Duty Manager Understaffed Alert */}
              {hasManagerAlert && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                      <AlertTriangle size={15} />
                      <span>
                        {t("todo_section_understaffed")} (
                        {understaffedDuties7d.length})
                      </span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleNav("duty-manage")}
                      className="text-xs font-bold text-indigo-700 hover:underline inline-flex items-center gap-1"
                    >
                      <span>{t("todo_go_manage")}</span>
                      <ArrowRight size={12} />
                    </button>
                  </div>
                  <div className="space-y-2">
                    {understaffedDuties7d.map((duty) => {
                      const assignedCount = (duty.assignedMembers || []).length;
                      const shortage = Math.max(
                        0,
                        (duty.requiredCount || 0) - assignedCount,
                      );
                      return (
                        <div
                          key={duty.id}
                          className="bg-white rounded-2xl border border-indigo-200/80 p-3.5 flex items-center justify-between gap-3 shadow-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <p className="font-black text-sm text-m3-on-surface truncate">
                                {duty.title}
                              </p>
                              {isJointDivisionDuty(duty) && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                                  {t("duty_joint_badge")}
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-semibold text-m3-on-surface-variant">
                              {(duty.endDate || duty.date) > duty.date
                                ? `${duty.date} ${duty.startTime} – ${duty.endDate} ${duty.endTime}`
                                : `${duty.date} · ${duty.startTime}–${duty.endTime}`}
                            </p>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                            {(duty.requiredCount || 0) === 0
                              ? `${t("duty_headcount_tbd")} (${t("duty_assigned_only_badge", { count: assignedCount })})`
                              : `${assignedCount}/${duty.requiredCount} (${t("duty_shortage_badge", { count: shortage })})`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-m3-outline/10 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-m3-on-surface-variant cursor-pointer select-none">
            <input
              type="checkbox"
              checked={dontShowToday}
              onChange={(e) => setDontShowToday(e.target.checked)}
              className="rounded border-m3-outline/40 text-m3-primary focus:ring-m3-primary"
            />
            <span>{t("todo_dont_show_today")}</span>
          </label>
          <button
            type="button"
            onClick={handleClose}
            className="m3-button-primary px-8 py-2.5 text-sm font-bold"
          >
            {t("ok")}
          </button>
        </div>
      </div>
    </div>
  );
};

export default LoginTodoModal;
