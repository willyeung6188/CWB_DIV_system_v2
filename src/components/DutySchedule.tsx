import * as React from "react";
import { useMemo, useState } from "react";
import {
  CalendarDays,
  Clock,
  MapPin,
  Users,
  Search,
  Settings,
  CheckCircle2,
  AlertTriangle,
  FileText,
} from "lucide-react";
import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import { Duty } from "../types";
import { cn } from "../lib/utils";

interface DutyScheduleProps {
  duties: Duty[];
  currentUserUid: string;
  currentUserRank?: string;
  currentUserMemberNo?: string;
  canManageDuties: boolean;
  onGoToManage: () => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

type ScheduleFilter = "upcoming" | "mine" | "past";

const WEEKDAYS_ZH = ["日", "一", "二", "三", "四", "五", "六"];

const DutySchedule: React.FC<DutyScheduleProps> = ({
  duties,
  currentUserUid,
  currentUserRank,
  currentUserMemberNo,
  canManageDuties,
  onGoToManage,
  t,
}) => {
  const [filter, setFilter] = useState<ScheduleFilter>("upcoming");
  const [search, setSearch] = useState("");

  const todayStr = format(new Date(), "yyyy-MM-dd");
  const next7Str = format(addDays(new Date(), 7), "yyyy-MM-dd");

  const isMemberMe = (m: {
    uid: string;
    rank: string;
    memberNumber: string;
  }) => {
    if (m.uid && m.uid === currentUserUid) return true;
    if (
      currentUserMemberNo &&
      m.memberNumber &&
      m.memberNumber.trim() === currentUserMemberNo.trim() &&
      (m.rank || "").toUpperCase() === (currentUserRank || "").toUpperCase()
    ) {
      return true;
    }
    return false;
  };

  const isUserAssigned = (duty: Duty) =>
    Boolean(duty.assignedMemberIds?.includes(currentUserUid)) ||
    (duty.assignedMembers || []).some(isMemberMe);

  const stats = useMemo(() => {
    const upcoming = duties.filter((d) => (d.endDate || d.date) >= todayStr);
    const mineUpcoming = upcoming.filter(isUserAssigned);
    const mineNext7 = mineUpcoming.filter((d) => d.date <= next7Str);
    return {
      upcomingCount: upcoming.length,
      mineCount: mineUpcoming.length,
      next7Count: mineNext7.length,
    };
  }, [duties, todayStr, next7Str, currentUserUid, currentUserRank, currentUserMemberNo]);

  const filteredDuties = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = duties.filter((duty) => {
      const effectiveEndDate = duty.endDate || duty.date;
      if (filter === "upcoming" && effectiveEndDate < todayStr) return false;
      if (
        filter === "mine" &&
        (effectiveEndDate < todayStr || !isUserAssigned(duty))
      ) {
        return false;
      }
      if (filter === "past" && effectiveEndDate >= todayStr) return false;

      if (q) {
        const matchHeader =
          (duty.title || "").toLowerCase().includes(q) ||
          (duty.location || "").toLowerCase().includes(q) ||
          (duty.remarks || "").toLowerCase().includes(q) ||
          (duty.date || "").includes(q) ||
          (duty.endDate || "").includes(q);
        const matchMember = (duty.assignedMembers || []).some(
          (m) =>
            (m.displayName || "").toLowerCase().includes(q) ||
            (m.rank || "").toLowerCase().includes(q) ||
            (m.memberNumber || "").toLowerCase().includes(q),
        );
        if (!matchHeader && !matchMember) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (filter === "past") {
      sorted.sort((a, b) =>
        `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`),
      );
    } else {
      sorted.sort((a, b) =>
        `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`),
      );
    }
    return sorted;
  }, [duties, filter, search, todayStr, currentUserUid, currentUserRank, currentUserMemberNo]);

  const getRelativeDayLabel = (
    dateStr: string,
    endDateStr?: string,
  ): string | null => {
    const effectiveEnd = endDateStr || dateStr;
    if (effectiveEnd < todayStr) return null;
    if (dateStr <= todayStr && effectiveEnd >= todayStr) return t("todo_today");
    try {
      const diff = differenceInCalendarDays(
        parseISO(dateStr),
        parseISO(todayStr),
      );
      if (diff === 0) return t("todo_today");
      if (diff === 1) return t("todo_tomorrow");
      if (diff > 1 && diff <= 14) return t("todo_in_days", { days: diff });
    } catch {
      return null;
    }
    return null;
  };

  const getWeekday = (dateStr: string): string => {
    try {
      return WEEKDAYS_ZH[parseISO(dateStr).getDay()] || "";
    } catch {
      return "";
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-in fade-in duration-500 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-m3-primary-container text-m3-primary rounded-2xl flex items-center justify-center shadow-sm shrink-0">
            <CalendarDays size={24} />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-black tracking-tight text-m3-on-surface">
              {t("nav_duties")}
            </h1>
            <p className="text-xs font-bold text-m3-on-surface-variant opacity-70 uppercase tracking-wider mt-0.5">
              {t("duty_schedule_subtitle")}
            </p>
          </div>
        </div>

        {canManageDuties && (
          <button
            type="button"
            onClick={onGoToManage}
            className="m3-button-primary flex items-center gap-2 text-xs md:text-sm font-bold shrink-0"
          >
            <Settings size={16} />
            <span>{t("duty_go_manage")}</span>
          </button>
        )}
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-3 gap-3 md:gap-4">
        <button
          type="button"
          onClick={() => setFilter("upcoming")}
          className={cn(
            "text-left p-4 md:p-5 rounded-3xl border bg-white shadow-sm transition-all hover:shadow-md",
            filter === "upcoming"
              ? "border-m3-primary/40 ring-2 ring-m3-primary/15"
              : "border-m3-outline/10",
          )}
        >
          <p className="text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider">
            {t("duty_stat_upcoming")}
          </p>
          <p className="text-2xl md:text-3xl font-black text-m3-on-surface mt-1">
            {stats.upcomingCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter("mine")}
          className={cn(
            "text-left p-4 md:p-5 rounded-3xl border bg-white shadow-sm transition-all hover:shadow-md",
            filter === "mine"
              ? "border-m3-primary/40 ring-2 ring-m3-primary/15"
              : "border-m3-outline/10",
          )}
        >
          <p className="text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider">
            {t("duty_stat_mine")}
          </p>
          <p className="text-2xl md:text-3xl font-black text-m3-primary mt-1">
            {stats.mineCount}
          </p>
        </button>

        <div className="text-left p-4 md:p-5 rounded-3xl border border-m3-outline/10 bg-white shadow-sm">
          <p className="text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider">
            {t("duty_stat_next7")}
          </p>
          <p className="text-2xl md:text-3xl font-black text-amber-600 mt-1">
            {stats.next7Count}
          </p>
        </div>
      </div>

      {/* Filters + Search */}
      <div className="bg-white rounded-[28px] border border-m3-outline/10 p-4 md:p-5 shadow-sm flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <div className="flex flex-wrap gap-1.5 bg-m3-surface-container p-1 rounded-2xl w-fit">
          {(["upcoming", "mine", "past"] as ScheduleFilter[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={cn(
                "px-4 py-2 rounded-xl text-xs font-bold transition-all",
                filter === tab
                  ? "bg-white text-m3-on-surface shadow-sm"
                  : "text-m3-on-surface-variant hover:text-m3-on-surface",
              )}
            >
              {tab === "upcoming"
                ? t("duty_tab_upcoming")
                : tab === "mine"
                  ? t("duty_tab_mine")
                  : t("duty_tab_past")}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-80">
          <Search
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/60"
            size={16}
          />
          <input
            type="text"
            placeholder={t("duty_search_placeholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-m3-surface-container border border-m3-outline/15 focus:bg-white focus:border-m3-primary rounded-2xl pl-10 pr-4 py-2.5 text-sm font-semibold outline-none transition-all"
          />
        </div>
      </div>

      {/* Duties List */}
      {filteredDuties.length === 0 ? (
        <div className="py-24 text-center bg-white rounded-[32px] border border-dashed border-m3-outline/20">
          <CalendarDays
            size={48}
            className="mx-auto text-m3-on-surface-variant/25 mb-3"
          />
          <p className="text-sm font-bold text-m3-on-surface-variant">
            {t("duty_no_duties")}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredDuties.map((duty) => {
            const assigned = duty.assignedMembers || [];
            const assignedCount = assigned.length;
            const shortage = Math.max(0, (duty.requiredCount || 0) - assignedCount);
            const mine = isUserAssigned(duty);
            const effectiveEndDate = duty.endDate || duty.date;
            const isOvernight = effectiveEndDate > duty.date;
            const relLabel = getRelativeDayLabel(duty.date, duty.endDate);
            const weekday = getWeekday(duty.date);

            return (
              <div
                key={duty.id}
                className={cn(
                  "bg-white rounded-[28px] border p-5 md:p-6 shadow-sm transition-all",
                  mine
                    ? "border-m3-primary/40 ring-2 ring-m3-primary/10"
                    : "border-m3-outline/10",
                )}
              >
                <div className="flex flex-col md:flex-row gap-5">
                  {/* Date Column */}
                  <div
                    className={cn(
                      "rounded-2xl px-4 py-3 md:w-40 shrink-0 flex md:flex-col items-center md:justify-center justify-between gap-1 text-center border",
                      mine
                        ? "bg-m3-primary-container/50 border-m3-primary/20 text-m3-on-primary-container"
                        : "bg-m3-surface-container border-m3-outline/10 text-m3-on-surface",
                    )}
                  >
                    <div className="flex items-center md:flex-col gap-2 md:gap-0.5">
                      <span className="text-sm font-black">{duty.date}</span>
                      {isOvernight ? (
                        <span className="text-xs font-bold opacity-80">
                          → {effectiveEndDate}
                        </span>
                      ) : (
                        weekday && (
                          <span className="text-xs font-bold opacity-70">
                            星期{weekday}
                          </span>
                        )
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-1 mt-0 md:mt-1">
                      {isOvernight && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {t("duty_overnight_badge")}
                        </span>
                      )}
                      {relLabel && (
                        <span
                          className={cn(
                            "px-2.5 py-0.5 rounded-full text-[11px] font-bold",
                            relLabel === t("todo_today")
                              ? "bg-m3-primary text-white"
                              : "bg-white/90 text-m3-primary border border-m3-primary/15",
                          )}
                        >
                          {relLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg md:text-xl font-black text-m3-on-surface">
                            {duty.title}
                          </h3>
                          {mine && (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-m3-primary text-white">
                              {t("duty_my_badge")}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs md:text-sm font-semibold text-m3-on-surface-variant">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock size={14} className="text-m3-primary" />
                            {isOvernight
                              ? `${duty.date} ${duty.startTime} – ${effectiveEndDate} ${duty.endTime}`
                              : `${duty.startTime} – ${duty.endTime}`}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin size={14} className="text-m3-primary" />
                            {duty.location}
                          </span>
                        </div>
                      </div>

                      {/* Staffing Badge */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {(duty.requiredCount || 0) === 0 ? (
                          <>
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-m3-surface-container text-m3-on-surface">
                              <Users size={13} />
                              {t("duty_assigned_only_badge", { count: assignedCount })}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                              {t("duty_headcount_tbd")}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-m3-surface-container text-m3-on-surface">
                              <Users size={13} />
                              {assignedCount} / {duty.requiredCount}
                            </span>
                            {shortage > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                <AlertTriangle size={12} />
                                {t("duty_shortage_badge", { count: shortage })}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 size={12} />
                                {t("duty_full_badge")}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Assigned Members */}
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider">
                        {t("duty_field_assigned")} ({assignedCount})
                      </p>
                      {assigned.length === 0 ? (
                        <p className="text-xs font-semibold text-m3-on-surface-variant/60 italic">
                          {t("duty_no_assigned_yet")}
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {assigned.map((member, idx) => {
                            const isSelf = isMemberMe(member);
                            return (
                              <span
                                key={`${duty.id}-${member.uid || idx}`}
                                className={cn(
                                  "px-3 py-1 rounded-full text-xs font-bold border",
                                  isSelf
                                    ? "bg-m3-primary text-white border-m3-primary shadow-xs"
                                    : "bg-m3-surface border-m3-outline/15 text-m3-on-surface",
                                )}
                              >
                                {member.rank ? `[${member.rank}] ` : ""}
                                {member.displayName}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Remarks */}
                    {duty.remarks && (
                      <div className="bg-m3-surface-container/70 border border-m3-outline/10 rounded-2xl px-3.5 py-2.5 text-xs font-medium text-m3-on-surface-variant flex items-start gap-2">
                        <FileText size={14} className="shrink-0 mt-0.5 opacity-60" />
                        <span className="whitespace-pre-wrap break-words">
                          {duty.remarks}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default DutySchedule;
