import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import type {
  DutyAssignedMember,
  UniformRecordItem,
} from "../types";
import { checkMaintenanceNeeded } from "../utils/equipmentHelpers";

export class TransactionConflictError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "TransactionConflictError";
    this.code = code;
  }
}

export async function borrowEquipmentTx(params: {
  equipmentId: string;
  equipmentName: string;
  borrowerId: string;
  borrowerName: string;
  rank: string;
  memberNumber: string;
  dutyDate: string;
  dutyMatter: string;
}): Promise<{ recordId: string }> {
  const eqRef = doc(db, "equipment", params.equipmentId);
  const newRecordRef = doc(collection(db, "records"));

  await runTransaction(db, async (tx) => {
    const eqSnap = await tx.get(eqRef);
    if (!eqSnap.exists()) {
      throw new TransactionConflictError(
        "EQUIPMENT_NOT_FOUND",
        "找不到此裝備，可能已被移除，請重新整理後再試。",
      );
    }

    const liveStatus = eqSnap.data()?.status;
    if (liveStatus !== "available") {
      throw new TransactionConflictError(
        "EQUIPMENT_NOT_AVAILABLE",
        "此裝備已被其他隊員借出或狀態已變更，請重新整理後再試。",
      );
    }

    const now = serverTimestamp();

    tx.set(newRecordRef, {
      equipmentId: params.equipmentId,
      equipmentName: params.equipmentName,
      borrowerId: params.borrowerId,
      borrowerName: params.borrowerName,
      borrowDate: now,
      status: "borrowed",
      rank: params.rank,
      memberNumber: params.memberNumber,
      dutyDate: params.dutyDate,
      dutyMatter: params.dutyMatter,
    });

    tx.update(eqRef, {
      status: "borrowed",
      currentBorrowerId: params.borrowerId,
      currentBorrowerName: params.borrowerName,
      currentBorrowerRank: params.rank,
      currentBorrowerMemberNumber: params.memberNumber,
      currentBorrowerDutyDate: params.dutyDate,
      currentBorrowerDutyMatter: params.dutyMatter,
      lastUpdated: now,
    });
  });

  return { recordId: newRecordRef.id };
}

export async function returnEquipmentTx(params: {
  equipmentId: string;
  activeRecordId?: string;
  returnDateStr?: string;
}): Promise<{ resultingStatus: "available" | "maintenance" }> {
  const eqRef = doc(db, "equipment", params.equipmentId);
  const recRef = params.activeRecordId
    ? doc(db, "records", params.activeRecordId)
    : null;

  let resultingStatus: "available" | "maintenance" = "available";

  await runTransaction(db, async (tx) => {
    // ALL reads first
    const eqSnap = await tx.get(eqRef);
    const recSnap = recRef ? await tx.get(recRef) : null;

    if (!eqSnap.exists()) {
      throw new TransactionConflictError(
        "EQUIPMENT_NOT_FOUND",
        "找不到此裝備，請重新整理後再試。",
      );
    }

    const eqData = eqSnap.data();
    if (eqData?.status !== "borrowed") {
      throw new TransactionConflictError(
        "EQUIPMENT_NOT_BORROWED",
        "此裝備已被歸還或狀態已變更，請重新整理後再試。",
      );
    }

    const needsMaintenance = checkMaintenanceNeeded(eqData?.accessories);
    resultingStatus = needsMaintenance ? "maintenance" : "available";

    const now = serverTimestamp();
    const rDate = params.returnDateStr
      ? Timestamp.fromDate(
          new Date(
            params.returnDateStr +
              "T" +
              new Date().toTimeString().split(" ")[0],
          ),
        )
      : now;

    // Writes after all reads
    if (recRef && recSnap?.exists() && recSnap.data()?.status === "borrowed") {
      tx.update(recRef, {
        returnDate: rDate,
        status: "returned",
        lastUpdated: now,
      });
    }

    tx.update(eqRef, {
      status: resultingStatus,
      currentBorrowerId: null,
      currentBorrowerName: null,
      currentBorrowerRank: null,
      currentBorrowerMemberNumber: null,
      currentBorrowerDutyDate: null,
      currentBorrowerDutyMatter: null,
      lastUpdated: now,
    });
  });

  return { resultingStatus };
}

export async function extendEquipmentTx(params: {
  recordId: string;
  equipmentId: string;
  equipmentName: string;
  extensionId: string;
  extensionName: string;
  rank: string;
  memberNumber: string;
  newDutyDate: string;
  newDutyMatter: string;
}): Promise<{ newRecordId: string }> {
  const recRef = doc(db, "records", params.recordId);
  const eqRef = doc(db, "equipment", params.equipmentId);
  const newRecordRef = doc(collection(db, "records"));

  await runTransaction(db, async (tx) => {
    const recSnap = await tx.get(recRef);
    const eqSnap = await tx.get(eqRef);

    if (!recSnap.exists() || recSnap.data()?.status !== "borrowed") {
      throw new TransactionConflictError(
        "RECORD_NOT_ACTIVE",
        "此借用紀錄已被歸還或延期，請重新整理後再試。",
      );
    }

    if (!eqSnap.exists() || eqSnap.data()?.status !== "borrowed") {
      throw new TransactionConflictError(
        "EQUIPMENT_NOT_BORROWED",
        "此裝備狀態已變更，無法延長借用，請重新整理後再試。",
      );
    }

    const now = serverTimestamp();

    tx.update(recRef, {
      status: "extended",
      returnDate: now,
      lastUpdated: now,
    });

    tx.set(newRecordRef, {
      equipmentId: params.equipmentId,
      equipmentName: params.equipmentName,
      borrowerId: params.extensionId,
      borrowerName: params.extensionName,
      borrowDate: now,
      status: "borrowed",
      rank: params.rank,
      memberNumber: params.memberNumber,
      dutyDate: params.newDutyDate,
      dutyMatter: params.newDutyMatter,
      isExtension: true,
      originalRecordId: params.recordId,
    });

    tx.update(eqRef, {
      status: "borrowed",
      currentBorrowerId: params.extensionId,
      currentBorrowerName: params.extensionName,
      currentBorrowerDutyDate: params.newDutyDate,
      currentBorrowerDutyMatter: params.newDutyMatter,
      currentBorrowerRank: params.rank,
      currentBorrowerMemberNumber: params.memberNumber,
      lastUpdated: now,
    });
  });

  return { newRecordId: newRecordRef.id };
}

export interface ExchangeItemInput {
  equipmentId: string;
  equipmentName: string;
  activeRecordIds: string[];
  finalDutyDate: string;
  finalDutyMatter: string;
}

export async function exchangeEquipmentTx(params: {
  items: ExchangeItemInput[];
  receiverId: string;
  receiverName: string;
  receiverRank: string;
  receiverMemberNumber: string;
}): Promise<void> {
  if (params.items.length === 0) return;

  await runTransaction(db, async (tx) => {
    // ALL reads first
    const eqSnaps = await Promise.all(
      params.items.map((it) => tx.get(doc(db, "equipment", it.equipmentId))),
    );

    const uniqueRecordIds = Array.from(
      new Set(params.items.flatMap((it) => it.activeRecordIds).filter(Boolean)),
    );
    const recSnaps = await Promise.all(
      uniqueRecordIds.map((rid) => tx.get(doc(db, "records", rid))),
    );
    const recSnapMap = new Map(recSnaps.map((snap) => [snap.id, snap]));

    // Validate all equipment items are still borrowed
    params.items.forEach((it, idx) => {
      const snap = eqSnaps[idx];
      if (!snap.exists() || snap.data()?.status !== "borrowed") {
        throw new TransactionConflictError(
          "EQUIPMENT_STATE_CHANGED",
          `裝備「${it.equipmentName}」已被歸還或狀態已變更，請重新整理後再試。`,
        );
      }
    });

    const now = serverTimestamp();

    // Writes after all reads
    for (const it of params.items) {
      let firstOriginalRecordId: string | null = null;
      for (const rid of it.activeRecordIds) {
        const recSnap = recSnapMap.get(rid);
        if (recSnap?.exists() && recSnap.data()?.status === "borrowed") {
          if (!firstOriginalRecordId) firstOriginalRecordId = rid;
          tx.update(doc(db, "records", rid), {
            returnDate: now,
            status: "returned",
            lastUpdated: now,
          });
        }
      }

      const newRecordRef = doc(collection(db, "records"));
      tx.set(newRecordRef, {
        equipmentId: it.equipmentId,
        equipmentName: it.equipmentName,
        borrowerId: params.receiverId,
        borrowerName: params.receiverName,
        borrowDate: now,
        status: "borrowed",
        rank: params.receiverRank,
        memberNumber: params.receiverMemberNumber,
        dutyDate: it.finalDutyDate,
        dutyMatter: it.finalDutyMatter,
        isExtension: false,
        isExchange: true,
        originalRecordId: firstOriginalRecordId,
        lastUpdated: now,
      });

      tx.update(doc(db, "equipment", it.equipmentId), {
        status: "borrowed",
        currentBorrowerId: params.receiverId,
        currentBorrowerName: params.receiverName,
        currentBorrowerRank: params.receiverRank,
        currentBorrowerMemberNumber: params.receiverMemberNumber,
        currentBorrowerDutyDate: it.finalDutyDate,
        currentBorrowerDutyMatter: it.finalDutyMatter,
        lastUpdated: now,
      });
    }
  });
}

export async function approveDutyRequestTx(params: {
  requestId: string;
  dutyId: string;
  reviewedBy: string;
  reviewedByName: string;
  newMember: DutyAssignedMember;
}): Promise<{ alreadyAssigned: boolean; dutyTitle: string; dutyDate: string }> {
  const reqRef = doc(db, "duty_requests", params.requestId);
  const dutyRef = doc(db, "duties", params.dutyId);

  let alreadyAssigned = false;
  let dutyTitle = "";
  let dutyDate = "";

  await runTransaction(db, async (tx) => {
    // ALL reads first
    const reqSnap = await tx.get(reqRef);
    const dutySnap = await tx.get(dutyRef);

    if (!reqSnap.exists() || reqSnap.data()?.status !== "pending") {
      throw new TransactionConflictError(
        "REQUEST_NOT_PENDING",
        "此當更請求已被其他管理員處理或已撤回。",
      );
    }

    if (!dutySnap.exists()) {
      throw new TransactionConflictError(
        "DUTY_NOT_FOUND",
        "找不到對應的值勤項目，可能已被刪除。",
      );
    }

    const liveDuty = dutySnap.data();
    dutyTitle = String(liveDuty?.title || "");
    dutyDate = String(liveDuty?.date || "");

    const currentMembers: DutyAssignedMember[] = Array.isArray(
      liveDuty?.assignedMembers,
    )
      ? liveDuty.assignedMembers
      : [];
    const currentIds: string[] = Array.isArray(liveDuty?.assignedMemberIds)
      ? liveDuty.assignedMemberIds
      : [];

    alreadyAssigned =
      currentIds.includes(params.newMember.uid) ||
      currentMembers.some((m) => m.uid === params.newMember.uid);

    const now = serverTimestamp();

    tx.update(reqRef, {
      status: "approved",
      reviewedBy: params.reviewedBy,
      reviewedByName: params.reviewedByName,
      reviewedAt: now,
      updatedAt: now,
    });

    if (!alreadyAssigned) {
      const nextMembers = [...currentMembers, params.newMember];
      const nextIds = Array.from(new Set([...currentIds, params.newMember.uid]));
      tx.update(dutyRef, {
        assignedMembers: nextMembers,
        assignedMemberIds: nextIds,
        updatedAt: now,
      });
    }
  });

  return { alreadyAssigned, dutyTitle, dutyDate };
}

export async function submitUniformVoucherTx(params: {
  transactionType:
    | "issue"
    | "exchange"
    | "return"
    | "backorder"
    | "restock"
    | "reversal";
  userId: string;
  userName: string;
  userRank: string;
  userMemberNo: string;
  userGender: string;
  userDivision: string;
  recordItems: UniformRecordItem[];
  remarks: string;
  reversalOfRecordId?: string | null;
  stockDeltas: Map<string, number>;
}): Promise<{ recordId: string }> {
  const recordRef = doc(collection(db, "uniform_records"));
  const originalRef =
    params.transactionType === "reversal" && params.reversalOfRecordId
      ? doc(db, "uniform_records", params.reversalOfRecordId)
      : null;

  const uniqueInvIds = Array.from(params.stockDeltas.entries())
    .filter(([, delta]) => delta !== 0)
    .map(([id]) => id);

  await runTransaction(db, async (tx) => {
    // ALL reads first
    const origSnap = originalRef ? await tx.get(originalRef) : null;
    const invSnaps = await Promise.all(
      uniqueInvIds.map((id) => tx.get(doc(db, "uniform_inventory", id))),
    );

    if (originalRef) {
      if (!origSnap?.exists()) {
        throw new TransactionConflictError(
          "ORIGINAL_RECORD_NOT_FOUND",
          "找不到要沖銷的原始制服紀錄。",
        );
      }
      if (origSnap.data()?.isReversed === true) {
        throw new TransactionConflictError(
          "ALREADY_REVERSED",
          "此筆制服紀錄已被沖銷，無法重複沖銷。",
        );
      }
    }

    const now = serverTimestamp();

    tx.set(recordRef, {
      userId: params.userId,
      userName: params.userName,
      userRank: params.userRank,
      userMemberNo: params.userMemberNo,
      userGender: params.userGender,
      userDivision: params.userDivision,
      transactionType: params.transactionType,
      items: params.recordItems,
      remarks: params.remarks,
      timestamp: now,
      ...(params.transactionType === "reversal" && params.reversalOfRecordId
        ? { reversedRecordId: params.reversalOfRecordId }
        : {}),
    });

    if (originalRef) {
      tx.update(originalRef, {
        isReversed: true,
        reversalRecordId: recordRef.id,
      });
    }

    uniqueInvIds.forEach((id, idx) => {
      const invSnap = invSnaps[idx];
      if (!invSnap.exists()) return;
      const delta = params.stockDeltas.get(id) || 0;
      if (delta === 0) return;
      const currentStock = Number(invSnap.data()?.stock) || 0;
      tx.update(doc(db, "uniform_inventory", id), {
        stock: currentStock + delta,
        lastUpdated: now,
      });
    });
  });

  return { recordId: recordRef.id };
}
