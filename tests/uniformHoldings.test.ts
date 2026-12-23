import { describe, expect, it } from "vitest";
import {
  buildMemberUniformSummaries,
  buildPendingLoanedEntries,
  buildPendingProcurementSummary,
  computeMemberHoldings,
  getMemberGroupKey,
  isNonReturnableUniformItem,
} from "../src/utils/uniformHoldings";
import type { UniformItem, UniformRecord } from "../src/types";

const catalog: UniformItem[] = [
  { id: "1", name: "Shirt", category: "Member", stock: 10, unit: "pc", sortOrder: 1 },
  { id: "17", name: "Badge", category: "Member", stock: 50, unit: "pc", sortOrder: 2 },
  {
    id: "20",
    name: "Socks",
    category: "Member",
    stock: 20,
    unit: "pair",
    sortOrder: 3,
    remarks: "不用退回",
  },
];

describe("isNonReturnableUniformItem", () => {
  it("marks item id 17 and items with 不用退回 remark as non-returnable", () => {
    expect(isNonReturnableUniformItem("17", "Badge", catalog)).toBe(true);
    expect(isNonReturnableUniformItem("20", "Socks", catalog)).toBe(true);
    expect(isNonReturnableUniformItem("1", "Shirt", catalog)).toBe(false);
  });
});

describe("getMemberGroupKey", () => {
  const base: UniformRecord = {
    id: "rec1",
    userId: "u1",
    userName: "Alice",
    userRank: "M",
    userMemberNo: "1234",
    transactionType: "issue",
    items: [],
    timestamp: "2026-12-01T10:00:00Z",
  };

  it("prefers member number when present", () => {
    expect(getMemberGroupKey(base)).toBe("no:1234");
  });

  it("falls back to uid when member number is empty", () => {
    expect(getMemberGroupKey({ ...base, userMemberNo: "" })).toBe("uid:u1");
  });

  it("falls back to normalized name for guest records", () => {
    expect(
      getMemberGroupKey({ ...base, userMemberNo: "", userId: "guest-provided" }),
    ).toBe("name:alice");
  });
});

describe("computeMemberHoldings & summaries", () => {
  const records: UniformRecord[] = [
    {
      id: "r1",
      userId: "u1",
      userName: "Alice",
      userRank: "M",
      userMemberNo: "1234",
      transactionType: "issue",
      timestamp: "2026-12-01T10:00:00Z",
      items: [
        { itemId: "1", itemName: "Shirt", size: "M", quantity: 2, secondaryQuantity: 1 },
        { itemId: "20", itemName: "Socks", size: "N/A", quantity: 2 },
      ],
    },
    {
      id: "r2",
      userId: "u1",
      userName: "Alice",
      userRank: "M",
      userMemberNo: "1234",
      transactionType: "return",
      timestamp: "2026-12-05T10:00:00Z",
      items: [{ itemId: "1", itemName: "Shirt", size: "M", quantity: 1 }],
    },
    {
      id: "r3",
      userId: "u1",
      userName: "Alice",
      userRank: "M",
      userMemberNo: "1234",
      transactionType: "exchange",
      timestamp: "2026-12-10T10:00:00Z",
      items: [
        { itemId: "1", itemName: "Shirt", size: "M", quantity: -1, exchangeType: "return" },
        {
          itemId: "1",
          itemName: "Shirt",
          size: "L",
          quantity: 1,
          loanedQuantity: 1,
          exchangeType: "issue",
        },
      ],
    },
    {
      id: "r4",
      userId: "u1",
      userName: "Alice",
      userRank: "M",
      userMemberNo: "1234",
      transactionType: "issue",
      isReversed: true,
      timestamp: "2026-12-11T10:00:00Z",
      items: [{ itemId: "1", itemName: "Shirt", size: "XL", quantity: 5 }],
    },
  ];

  it("ignores reversed records and nets issue/return/exchange balances", () => {
    const holdings = computeMemberHoldings(records, catalog);
    const shirtM = holdings.find((h) => h.itemName === "Shirt" && h.size === "M");
    const shirtL = holdings.find((h) => h.itemName === "Shirt" && h.size === "L");
    const shirtXL = holdings.find((h) => h.itemName === "Shirt" && h.size === "XL");

    expect(shirtM?.quantity).toBe(0);
    expect(shirtM?.pendingQty).toBe(1);
    expect(shirtL?.quantity).toBe(1);
    expect(shirtL?.loanedQty).toBe(1);
    expect(shirtXL).toBeUndefined();
  });

  it("builds member summaries, pending procurement, and loaned entries", () => {
    const summaries = buildMemberUniformSummaries(records, catalog);
    expect(summaries).toHaveLength(1);
    expect(summaries[0].totalPendingQty).toBe(1);
    expect(summaries[0].totalLoanedQty).toBe(1);

    const procurement = buildPendingProcurementSummary(summaries);
    expect(procurement).toHaveLength(1);
    expect(procurement[0].totalPendingQty).toBe(1);
    expect(procurement[0].displaySize).toBe("M");

    const loaned = buildPendingLoanedEntries(summaries);
    expect(loaned).toHaveLength(2);
    expect(loaned[0].holding.displaySize).toBe("M");
    expect(loaned[0].holding.pendingQty).toBe(1);
    expect(loaned[1].holding.displaySize).toBe("L");
    expect(loaned[1].holding.loanedQty).toBe(1);
  });
});
