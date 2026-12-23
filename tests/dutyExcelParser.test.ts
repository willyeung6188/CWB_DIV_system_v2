import { describe, expect, it } from "vitest";
import {
  extractHe2DivisionCodes,
  formatDutyRemarksForDisplay,
  isJointDivisionDuty,
  preserveHiddenDutyNoRemark,
  upsertDivisionRemark,
} from "../src/utils/dutyExcelParser";

describe("preserveHiddenDutyNoRemark", () => {
  it("preserves hidden Duty No. tag from existing remarks", () => {
    expect(preserveHiddenDutyNoRemark("Duty No.: 2026-123 | Old note", "New note")).toBe(
      "Duty No.: 2026-123 | New note",
    );
  });

  it("does not duplicate Duty No. when nextRemarks already includes it", () => {
    expect(
      preserveHiddenDutyNoRemark("Duty No.: 2026-123", "Duty No.: 2026-123 | Keep"),
    ).toBe("Duty No.: 2026-123 | Keep");
  });

  it("returns cleaned nextRemarks when no hidden Duty No. exists", () => {
    expect(preserveHiddenDutyNoRemark("Regular note", "  Updated  ")).toBe("Updated");
  });
});

describe("extractHe2DivisionCodes", () => {
  it("extracts HE 2 division codes in canonical order", () => {
    expect(extractHe2DivisionCodes("wcd + CWB + other + conf")).toEqual([
      "CONF",
      "CWB",
      "WCD",
    ]);
  });

  it("returns empty array when no known code is present", () => {
    expect(extractHe2DivisionCodes("HQ / KLN")).toEqual([]);
  });
});

describe("upsertDivisionRemark", () => {
  it("replaces legacy 支隊 tag cleanly", () => {
    expect(upsertDivisionRemark("Bring kit | 支隊: CWB, OLD", ["CWB", "CAD"])).toBe(
      "Bring kit | 支隊: CAD, CWB",
    );
  });

  it("removes 支隊 tag when divisions list is empty", () => {
    expect(upsertDivisionRemark("Bring kit | 支隊: CWB", [])).toBe("Bring kit");
  });
});

describe("isJointDivisionDuty", () => {
  it("returns true when isJointDuty flag is set", () => {
    expect(isJointDivisionDuty({ isJointDuty: true, remarks: "" })).toBe(true);
  });

  it("returns true when remarks list non-CWB division", () => {
    expect(isJointDivisionDuty({ isJointDuty: false, remarks: "支隊: CONF, CWB" })).toBe(true);
  });

  it("returns false for CWB-only duty", () => {
    expect(isJointDivisionDuty({ isJointDuty: false, remarks: "支隊: CWB" })).toBe(false);
  });
});

describe("formatDutyRemarksForDisplay", () => {
  it("strips hidden Duty No. and normalizes division codes", () => {
    expect(
      formatDutyRemarksForDisplay("Duty No.: ABC-01 | Meet at Gate A | 支隊: cwb, foo, wcd"),
    ).toBe("Meet at Gate A | 支隊: CWB, WCD");
  });

  it("handles empty or undefined remarks", () => {
    expect(formatDutyRemarksForDisplay(undefined)).toBe("");
    expect(formatDutyRemarksForDisplay("")).toBe("");
  });
});
