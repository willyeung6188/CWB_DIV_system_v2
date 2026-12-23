import { describe, expect, it } from "vitest";
import {
  computeEffectiveAttendanceRange,
  findMemberDutyConflicts,
  parseDutyIntervalMs,
  validateAttendanceTimes,
} from "../src/utils/dutyConflictHelpers";
import type { Duty, DutyRequest } from "../src/types";

describe("computeEffectiveAttendanceRange", () => {
  it("returns full range when attendanceType is full or omitted", () => {
    expect(
      computeEffectiveAttendanceRange({
        dutyStartTime: "09:00",
        dutyEndTime: "17:00",
      }),
    ).toEqual({
      effectiveStartTime: "09:00",
      effectiveEndTime: "17:00",
      customTimeLabel: "",
    });
  });

  it("handles late arrival", () => {
    expect(
      computeEffectiveAttendanceRange({
        dutyStartTime: "09:00",
        dutyEndTime: "17:00",
        attendanceType: "late",
        lateArrivalTime: "11:00",
      }),
    ).toEqual({
      effectiveStartTime: "11:00",
      effectiveEndTime: "17:00",
      customTimeLabel: "11:00-17:00",
    });
  });

  it("handles early leave", () => {
    expect(
      computeEffectiveAttendanceRange({
        dutyStartTime: "09:00",
        dutyEndTime: "17:00",
        attendanceType: "early_leave",
        earlyLeaveTime: "15:00",
      }),
    ).toEqual({
      effectiveStartTime: "09:00",
      effectiveEndTime: "15:00",
      customTimeLabel: "09:00-15:00",
    });
  });

  it("handles late and early leave together", () => {
    expect(
      computeEffectiveAttendanceRange({
        dutyStartTime: "09:00",
        dutyEndTime: "17:00",
        attendanceType: "late_and_early",
        lateArrivalTime: "10:30",
        earlyLeaveTime: "14:30",
      }),
    ).toEqual({
      effectiveStartTime: "10:30",
      effectiveEndTime: "14:30",
      customTimeLabel: "10:30-14:30",
    });
  });
});

describe("validateAttendanceTimes", () => {
  it("accepts full attendance regardless of empty times", () => {
    expect(
      validateAttendanceTimes("2026-12-25", undefined, "09:00", "17:00", "full", "", ""),
    ).toEqual({ valid: true });
  });

  it("rejects out-of-range same-day late arrival", () => {
    expect(
      validateAttendanceTimes("2026-12-25", undefined, "09:00", "17:00", "late", "08:30", ""),
    ).toEqual({ valid: false, errorKey: "duty_req_err_time_out_of_range" });
  });

  it("rejects late arrival >= early leave on same day", () => {
    expect(
      validateAttendanceTimes(
        "2026-12-25",
        undefined,
        "09:00",
        "17:00",
        "late_and_early",
        "14:00",
        "13:00",
      ),
    ).toEqual({ valid: false, errorKey: "duty_req_err_late_after_early" });
  });

  it("allows valid overnight late and early leave", () => {
    expect(
      validateAttendanceTimes(
        "2026-12-25",
        "2026-12-26",
        "20:00",
        "06:00",
        "late_and_early",
        "22:00",
        "04:00",
      ),
    ).toEqual({ valid: true });
  });

  it("requires HH:mm formatted times when late/early selected", () => {
    expect(
      validateAttendanceTimes("2026-12-25", undefined, "09:00", "17:00", "late", "", ""),
    ).toEqual({ valid: false, errorKey: "duty_req_err_late_required" });
  });
});

describe("parseDutyIntervalMs", () => {
  it("parses single-day shift interval", () => {
    const interval = parseDutyIntervalMs("2026-12-25", undefined, "09:00", "12:00");
    expect(interval).not.toBeNull();
    expect(interval!.endMs - interval!.startMs).toBe(3 * 60 * 60 * 1000);
  });

  it("handles overnight shift when endTime <= startTime", () => {
    const interval = parseDutyIntervalMs("2026-12-25", undefined, "22:00", "02:00");
    expect(interval).not.toBeNull();
    expect(interval!.endMs - interval!.startMs).toBe(4 * 60 * 60 * 1000);
  });
});

describe("findMemberDutyConflicts", () => {
  const baseDuties: Duty[] = [
    {
      id: "d1",
      title: "Morning Shift",
      date: "2026-12-25",
      startTime: "09:00",
      endTime: "13:00",
      location: "Stadium",
      requiredCount: 2,
      assignedMembers: [
        { uid: "u1", displayName: "Alice", rank: "M", memberNumber: "1001" },
      ],
      assignedMemberIds: ["u1"],
    },
    {
      id: "d2",
      title: "Cancelled Overlap",
      date: "2026-12-25",
      startTime: "10:00",
      endTime: "12:00",
      location: "Park",
      requiredCount: 2,
      isCancelled: true,
      assignedMembers: [
        { uid: "u1", displayName: "Alice", rank: "M", memberNumber: "1001" },
      ],
      assignedMemberIds: ["u1"],
    },
    {
      id: "d3",
      title: "Evening Shift",
      date: "2026-12-25",
      startTime: "18:00",
      endTime: "22:00",
      location: "Hall",
      requiredCount: 2,
      assignedMembers: [
        { uid: "u1", displayName: "Alice", rank: "M", memberNumber: "1001" },
      ],
      assignedMemberIds: ["u1"],
    },
  ];

  const pendingRequests: DutyRequest[] = [
    {
      id: "r1",
      dutyId: "d4",
      dutyTitle: "Pending Overlap",
      dutyDate: "2026-12-25",
      dutyStartTime: "12:00",
      dutyEndTime: "16:00",
      dutyLocation: "Center",
      userId: "u1",
      displayName: "Alice",
      rank: "M",
      memberNumber: "1001",
      status: "pending",
    },
  ];

  it("detects overlap with assigned duty while ignoring cancelled duties", () => {
    const res = findMemberDutyConflicts({
      target: {
        dutyId: "d_new",
        date: "2026-12-25",
        startTime: "11:00",
        endTime: "14:00",
      },
      duties: baseDuties,
      pendingRequests,
      memberMatcher: (m) => m.uid === "u1",
    });

    expect(res.hasOverlap).toBe(true);
    expect(res.hasConflict).toBe(true);
    expect(res.overlaps.map((o) => o.dutyId)).toEqual(["d1", "d4"]);
    expect(res.sameDay.map((s) => s.dutyId)).toEqual(["d3"]);
  });

  it("excludes specified request ID when reviewing a request", () => {
    const res = findMemberDutyConflicts({
      target: {
        dutyId: "d4",
        date: "2026-12-25",
        startTime: "14:00",
        endTime: "16:00",
      },
      duties: baseDuties,
      pendingRequests,
      excludeRequestId: "r1",
      memberMatcher: (m) => m.uid === "u1",
    });

    expect(res.hasOverlap).toBe(false);
    expect(res.sameDay.map((s) => s.dutyId)).toEqual(["d1", "d3"]);
  });
});
