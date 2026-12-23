import { describe, expect, it } from "vitest";
import {
  checkMaintenanceNeeded,
  EQUIPMENT_RETURN_GRACE_DAYS,
  formatDateTime,
  getEquipmentReturnDeadline,
} from "../src/utils/equipmentHelpers";

describe("getEquipmentReturnDeadline", () => {
  const fixedToday = new Date("2026-12-20T12:00:00Z");

  it("computes 7-day grace deadline and remaining days", () => {
    expect(EQUIPMENT_RETURN_GRACE_DAYS).toBe(7);
    expect(getEquipmentReturnDeadline("2026-12-15", fixedToday)).toEqual({
      dutyDateStr: "2026-12-15",
      deadlineStr: "2026-12-22",
      daysRemaining: 2,
    });
  });

  it("identifies due today (0) and overdue (<0)", () => {
    expect(getEquipmentReturnDeadline("2026-12-13", fixedToday)?.daysRemaining).toBe(0);
    expect(getEquipmentReturnDeadline("2026-12-10", fixedToday)?.daysRemaining).toBe(-3);
  });

  it("returns null for empty or invalid dates", () => {
    expect(getEquipmentReturnDeadline("", fixedToday)).toBeNull();
    expect(getEquipmentReturnDeadline("not-a-date", fixedToday)).toBeNull();
  });
});

describe("formatDateTime", () => {
  it("returns dash for empty values", () => {
    expect(formatDateTime(null)).toBe("-");
    expect(formatDateTime(undefined)).toBe("-");
  });

  it("formats Firestore-like toDate objects", () => {
    const mockTs = { toDate: () => new Date(2026, 11, 23, 9, 5, 3) };
    expect(formatDateTime(mockTs)).toBe("2026-12-23 09:05:03");
  });

  it("formats seconds-based timestamp objects", () => {
    const ms = new Date(2026, 0, 2, 3, 4, 5).getTime();
    expect(formatDateTime({ seconds: Math.floor(ms / 1000) })).toBe("2026-01-02 03:04:05");
  });
});

describe("checkMaintenanceNeeded", () => {
  it("returns false when no accessories exist", () => {
    expect(checkMaintenanceNeeded(undefined)).toBe(false);
    expect(checkMaintenanceNeeded([])).toBe(false);
  });

  it("returns true when an accessory is expired", () => {
    expect(checkMaintenanceNeeded([{ name: "AED Pads", expiryDate: "2020-01-01" }])).toBe(
      true,
    );
  });

  it("returns false when all accessories expire in the future", () => {
    expect(checkMaintenanceNeeded([{ name: "AED Pads", expiryDate: "2099-12-31" }])).toBe(
      false,
    );
  });
});
