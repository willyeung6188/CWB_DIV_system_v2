import * as React from "react";
import { useMemo, useState } from "react";
import {
  CalendarDays,
  CalendarRange,
  Clock,
  MapPin,
  Users,
  Search,
  Settings,
  CheckCircle2,
  AlertTriangle,
  FileText,
  RotateCcw,
  X,
  Hand,
  XCircle,
  Loader2,
} from "lucide-react";
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  parseISO,
  startOfMonth,
} from "date-fns";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { Duty, DutyAttendanceType, DutyRequest, UserProfile } from "../types";
import { cn } from "../lib/utils";
import PushNotificationToggle from "./PushNotificationToggle";
import { notifyManagersNewDutyRequest } from "../lib/pushNotifications";
import {
  formatDutyRemarksForDisplay,
  isJointDivisionDuty,
} from "../utils/dutyExcelParser";
import {
  computeEffectiveAttendanceRange,
  findMemberDutyConflicts,
  formatMemberCustomTimeDisplay,
  formatRequestAttendanceSummary,
  validateAttendanceTimes,
} from "../utils/dutyConflictHelpers";

interface DutyScheduleProps {
  duties: Duty[];
  dutyRequests: DutyRequest[];
  pendingRequestsCount: number;
  currentUserUid: string;
  currentUserProfile: UserProfile | null;
  currentUserRank?: string;
  currentUserMemberNo?: string;
  canManageDuties: boolean;
  onGoToManage: () => void;
  onLoadPastDuties?: (loadMore?: boolean) => void;
  hasLoadedPastDuties?: boolean;
  hasMorePastDuties?: boolean;
  isLoadingPastDuties?: boolean;
  onNotify: (payload: {
    type: "success" | "error" | "info";
    title?: string;
    message: string;
  }) => void;
  onAuditLog: (
    action: string,
    targetId: string,
    targetName: string,
    details?: string,
  ) => void | Promise<void>;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

type ScheduleFilter = "upcoming" | "mine" | "past";
type TimelineRange = "all" | "this_month" | "next_month" | "custom";

const WEEKDAYS_ZH = ["日", "一", "二", "三", "四", "五", "六"];

const DutySchedule: React.FC<DutyScheduleProps> = ({
  duties,
  dutyRequests,
  pendingRequestsCount,
  currentUserUid,
  currentUserProfile,
  currentUserRank,
  currentUserMemberNo,
  canManageDuties,
  onGoToManage,
  onLoadPastDuties,
  hasLoadedPastDuties,
  hasMorePastDuties,
  isLoadingPastDuties,
  onNotify,
  onAuditLog,
  t,
}) => {
  const [filter, setFilter] = useState<ScheduleFilter>("upcoming");
  const [search, setSearch] = useState("");
  const [requestTargetDuty, setRequestTargetDuty] = useState<Duty | null>(null);
  const [requestNote, setRequestNote] = useState("");
  const [requestAttendanceType, setRequestAttendanceType] =
    useState<DutyAttendanceType>("full");
  const [requestLateTime, setRequestLateTime] = useState("");
  const [requestEarlyTime, setRequestEarlyTime] = useState("");
  const [conflictAcknowledged, setConflictAcknowledged] = useState(false);
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);
  const [withdrawingRequestId, setWithdrawingRequestId] = useState<string | null>(null);

  const now = useMemo(() => new Date(), []);
  const todayStr = format(now, "yyyy-MM-dd");
  const next7Str = format(addDays(now, 7), "yyyy-MM-dd");
  const thisMonthKey = format(now, "yyyy-MM");
  const thisMonthLabel = `${now.getMonth() + 1}月`;
  const thisMonthStart = format(startOfMonth(now), "yyyy-MM-dd");
  const thisMonthEnd = format(endOfMonth(now), "yyyy-MM-dd");
  const nextMonthDate = useMemo(() => addMonths(now, 1), [now]);
  const nextMonthKey = format(nextMonthDate, "yyyy-MM");
  const nextMonthLabel = `${nextMonthDate.getMonth() + 1}月`;
  const nextMonthStart = format(startOfMonth(nextMonthDate), "yyyy-MM-dd");
  const nextMonthEnd = format(endOfMonth(nextMonthDate), "yyyy-MM-dd");

  const [timelineRange, setTimelineRange] = useState<TimelineRange>("all");
  const [customStartDate, setCustomStartDate] = useState<string>(thisMonthStart);
  const [customEndDate, setCustomEndDate] = useState<string>(thisMonthEnd);

  const activeDateBounds = useMemo((): { start: string; end: string } | null => {
    if (timelineRange === "this_month") {
      return { start: thisMonthStart, end: thisMonthEnd };
    }
    if (timelineRange === "next_month") {
      return { start: nextMonthStart, end: nextMonthEnd };
    }
    if (timelineRange === "custom") {
      if (customStartDate && customEndDate && customStartDate > customEndDate) {
        return { start: customEndDate, end: customStartDate };
      }
      return { start: customStartDate, end: customEndDate };
    }
    return null;
  }, [
    timelineRange,
    thisMonthStart,
    thisMonthEnd,
    nextMonthStart,
    nextMonthEnd,
    customStartDate,
    customEndDate,
  ]);

  const handleSelectFilterTab = (tab: ScheduleFilter) => {
    setFilter(tab);
    if (tab === "past") {
      setTimelineRange("all");
      if (!hasLoadedPastDuties && onLoadPastDuties) {
        onLoadPastDuties(false);
      }
    }
  };

  const handleSelectTimelineRange = (range: TimelineRange) => {
    setTimelineRange(range);
    if (range !== "all" && filter === "past") {
      setFilter("upcoming");
    }
    if (range === "custom" && !customStartDate && !customEndDate) {
      setCustomStartDate(thisMonthStart);
      setCustomEndDate(thisMonthEnd);
    }
  };

  const handleResetTimeline = () => {
    setTimelineRange("all");
    setCustomStartDate(thisMonthStart);
    setCustomEndDate(thisMonthEnd);
  };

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

  const myRequestsByDutyId = useMemo(() => {
    const map = new Map<
      string,
      { pendingReq: DutyRequest | null; latestRejectedReq: DutyRequest | null }
    >();
    const mine = dutyRequests
      .filter((r) => r.userId === currentUserUid)
      .sort((a, b) =>
        String(b.createdAt || "").localeCompare(String(a.createdAt || "")),
      );
    for (const req of mine) {
      const existing = map.get(req.dutyId) || {
        pendingReq: null,
        latestRejectedReq: null,
      };
      if (req.status === "pending" && !existing.pendingReq) {
        existing.pendingReq = req;
      } else if (req.status === "rejected" && !existing.latestRejectedReq) {
        existing.latestRejectedReq = req;
      }
      map.set(req.dutyId, existing);
    }
    return map;
  }, [dutyRequests, currentUserUid]);

  const openRequestModal = (duty: Duty) => {
    setRequestTargetDuty(duty);
    setRequestNote("");
    setRequestAttendanceType("full");
    setRequestLateTime("");
    setRequestEarlyTime("");
    setConflictAcknowledged(false);
  };

  const requestEffectiveRange = useMemo(() => {
    if (!requestTargetDuty) return null;
    return computeEffectiveAttendanceRange({
      dutyStartTime: requestTargetDuty.startTime,
      dutyEndTime: requestTargetDuty.endTime,
      attendanceType: requestAttendanceType,
      lateArrivalTime: requestLateTime,
      earlyLeaveTime: requestEarlyTime,
    });
  }, [
    requestTargetDuty,
    requestAttendanceType,
    requestLateTime,
    requestEarlyTime,
  ]);

  const requestConflicts = useMemo(() => {
    if (!requestTargetDuty || !requestEffectiveRange) {
      return { overlaps: [], sameDay: [], hasOverlap: false, hasConflict: false };
    }
    return findMemberDutyConflicts({
      target: {
        dutyId: requestTargetDuty.id,
        date: requestTargetDuty.date,
        endDate: requestTargetDuty.endDate,
        startTime: requestEffectiveRange.effectiveStartTime,
        endTime: requestEffectiveRange.effectiveEndTime,
        customTime: requestEffectiveRange.customTimeLabel || undefined,
      },
      duties,
      pendingRequests: dutyRequests,
      memberMatcher: (m) =>
        isMemberMe({
          uid: m.uid || "",
          rank: m.rank || "",
          memberNumber: m.memberNumber || "",
        }),
    });
  }, [
    requestTargetDuty,
    requestEffectiveRange,
    duties,
    dutyRequests,
    currentUserUid,
    currentUserRank,
    currentUserMemberNo,
  ]);

  const handleSubmitDutyRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestTargetDuty) return;

    const validation = validateAttendanceTimes(
      requestTargetDuty.date,
      requestTargetDuty.endDate,
      requestTargetDuty.startTime,
      requestTargetDuty.endTime,
      requestAttendanceType,
      requestLateTime,
      requestEarlyTime,
    );
    if (!validation.valid && validation.errorKey) {
      onNotify({ type: "error", message: t(validation.errorKey) });
      return;
    }

    if (requestConflicts.hasConflict && !conflictAcknowledged) {
      onNotify({
        type: "error",
        message: t("duty_conflict_ack_checkbox"),
      });
      return;
    }

    setIsSubmittingRequest(true);
    try {
      const trimmedNote = requestNote.trim().slice(0, 500);
      const displayName = (currentUserProfile?.displayName || "").trim().slice(0, 100);
      const rank = (currentUserProfile?.rank || currentUserRank || "").toUpperCase().slice(0, 20);
      const memberNumber = (currentUserProfile?.memberNumber || currentUserMemberNo || "").trim().slice(0, 20);
      const dutyEndDate = requestTargetDuty.endDate || requestTargetDuty.date;
      const needsLate =
        requestAttendanceType === "late" ||
        requestAttendanceType === "late_and_early";
      const needsEarly =
        requestAttendanceType === "early_leave" ||
        requestAttendanceType === "late_and_early";
      const lateVal = needsLate ? requestLateTime.trim() : "";
      const earlyVal = needsEarly ? requestEarlyTime.trim() : "";

      const payload: Record<string, any> = {
        dutyId: requestTargetDuty.id,
        dutyTitle: requestTargetDuty.title.slice(0, 150),
        dutyDate: requestTargetDuty.date,
        dutyEndDate,
        dutyStartTime: requestTargetDuty.startTime,
        dutyEndTime: requestTargetDuty.endTime,
        dutyLocation: requestTargetDuty.location.slice(0, 200),
        userId: currentUserUid,
        displayName,
        rank,
        memberNumber,
        attendanceType: requestAttendanceType,
        note: trimmedNote,
        status: "pending",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (lateVal) payload.lateArrivalTime = lateVal;
      if (earlyVal) payload.earlyLeaveTime = earlyVal;

      const docRef = await addDoc(collection(db, "duty_requests"), payload);
      void notifyManagersNewDutyRequest(docRef.id);

      const attendanceSummary = formatRequestAttendanceSummary(
        {
          attendanceType: requestAttendanceType,
          lateArrivalTime: lateVal || undefined,
          earlyLeaveTime: earlyVal || undefined,
          dutyStartTime: requestTargetDuty.startTime,
          dutyEndTime: requestTargetDuty.endTime,
        },
        t,
      );

      void onAuditLog(
        "提出當更請求 Request Duty",
        requestTargetDuty.id,
        requestTargetDuty.title,
        `日期: ${requestTargetDuty.date} ${requestTargetDuty.startTime}-${requestTargetDuty.endTime} | 出席: ${attendanceSummary.label}${attendanceSummary.isPartial ? ` (${attendanceSummary.timeRange})` : ""}${trimmedNote ? ` | 備註: ${trimmedNote}` : ""}`,
      );

      onNotify({ type: "success", message: t("duty_req_submitted_success") });
      setRequestTargetDuty(null);
      setRequestNote("");
      setRequestAttendanceType("full");
      setRequestLateTime("");
      setRequestEarlyTime("");
      setConflictAcknowledged(false);
    } catch (error: any) {
      console.error("Failed to submit duty request:", error);
      onNotify({
        type: "error",
        message: error?.message || "提交當更請求失敗，請稍後重試",
      });
    } finally {
      setIsSubmittingRequest(false);
    }
  };

  const handleWithdrawRequest = async (req: DutyRequest) => {
    if (!window.confirm(t("duty_req_cancel_confirm", { title: req.dutyTitle }))) {
      return;
    }
    setWithdrawingRequestId(req.id);
    try {
      await deleteDoc(doc(db, "duty_requests", req.id));
      void onAuditLog(
        "撤回當更請求 Cancel Duty Request",
        req.dutyId,
        req.dutyTitle,
        `日期: ${req.dutyDate} ${req.dutyStartTime}-${req.dutyEndTime}`,
      );
      onNotify({ type: "info", message: t("duty_req_cancelled_success") });
    } catch (error: any) {
      console.error("Failed to withdraw duty request:", error);
      onNotify({
        type: "error",
        message: error?.message || "撤回請求失敗，請稍後重試",
      });
    } finally {
      setWithdrawingRequestId(null);
    }
  };

  const stats = useMemo(() => {
    const upcoming = duties.filter(
      (d) => !d.isCancelled && (d.endDate || d.date) >= todayStr,
    );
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

      if (activeDateBounds) {
        const { start, end } = activeDateBounds;
        if (start && effectiveEndDate < start) return false;
        if (end && duty.date > end) return false;
        if (filter === "mine" && !isUserAssigned(duty)) return false;
      } else {
        if (filter === "upcoming" && effectiveEndDate < todayStr) return false;
        if (
          filter === "mine" &&
          (effectiveEndDate < todayStr || !isUserAssigned(duty))
        ) {
          return false;
        }
        if (filter === "past" && effectiveEndDate >= todayStr) return false;
      }

      if (q) {
        const cleanedRemarks = formatDutyRemarksForDisplay(duty.remarks);
        const isJoint = isJointDivisionDuty(duty);
        const matchHeader =
          (duty.title || "").toLowerCase().includes(q) ||
          (duty.location || "").toLowerCase().includes(q) ||
          cleanedRemarks.toLowerCase().includes(q) ||
          (duty.date || "").includes(q) ||
          (duty.endDate || "").includes(q) ||
          (isJoint &&
            (q.includes("聯隊") || q.includes("joint")));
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
    if (filter === "past" && !activeDateBounds) {
      sorted.sort((a, b) =>
        `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`),
      );
    } else {
      sorted.sort((a, b) =>
        `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`),
      );
    }
    return sorted;
  }, [
    duties,
    filter,
    search,
    todayStr,
    activeDateBounds,
    currentUserUid,
    currentUserRank,
    currentUserMemberNo,
  ]);

  const groupedTimelineDuties = useMemo(() => {
    const groups: { monthKey: string; label: string; duties: Duty[] }[] = [];
    const groupMap = new Map<string, { monthKey: string; label: string; duties: Duty[] }>();

    for (const duty of filteredDuties) {
      const monthKey = (duty.date || "").slice(0, 7) || "unknown";
      let group = groupMap.get(monthKey);
      if (!group) {
        let label = monthKey;
        if (/^\d{4}-\d{2}$/.test(monthKey)) {
          try {
            label = format(parseISO(`${monthKey}-01`), "yyyy 年 M 月");
          } catch {
            label = monthKey;
          }
        }
        group = { monthKey, label, duties: [] };
        groupMap.set(monthKey, group);
        groups.push(group);
      }
      group.duties.push(duty);
    }
    return groups;
  }, [filteredDuties]);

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
            {pendingRequestsCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[0.6875rem] font-black bg-amber-400 text-amber-950 leading-none">
                {pendingRequestsCount}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Mobile Web Push Toggle / iOS Add-to-Home-Screen Guide */}
      <PushNotificationToggle
        userId={currentUserUid}
        variant="card"
        onNotify={onNotify}
        t={t}
      />

      {/* Summary Stats */}
      <div data-tour-id="tour-duty-stats" className="grid grid-cols-3 gap-3 md:gap-4">
        <button
          type="button"
          onClick={() => handleSelectFilterTab("upcoming")}
          className={cn(
            "text-left p-4 md:p-5 rounded-3xl border bg-white shadow-sm transition-all hover:shadow-md",
            filter === "upcoming"
              ? "border-m3-primary/40 ring-2 ring-m3-primary/15"
              : "border-m3-outline/10",
          )}
        >
          <p className="text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider">
            {t("duty_stat_upcoming")}
          </p>
          <p className="text-2xl md:text-3xl font-black text-m3-on-surface mt-1">
            {stats.upcomingCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleSelectFilterTab("mine")}
          className={cn(
            "text-left p-4 md:p-5 rounded-3xl border bg-white shadow-sm transition-all hover:shadow-md",
            filter === "mine"
              ? "border-m3-primary/40 ring-2 ring-m3-primary/15"
              : "border-m3-outline/10",
          )}
        >
          <p className="text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider">
            {t("duty_stat_mine")}
          </p>
          <p className="text-2xl md:text-3xl font-black text-m3-primary mt-1">
            {stats.mineCount}
          </p>
        </button>

        <div className="text-left p-4 md:p-5 rounded-3xl border border-m3-outline/10 bg-white shadow-sm">
          <p className="text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider">
            {t("duty_stat_next7")}
          </p>
          <p className="text-2xl md:text-3xl font-black text-amber-600 mt-1">
            {stats.next7Count}
          </p>
        </div>
      </div>

      {/* Filters + Search + Timeline Range */}
      <div data-tour-id="tour-duty-filters" className="bg-white rounded-[28px] border border-m3-outline/10 p-4 md:p-5 shadow-sm space-y-3.5">
        <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
          <div className="flex flex-wrap gap-1.5 bg-m3-surface-container p-1 rounded-2xl w-fit">
            {(["upcoming", "mine", "past"] as ScheduleFilter[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => handleSelectFilterTab(tab)}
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
              className="w-full bg-m3-surface-container border border-m3-outline/15 focus:bg-white focus:border-m3-primary rounded-2xl pl-10 pr-10 py-2.5 text-sm font-semibold outline-none transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="清除搜尋"
                title="清除搜尋"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-m3-on-surface-variant/70 hover:text-m3-on-surface hover:bg-m3-outline/15 transition-colors"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Timeline Period Selector */}
        <div className="border-t border-m3-outline/10 pt-3.5 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-m3-on-surface-variant mr-1">
                <CalendarRange size={15} className="text-m3-primary" />
                <span>{t("duty_timeline_label")}</span>
              </span>
              {(
                [
                  { id: "all", label: t("duty_timeline_all") },
                  {
                    id: "this_month",
                    label: `${t("duty_timeline_this_month")} (${thisMonthLabel})`,
                  },
                  {
                    id: "next_month",
                    label: `${t("duty_timeline_next_month")} (${nextMonthLabel})`,
                  },
                  { id: "custom", label: t("duty_timeline_custom") },
                ] as { id: TimelineRange; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTimelineRange(item.id)}
                  className={cn(
                    "px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all",
                    timelineRange === item.id
                      ? "bg-m3-primary text-white border-m3-primary shadow-xs"
                      : "bg-m3-surface-container/60 text-m3-on-surface-variant border-m3-outline/15 hover:bg-m3-surface-container hover:text-m3-on-surface",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {activeDateBounds && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-3 py-1 rounded-full bg-m3-primary-container/50 text-m3-on-primary-container font-bold">
                  {t("duty_timeline_range_summary", {
                    start: activeDateBounds.start || "—",
                    end: activeDateBounds.end || "—",
                    count: filteredDuties.length,
                  })}
                </span>
                <button
                  type="button"
                  onClick={handleResetTimeline}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold text-m3-on-surface-variant hover:text-m3-on-surface hover:bg-m3-surface-container transition-all"
                >
                  <RotateCcw size={13} />
                  <span>{t("duty_timeline_reset")}</span>
                </button>
              </div>
            )}
          </div>

          {timelineRange === "custom" && (
            <div className="flex flex-wrap items-center gap-2.5 bg-m3-surface-container/50 border border-m3-outline/10 rounded-2xl p-3">
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-m3-on-surface-variant whitespace-nowrap">
                  {t("duty_timeline_from")}
                </label>
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setCustomStartDate(nextStart);
                    if (nextStart && customEndDate && nextStart > customEndDate) {
                      setCustomEndDate(nextStart);
                    }
                  }}
                  className="bg-white border border-m3-outline/20 focus:border-m3-primary rounded-xl px-3 py-1.5 text-xs font-bold outline-none"
                />
              </div>
              <span className="text-m3-on-surface-variant/60 font-bold">—</span>
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-m3-on-surface-variant whitespace-nowrap">
                  {t("duty_timeline_to")}
                </label>
                <input
                  type="date"
                  min={customStartDate || undefined}
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="bg-white border border-m3-outline/20 focus:border-m3-primary rounded-xl px-3 py-1.5 text-xs font-bold outline-none"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Duties Timeline */}
      <div data-tour-id="tour-duty-timeline">
      {filteredDuties.length === 0 ? (
        <div className="py-24 text-center bg-white rounded-[32px] border border-dashed border-m3-outline/20 space-y-3">
          <CalendarDays
            size={48}
            className="mx-auto text-m3-on-surface-variant/25"
          />
          <p className="text-sm font-bold text-m3-on-surface-variant">
            {t("duty_no_duties")}
          </p>
          {timelineRange !== "all" && (
            <button
              type="button"
              onClick={handleResetTimeline}
              className="m3-button-tonal inline-flex items-center gap-1.5 text-xs font-bold"
            >
              <RotateCcw size={14} />
              <span>{t("duty_timeline_all")}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {groupedTimelineDuties.map((group) => (
            <section key={group.monthKey} className="space-y-4">
              {/* Month Timeline Header */}
              <div className="flex items-center gap-3">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white border border-m3-outline/15 shadow-xs shrink-0">
                  <CalendarDays size={15} className="text-m3-primary" />
                  <span className="text-sm font-black text-m3-on-surface">
                    {group.label}
                  </span>
                  {group.monthKey === thisMonthKey && (
                    <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-m3-primary-container text-m3-on-primary-container">
                      {t("duty_timeline_this_month")}
                    </span>
                  )}
                  {group.monthKey === nextMonthKey && (
                    <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      {t("duty_timeline_next_month")}
                    </span>
                  )}
                </div>
                <div className="h-px flex-1 bg-m3-outline/15" />
                <span className="text-xs font-bold text-m3-on-surface-variant bg-m3-surface-container px-3 py-1 rounded-full shrink-0">
                  {t("duty_timeline_month_count", { count: group.duties.length })}
                </span>
              </div>

              {/* Vertical Timeline Rail */}
              <div className="relative space-y-4 sm:pl-9 before:hidden sm:before:block before:absolute before:left-[11px] before:top-6 before:bottom-6 before:w-0.5 before:bg-m3-outline/20">
                {group.duties.map((duty) => {
                  const assigned = duty.assignedMembers || [];
                  const assignedCount = assigned.length;
                  const shortage = Math.max(
                    0,
                    (duty.requiredCount || 0) - assignedCount,
                  );
                  const mine = isUserAssigned(duty);
                  const effectiveEndDate = duty.endDate || duty.date;
                  const isOvernight = effectiveEndDate > duty.date;
                  const isPastDuty = effectiveEndDate < todayStr;
                  const relLabel = getRelativeDayLabel(duty.date, duty.endDate);
                  const weekday = getWeekday(duty.date);
                  const isJoint = isJointDivisionDuty(duty);
                  const displayRemarks = formatDutyRemarksForDisplay(
                    duty.remarks,
                  );

                  return (
                    <div key={duty.id} className="relative">
                      {/* Timeline Node Dot */}
                      <span
                        className={cn(
                          "hidden sm:flex absolute -left-9 top-7 w-6 h-6 rounded-full border-2 items-center justify-center shadow-xs z-10",
                          mine
                            ? "bg-m3-primary/15 border-m3-primary"
                            : isPastDuty
                              ? "bg-m3-surface border-m3-outline/30"
                              : "bg-white border-m3-primary/50",
                        )}
                      >
                        <span
                          className={cn(
                            "w-2 h-2 rounded-full",
                            mine
                              ? "bg-m3-primary"
                              : isPastDuty
                                ? "bg-m3-outline/40"
                                : "bg-m3-primary/60",
                          )}
                        />
                      </span>

                      <div
                        className={cn(
                          "rounded-[28px] border p-5 md:p-6 shadow-sm transition-all",
                          duty.isCancelled
                            ? "border-amber-400 bg-amber-50/40"
                            : mine
                              ? "bg-white border-m3-primary/40 ring-2 ring-m3-primary/10"
                              : "bg-white border-m3-outline/10",
                          isPastDuty && !duty.isCancelled && "opacity-80",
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
                              <span className="text-sm font-black">
                                {duty.date}
                              </span>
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
                              {isPastDuty && (
                                <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-gray-100 text-gray-600">
                                  {t("duty_past_badge")}
                                </span>
                              )}
                              {isOvernight && (
                                <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                  {t("duty_overnight_badge")}
                                </span>
                              )}
                              {relLabel && (
                                <span
                                  className={cn(
                                    "px-2.5 py-0.5 rounded-full text-[0.6875rem] font-bold",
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
                                  <h3
                                    className={cn(
                                      "text-lg md:text-xl font-black text-m3-on-surface",
                                      duty.isCancelled && "line-through decoration-red-500/70 decoration-2",
                                    )}
                                  >
                                    {duty.title}
                                  </h3>
                                  {duty.isCancelled && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-amber-300 text-red-700 border border-amber-500">
                                      <XCircle className="w-3.5 h-3.5 shrink-0" />
                                      {t("duty_cancelled_badge")}
                                    </span>
                                  )}
                                  {duty.lastChangeSummary && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-amber-100 text-amber-900 border border-amber-300">
                                      <AlertTriangle
                                        className="w-3.5 h-3.5 text-amber-600 fill-amber-200 shrink-0"
                                      />
                                      {t("duty_changed_badge")}
                                    </span>
                                  )}
                                  {isJoint && (
                                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                      {t("duty_joint_badge")}
                                    </span>
                                  )}
                                  {mine && (
                                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-m3-primary text-white">
                                      {t("duty_my_badge")}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs md:text-sm font-semibold text-m3-on-surface-variant">
                                  <span className="inline-flex items-center gap-1.5">
                                    <Clock
                                      size={14}
                                      className="text-m3-primary"
                                    />
                                    {isOvernight
                                      ? `${duty.date} ${duty.startTime} – ${effectiveEndDate} ${duty.endTime}`
                                      : `${duty.startTime} – ${duty.endTime}`}
                                  </span>
                                  <span className="inline-flex items-center gap-1.5">
                                    <MapPin
                                      size={14}
                                      className="text-m3-primary"
                                    />
                                    {duty.location}
                                  </span>
                                </div>
                              </div>

                              {/* Staffing Badge */}
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                {(duty.requiredCount || 0) === 0 ? (
                                  <>
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-m3-surface-container text-m3-on-surface">
                                      <Users className="w-3.5 h-3.5 shrink-0" />
                                      {t("duty_assigned_only_badge", {
                                        count: assignedCount,
                                      })}
                                    </span>
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                      {t("duty_headcount_tbd")}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-m3-surface-container text-m3-on-surface">
                                      <Users className="w-3.5 h-3.5 shrink-0" />
                                      {assignedCount} / {duty.requiredCount}
                                    </span>
                                    {shortage > 0 ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                        {t("duty_shortage_badge", {
                                          count: shortage,
                                        })}
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                        {t("duty_full_badge")}
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>

                            {/* Change Alert Box (Yellow Triangle Exclamation) */}
                            {duty.lastChangeSummary && (
                              <div className="bg-amber-50 border border-amber-300/80 rounded-2xl px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900">
                                <AlertTriangle
                                  size={16}
                                  className="text-amber-600 fill-amber-200 shrink-0 mt-0.5"
                                />
                                <div className="space-y-0.5 min-w-0">
                                  <p className="font-black">
                                    {t("duty_changed_notice_title")}
                                    {(() => {
                                      const val = duty.lastChangedAt;
                                      if (!val) return "";
                                      try {
                                        const d =
                                          typeof val?.toDate === "function"
                                            ? val.toDate()
                                            : new Date(val);
                                        if (Number.isNaN(d.getTime())) return "";
                                        return ` · ${format(d, "yyyy-MM-dd HH:mm")}`;
                                      } catch {
                                        return "";
                                      }
                                    })()}
                                  </p>
                                  <p className="font-semibold text-amber-800 break-words">
                                    {duty.lastChangeSummary}
                                  </p>
                                </div>
                              </div>
                            )}

                            {/* Assigned Members */}
                            <div className="space-y-1.5">
                              <p className="text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider">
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
                                        {member.customTime ? ` ${formatMemberCustomTimeDisplay(member.customTime)}` : ""}
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {/* Remarks */}
                            {displayRemarks && (
                              <div className="bg-m3-surface-container/70 border border-m3-outline/10 rounded-2xl px-3.5 py-2.5 text-xs font-medium text-m3-on-surface-variant flex items-start gap-2">
                                <FileText
                                  size={14}
                                  className="shrink-0 mt-0.5 opacity-60"
                                />
                                <span className="whitespace-pre-wrap break-words">
                                  {displayRemarks}
                                </span>
                              </div>
                            )}

                            {/* Member Duty Request Action Strip */}
                            {!mine && !isPastDuty && !duty.isCancelled && (() => {
                              const reqInfo = myRequestsByDutyId.get(duty.id);
                              const pendingReq = reqInfo?.pendingReq || null;
                              const latestRejectedReq = !pendingReq
                                ? reqInfo?.latestRejectedReq || null
                                : null;

                              if (pendingReq) {
                                const attSummary = formatRequestAttendanceSummary(pendingReq, t);
                                return (
                                  <div className="pt-2 border-t border-m3-outline/10 flex flex-wrap items-center justify-between gap-2.5">
                                    <div className="flex flex-col gap-1 min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 w-fit">
                                          <Clock size={12} />
                                          {t("duty_req_status_pending")}
                                        </span>
                                        <span
                                          className={cn(
                                            "inline-flex items-center px-2.5 py-0.5 rounded-full text-[0.6875rem] font-bold border",
                                            attSummary.isPartial
                                              ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                              : "bg-emerald-50 text-emerald-700 border-emerald-200",
                                          )}
                                        >
                                          {attSummary.label}
                                          {attSummary.isPartial ? ` (${attSummary.timeRange})` : ""}
                                        </span>
                                      </div>
                                      {pendingReq.note && (
                                        <span className="text-[0.6875rem] font-medium text-m3-on-surface-variant pl-1 truncate max-w-md">
                                          {pendingReq.note}
                                        </span>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      disabled={withdrawingRequestId === pendingReq.id}
                                      onClick={() => handleWithdrawRequest(pendingReq)}
                                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-white border border-m3-outline/25 text-m3-on-surface-variant hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-all shrink-0"
                                    >
                                      {withdrawingRequestId === pendingReq.id ? (
                                        <Loader2 size={13} className="animate-spin" />
                                      ) : (
                                        <X size={13} />
                                      )}
                                      <span>{t("duty_req_cancel_btn")}</span>
                                    </button>
                                  </div>
                                );
                              }

                              if (latestRejectedReq) {
                                return (
                                  <div className="pt-2 border-t border-m3-outline/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="flex-1 bg-rose-50/80 border border-rose-200 rounded-2xl px-3.5 py-2.5 text-xs space-y-1">
                                      <div className="flex items-center gap-1.5 font-black text-rose-800">
                                        <XCircle size={14} className="shrink-0" />
                                        <span>{t("duty_req_status_rejected")}</span>
                                      </div>
                                      {latestRejectedReq.rejectionReason && (
                                        <p className="text-rose-700 font-semibold break-words">
                                          {t("duty_req_rejection_reason_label")}：
                                          {latestRejectedReq.rejectionReason}
                                        </p>
                                      )}
                                      {latestRejectedReq.reviewedByName && (
                                        <p className="text-[0.6875rem] text-rose-600/80 font-medium">
                                          {t("duty_req_reviewed_by", {
                                            name: latestRejectedReq.reviewedByName,
                                          })}
                                        </p>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => openRequestModal(duty)}
                                      className="m3-button-tonal inline-flex items-center justify-center gap-1.5 text-xs font-bold shrink-0"
                                    >
                                      <Hand size={14} />
                                      <span>{t("duty_req_reapply_btn")}</span>
                                    </button>
                                  </div>
                                );
                              }

                              return (
                                <div className="pt-2 border-t border-m3-outline/10 flex justify-end">
                                  <button
                                    type="button"
                                    onClick={() => openRequestModal(duty)}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-m3-primary-container text-m3-on-primary-container hover:bg-m3-primary hover:text-white transition-all shadow-xs"
                                  >
                                    <Hand size={14} />
                                    <span>{t("duty_req_btn")}</span>
                                  </button>
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
          {filter === "past" && onLoadPastDuties && (hasMorePastDuties || isLoadingPastDuties) && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={isLoadingPastDuties}
                onClick={() => onLoadPastDuties(true)}
                className="m3-button-tonal inline-flex items-center gap-2 text-xs font-bold disabled:opacity-60"
              >
                {isLoadingPastDuties ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <RotateCcw size={14} />
                )}
                <span>{isLoadingPastDuties ? "載入中…" : "載入更早值勤紀錄"}</span>
              </button>
            </div>
          )}
        </div>
      )}
      </div>

      {/* Duty Request Modal */}
      {requestTargetDuty && (
        <div className="fixed inset-0 bg-[#191c18]/45 backdrop-blur-[2px] z-[130] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-200">
          <div className="bg-m3-surface border border-m3-outline/15 rounded-t-[32px] rounded-b-none sm:rounded-[28px] shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-m3-outline/10 bg-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-m3-primary-container text-m3-primary flex items-center justify-center">
                  <Hand size={20} />
                </div>
                <h2 className="text-lg font-black text-m3-on-surface">
                  {t("duty_req_modal_title")}
                </h2>
              </div>
              <button
                type="button"
                disabled={isSubmittingRequest}
                onClick={() => setRequestTargetDuty(null)}
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-m3-surface-container text-m3-on-surface-variant"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmitDutyRequest} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="bg-white rounded-2xl border border-m3-outline/15 p-4 space-y-1.5">
                <p className="font-black text-sm text-m3-on-surface">
                  {requestTargetDuty.title}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-m3-on-surface-variant">
                  <span className="inline-flex items-center gap-1">
                    <Clock size={12} className="text-m3-primary" />
                    {(requestTargetDuty.endDate || requestTargetDuty.date) >
                    requestTargetDuty.date
                      ? `${requestTargetDuty.date} ${requestTargetDuty.startTime} – ${requestTargetDuty.endDate} ${requestTargetDuty.endTime}`
                      : `${requestTargetDuty.date} · ${requestTargetDuty.startTime}–${requestTargetDuty.endTime}`}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={12} className="text-m3-primary" />
                    {requestTargetDuty.location}
                  </span>
                </div>
              </div>

              {(requestTargetDuty.requiredCount || 0) > 0 &&
                (requestTargetDuty.assignedMembers || []).length >=
                  requestTargetDuty.requiredCount && (
                  <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-2xl px-3.5 py-2.5 text-xs font-semibold text-amber-800">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                    <span>{t("duty_req_modal_full_notice")}</span>
                  </div>
                )}

              {/* Attendance Type Selector */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  {t("duty_req_attendance_label")} *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "full", label: t("duty_req_attendance_full") },
                      { id: "late", label: t("duty_req_attendance_late") },
                      { id: "early_leave", label: t("duty_req_attendance_early") },
                      { id: "late_and_early", label: t("duty_req_attendance_both") },
                    ] as { id: DutyAttendanceType; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setRequestAttendanceType(opt.id);
                        setConflictAcknowledged(false);
                      }}
                      className={cn(
                        "px-3 py-2 rounded-xl text-xs font-bold border transition-all text-center",
                        requestAttendanceType === opt.id
                          ? "bg-m3-primary text-white border-m3-primary shadow-xs"
                          : "bg-white text-m3-on-surface-variant border-m3-outline/20 hover:bg-m3-surface-container",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {requestAttendanceType !== "full" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {(requestAttendanceType === "late" ||
                      requestAttendanceType === "late_and_early") && (
                      <div className="space-y-1">
                        <label className="text-[0.6875rem] font-bold text-m3-on-surface-variant ml-1">
                          {t("duty_req_late_time_label")} *
                        </label>
                        <input
                          type="time"
                          required
                          value={requestLateTime}
                          onChange={(e) => {
                            setRequestLateTime(e.target.value);
                            setConflictAcknowledged(false);
                          }}
                          className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-xl px-3 py-2 text-sm font-bold outline-none"
                        />
                      </div>
                    )}
                    {(requestAttendanceType === "early_leave" ||
                      requestAttendanceType === "late_and_early") && (
                      <div className="space-y-1">
                        <label className="text-[0.6875rem] font-bold text-m3-on-surface-variant ml-1">
                          {t("duty_req_early_time_label")} *
                        </label>
                        <input
                          type="time"
                          required
                          value={requestEarlyTime}
                          onChange={(e) => {
                            setRequestEarlyTime(e.target.value);
                            setConflictAcknowledged(false);
                          }}
                          className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-xl px-3 py-2 text-sm font-bold outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}

                {requestEffectiveRange?.customTimeLabel && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold">
                    <Clock size={12} />
                    <span>
                      {t("duty_req_effective_time_preview", {
                        range: requestEffectiveRange.customTimeLabel,
                      })}
                    </span>
                  </div>
                )}
              </div>

              {/* Same-day / Overlap Conflict Warning */}
              {requestConflicts.hasConflict && (
                <div
                  className={cn(
                    "rounded-2xl border p-3.5 space-y-2.5 text-xs",
                    requestConflicts.hasOverlap
                      ? "bg-rose-50 border-rose-300 text-rose-900"
                      : "bg-amber-50 border-amber-300 text-amber-900",
                  )}
                >
                  <div className="flex items-start gap-2 font-black">
                    <AlertTriangle
                      size={16}
                      className={cn(
                        "shrink-0 mt-0.5",
                        requestConflicts.hasOverlap
                          ? "text-rose-600"
                          : "text-amber-600",
                      )}
                    />
                    <span>
                      {requestConflicts.hasOverlap
                        ? t("duty_conflict_overlap_title")
                        : t("duty_conflict_sameday_title")}
                    </span>
                  </div>

                  <div className="space-y-1.5 pl-6">
                    {[...requestConflicts.overlaps, ...requestConflicts.sameDay].map(
                      (item) => (
                        <div
                          key={`${item.source}-${item.dutyId}`}
                          className={cn(
                            "rounded-xl px-2.5 py-1.5 border text-[0.6875rem] font-semibold",
                            item.severity === "overlap"
                              ? "bg-white/90 border-rose-200 text-rose-800"
                              : "bg-white/90 border-amber-200 text-amber-800",
                          )}
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                "px-1.5 py-0.5 rounded-md text-[0.625rem] font-black",
                                item.severity === "overlap"
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-amber-100 text-amber-800",
                              )}
                            >
                              {item.source === "assigned"
                                ? t("duty_conflict_source_assigned")
                                : t("duty_conflict_source_pending")}
                              {" · "}
                              {item.severity === "overlap"
                                ? t("duty_conflict_badge_overlap")
                                : t("duty_conflict_badge_sameday")}
                            </span>
                            <span className="font-black">{item.title}</span>
                          </div>
                          <div className="opacity-85 mt-0.5">
                            {item.date} ({item.timeRange}) · {item.location}
                          </div>
                        </div>
                      ),
                    )}
                  </div>

                  <label className="flex items-start gap-2 pt-1 cursor-pointer select-none font-bold">
                    <input
                      type="checkbox"
                      checked={conflictAcknowledged}
                      onChange={(e) => setConflictAcknowledged(e.target.checked)}
                      className="mt-0.5 rounded border-current"
                    />
                    <span>{t("duty_conflict_ack_checkbox")}</span>
                  </label>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  {t("duty_req_note_label")}
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={requestNote}
                  onChange={(e) => setRequestNote(e.target.value)}
                  placeholder={t("duty_req_note_placeholder")}
                  className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl px-4 py-3 text-sm font-medium outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isSubmittingRequest}
                  onClick={() => setRequestTargetDuty(null)}
                  className="m3-button-secondary text-xs font-bold"
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={
                    isSubmittingRequest ||
                    (requestConflicts.hasConflict && !conflictAcknowledged)
                  }
                  className="m3-button-primary text-xs font-bold px-6 inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSubmittingRequest && (
                    <Loader2 size={14} className="animate-spin" />
                  )}
                  <span>{t("duty_req_submit_btn")}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DutySchedule;
