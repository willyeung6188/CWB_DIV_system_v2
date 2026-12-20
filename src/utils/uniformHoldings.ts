import { UniformItem, UniformRecord } from "../types";
import {
  getUniformRecordItems,
  isIssueItem,
  isReturnItem,
  parseSafeDate,
} from "./uniformPdfTemplates";

export interface UniformHoldingItem {
  itemId: string;
  itemName: string;
  size: string;
  displaySize: string;
  quantity: number;
  pendingQty: number;
  loanedQty: number;
  netQty: number;
  nonReturnable: boolean;
  sortOrder: number;
}

export interface MemberUniformSummary {
  memberKey: string;
  userId: string;
  userName: string;
  userRank: string;
  userMemberNo: string;
  userGender: string;
  userDivision: string;
  latestRecord: UniformRecord;
  latestTimestampMs: number;
  records: UniformRecord[];
  activeRecordsCount: number;
  holdings: UniformHoldingItem[];
  totalNetQty: number;
  totalReturnableNetQty: number;
  totalPendingQty: number;
  totalLoanedQty: number;
}

export interface PendingProcurementRow {
  key: string;
  itemId: string;
  itemName: string;
  displaySize: string;
  totalPendingQty: number;
  memberCount: number;
  members: Array<{
    userName: string;
    userMemberNo: string;
    userRank: string;
    qty: number;
  }>;
}

export interface PendingLoanedEntry {
  key: string;
  member: MemberUniformSummary;
  holding: UniformHoldingItem;
}

export const isNonReturnableUniformItem = (
  itemId: string,
  itemName: string,
  uniformItems: UniformItem[],
): boolean => {
  if (itemId === "17") return true;
  const matched =
    uniformItems.find((u) => itemId && u.id === itemId) ||
    uniformItems.find((u) => itemName && u.name === itemName);
  if (!matched?.remarks) return false;
  const rem = matched.remarks.toLowerCase();
  return rem.includes("不用退回") || rem.includes("non-returnable");
};

export const getMemberGroupKey = (record: UniformRecord): string => {
  const memberNo = (record.userMemberNo || "").trim().toLowerCase();
  if (memberNo) return `no:${memberNo}`;
  const uid = (record.userId || "").trim();
  if (uid && uid !== "guest-provided" && uid !== "guest") {
    return `uid:${uid}`;
  }
  const name = (record.userName || "").trim().toLowerCase();
  return `name:${name || record.id || "unknown"}`;
};

export const computeMemberHoldings = (
  records: UniformRecord[],
  uniformItems: UniformItem[],
): UniformHoldingItem[] => {
  const itemById = new Map<string, UniformItem>();
  const itemByName = new Map<string, UniformItem>();
  uniformItems.forEach((u) => {
    if (u.id) itemById.set(u.id, u);
    if (u.name) itemByName.set(u.name, u);
  });

  const activeItemsMap = new Map<string, UniformHoldingItem>();

  records.forEach((r) => {
    if (r.isReversed || r.transactionType === "reversal") return;
    const rItems = getUniformRecordItems(r);
    rItems.forEach((item) => {
      const itemName = item.itemName || (item as any).name || "Unknown";
      const rawSize = (item.size || "").trim();
      const bucketSize = rawSize || "N/A";
      const displaySize = rawSize && rawSize !== "N/A" ? rawSize : "-";
      const key = `${itemName}___${bucketSize}`;

      const matchedUniform =
        (item.itemId ? itemById.get(item.itemId) : undefined) ||
        itemByName.get(itemName);
      const resolvedItemId = item.itemId || matchedUniform?.id || "";

      const existing = activeItemsMap.get(key) || {
        itemId: resolvedItemId,
        itemName,
        size: rawSize,
        displaySize,
        quantity: 0,
        pendingQty: 0,
        loanedQty: 0,
        netQty: 0,
        nonReturnable: isNonReturnableUniformItem(
          resolvedItemId,
          itemName,
          uniformItems,
        ),
        sortOrder: matchedUniform?.sortOrder ?? 999,
      };

      if (!existing.itemId && resolvedItemId) {
        existing.itemId = resolvedItemId;
      }

      if (r.transactionType === "restock") {
        // Restock records use signed secondaryQuantity/loanedQuantity to offset prior requests.
        if (item.loanedQuantity) {
          existing.loanedQty += Number(item.loanedQuantity) || 0;
        }
        if (item.secondaryQuantity) {
          existing.pendingQty += Number(item.secondaryQuantity) || 0;
        }
      } else {
        // Keep Math.abs for issue/exchange/backorder/return so legacy isOOS records (saved negative) still count as pending.
        if (item.loanedQuantity) {
          existing.loanedQty += Math.abs(Number(item.loanedQuantity) || 0);
        }
        if (item.secondaryQuantity) {
          existing.pendingQty += Math.abs(Number(item.secondaryQuantity) || 0);
        }
      }

      const qty = Math.abs(Number(item.quantity) || 0);
      if (r.transactionType === "issue" || r.transactionType === "backorder") {
        existing.quantity += qty;
      } else if (r.transactionType === "return") {
        existing.quantity -= qty;
      } else if (r.transactionType === "exchange") {
        if (isIssueItem(item)) existing.quantity += qty;
        if (isReturnItem(item)) existing.quantity -= qty;
      }

      activeItemsMap.set(key, existing);
    });
  });

  activeItemsMap.forEach((existing) => {
    existing.netQty =
      existing.quantity >= 0
        ? Math.max(0, existing.quantity - Math.max(0, existing.pendingQty))
        : existing.quantity;
  });

  return Array.from(activeItemsMap.values())
    .filter(
      (item) =>
        item.quantity !== 0 ||
        item.netQty !== 0 ||
        item.loanedQty !== 0 ||
        item.pendingQty !== 0,
    )
    .sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      const nameCmp = a.itemName.localeCompare(b.itemName);
      if (nameCmp !== 0) return nameCmp;
      return a.displaySize.localeCompare(b.displaySize);
    });
};

export const buildMemberUniformSummaries = (
  uniformRecords: UniformRecord[],
  uniformItems: UniformItem[],
): MemberUniformSummary[] => {
  const grouped = new Map<string, UniformRecord[]>();

  uniformRecords.forEach((record) => {
    const key = getMemberGroupKey(record);
    const list = grouped.get(key);
    if (list) {
      list.push(record);
    } else {
      grouped.set(key, [record]);
    }
  });

  const summaries: MemberUniformSummary[] = [];

  grouped.forEach((records, memberKey) => {
    const sortedRecords = [...records].sort((a, b) => {
      const tA = parseSafeDate(a.timestamp)?.getTime() ?? 0;
      const tB = parseSafeDate(b.timestamp)?.getTime() ?? 0;
      return tB - tA;
    });

    const latestRecord =
      sortedRecords.find((r) => !r.isReversed) || sortedRecords[0];
    const latestTimestampMs =
      parseSafeDate(sortedRecords[0]?.timestamp)?.getTime() ?? 0;

    const holdings = computeMemberHoldings(sortedRecords, uniformItems);

    let totalNetQty = 0;
    let totalReturnableNetQty = 0;
    let totalPendingQty = 0;
    let totalLoanedQty = 0;

    holdings.forEach((h) => {
      if (h.netQty > 0) {
        totalNetQty += h.netQty;
        if (!h.nonReturnable) {
          totalReturnableNetQty += h.netQty;
        }
      }
      if (h.pendingQty > 0) {
        totalPendingQty += h.pendingQty;
      }
      if (h.loanedQty > 0) {
        totalLoanedQty += h.loanedQty;
      }
    });

    const activeRecordsCount = sortedRecords.filter(
      (r) => !r.isReversed && r.transactionType !== "reversal",
    ).length;

    summaries.push({
      memberKey,
      userId: latestRecord.userId || "",
      userName: latestRecord.userName || "",
      userRank: (latestRecord.userRank || "").toUpperCase(),
      userMemberNo: latestRecord.userMemberNo || "",
      userGender: latestRecord.userGender || "",
      userDivision: latestRecord.userDivision || "Causeway Bay Division",
      latestRecord,
      latestTimestampMs,
      records: sortedRecords,
      activeRecordsCount,
      holdings,
      totalNetQty,
      totalReturnableNetQty,
      totalPendingQty,
      totalLoanedQty,
    });
  });

  summaries.sort((a, b) => b.latestTimestampMs - a.latestTimestampMs);
  return summaries;
};

export const buildPendingProcurementSummary = (
  summaries: MemberUniformSummary[],
): PendingProcurementRow[] => {
  const map = new Map<string, PendingProcurementRow>();

  summaries.forEach((member) => {
    member.holdings.forEach((holding) => {
      if (holding.pendingQty <= 0) return;
      const key = `${holding.itemId || holding.itemName}___${holding.displaySize}`;
      const existing = map.get(key) || {
        key,
        itemId: holding.itemId,
        itemName: holding.itemName,
        displaySize: holding.displaySize,
        totalPendingQty: 0,
        memberCount: 0,
        members: [],
      };
      existing.totalPendingQty += holding.pendingQty;
      existing.members.push({
        userName: member.userName,
        userMemberNo: member.userMemberNo,
        userRank: member.userRank,
        qty: holding.pendingQty,
      });
      existing.memberCount = existing.members.length;
      map.set(key, existing);
    });
  });

  return Array.from(map.values()).sort((a, b) => {
    if (b.totalPendingQty !== a.totalPendingQty) {
      return b.totalPendingQty - a.totalPendingQty;
    }
    return a.itemName.localeCompare(b.itemName);
  });
};

export const buildPendingLoanedEntries = (
  summaries: MemberUniformSummary[],
): PendingLoanedEntry[] => {
  const entries: PendingLoanedEntry[] = [];

  summaries.forEach((member) => {
    member.holdings.forEach((holding) => {
      if (holding.pendingQty > 0 || holding.loanedQty > 0) {
        entries.push({
          key: `${member.memberKey}___${holding.itemId || holding.itemName}___${holding.displaySize}`,
          member,
          holding,
        });
      }
    });
  });

  entries.sort((a, b) => {
    const aHasPending = a.holding.pendingQty > 0 ? 1 : 0;
    const bHasPending = b.holding.pendingQty > 0 ? 1 : 0;
    if (bHasPending !== aHasPending) return bHasPending - aHasPending;
    return b.member.latestTimestampMs - a.member.latestTimestampMs;
  });

  return entries;
};
