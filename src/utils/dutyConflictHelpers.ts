import { addDays, format, parseISO } from "date-fns";
import { Duty, DutyAttendanceType, DutyRequest } from "../types";

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const CUSTOM_TIME_RANGE_RE = /(\d{1,2}:\d{2})\s*[-–—~至]\s*(\d{1,2}:\d{2})/;

const normalizeHHMM = (raw: string): string | null => {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
};

export interface EffectiveAttendanceRange {
  effectiveStartTime: string;
  effectiveEndTime: string;
  customTimeLabel: string;
}

export function computeEffectiveAttendanceRange(params: {
  dutyStartTime: string;
  dutyEndTime: string;
  attendanceType?: DutyAttendanceType;
  lateArrivalTime?: string;
  earlyLeaveTime?: string;
}): EffectiveAttendanceRange {
  const start = normalizeHHMM(params.dutyStartTime) || params.dutyStartTime.trim();
  const end = normalizeHHMM(params.dutyEndTime) || params.dutyEndTime.trim();
  const type = params.attendanceType || "full";
  const late = params.lateArrivalTime ? normalizeHHMM(params.lateArrivalTime) || "" : "";
  const early = params.earlyLeaveTime ? normalizeHHMM(params.earlyLeaveTime) || "" : "";

  if (type === "late") {
    return {
      effectiveStartTime: late || start,
      effectiveEndTime: end,
      customTimeLabel: late ? `${late}-${end}` : "",
    };
  }
  if (type === "early_leave") {
    return {
      effectiveStartTime: start,
      effectiveEndTime: early || end,
      customTimeLabel: early ? `${start}-${early}` : "",
    };
  }
  if (type === "late_and_early") {
    return {
      effectiveStartTime: late || start,
      effectiveEndTime: early || end,
      customTimeLabel: late && early ? `${late}-${early}` : "",
    };
  }
  return {
    effectiveStartTime: start,
    effectiveEndTime: end,
    customTimeLabel: "",
  };
}

export function validateAttendanceTimes(
  dutyDate: string,
  dutyEndDate: string | undefined,
  dutyStartTime: string,
  dutyEndTime: string,
  attendanceType: DutyAttendanceType,
  lateArrivalTime: string,
  earlyLeaveTime: string,
): { valid: boolean; errorKey?: string } {
  if (attendanceType === "full") {
    return { valid: true };
  }

  const needsLate = attendanceType === "late" || attendanceType === "late_and_early";
  const needsEarly = attendanceType === "early_leave" || attendanceType === "late_and_early";

  const trimmedLate = lateArrivalTime.trim();
  const trimmedEarly = earlyLeaveTime.trim();

  if (needsLate && (!trimmedLate || !HHMM_RE.test(trimmedLate))) {
    return { valid: false, errorKey: "duty_req_err_late_required" };
  }
  if (needsEarly && (!trimmedEarly || !HHMM_RE.test(trimmedEarly))) {
    return { valid: false, errorKey: "duty_req_err_early_required" };
  }

  const effectiveEndDate = dutyEndDate || dutyDate;
  const isSameDay = !effectiveEndDate || effectiveEndDate <= dutyDate;
  const normStart = normalizeHHMM(dutyStartTime) || dutyStartTime;
  const normEnd = normalizeHHMM(dutyEndTime) || dutyEndTime;

  if (isSameDay) {
    if (needsLate && (trimmedLate <= normStart || trimmedLate >= normEnd)) {
      return { valid: false, errorKey: "duty_req_err_time_out_of_range" };
    }
    if (needsEarly && (trimmedEarly <= normStart || trimmedEarly >= normEnd)) {
      return { valid: false, errorKey: "duty_req_err_time_out_of_range" };
    }
    if (needsLate && needsEarly && trimmedLate >= trimmedEarly) {
      return { valid: false, errorKey: "duty_req_err_late_after_early" };
    }
  } else {
    if (needsLate && needsEarly && trimmedLate === trimmedEarly) {
      return { valid: false, errorKey: "duty_req_err_late_after_early" };
    }
  }

  return { valid: true };
}

export interface ParsedDutyInterval {
  startMs: number;
  endMs: number;
  startDate: string;
  endDate: string;
  displayTime: string;
}

const buildLocalMs = (dateStr: string, timeStr: string): number | null => {
  const normTime = normalizeHHMM(timeStr);
  if (!normTime || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = normTime.split(":").map(Number);
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt.getTime();
};

export function parseDutyIntervalMs(
  date: string,
  endDate: string | undefined,
  startTime: string,
  endTime: string,
  customTime?: string,
): ParsedDutyInterval | null {
  if (!date) return null;

  let effStart = normalizeHHMM(startTime);
  let effEnd = normalizeHHMM(endTime);
  let effEndDate = endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : date;
  let usedCustom = false;

  if (customTime && customTime.trim()) {
    const match = customTime.match(CUSTOM_TIME_RANGE_RE);
    if (match) {
      const cStart = normalizeHHMM(match[1]);
      const cEnd = normalizeHHMM(match[2]);
      if (cStart && cEnd) {
        effStart = cStart;
        effEnd = cEnd;
        usedCustom = true;
      }
    }
  }

  if (!effStart || !effEnd) return null;

  const startMs = buildLocalMs(date, effStart);
  if (startMs === null) return null;

  // For customTime overriding an overnight duty, if custom end > custom start on same date, keep startDate.
  let endDateCandidate = effEndDate;
  if (usedCustom && endDateCandidate > date && effEnd > effStart) {
    endDateCandidate = date;
  }

  let endMs = buildLocalMs(endDateCandidate, effEnd);
  if (endMs === null) return null;

  if (endMs <= startMs) {
    endMs += 24 * 60 * 60 * 1000;
    try {
      endDateCandidate = format(addDays(parseISO(date), 1), "yyyy-MM-dd");
    } catch {
      // keep existing candidate
    }
  }

  return {
    startMs,
    endMs,
    startDate: date,
    endDate: endDateCandidate,
    displayTime: `${effStart}-${effEnd}`,
  };
}

export interface DutyConflictItem {
  source: "assigned" | "pending_request";
  severity: "overlap" | "same_day";
  dutyId: string;
  title: string;
  date: string;
  endDate: string;
  timeRange: string;
  location: string;
}

export interface MemberConflictResult {
  overlaps: DutyConflictItem[];
  sameDay: DutyConflictItem[];
  hasOverlap: boolean;
  hasConflict: boolean;
}

export function findMemberDutyConflicts(params: {
  target: {
    dutyId?: string;
    date: string;
    endDate?: string;
    startTime: string;
    endTime: string;
    customTime?: string;
  };
  duties: Duty[];
  pendingRequests?: DutyRequest[];
  memberMatcher: (member: {
    uid?: string;
    rank?: string;
    memberNumber?: string;
  }) => boolean;
  excludeRequestId?: string;
}): MemberConflictResult {
  const { target, duties, pendingRequests = [], memberMatcher, excludeRequestId } = params;
  const targetInterval = parseDutyIntervalMs(
    target.date,
    target.endDate,
    target.startTime,
    target.endTime,
    target.customTime,
  );

  const overlaps: DutyConflictItem[] = [];
  const sameDay: DutyConflictItem[] = [];
  const seenAssignedDutyIds = new Set<string>();

  if (!targetInterval) {
    return { overlaps, sameDay, hasOverlap: false, hasConflict: false };
  }

  const classifyAndPush = (
    itemInterval: ParsedDutyInterval,
    info: Omit<DutyConflictItem, "severity" | "endDate" | "timeRange">,
  ) => {
    const isTimeOverlap =
      targetInterval.startMs < itemInterval.endMs &&
      itemInterval.startMs < targetInterval.endMs;
    const isCalendarOverlap =
      targetInterval.startDate <= itemInterval.endDate &&
      itemInterval.startDate <= targetInterval.endDate;

    if (!isTimeOverlap && !isCalendarOverlap) return;

    const entry: DutyConflictItem = {
      ...info,
      severity: isTimeOverlap ? "overlap" : "same_day",
      endDate: itemInterval.endDate,
      timeRange: itemInterval.displayTime,
    };

    if (isTimeOverlap) {
      overlaps.push(entry);
    } else {
      sameDay.push(entry);
    }
  };

  for (const duty of duties) {
    if (duty.isCancelled) continue;
    if (target.dutyId && duty.id === target.dutyId) continue;

    const matchedMember = (duty.assignedMembers || []).find((m) =>
      memberMatcher({
        uid: m.uid,
        rank: m.rank,
        memberNumber: m.memberNumber,
      }),
    );
    if (!matchedMember) continue;

    const interval = parseDutyIntervalMs(
      duty.date,
      duty.endDate,
      duty.startTime,
      duty.endTime,
      matchedMember.customTime,
    );
    if (!interval) continue;

    seenAssignedDutyIds.add(duty.id);
    classifyAndPush(interval, {
      source: "assigned",
      dutyId: duty.id,
      title: duty.title,
      date: duty.date,
      location: duty.location,
    });
  }

  for (const req of pendingRequests) {
    if (req.status !== "pending") continue;
    if (excludeRequestId && req.id === excludeRequestId) continue;
    if (target.dutyId && req.dutyId === target.dutyId) continue;
    if (seenAssignedDutyIds.has(req.dutyId)) continue;

    if (
      !memberMatcher({
        uid: req.userId,
        rank: req.rank,
        memberNumber: req.memberNumber,
      })
    ) {
      continue;
    }

    const linkedDuty = duties.find((d) => d.id === req.dutyId);
    if (linkedDuty?.isCancelled) continue;

    const eff = computeEffectiveAttendanceRange({
      dutyStartTime: req.dutyStartTime,
      dutyEndTime: req.dutyEndTime,
      attendanceType: req.attendanceType,
      lateArrivalTime: req.lateArrivalTime,
      earlyLeaveTime: req.earlyLeaveTime,
    });

    const interval = parseDutyIntervalMs(
      req.dutyDate,
      req.dutyEndDate,
      eff.effectiveStartTime,
      eff.effectiveEndTime,
      eff.customTimeLabel || undefined,
    );
    if (!interval) continue;

    classifyAndPush(interval, {
      source: "pending_request",
      dutyId: req.dutyId,
      title: req.dutyTitle,
      date: req.dutyDate,
      location: req.dutyLocation,
    });
  }

  return {
    overlaps,
    sameDay,
    hasOverlap: overlaps.length > 0,
    hasConflict: overlaps.length > 0 || sameDay.length > 0,
  };
}

export function formatMemberCustomTimeDisplay(customTime?: string): string {
  const trimmed = (customTime || "").trim();
  return trimmed ? `(${trimmed})` : "";
}

export function formatRequestAttendanceSummary(
  req: Pick<
    DutyRequest,
    | "attendanceType"
    | "lateArrivalTime"
    | "earlyLeaveTime"
    | "dutyStartTime"
    | "dutyEndTime"
  >,
  t: (key: string, vars?: Record<string, string | number>) => string,
): {
  type: DutyAttendanceType;
  label: string;
  timeRange: string;
  isPartial: boolean;
} {
  const type: DutyAttendanceType = req.attendanceType || "full";
  const eff = computeEffectiveAttendanceRange({
    dutyStartTime: req.dutyStartTime,
    dutyEndTime: req.dutyEndTime,
    attendanceType: type,
    lateArrivalTime: req.lateArrivalTime,
    earlyLeaveTime: req.earlyLeaveTime,
  });

  if (type === "late" && req.lateArrivalTime) {
    return {
      type,
      label: `${t("duty_req_attendance_late")} ${req.lateArrivalTime}`,
      timeRange: eff.customTimeLabel,
      isPartial: true,
    };
  }
  if (type === "early_leave" && req.earlyLeaveTime) {
    return {
      type,
      label: `${t("duty_req_attendance_early")} ${req.earlyLeaveTime}`,
      timeRange: eff.customTimeLabel,
      isPartial: true,
    };
  }
  if (type === "late_and_early" && (req.lateArrivalTime || req.earlyLeaveTime)) {
    const parts: string[] = [];
    if (req.lateArrivalTime) parts.push(`${t("duty_req_attendance_late")} ${req.lateArrivalTime}`);
    if (req.earlyLeaveTime) parts.push(`${t("duty_req_attendance_early")} ${req.earlyLeaveTime}`);
    return {
      type,
      label: parts.join("・"),
      timeRange: eff.customTimeLabel,
      isPartial: true,
    };
  }
  return {
    type: "full",
    label: t("duty_req_attendance_full"),
    timeRange: `${req.dutyStartTime}-${req.dutyEndTime}`,
    isPartial: false,
  };
}
