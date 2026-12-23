import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "firebase/auth";
import {
  addDoc,
  collection,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  Timestamp,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { addDays, format, subDays } from "date-fns";
import { db } from "../firebase";
import {
  ADMIN_RECORDS_PAGE_SIZE,
  DUTIES_REALTIME_LOOKBACK_DAYS,
  MANAGER_RECENT_REQUESTS_LIMIT,
  PAST_DUTIES_PAGE_SIZE,
} from "../config/systemConfig";
import { handleFirestoreError, OperationType } from "../lib/firestoreError";
import { getEquipmentReturnDeadline } from "../utils/equipmentHelpers";
import type {
  AuditLog,
  BorrowRecord,
  Duty,
  DutyRequest,
  Equipment,
  UniformItem,
  UniformRecord,
  UserProfile,
} from "../types";

export interface UseFirestoreDataOptions {
  user: User | null;
  userProfile: UserProfile | null;
  activeTab: string;
  showSignatureModal: boolean;
  showAddUniformModal: boolean;
  showUniformVoucherModal: boolean;
}

const mapBorrowRecordDoc = (
  d: QueryDocumentSnapshot<DocumentData>,
): BorrowRecord => {
  const data = d.data();
  return {
    id: d.id,
    ...data,
    borrowDate:
      data.borrowDate instanceof Timestamp
        ? data.borrowDate.toDate().toISOString()
        : data.borrowDate,
    returnDate:
      data.returnDate instanceof Timestamp
        ? data.returnDate.toDate().toISOString()
        : data.returnDate,
  } as BorrowRecord;
};

const toIsoOrKeep = (val: any) =>
  val instanceof Timestamp ? val.toDate().toISOString() : val;

const mapDutyRequest = (
  d: QueryDocumentSnapshot<DocumentData>,
): DutyRequest => {
  const data = d.data();
  return {
    id: d.id,
    ...data,
    createdAt: toIsoOrKeep(data.createdAt),
    updatedAt: toIsoOrKeep(data.updatedAt),
    reviewedAt: toIsoOrKeep(data.reviewedAt),
  } as DutyRequest;
};

const loadStoredKeys = (storageKey: string): string[] => {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
};

export function useFirestoreData({
  user,
  userProfile,
  activeTab,
  showSignatureModal,
  showAddUniformModal,
  showUniformVoucherModal,
}: UseFirestoreDataOptions) {
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [records, setRecords] = useState<BorrowRecord[]>([]);
  const [historyRecords, setHistoryRecords] = useState<BorrowRecord[]>([]);
  const [hasMoreHistoryRecords, setHasMoreHistoryRecords] = useState(false);
  const [isLoadingHistoryRecords, setIsLoadingHistoryRecords] = useState(false);
  const historyCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(
    null,
  );

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [duties, setDuties] = useState<Duty[]>([]);
  const [pastDuties, setPastDuties] = useState<Duty[]>([]);
  const [hasLoadedPastDuties, setHasLoadedPastDuties] = useState(false);
  const [hasMorePastDuties, setHasMorePastDuties] = useState(false);
  const [isLoadingPastDuties, setIsLoadingPastDuties] = useState(false);
  const pastDutiesCursorRef =
    useRef<QueryDocumentSnapshot<DocumentData> | null>(null);

  const [dutyRequests, setDutyRequests] = useState<DutyRequest[]>([]);
  const [dutiesLoaded, setDutiesLoaded] = useState(false);
  const [dutyRequestsLoaded, setDutyRequestsLoaded] = useState(false);
  const [equipmentLoaded, setEquipmentLoaded] = useState(false);

  const [seenDutyRequestKeys, setSeenDutyRequestKeys] = useState<string[]>([]);
  const [dismissedDutyRequestKeys, setDismissedDutyRequestKeys] = useState<
    string[]
  >([]);
  const [showLoginTodoModal, setShowLoginTodoModal] = useState(false);
  const hasAutoShownTodoRef = useRef<string | null>(null);
  const lastAutoPoppedReqSigRef = useRef<string>("");

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [uniformItems, setUniformItems] = useState<UniformItem[]>([]);
  const [uniformRecords, setUniformRecords] = useState<UniformRecord[]>([]);

  const dutiesLookbackDateStr = useMemo(
    () =>
      format(subDays(new Date(), DUTIES_REALTIME_LOOKBACK_DAYS), "yyyy-MM-dd"),
    [],
  );

  const isDutyManager =
    userProfile?.role === "admin" || userProfile?.role === "duty_admin";

  // Bounded primary real-time listeners
  useEffect(() => {
    if (!user) {
      setDuties([]);
      setPastDuties([]);
      setHasLoadedPastDuties(false);
      setHasMorePastDuties(false);
      pastDutiesCursorRef.current = null;
      setHistoryRecords([]);
      setHasMoreHistoryRecords(false);
      historyCursorRef.current = null;
      setDutyRequests([]);
      setDutiesLoaded(false);
      setDutyRequestsLoaded(false);
      setEquipmentLoaded(false);
      setSeenDutyRequestKeys([]);
      setDismissedDutyRequestKeys([]);
      setShowLoginTodoModal(false);
      setAuditLogs([]);
      setUniformItems([]);
      setUniformRecords([]);
      hasAutoShownTodoRef.current = null;
      lastAutoPoppedReqSigRef.current = "";
      return;
    }

    setSeenDutyRequestKeys(
      loadStoredKeys(`cwb_seen_duty_req_results_${user.uid}`),
    );
    setDismissedDutyRequestKeys(
      loadStoredKeys(`cwb_dismissed_duty_req_results_${user.uid}`),
    );

    const eqQuery = query(collection(db, "equipment"), orderBy("name"));
    const unsubscribeEq = onSnapshot(
      eqQuery,
      (snapshot) => {
        setEquipment(
          snapshot.docs.map(
            (docSnap) => ({ id: docSnap.id, ...docSnap.data() }) as Equipment,
          ),
        );
        setEquipmentLoaded(true);
      },
      (error) => {
        setEquipmentLoaded(true);
        handleFirestoreError(error, OperationType.LIST, "equipment");
      },
    );

    // Always keep only currently borrowed records in the live listener (small & fast)
    const recQuery = query(
      collection(db, "records"),
      where("status", "==", "borrowed"),
    );
    const unsubscribeRec = onSnapshot(
      recQuery,
      (snapshot) => {
        setRecords(snapshot.docs.map(mapBorrowRecordDoc));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "records");
      },
    );

    let unsubscribeUsers = () => {};
    if (userProfile?.role === "admin" || userProfile?.role === "duty_admin") {
      const usersQuery = query(
        collection(db, "users"),
        orderBy("displayName"),
      );
      unsubscribeUsers = onSnapshot(
        usersQuery,
        (snapshot) => {
          setUsers(
            snapshot.docs.map(
              (docSnap) =>
                ({ uid: docSnap.id, ...docSnap.data() }) as UserProfile,
            ),
          );
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, "users");
        },
      );
    } else if (userProfile) {
      // Non-admin users only retain their own profile locally (never fetch the full directory)
      setUsers([userProfile]);
    }

    // Real-time duties listener bounded to the last 45 days and future shifts
    const dutiesQuery = query(
      collection(db, "duties"),
      where("date", ">=", dutiesLookbackDateStr),
      orderBy("date", "asc"),
    );
    const unsubscribeDuties = onSnapshot(
      dutiesQuery,
      (snapshot) => {
        setDuties(
          snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as Duty),
        );
        setDutiesLoaded(true);
      },
      (error) => {
        setDutiesLoaded(true);
        console.warn("Duties listener warning:", error);
      },
    );

    const canManageDutyRequests =
      userProfile?.role === "admin" || userProfile?.role === "duty_admin";
    let unsubscribeDutyRequests = () => {};

    if (canManageDutyRequests) {
      // Two single-field listeners (no composite index needed):
      // 1) All pending requests (always live)  2) Most recent requests up to limit
      let pendingList: DutyRequest[] = [];
      let recentList: DutyRequest[] = [];
      let pendingReady = false;
      let recentReady = false;

      const emitMergedRequests = () => {
        const merged = new Map<string, DutyRequest>();
        for (const r of recentList) merged.set(r.id, r);
        for (const r of pendingList) merged.set(r.id, r);
        const list = Array.from(merged.values());
        list.sort((a, b) =>
          String(b.createdAt || "").localeCompare(String(a.createdAt || "")),
        );
        setDutyRequests(list);
        if (pendingReady || recentReady) {
          setDutyRequestsLoaded(true);
        }
      };

      const unsubPending = onSnapshot(
        query(collection(db, "duty_requests"), where("status", "==", "pending")),
        (snapshot) => {
          pendingList = snapshot.docs.map(mapDutyRequest);
          pendingReady = true;
          emitMergedRequests();
        },
        (error) => {
          console.warn("Pending duty requests listener warning:", error);
          pendingReady = true;
          setDutyRequestsLoaded(true);
        },
      );

      const unsubRecent = onSnapshot(
        query(
          collection(db, "duty_requests"),
          orderBy("createdAt", "desc"),
          limit(MANAGER_RECENT_REQUESTS_LIMIT),
        ),
        (snapshot) => {
          recentList = snapshot.docs.map(mapDutyRequest);
          recentReady = true;
          emitMergedRequests();
        },
        (error) => {
          console.warn("Recent duty requests listener warning:", error);
          recentReady = true;
          setDutyRequestsLoaded(true);
        },
      );

      unsubscribeDutyRequests = () => {
        unsubPending();
        unsubRecent();
      };
    } else {
      const dutyRequestsQuery = query(
        collection(db, "duty_requests"),
        where("userId", "==", user.uid),
      );
      unsubscribeDutyRequests = onSnapshot(
        dutyRequestsQuery,
        (snapshot) => {
          const mapped = snapshot.docs.map(mapDutyRequest);
          mapped.sort((a, b) =>
            String(b.createdAt || "").localeCompare(String(a.createdAt || "")),
          );
          setDutyRequests(mapped);
          setDutyRequestsLoaded(true);
        },
        (error) => {
          console.warn("Duty requests listener warning:", error);
          setDutyRequestsLoaded(true);
        },
      );
    }

    return () => {
      unsubscribeEq();
      unsubscribeRec();
      unsubscribeUsers();
      unsubscribeDuties();
      unsubscribeDutyRequests();
    };
  }, [user, userProfile?.role, dutiesLookbackDateStr]);

  // Lazy Admin-only listener for Uniform Inventory & Records (full ledger needed for balances)
  useEffect(() => {
    const needsUniformData =
      Boolean(user) &&
      userProfile?.role === "admin" &&
      (activeTab === "uniforms" ||
        activeTab === "uniform-history" ||
        showSignatureModal ||
        showAddUniformModal ||
        showUniformVoucherModal);

    if (!needsUniformData) return;

    const uniformInventoryQuery = query(
      collection(db, "uniform_inventory"),
      orderBy("sortOrder"),
    );
    const unsubscribeUniformInventory = onSnapshot(
      uniformInventoryQuery,
      (snapshot) => {
        setUniformItems(
          snapshot.docs.map(
            (docSnap) =>
              ({ id: docSnap.id, ...docSnap.data() }) as UniformItem,
          ),
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "uniform_inventory");
      },
    );

    const uniformRecordsQuery = query(
      collection(db, "uniform_records"),
      orderBy("timestamp", "desc"),
    );
    const unsubscribeUniformRecords = onSnapshot(
      uniformRecordsQuery,
      (snapshot) => {
        const mapped = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            ...data,
            timestamp:
              data.timestamp instanceof Timestamp
                ? data.timestamp.toDate().toISOString()
                : data.timestamp,
          } as UniformRecord;
        });
        setUniformRecords(mapped);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "uniform_records");
      },
    );

    return () => {
      unsubscribeUniformInventory();
      unsubscribeUniformRecords();
    };
  }, [
    user,
    userProfile?.role,
    activeTab,
    showSignatureModal,
    showAddUniformModal,
    showUniformVoucherModal,
  ]);

  // Lazy Admin-only listener for Audit Logs (only while viewing audit-log tab)
  useEffect(() => {
    if (!user || userProfile?.role !== "admin" || activeTab !== "audit-log") {
      return;
    }

    const auditQuery = query(
      collection(db, "audit_logs"),
      orderBy("timestamp", "desc"),
      limit(300),
    );
    const unsubscribeAudit = onSnapshot(
      auditQuery,
      (snapshot) => {
        setAuditLogs(
          snapshot.docs.map((docSnap) => {
            const data = docSnap.data();
            return {
              id: docSnap.id,
              ...data,
              timestamp:
                data.timestamp instanceof Timestamp
                  ? data.timestamp.toDate().toISOString()
                  : data.timestamp,
            } as AuditLog;
          }),
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "audit_logs");
      },
    );

    return () => unsubscribeAudit();
  }, [user, userProfile?.role, activeTab]);

  // Lazy Admin-only paginated borrowing history loader
  useEffect(() => {
    if (!user || userProfile?.role !== "admin" || activeTab !== "history") {
      return;
    }

    let cancelled = false;
    setIsLoadingHistoryRecords(true);
    const histQuery = query(
      collection(db, "records"),
      orderBy("borrowDate", "desc"),
      limit(ADMIN_RECORDS_PAGE_SIZE),
    );
    const unsub = onSnapshot(
      histQuery,
      (snapshot) => {
        if (cancelled) return;
        const firstPage = snapshot.docs.map(mapBorrowRecordDoc);
        if (!historyCursorRef.current) {
          historyCursorRef.current =
            snapshot.docs[snapshot.docs.length - 1] || null;
          setHasMoreHistoryRecords(
            snapshot.docs.length >= ADMIN_RECORDS_PAGE_SIZE,
          );
          setHistoryRecords(firstPage);
        } else {
          setHistoryRecords((prev) => {
            const map = new Map<string, BorrowRecord>();
            prev.forEach((r) => map.set(r.id, r));
            firstPage.forEach((r) => map.set(r.id, r));
            return Array.from(map.values()).sort((a, b) =>
              String(b.borrowDate || "").localeCompare(
                String(a.borrowDate || ""),
              ),
            );
          });
        }
        setIsLoadingHistoryRecords(false);
      },
      (error) => {
        if (!cancelled) setIsLoadingHistoryRecords(false);
        handleFirestoreError(error, OperationType.LIST, "records");
      },
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [user, userProfile?.role, activeTab]);

  const loadMoreHistoryRecords = useCallback(async () => {
    if (!user || userProfile?.role !== "admin" || isLoadingHistoryRecords) {
      return;
    }
    if (!historyCursorRef.current) return;

    setIsLoadingHistoryRecords(true);
    try {
      const nextQuery = query(
        collection(db, "records"),
        orderBy("borrowDate", "desc"),
        startAfter(historyCursorRef.current),
        limit(ADMIN_RECORDS_PAGE_SIZE),
      );
      const snap = await getDocs(nextQuery);
      const more = snap.docs.map(mapBorrowRecordDoc);
      historyCursorRef.current = snap.docs[snap.docs.length - 1] || null;
      setHasMoreHistoryRecords(snap.docs.length >= ADMIN_RECORDS_PAGE_SIZE);
      setHistoryRecords((prev) => {
        const map = new Map<string, BorrowRecord>();
        prev.forEach((r) => map.set(r.id, r));
        more.forEach((r) => map.set(r.id, r));
        return Array.from(map.values()).sort((a, b) =>
          String(b.borrowDate || "").localeCompare(String(a.borrowDate || "")),
        );
      });
    } catch (error) {
      console.warn("Failed to load more borrowing history:", error);
    } finally {
      setIsLoadingHistoryRecords(false);
    }
  }, [user, userProfile?.role, isLoadingHistoryRecords]);

  // On-demand past duties loader (older than dutiesLookbackDateStr)
  const loadPastDuties = useCallback(
    async (loadMore: boolean = false) => {
      if (!user || isLoadingPastDuties) return;
      if (loadMore && !hasMorePastDuties) return;

      setIsLoadingPastDuties(true);
      try {
        const constraints: any[] = [
          where("date", "<", dutiesLookbackDateStr),
          orderBy("date", "desc"),
        ];
        if (loadMore && pastDutiesCursorRef.current) {
          constraints.push(startAfter(pastDutiesCursorRef.current));
        }
        constraints.push(limit(PAST_DUTIES_PAGE_SIZE));

        const snap = await getDocs(
          query(collection(db, "duties"), ...constraints),
        );
        const fetched = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as Duty,
        );
        pastDutiesCursorRef.current = snap.docs[snap.docs.length - 1] || null;
        setHasMorePastDuties(snap.docs.length >= PAST_DUTIES_PAGE_SIZE);
        setHasLoadedPastDuties(true);
        setPastDuties((prev) => {
          const map = new Map<string, Duty>();
          if (loadMore) prev.forEach((d) => map.set(d.id, d));
          fetched.forEach((d) => map.set(d.id, d));
          return Array.from(map.values());
        });
      } catch (error) {
        console.warn("Failed to load past duties:", error);
      } finally {
        setIsLoadingPastDuties(false);
      }
    },
    [user, isLoadingPastDuties, hasMorePastDuties, dutiesLookbackDateStr],
  );

  const allDuties = useMemo(() => {
    const map = new Map<string, Duty>();
    pastDuties.forEach((d) => map.set(d.id, d));
    duties.forEach((d) => map.set(d.id, d));
    return Array.from(map.values());
  }, [duties, pastDuties]);

  const pendingDutyRequestsCount = useMemo(
    () => dutyRequests.filter((r) => r.status === "pending").length,
    [dutyRequests],
  );

  const {
    upcomingMyDuties7d,
    myBorrowedEquipment,
    understaffedDuties7d,
    pendingDutyRequests,
    myReviewedDutyRequests,
    unseenReviewedDutyRequestIds,
    todoTotalCount,
  } = useMemo(() => {
    if (!user || !userProfile) {
      return {
        upcomingMyDuties7d: [] as Duty[],
        myBorrowedEquipment: [] as Equipment[],
        understaffedDuties7d: [] as Duty[],
        pendingDutyRequests: [] as DutyRequest[],
        myReviewedDutyRequests: [] as DutyRequest[],
        unseenReviewedDutyRequestIds: [] as string[],
        todoTotalCount: 0,
      };
    }
    const todayStr = format(new Date(), "yyyy-MM-dd");
    const next7Str = format(addDays(new Date(), 7), "yyyy-MM-dd");
    const cutoff7d = format(addDays(new Date(), -7), "yyyy-MM-dd");
    const cutoff30d = format(addDays(new Date(), -30), "yyyy-MM-dd");
    const myRank = (userProfile.rank || "").toUpperCase();
    const myMemberNo = (userProfile.memberNumber || "").trim();

    const isAssignedToMe = (d: Duty) =>
      Boolean(d.assignedMemberIds?.includes(user.uid)) ||
      (d.assignedMembers || []).some(
        (m) =>
          m.uid === user.uid ||
          (myMemberNo &&
            m.memberNumber &&
            m.memberNumber.trim() === myMemberNo &&
            (m.rank || "").toUpperCase() === myRank),
      );

    const next7Duties = duties
      .filter(
        (d) =>
          !d.isCancelled &&
          (d.endDate || d.date) >= todayStr &&
          d.date <= next7Str,
      )
      .sort((a, b) =>
        `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`),
      );

    const myNext7 = next7Duties.filter(isAssignedToMe);

    const borrowedMap = new Map<string, Equipment>();
    equipment
      .filter((eq) => eq.status === "borrowed")
      .forEach((eq) => {
        borrowedMap.set(eq.id, { ...eq });
      });
    records
      .filter((r) => r.status === "borrowed")
      .forEach((rec) => {
        if (!rec.equipmentId) return;
        const existing = borrowedMap.get(rec.equipmentId);
        const equip = equipment.find((e) => e.id === rec.equipmentId);
        if (!existing) {
          borrowedMap.set(rec.equipmentId, {
            id: rec.equipmentId,
            name: rec.equipmentName || equip?.name || "未知裝備",
            category: equip?.category || "",
            equipmentCode: equip?.equipmentCode || rec.equipmentId,
            status: "borrowed",
            currentBorrowerId: rec.borrowerId || "",
            currentBorrowerName: rec.borrowerName || "",
            currentBorrowerRank: rec.rank || "",
            currentBorrowerMemberNumber: rec.memberNumber || "",
            currentBorrowerDutyDate: rec.dutyDate || "",
            currentBorrowerDutyMatter: rec.dutyMatter || "",
            lastUpdated: equip?.lastUpdated || "",
          });
        } else if (
          rec.isExchange ||
          !existing.currentBorrowerName ||
          existing.currentBorrowerName === "未知借用人"
        ) {
          if (rec.borrowerId) existing.currentBorrowerId = rec.borrowerId;
          if (rec.borrowerName) existing.currentBorrowerName = rec.borrowerName;
          if (rec.rank) existing.currentBorrowerRank = rec.rank;
          if (rec.memberNumber)
            existing.currentBorrowerMemberNumber = rec.memberNumber;
          if (rec.dutyDate) existing.currentBorrowerDutyDate = rec.dutyDate;
          if (rec.dutyMatter)
            existing.currentBorrowerDutyMatter = rec.dutyMatter;
        }
      });

    const myBorrowed = Array.from(borrowedMap.values())
      .filter((eq) => {
        const isMine =
          eq.currentBorrowerId === user.uid ||
          (myMemberNo &&
            eq.currentBorrowerMemberNumber &&
            eq.currentBorrowerMemberNumber.trim() === myMemberNo &&
            (eq.currentBorrowerRank || "").toUpperCase() === myRank);
        if (!isMine) return false;
        const deadlineInfo = getEquipmentReturnDeadline(
          eq.currentBorrowerDutyDate,
        );
        return deadlineInfo !== null && deadlineInfo.daysRemaining <= 0;
      })
      .sort((a, b) => {
        const aDeadline =
          getEquipmentReturnDeadline(a.currentBorrowerDutyDate)?.deadlineStr ||
          "";
        const bDeadline =
          getEquipmentReturnDeadline(b.currentBorrowerDutyDate)?.deadlineStr ||
          "";
        return aDeadline.localeCompare(bDeadline);
      });

    const understaffed = isDutyManager
      ? next7Duties.filter(
          (d) =>
            (d.requiredCount || 0) === 0 ||
            (d.assignedMembers || []).length < (d.requiredCount || 0),
        )
      : [];

    const seenSet = new Set(seenDutyRequestKeys);
    const dismissedSet = new Set(dismissedDutyRequestKeys);
    const myReviewed = dutyRequests
      .filter((req) => {
        if (req.userId !== user.uid) return false;
        if (req.status !== "approved" && req.status !== "rejected") {
          return false;
        }
        const reqKey = `${req.id}:${req.status}`;
        if (dismissedSet.has(reqKey)) return false;
        const isUnseen = !seenSet.has(reqKey);
        const reviewedDateStr =
          typeof req.reviewedAt === "string"
            ? req.reviewedAt.slice(0, 10)
            : "";
        const effectiveDutyEnd = req.dutyEndDate || req.dutyDate || "";

        if (isUnseen) {
          return (
            effectiveDutyEnd >= todayStr ||
            !reviewedDateStr ||
            reviewedDateStr >= cutoff30d
          );
        }
        return (
          effectiveDutyEnd >= todayStr ||
          Boolean(reviewedDateStr && reviewedDateStr >= cutoff7d)
        );
      })
      .sort((a, b) =>
        String(b.reviewedAt || b.updatedAt || b.createdAt || "").localeCompare(
          String(a.reviewedAt || a.updatedAt || a.createdAt || ""),
        ),
      );

    const unseenReqIds = myReviewed
      .filter((req) => !seenSet.has(`${req.id}:${req.status}`))
      .map((req) => req.id);

    const pendingForManagers = isDutyManager
      ? dutyRequests.filter((req) => req.status === "pending")
      : [];

    return {
      upcomingMyDuties7d: myNext7,
      myBorrowedEquipment: myBorrowed,
      understaffedDuties7d: understaffed,
      pendingDutyRequests: pendingForManagers,
      myReviewedDutyRequests: myReviewed,
      unseenReviewedDutyRequestIds: unseenReqIds,
      todoTotalCount:
        myNext7.length +
        myBorrowed.length +
        understaffed.length +
        pendingForManagers.length +
        unseenReqIds.length,
    };
  }, [
    user,
    userProfile,
    duties,
    dutyRequests,
    seenDutyRequestKeys,
    dismissedDutyRequestKeys,
    equipment,
    records,
    isDutyManager,
  ]);

  const dismissDutyRequestResults = useCallback(
    (reqs: DutyRequest[]) => {
      if (!user || reqs.length === 0) return;
      const keysToAdd = reqs.map((req) => `${req.id}:${req.status}`);
      setDismissedDutyRequestKeys((prev) => {
        const next = Array.from(new Set([...prev, ...keysToAdd])).slice(-200);
        try {
          localStorage.setItem(
            `cwb_dismissed_duty_req_results_${user.uid}`,
            JSON.stringify(next),
          );
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
      setSeenDutyRequestKeys((prev) => {
        const next = Array.from(new Set([...prev, ...keysToAdd])).slice(-200);
        try {
          localStorage.setItem(
            `cwb_seen_duty_req_results_${user.uid}`,
            JSON.stringify(next),
          );
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
    },
    [user],
  );

  // Auto-open login to-do modal once per session after initial loads
  useEffect(() => {
    if (
      !user ||
      !userProfile ||
      !dutiesLoaded ||
      !equipmentLoaded ||
      !dutyRequestsLoaded
    ) {
      return;
    }
    if (hasAutoShownTodoRef.current === user.uid) return;
    hasAutoShownTodoRef.current = user.uid;

    if (unseenReviewedDutyRequestIds.length > 0) {
      lastAutoPoppedReqSigRef.current = [...unseenReviewedDutyRequestIds]
        .sort()
        .join(",");
      setShowLoginTodoModal(true);
      return;
    }

    const todayStr = format(new Date(), "yyyy-MM-dd");
    const dismissedDate = localStorage.getItem(`cwb_todo_dismiss_${user.uid}`);
    if (dismissedDate === todayStr) return;
    if (todoTotalCount > 0) {
      setShowLoginTodoModal(true);
    }
  }, [
    user,
    userProfile,
    dutiesLoaded,
    equipmentLoaded,
    dutyRequestsLoaded,
    todoTotalCount,
    unseenReviewedDutyRequestIds,
  ]);

  useEffect(() => {
    if (!user || !userProfile || !dutyRequestsLoaded) return;
    if (unseenReviewedDutyRequestIds.length === 0) return;
    const sig = [...unseenReviewedDutyRequestIds].sort().join(",");
    if (sig !== lastAutoPoppedReqSigRef.current) {
      lastAutoPoppedReqSigRef.current = sig;
      setShowLoginTodoModal(true);
    }
  }, [user, userProfile, dutyRequestsLoaded, unseenReviewedDutyRequestIds]);

  const logAuditAction = useCallback(
    async (
      action: string,
      targetId: string,
      targetName: string,
      details: string = "",
    ) => {
      if (!user || !userProfile) return;
      try {
        const safeUserName = `${(userProfile.rank || "").toUpperCase()} ${userProfile.displayName || ""}`
          .trim()
          .slice(0, 150);
        const safeAction = String(action || "操作").trim().slice(0, 100);
        const safeTargetId = String(targetId || "-").trim().slice(0, 128);
        const safeTargetName = String(targetName || "-").trim().slice(0, 150);
        const safeDetails = String(details || "").trim().slice(0, 500);
        await addDoc(collection(db, "audit_logs"), {
          timestamp: serverTimestamp(),
          userId: user.uid,
          userName: safeUserName || user.email || user.uid,
          action: safeAction,
          targetId: safeTargetId,
          targetName: safeTargetName,
          details: safeDetails,
        });
      } catch (error) {
        console.error("Failed to log audit action:", error);
      }
    },
    [user, userProfile],
  );

  return {
    equipment,
    setEquipment,
    records,
    historyRecords,
    hasMoreHistoryRecords,
    isLoadingHistoryRecords,
    loadMoreHistoryRecords,
    users,
    duties,
    allDuties,
    hasLoadedPastDuties,
    hasMorePastDuties,
    isLoadingPastDuties,
    loadPastDuties,
    dutyRequests,
    pendingDutyRequestsCount,
    dutiesLoaded,
    dutyRequestsLoaded,
    equipmentLoaded,
    isDutyManager,
    seenDutyRequestKeys,
    setSeenDutyRequestKeys,
    dismissedDutyRequestKeys,
    dismissDutyRequestResults,
    showLoginTodoModal,
    setShowLoginTodoModal,
    upcomingMyDuties7d,
    myBorrowedEquipment,
    understaffedDuties7d,
    pendingDutyRequests,
    myReviewedDutyRequests,
    unseenReviewedDutyRequestIds,
    todoTotalCount,
    auditLogs,
    uniformItems,
    uniformRecords,
    logAuditAction,
  };
}
