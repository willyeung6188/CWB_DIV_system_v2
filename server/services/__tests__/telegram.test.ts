import { describe, expect, it } from "vitest";
import {
  formatDailyBorrowedSummaryMessage,
  formatIssueReportMessage,
  formatMemberDisplay,
  formatTelegramEventMessage,
  type DailyBorrowedItem,
} from "../telegram";

const sampleActor = {
  rank: "CPL",
  displayName: "CHU SZE NGA",
  memberNumber: "4822",
};

describe("telegram notification formatters", () => {
  it("formats member display labels cleanly", () => {
    expect(formatMemberDisplay("cpl", "CHU SZE NGA", "4822")).toBe(
      "[CPL] CHU SZE NGA (4822)",
    );
    expect(formatMemberDisplay("", "CHAN TAI MAN", "")).toBe("CHAN TAI MAN");
    expect(formatMemberDisplay("", "", "")).toBe("");
  });

  it("formats borrow notification with structured payload", () => {
    const msg = formatTelegramEventMessage(
      "borrow",
      {
        memberName: "[M] CHAN TAI MAN (5103)",
        items: [{ name: "自動心臟去顫器", equipmentCode: "AED-01" }],
        dutyDate: "2026-12-26",
        dutyMatter: "維園急救當值",
      },
      sampleActor,
    );

    expect(msg).toBe(
      [
        "📦 <b>裝備借用通知 Equipment Borrow</b>",
        "操作人員：[CPL] CHU SZE NGA (4822)",
        "借用隊員：[M] CHAN TAI MAN (5103)",
        "值勤日期：2026-12-26",
        "值勤事項：維園急救當值",
        "",
        "<b>項目清單：</b>",
        "• 自動心臟去顫器 (AED-01)",
      ].join("\n"),
    );
  });

  it("formats return notification for both available and maintenance statuses", () => {
    const availMsg = formatTelegramEventMessage(
      "return",
      {
        memberName: "[M] CHAN TAI MAN (5103)",
        previousHolder: "[M] CHAN TAI MAN (5103)",
        returnDate: "2026-12-26 18:30",
        resultingStatus: "available",
        items: [{ name: "自動心臟去顫器", equipmentCode: "AED-01" }],
      },
      sampleActor,
    );
    expect(availMsg).toContain("歸還人員：[M] CHAN TAI MAN (5103)");
    expect(availMsg).toContain("原借用人：[M] CHAN TAI MAN (5103)");
    expect(availMsg).toContain("歸還時間：2026-12-26 18:30");
    expect(availMsg).toContain("歸還狀態：可供借用");
    expect(availMsg).not.toContain("預計歸還");

    const maintMsg = formatTelegramEventMessage(
      "return",
      {
        memberName: "[M] CHAN TAI MAN (5103)",
        returnDate: "2026-12-26 18:30",
        resultingStatus: "maintenance",
        items: [{ name: "自動心臟去顫器", equipmentCode: "AED-01" }],
      },
      sampleActor,
    );
    expect(maintMsg).toContain("歸還狀態：需要維修檢查");
  });

  it("formats extend notification with new duty fields and item list", () => {
    const msg = formatTelegramEventMessage(
      "extend",
      {
        memberName: "[CPL] CHU SZE NGA (4822)",
        items: [{ name: "自動心臟去顫器", equipmentCode: "AED-01" }],
        dutyDate: "2026-12-28",
        dutyMatter: "銅鑼灣巡邏值勤",
      },
      sampleActor,
    );

    expect(msg).toBe(
      [
        "⏱ <b>裝備續借通知 Equipment Extend</b>",
        "操作人員：[CPL] CHU SZE NGA (4822)",
        "續借申請人：[CPL] CHU SZE NGA (4822)",
        "新值勤日期：2026-12-28",
        "新值勤事項：銅鑼灣巡邏值勤",
        "",
        "<b>項目清單：</b>",
        "• 自動心臟去顫器 (AED-01)",
      ].join("\n"),
    );
  });

  it("formats exchange notification with previous holder, receiver, and coded items", () => {
    const msg = formatTelegramEventMessage(
      "exchange",
      {
        previousHolder: "[CPL] CHU SZE NGA (4822)",
        memberName: "[M] CHAN TAI MAN (5103)",
        dutyDate: "2026-12-27",
        dutyMatter: "馬拉松急救當值",
        items: [
          { name: "自動心臟去顫器", equipmentCode: "AED-01" },
          { name: "急救背囊", equipmentCode: "FA-03" },
        ],
      },
      sampleActor,
    );

    expect(msg).toBe(
      [
        "🔄 <b>裝備交收通知 Equipment Exchange</b>",
        "操作人員：[CPL] CHU SZE NGA (4822)",
        "原持有人：[CPL] CHU SZE NGA (4822)",
        "新接收人：[M] CHAN TAI MAN (5103)",
        "值勤日期：2026-12-27",
        "值勤事項：馬拉松急救當值",
        "",
        "<b>項目清單：</b>",
        "• 自動心臟去顫器 (AED-01)",
        "• 急救背囊 (FA-03)",
      ].join("\n"),
    );
  });

  it("formats uniform notification with transaction label, target member, items, and remarks", () => {
    const msg = formatTelegramEventMessage(
      "uniform",
      {
        transactionLabel: "派發 (Issue)",
        memberName: "[M] CHAN TAI MAN (5103)",
        items: [
          "短袖制服恤衫 x2 (尺碼: M)",
          "軍裝短靴(黑) 511 Boots x1 (尺碼: US 9) [備註: 步陞 42]",
        ],
        remarks: "新隊員首次領取",
      },
      sampleActor,
    );

    expect(msg).toBe(
      [
        "👔 <b>制服紀錄通知 — 派發 (Issue)</b>",
        "操作人員：[CPL] CHU SZE NGA (4822)",
        "對象隊員：[M] CHAN TAI MAN (5103)",
        "",
        "<b>項目清單：</b>",
        "• 短袖制服恤衫 x2 (尺碼: M)",
        "• 軍裝短靴(黑) 511 Boots x1 (尺碼: US 9) [備註: 步陞 42]",
        "",
        "備註：新隊員首次領取",
      ].join("\n"),
    );
  });

  it("supports legacy payload field names and escapes HTML", () => {
    const extendLegacy = formatTelegramEventMessage(
      "extend",
      {
        applicant: "<b>ALICE</b> - M 9001",
        equipmentName: "AED & Bag",
        newDutyDate: "2026-12-30",
        newDutyMatter: "<script>alert(1)</script>",
      },
      sampleActor,
    );
    expect(extendLegacy).toContain("續借申請人：&lt;b&gt;ALICE&lt;/b&gt; - M 9001");
    expect(extendLegacy).toContain("新值勤日期：2026-12-30");
    expect(extendLegacy).toContain("新值勤事項：&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(extendLegacy).toContain("• AED &amp; Bag");

    const exchangeLegacy = formatTelegramEventMessage(
      "exchange",
      {
        originalBorrower: "CPL 4822",
        newReceiver: "CHAN TAI MAN - M 5103",
        items: ["AED"],
        dutyDate: "2026-12-27",
        dutyMatter: "Standby",
      },
      sampleActor,
    );
    expect(exchangeLegacy).toContain("原持有人：CPL 4822");
    expect(exchangeLegacy).toContain("新接收人：CHAN TAI MAN - M 5103");

    const uniformLegacy = formatTelegramEventMessage(
      "uniform",
      {
        title: "制服紀錄通知 (派發)",
        memberInfo: "CHAN TAI MAN (M 5103)",
        items: ["恤衫 x1"],
      },
      sampleActor,
    );
    expect(uniformLegacy).toContain("👔 <b>制服紀錄通知 — 派發</b>");
    expect(uniformLegacy).toContain("對象隊員：CHAN TAI MAN (M 5103)");
  });

  it("formats issue report messages with localized categories and HKT timestamp", () => {
    const bugMsg = formatIssueReportMessage({
      reporter: "[CPL] CHU SZE NGA (4822)",
      category: "bug",
      issueId: "AbCdEf123456",
      title: "無法掃描 <QR>",
      description: "Line 1\nLine 2 & more",
      hkTime: "2026/12/25 22:10",
    });
    expect(bugMsg).toContain("類別：🔴 系統故障 (Bug)");
    expect(bugMsg).toContain("單號：<code>AbCdEf123456</code>");
    expect(bugMsg).toContain("時間：2026/12/25 22:10 (HKT)");
    expect(bugMsg).toContain("主題：<b>無法掃描 &lt;QR&gt;</b>");
    expect(bugMsg).toContain("Line 1\nLine 2 &amp; more");

    const suggestMsg = formatIssueReportMessage({
      reporter: "[CPL] CHU SZE NGA (4822)",
      category: "suggest",
      title: "加篩選器",
      description: "方便搵野",
      hkTime: "2026/12/25 22:10",
    });
    expect(suggestMsg).toContain("類別：💡 改善建議 (Suggestion)");
    expect(suggestMsg).not.toContain("單號：");

    const otherMsg = formatIssueReportMessage({
      reporter: "[CPL] CHU SZE NGA (4822)",
      category: "other",
      title: "查詢",
      description: "問下嘢",
      hkTime: "2026/12/25 22:10",
    });
    expect(otherMsg).toContain("類別：❓ 其他問題 (Other)");
  });

  it("formats daily borrowed summary for empty, normal, and >40 items", () => {
    const emptyMsg = formatDailyBorrowedSummaryMessage([], "2026/12/25");
    expect(emptyMsg).toContain("📋 <b>銅鑼灣支隊 - 每日借出裝備摘要 (2026/12/25)</b>");
    expect(emptyMsg).toContain("目前借出總數：<b>0</b> 件");
    expect(emptyMsg).toContain("目前沒有未歸還裝備。");

    const items: DailyBorrowedItem[] = [
      {
        id: "eq-1",
        name: "自動心臟去顫器",
        equipmentCode: "AED-01",
        currentBorrowerRank: "cpl",
        currentBorrowerName: "CHU SZE NGA",
        currentBorrowerMemberNumber: "4822",
        currentBorrowerDutyDate: "2026-12-28",
        currentBorrowerDutyMatter: "銅鑼灣巡邏值勤",
      },
      {
        id: "eq-2",
        name: "急救背囊",
        equipmentCode: "FA-03",
        currentBorrowerRank: "",
        currentBorrowerName: "",
        currentBorrowerMemberNumber: "",
        currentBorrowerDutyDate: "",
        currentBorrowerDutyMatter: "",
      },
    ];
    const normalMsg = formatDailyBorrowedSummaryMessage(items, "2026/12/25");
    expect(normalMsg).toContain("1. <b>自動心臟去顫器</b> (AED-01)");
    expect(normalMsg).toContain("👤 借用人：[CPL] CHU SZE NGA (4822)");
    expect(normalMsg).toContain("📅 值勤日期：2026-12-28 (銅鑼灣巡邏值勤)");
    expect(normalMsg).toContain("👤 借用人：未知借用人");
    expect(normalMsg).toContain("📅 值勤日期：未填寫");

    const manyItems: DailyBorrowedItem[] = Array.from({ length: 42 }, (_, i) => ({
      id: `eq-${i + 1}`,
      name: `裝備 ${i + 1}`,
      equipmentCode: `EQ-${i + 1}`,
      currentBorrowerRank: "M",
      currentBorrowerName: "TEST USER",
      currentBorrowerMemberNumber: String(1000 + i),
      currentBorrowerDutyDate: "2026-12-25",
      currentBorrowerDutyMatter: "當值",
    }));
    const truncatedMsg = formatDailyBorrowedSummaryMessage(manyItems, "2026/12/25");
    expect(truncatedMsg).toContain("目前借出總數：<b>42</b> 件");
    expect(truncatedMsg).toContain("40. <b>裝備 40</b> (EQ-40)");
    expect(truncatedMsg).not.toContain("41. <b>裝備 41</b>");
    expect(truncatedMsg).toContain("...其餘 2 件請登入系統查看");
  });
});
