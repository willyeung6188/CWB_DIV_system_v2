import { useEffect, useMemo, useState } from "react";
import type React from "react";
import type { User } from "firebase/auth";
import type { Html5QrcodeScanner as Html5QrcodeScannerType } from "html5-qrcode";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { addDays, differenceInDays, format, parseISO, startOfDay } from "date-fns";
import Papa from "papaparse";
import { auth, db } from "../firebase";
import { handleFirestoreError, OperationType } from "../lib/firestoreError";
import { escapeHtml } from "../lib/sanitize";
import { sendTelegramEvent } from "../lib/telegram";
import type { Language } from "../i18n/translations";
import { checkMaintenanceNeeded, formatDateTime } from "../utils/equipmentHelpers";
import type { ToastPayload } from "../components/ToastNotification";
import type {
  Accessory,
  BorrowRecord,
  Equipment,
  EquipmentStatus,
  UserProfile,
} from "../types";

export interface EquipmentEmailNotificationPayload {
  actionType: "borrow" | "return" | "extend" | "exchange";
  actorUid?: string;
  actorName: string;
  actorRank?: string;
  actorMemberNumber?: string;
  previousHolder?: string;
  previousHolderUid?: string;
  previousHolderRank?: string;
  previousHolderMemberNumber?: string;
  items: Array<{ id: string; name: string; equipmentCode?: string }>;
  dutyDate?: string;
  dutyMatter?: string;
  returnDate?: string;
  resultingStatus?: string;
}

export interface UseEquipmentActionsOptions {
  user: User | null;
  userProfile: UserProfile | null;
  loading: boolean;
  activeTab: string;
  setActiveTab: (tab: any) => void;
  equipment: Equipment[];
  records: BorrowRecord[];
  users: UserProfile[];
  lang: Language;
  setQuickActionResult: (payload: Omit<ToastPayload, "id"> | null) => void;
  logAuditAction: (
    action: string,
    targetId: string,
    targetName: string,
    details?: string,
  ) => void | Promise<void>;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

export function useEquipmentActions({
  user,
  userProfile,
  loading,
  activeTab,
  setActiveTab,
  equipment,
  records,
  users,
  lang,
  setQuickActionResult,
  logAuditAction,
  t,
}: UseEquipmentActionsOptions) {
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");
  const [filterStatus, setFilterStatus] = useState<EquipmentStatus | "All">(
    "All",
  );
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrData, setQrData] = useState<{ name: string; code: string }[]>([]);
  const [newEquipment, setNewEquipment] = useState({
    name: "",
    category: "",
    equipmentCode: "",
    purchaseDate: "",
    accessories: [] as Accessory[],
  });
  const [accessoryInput, setAccessoryInput] = useState({
    name: "",
    expiryDate: "",
  });
  const [editingEquipment, setEditingEquipment] = useState<Equipment | null>(
    null,
  );
  const [editAccessoryInput, setEditAccessoryInput] = useState({
    name: "",
    expiryDate: "",
  });
  const [isImporting, setIsImporting] = useState(false);
  const [isSendingTelegramBorrowed, setIsSendingTelegramBorrowed] =
    useState(false);
  const [submissionHistory, setSubmissionHistory] = useState<number[]>([]);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [lockMessage, setLockMessage] = useState("");

  const [showDeleteRecordConfirm, setShowDeleteRecordConfirm] = useState(false);
  const [recordToDelete, setRecordToDelete] = useState<BorrowRecord | null>(
    null,
  );
  const [scannedItem, setScannedItem] = useState<Equipment | null>(null);
  const [selectedItemForAction, setSelectedItemForAction] =
    useState<Equipment | null>(null);
  const [extendContext, setExtendContext] = useState({
    rank: "",
    memberNumber: "",
    newDutyDate: new Date().toISOString().split("T")[0],
    newDutyMatter: "",
  });
  const [borrowContext, setBorrowContext] = useState({
    rank: "",
    memberNumber: "",
    dutyDate: new Date().toISOString().split("T")[0],
    dutyMatter: "",
  });
  const [returnContext, setReturnContext] = useState({
    rank: "",
    memberNumber: "",
    returnDate: new Date().toISOString().split("T")[0],
  });
  const [exchangeContext, setExchangeContext] = useState({
    originalRank: "",
    originalMemberNumber: "",
    receiverRank: "",
    receiverMemberNumber: "",
    dutyDate: new Date().toISOString().split("T")[0],
    dutyMatter: "",
  });
  const [exchangeOriginalBorrowerItems, setExchangeOriginalBorrowerItems] =
    useState<Equipment[]>([]);
  const [selectedExchangeItems, setSelectedExchangeItems] = useState<string[]>(
    [],
  );
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [equipmentToDelete, setEquipmentToDelete] = useState<Equipment | null>(
    null,
  );
  const [pendingImport, setPendingImport] = useState<{
    toAdd: any[];
    toUpdate: any[];
  } | null>(null);
  const [showImportConfirm, setShowImportConfirm] = useState(false);

  const generateHexID = () => {
    const chars = "0123456789ABCDEF";
    let result = "";
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  };

  const getUniqueHexID = () => {
    let id = generateHexID();
    while (equipment.some((e) => e.id === id)) {
      id = generateHexID();
    }
    return id;
  };

  const checkRateLimit = () => {
    const now = Date.now();
    const sixtySecondsAgo = now - 60000;
    const recentSubmissions = submissionHistory.filter(
      (ts) => ts > sixtySecondsAgo,
    );

    if (recentSubmissions.length >= 3) {
      setIsLocked(true);
      setLockMessage("Too many requests. Please try again later.");
      setTimeout(() => {
        setIsLocked(false);
        setLockMessage("");
      }, 60000);
      return false;
    }

    setSubmissionHistory([...recentSubmissions, now]);
    return true;
  };

  const calculateDaysUntilReturn = (dutyDate: string | undefined) => {
    if (!dutyDate) return null;
    try {
      const duty = parseISO(dutyDate);
      const returnDeadline = addDays(duty, 7);
      const today = startOfDay(new Date());
      const deadline = startOfDay(returnDeadline);
      return differenceInDays(deadline, today);
    } catch {
      return null;
    }
  };

  // QR scanner lifecycle & admin route guard
  useEffect(() => {
    let scanner: Html5QrcodeScannerType | null = null;
    let isMounted = true;
    let styleInterval: ReturnType<typeof setInterval> | null = null;

    if (activeTab === "qr-scan") {
      let attempts = 0;
      let initTimer: any = null;

      const tryInitScanner = async () => {
        if (!isMounted) return;
        const qrElement = document.getElementById("qr-reader");
        if (!qrElement) {
          if (attempts < 10) {
            attempts++;
            initTimer = setTimeout(tryInitScanner, 150);
          }
          return;
        }

        try {
          const { Html5QrcodeScanner } = await import("html5-qrcode");
          if (!isMounted) return;
          scanner = new Html5QrcodeScanner(
            "qr-reader",
            { fps: 10, qrbox: { width: 250, height: 250 } },
            false,
          );

          scanner.render(
            (decodedText) => {
              let searchId = decodedText;
              if (decodedText.startsWith("CWB-")) {
                searchId = decodedText.substring(4);
              }

              const item = equipment.find(
                (e) =>
                  e.id === searchId ||
                  e.equipmentCode === decodedText ||
                  e.equipmentCode === searchId,
              );
              if (item) {
                setScannedItem(item);
                setQuickActionResult(null);
              } else {
                setQuickActionResult({
                  type: "error",
                  message: `找不到 ID 為 ${decodedText} 的裝備`,
                });
                setScannedItem(null);
              }
            },
            () => {},
          );

          styleInterval = setInterval(() => {
            if (!isMounted) {
              if (styleInterval) clearInterval(styleInterval);
              return;
            }
            const reader = document.getElementById("qr-reader");
            if (!reader) return;
            reader.querySelectorAll("select").forEach((sel) => {
              sel.style.color = "#ffffff";
              sel.style.backgroundColor = "#1e293b";
              sel.style.borderColor = "#3b82f6";
              sel.style.borderWidth = "2px";
              sel.style.borderRadius = "12px";
              sel.style.padding = "8px 14px";
              sel.style.fontWeight = "bold";
              sel.querySelectorAll("option").forEach((opt) => {
                opt.style.color = "#ffffff";
                opt.style.backgroundColor = "#0f172a";
                opt.style.fontWeight = "600";
              });
            });
            reader.querySelectorAll("span, label, div, p").forEach((s) => {
              if (
                s.id !== "qr-reader" &&
                !(s as HTMLElement).classList.contains("bg-black")
              ) {
                (s as HTMLElement).style.color = "#ffffff";
              }
            });
            reader.querySelectorAll("button").forEach((b) => {
              (b as HTMLElement).style.color = "#ffffff";
              (b as HTMLElement).style.fontWeight = "bold";
              (b as HTMLElement).style.borderRadius = "9999px";
              (b as HTMLElement).style.padding = "8px 20px";
            });
          }, 300);
        } catch (err) {
          console.warn("Failed to initialize qr scanner", err);
        }
      };

      initTimer = setTimeout(tryInitScanner, 100);

      return () => {
        isMounted = false;
        if (initTimer) clearTimeout(initTimer);
        if (styleInterval) clearInterval(styleInterval);
        if (scanner) {
          scanner.clear().catch((error) => {
            console.warn("Failed to clear scanner", error);
          });
        }
      };
    } else {
      setScannedItem(null);
    }
    if (!loading && user && userProfile && userProfile.role !== "admin") {
      const adminTabs = [
        "inventory",
        "admin",
        "uniforms",
        "uniform-history",
        "history",
        "audit-log",
      ];
      if (adminTabs.includes(activeTab)) {
        setActiveTab("borrow");
      }
    }
  }, [activeTab, user, userProfile, loading]);

  // Auto-maintenance check for expired accessories (admin only)
  useEffect(() => {
    if (userProfile?.role !== "admin" || !equipment.length) return;

    const toMaintenance = equipment.filter((item) => {
      if (item.status === "maintenance") return false;
      if (item.status !== "available") return false;
      return checkMaintenanceNeeded(item.accessories);
    });

    if (toMaintenance.length > 0) {
      const updateStatuses = async () => {
        for (const item of toMaintenance) {
          try {
            await updateDoc(doc(db, "equipment", item.id), {
              status: "maintenance" as EquipmentStatus,
              lastUpdated: serverTimestamp(),
            });
          } catch (error) {
            console.error(
              `Failed to auto-update maintenance status for ${item.id}:`,
              error,
            );
          }
        }
      };
      void updateStatuses();
    }
  }, [equipment, userProfile?.role]);

  const sendEquipmentResultEmail = async (
    payload: EquipmentEmailNotificationPayload,
    baseSuccessMessage: string,
  ) => {
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) return;

      const res = await fetch("/api/equipment/notify-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.sent) {
        const sentTo = data.recipient ? ` ${data.recipient}` : "";
        setQuickActionResult({
          type: "success",
          message:
            lang === "zh"
              ? `${baseSuccessMessage}（結果電郵已發送至${sentTo || "登記電郵"}）`
              : `${baseSuccessMessage} (Result email sent to${sentTo || " registered email"})`,
        });
      } else if (data && data.configured === false) {
        setQuickActionResult({
          type: "success",
          message:
            lang === "zh"
              ? `${baseSuccessMessage}（系統尚未設定 RESEND_API_KEY，未發送結果電郵）`
              : `${baseSuccessMessage} (RESEND_API_KEY not configured on server)`,
        });
      } else {
        const detail = data?.error ? `：${data.error}` : "";
        console.warn("Equipment result email failed:", data);
        setQuickActionResult({
          type: "success",
          message:
            lang === "zh"
              ? `${baseSuccessMessage}（電郵發送未完成${detail}）`
              : `${baseSuccessMessage} (Email delivery failed${data?.error ? `: ${data.error}` : ""})`,
        });
      }
    } catch (err) {
      console.error("Failed to call equipment notify-email endpoint:", err);
    }
  };

  const getCurrentlyBorrowedItems = () => {
    const borrowedMap = new Map<string, any>();

    equipment
      .filter((e) => e.status === "borrowed")
      .forEach((item) => {
        borrowedMap.set(item.id, {
          id: item.id,
          name: item.name,
          equipmentCode: item.equipmentCode || item.id,
          currentBorrowerName: item.currentBorrowerName || "",
          currentBorrowerRank: item.currentBorrowerRank || "",
          currentBorrowerMemberNumber: item.currentBorrowerMemberNumber || "",
          currentBorrowerDutyDate: item.currentBorrowerDutyDate || "",
          currentBorrowerDutyMatter: item.currentBorrowerDutyMatter || "",
        });
      });

    records
      .filter((r) => r.status === "borrowed")
      .forEach((rec) => {
        const existing = borrowedMap.get(rec.equipmentId);
        const equip = equipment.find((e) => e.id === rec.equipmentId);
        if (!existing) {
          borrowedMap.set(rec.equipmentId, {
            id: rec.equipmentId,
            name: rec.equipmentName || equip?.name || "未知裝備",
            equipmentCode: equip?.equipmentCode || rec.equipmentId,
            currentBorrowerName: rec.borrowerName || "",
            currentBorrowerRank: rec.rank || "",
            currentBorrowerMemberNumber: rec.memberNumber || "",
            currentBorrowerDutyDate: rec.dutyDate || "",
            currentBorrowerDutyMatter: rec.dutyMatter || "",
          });
        } else if (
          rec.isExchange ||
          !existing.currentBorrowerName ||
          existing.currentBorrowerName === "未知借用人"
        ) {
          if (rec.borrowerName) existing.currentBorrowerName = rec.borrowerName;
          if (rec.rank) existing.currentBorrowerRank = rec.rank;
          if (rec.memberNumber)
            existing.currentBorrowerMemberNumber = rec.memberNumber;
          if (rec.dutyDate) existing.currentBorrowerDutyDate = rec.dutyDate;
          if (rec.dutyMatter)
            existing.currentBorrowerDutyMatter = rec.dutyMatter;
        }
      });

    return Array.from(borrowedMap.values());
  };

  const handleExportBorrowedListToTelegram = async () => {
    setIsSendingTelegramBorrowed(true);
    try {
      const borrowedItems = getCurrentlyBorrowedItems();

      if (borrowedItems.length === 0) {
        setQuickActionResult({
          type: "info",
          message: t("no_borrowed_items") || "目前沒有已借出的裝備",
        });
        setIsSendingTelegramBorrowed(false);
        return;
      }

      const result = await sendTelegramEvent("daily_summary");
      if (result.success && result.sent) {
        const reportedCount = result.count ?? borrowedItems.length;
        setQuickActionResult({
          type: "success",
          message: `已成功匯出 ${reportedCount} 項現時已借出裝備清單至 Telegram！`,
        });
        void logAuditAction(
          "匯出借出裝備到Telegram",
          "ALL_BORROWED",
          "已借出裝備清單",
          `管理員即時匯出共 ${reportedCount} 項借出裝備資料至 Telegram 群組 (包含交換與現有借用裝備)`,
        );
      } else {
        setQuickActionResult({
          type: "error",
          message:
            "發送 Telegram 訊息失敗，請確認伺服器端 TELEGRAM_BOT_TOKEN 與 TELEGRAM_CHAT_ID 設定。",
        });
      }
    } catch (error) {
      console.error("Export borrowed list to Telegram error:", error);
      setQuickActionResult({
        type: "error",
        message: "匯出至 Telegram 時發生錯誤，請稍後再試。",
      });
    } finally {
      setIsSendingTelegramBorrowed(false);
    }
  };

  const handleDeleteRecord = (record: BorrowRecord) => {
    if (userProfile?.role !== "admin") return;
    setRecordToDelete(record);
    setShowDeleteRecordConfirm(true);
  };

  const confirmDeleteRecord = async () => {
    if (!recordToDelete || userProfile?.role !== "admin") return;
    try {
      await deleteDoc(doc(db, "records", recordToDelete.id));
      void logAuditAction(
        "刪除借還紀錄 Delete Record",
        recordToDelete.id,
        recordToDelete.equipmentName || recordToDelete.equipmentId,
        `借用人: ${recordToDelete.borrowerName || "-"}`,
      );
      setQuickActionResult({ type: "success", message: t("record_deleted") });
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `records/${recordToDelete.id}`,
      );
    } finally {
      setShowDeleteRecordConfirm(false);
      setRecordToDelete(null);
    }
  };

  const resolveMemberByRankAndNumber = async (
    rank: string,
    memberNumber: string,
  ): Promise<{
    uid: string;
    displayName: string;
    rank: string;
    memberNumber: string;
  } | null> => {
    const cleanRank = rank.trim().toUpperCase();
    const cleanMemberNo = memberNumber.trim();
    if (!cleanRank || !cleanMemberNo) return null;

    const localMatch = users.find(
      (u) =>
        (u.rank || "").trim().toUpperCase() === cleanRank &&
        (u.memberNumber || "").trim() === cleanMemberNo,
    );
    if (localMatch) {
      return {
        uid: localMatch.uid,
        displayName: localMatch.displayName,
        rank: cleanRank,
        memberNumber: cleanMemberNo,
      };
    }

    if (userProfile?.role !== "admin") {
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (idToken) {
          const resp = await fetch("/api/members/verify", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              rank: cleanRank,
              memberNumber: cleanMemberNo,
            }),
          });
          if (resp.ok) {
            const data = await resp.json().catch(() => ({}));
            if (data?.valid && data?.member) {
              return data.member;
            }
          }
        }
      } catch (err) {
        console.warn("Server member verification failed:", err);
      }
    }

    setQuickActionResult({
      type: "error",
      message:
        "驗證失敗：找不到符合此階級及隊員編號的使用者。請輸入正確的資料。",
    });
    return null;
  };

  const handleBatchImport = async () => {
    if (isImporting) return;
    setIsImporting(true);

    const items = [
      { name: "AED (01) - HS1", category: "AED", equipmentCode: "AED (01) - HS1" },
      { name: "AED (02) - LP1000", category: "AED", equipmentCode: "AED (02) - LP1000" },
      { name: "AED (03) - HS1", category: "AED", equipmentCode: "AED (03) - HS1" },
      { name: "AED (04) - HS1", category: "AED", equipmentCode: "AED (04) - HS1" },
      { name: "AED (05) - HS1", category: "AED", equipmentCode: "AED (05) - HS1" },
      { name: "藥袋 - 01", category: "醫療袋", equipmentCode: "藥袋 - 01" },
      { name: "藥袋 - 02", category: "醫療袋", equipmentCode: "藥袋 - 02" },
      { name: "藥袋 - 03", category: "醫療袋", equipmentCode: "藥袋 - 03" },
      { name: "藥袋 - 04", category: "醫療袋", equipmentCode: "藥袋 - 04" },
      { name: "藥袋 - 05", category: "醫療袋", equipmentCode: "藥袋 - 05" },
      { name: "藥袋 - 06", category: "醫療袋", equipmentCode: "藥袋 - 06" },
      { name: "藥袋 - 07", category: "醫療袋", equipmentCode: "藥袋 - 07" },
      { name: "藥袋 - 08", category: "醫療袋", equipmentCode: "藥袋 - 08" },
      { name: "Resucitation kit - 02", category: "醫療器材", equipmentCode: "Resucitation kit - 02" },
      { name: "Tramua Kit - 02", category: "醫療器材", equipmentCode: "Tramua Kit - 02" },
      { name: "Tramua Kit - 03", category: "醫療器材", equipmentCode: "Tramua Kit - 03" },
      { name: "Tramua Kit - 04", category: "醫療器材", equipmentCode: "Tramua Kit - 04" },
      { name: "O2 system - 01", category: "醫療器材", equipmentCode: "O2 system - 01" },
      ...Array.from({ length: 18 }, (_, i) => {
        const code = `Walkie - ${String(i + 1).padStart(2, "0")}`;
        return { name: code, category: "通訊設備", equipmentCode: code };
      }),
    ];

    try {
      for (const item of items) {
        if (!equipment.some((e) => e.name === item.name)) {
          const hexId = getUniqueHexID();
          await setDoc(doc(db, "equipment", hexId), {
            ...item,
            status: "available",
            lastUpdated: serverTimestamp(),
          });
        }
      }
      void logAuditAction(
        "批次匯入裝備 Batch Import Equipment",
        "EQUIPMENT_IMPORT",
        "裝備名冊匯入",
        "已匯入裝備清單",
      );
      setQuickActionResult({
        type: "success",
        message: t("bulk_import_complete"),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "equipment");
    } finally {
      setIsImporting(false);
    }
  };

  const handleBatchQrCodes = () => {
    setQrData(equipment.map((item) => ({ name: item.name, code: item.id })));
    setShowQrModal(true);
  };

  const handleMigrateEquipmentIDs = async () => {
    if (!userProfile || userProfile.role !== "admin") {
      setQuickActionResult({
        type: "error",
        message: t("admin_only_migration"),
      });
      return;
    }

    setIsLocked(true);
    setQuickActionResult({ type: "info", message: t("migrating_ids") });

    try {
      const hexIdRegex = /^[0-9A-F]{6}$/;
      const itemsToMigrate = equipment.filter(
        (item) => !hexIdRegex.test(item.id),
      );

      if (itemsToMigrate.length === 0) {
        setQuickActionResult({
          type: "success",
          message: t("all_equipment_hex_id"),
        });
        setIsLocked(false);
        return;
      }

      let migratedCount = 0;
      for (const item of itemsToMigrate) {
        const newHexId = getUniqueHexID();
        const oldId = item.id;
        const equipmentData = { ...item };
        delete (equipmentData as any).id;

        await setDoc(doc(db, "equipment", newHexId), {
          ...equipmentData,
          lastUpdated: serverTimestamp(),
        });

        const recordsSnapshot = await getDocs(
          query(collection(db, "records"), where("equipmentId", "==", oldId)),
        );

        if (!recordsSnapshot.empty) {
          const recordBatch = writeBatch(db);
          recordsSnapshot.docs.forEach((recordDoc) => {
            recordBatch.update(recordDoc.ref, { equipmentId: newHexId });
          });
          await recordBatch.commit();
        }

        await deleteDoc(doc(db, "equipment", oldId));
        migratedCount++;
      }

      void logAuditAction(
        "遷移裝備編號 Migrate Equipment IDs",
        "EQUIPMENT_MIGRATE",
        "裝備編號遷移",
        `成功遷移: ${migratedCount} 件`,
      );
      setQuickActionResult({
        type: "success",
        message: `成功遷移 ${migratedCount} 件裝備 ID`,
      });
    } catch (error) {
      console.error("Migration error:", error);
      setQuickActionResult({
        type: "error",
        message: "遷移失敗，請檢查權限及網絡",
      });
    } finally {
      setIsLocked(false);
    }
  };

  const executeImport = async (toAdd: any[], toUpdate: any[]) => {
    setIsImporting(true);
    try {
      let importedCount = 0;
      let updatedCount = 0;

      for (const item of toAdd) {
        const hexId = getUniqueHexID();
        await setDoc(doc(db, "equipment", hexId), {
          ...item,
          status: "available",
          lastUpdated: serverTimestamp(),
        });
        importedCount++;
      }

      for (const item of toUpdate) {
        const { id, ...data } = item;
        await updateDoc(doc(db, "equipment", id), {
          ...data,
          lastUpdated: serverTimestamp(),
        });
        updatedCount++;
      }

      void logAuditAction(
        "批次匯入裝備 Batch Import Equipment",
        "EQUIPMENT_IMPORT",
        "裝備 CSV 匯入",
        `新增: ${importedCount} 件, 更新: ${updatedCount} 件`,
      );
      setQuickActionResult({
        type: "success",
        message: `匯入完成！\n新增: ${importedCount} 件\n更新: ${updatedCount} 件`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "equipment");
    } finally {
      setIsImporting(false);
      setShowImportConfirm(false);
      setPendingImport(null);
    }
  };

  const handleImportCSV = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        try {
          const toAdd: any[] = [];
          const toUpdate: any[] = [];

          for (const row of results.data as any[]) {
            const name = row["名稱"];
            const category = row["類別"];
            const equipmentCode = row["裝備編號"];
            const purchaseDate = row["購入日期"];

            if (!name || !equipmentCode) continue;

            const existingItem = equipment.find(
              (e) => e.equipmentCode === equipmentCode,
            );

            if (existingItem) {
              toUpdate.push({
                id: existingItem.id,
                name,
                category: category || existingItem.category,
                equipmentCode,
                purchaseDate: purchaseDate || existingItem.purchaseDate,
              });
            } else {
              toAdd.push({
                name,
                category: category || "其他",
                equipmentCode,
                purchaseDate: purchaseDate || null,
              });
            }
          }

          if (toUpdate.length > 0) {
            setPendingImport({ toAdd, toUpdate });
            setShowImportConfirm(true);
          } else if (toAdd.length > 0) {
            await executeImport(toAdd, []);
          } else {
            setQuickActionResult({
              type: "error",
              message: "CSV 檔案中沒有有效的裝備資料",
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, "equipment");
          setQuickActionResult({
            type: "error",
            message: "解析 CSV 檔案失敗。",
          });
        } finally {
          setIsImporting(false);
          if (event.target) event.target.value = "";
        }
      },
      error: (error) => {
        console.error("CSV Parsing Error:", error);
        setQuickActionResult({ type: "error", message: t("csv_parse_failed") });
        setIsImporting(false);
      },
    });
  };

  const handlePrintQr = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const qrElements = document.querySelectorAll(".qr-to-print");
    let qrHtml = "";

    const processQr = async () => {
      for (let i = 0; i < qrElements.length; i++) {
        const el = qrElements[i];
        const svg = el.querySelector("svg");
        if (svg) {
          const svgData = new XMLSerializer().serializeToString(svg);
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          const img = new Image();

          await new Promise((resolve) => {
            img.onload = () => {
              canvas.width = img.width * 2;
              canvas.height = img.height * 2;
              ctx?.scale(2, 2);
              ctx?.drawImage(img, 0, 0);
              const pngData = canvas.toDataURL("image/png");
              qrHtml += `
                <div style="display: inline-block; margin: 15px; text-align: center; border: 2px solid #141414; padding: 15px; font-family: 'Courier New', Courier, monospace; width: 180px; background: white;">
                  <img src="${pngData}" width="150" height="150" style="display: block; margin: 0 auto;" />
                  <div style="margin-top: 10px; font-weight: 900; text-transform: uppercase; font-size: 14px; border-top: 2px solid #141414; padding-top: 8px;">${escapeHtml(qrData[i].name)}</div>
                  <div style="font-size: 10px; color: #666; margin-top: 4px;">${escapeHtml(qrData[i].code)}</div>
                </div>
              `;
              resolve(null);
            };
            img.src =
              "data:image/svg+xml;base64," +
              btoa(unescape(encodeURIComponent(svgData)));
          });
        }
      }

      printWindow.document.write(`
        <html>
          <head>
            <title>Equipment QR Codes</title>
            <style>
              body { margin: 0; padding: 20px; background: #f0f0f0; }
              @media print {
                body { background: white; padding: 0; }
                .no-print { display: none; }
              }
              .container { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }
            </style>
          </head>
          <body>
            <div class="no-print" style="text-align: center; margin-bottom: 20px;">
              <button onclick="window.print()" style="padding: 10px 20px; font-weight: bold; cursor: pointer;">列印 QR Codes</button>
            </div>
            <div class="container">
              ${qrHtml}
            </div>
          </body>
        </html>
      `);
      printWindow.document.close();
    };

    void processQr();
  };

  const handleBorrow = async (item: Equipment): Promise<boolean> => {
    if (!user || !userProfile) return false;
    if (!checkRateLimit()) return false;

    if (
      !borrowContext.rank ||
      !borrowContext.memberNumber ||
      !borrowContext.dutyMatter
    ) {
      setQuickActionResult({
        type: "error",
        message: t("fill_borrow_info_error"),
      });
      setActiveTab("borrow");
      return false;
    }

    const borrowerUser = await resolveMemberByRankAndNumber(
      borrowContext.rank,
      borrowContext.memberNumber,
    );
    if (!borrowerUser) return false;

    try {
      const cleanBorrowRank = borrowerUser.rank;
      const cleanBorrowMemberNo = borrowerUser.memberNumber;
      const borrowerName = borrowerUser.displayName || "Unknown User";
      const borrowerId = borrowerUser.uid || user.uid;
      const capturedDutyDate = borrowContext.dutyDate;
      const capturedDutyMatter = borrowContext.dutyMatter;

      await addDoc(collection(db, "records"), {
        equipmentId: item.id,
        equipmentName: item.name,
        borrowerId,
        borrowerName,
        borrowDate: serverTimestamp(),
        status: "borrowed",
        rank: cleanBorrowRank,
        memberNumber: cleanBorrowMemberNo,
        dutyDate: capturedDutyDate,
        dutyMatter: capturedDutyMatter,
      });

      await updateDoc(doc(db, "equipment", item.id), {
        status: "borrowed",
        currentBorrowerId: borrowerId,
        currentBorrowerName: borrowerName,
        currentBorrowerRank: cleanBorrowRank,
        currentBorrowerMemberNumber: cleanBorrowMemberNo,
        currentBorrowerDutyDate: capturedDutyDate,
        currentBorrowerDutyMatter: capturedDutyMatter,
        lastUpdated: serverTimestamp(),
      });

      void sendTelegramEvent("borrow", {
        applicant: `${borrowerName} - ${cleanBorrowRank} ${cleanBorrowMemberNo}`,
        equipmentName: item.name,
        dutyDate: capturedDutyDate || "N/A",
        dutyMatter: capturedDutyMatter || "N/A",
      });

      void logAuditAction(
        t("borrow_equipment_action"),
        item.id,
        item.name,
        `${t("borrower")}: ${borrowerName} (${cleanBorrowRank} ${cleanBorrowMemberNo})`,
      );

      if (scannedItem?.id === item.id) {
        setScannedItem(null);
      }
      setBorrowContext({
        rank: "",
        memberNumber: "",
        dutyDate: format(new Date(), "yyyy-MM-dd"),
        dutyMatter: "",
      });
      const borrowSuccessMsg = t("borrow_success_item", { name: item.name });
      setQuickActionResult({ type: "success", message: borrowSuccessMsg });

      void sendEquipmentResultEmail(
        {
          actionType: "borrow",
          actorUid: borrowerId,
          actorName: borrowerName,
          actorRank: cleanBorrowRank,
          actorMemberNumber: cleanBorrowMemberNo,
          items: [
            {
              id: item.id,
              name: item.name,
              equipmentCode: item.equipmentCode || item.id,
            },
          ],
          dutyDate: capturedDutyDate,
          dutyMatter: capturedDutyMatter,
          resultingStatus: "borrowed",
        },
        borrowSuccessMsg,
      );
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `equipment/${item.id}`);
      setQuickActionResult({ type: "error", message: t("borrow_failed") });
      return false;
    }
  };

  const handleReturn = async (item: Equipment): Promise<boolean> => {
    if (!user) return false;
    if (!checkRateLimit()) return false;

    if (!returnContext.rank || !returnContext.memberNumber) {
      setQuickActionResult({
        type: "error",
        message: t("fill_returner_info_error"),
      });
      return false;
    }

    const returnerUser = await resolveMemberByRankAndNumber(
      returnContext.rank,
      returnContext.memberNumber,
    );
    if (!returnerUser) return false;

    try {
      const batch = writeBatch(db);
      const rDate = returnContext.returnDate
        ? Timestamp.fromDate(
            new Date(
              returnContext.returnDate +
                "T" +
                new Date().toTimeString().split(" ")[0],
            ),
          )
        : serverTimestamp();

      const activeRecord = records.find(
        (r) => r.equipmentId === item.id && r.status === "borrowed",
      );
      if (activeRecord) {
        batch.update(doc(db, "records", activeRecord.id), {
          returnDate: rDate,
          status: "returned",
        });
      }

      const needsMaintenance = checkMaintenanceNeeded(item.accessories);
      batch.update(doc(db, "equipment", item.id), {
        status: needsMaintenance ? "maintenance" : "available",
        currentBorrowerId: null,
        currentBorrowerName: null,
        currentBorrowerRank: null,
        currentBorrowerMemberNumber: null,
        currentBorrowerDutyDate: null,
        currentBorrowerDutyMatter: null,
        lastUpdated: serverTimestamp(),
      });

      await batch.commit();

      void logAuditAction(
        t("return_equipment_action"),
        item.id,
        item.name,
        `${t("returner")}: ${returnContext.rank.toUpperCase()} ${returnContext.memberNumber}`,
      );

      void sendTelegramEvent("return", {
        returner: `${item.currentBorrowerName || t("unknown")} - ${(item.currentBorrowerRank || "").toUpperCase()} ${item.currentBorrowerMemberNumber || ""}`.trim(),
        equipmentName: item.name,
        returnDate: formatDateTime(new Date()),
      });

      const cleanReturnRank = returnerUser.rank;
      const cleanReturnMemberNo = returnerUser.memberNumber;
      const capturedReturnDate =
        returnContext.returnDate || new Date().toISOString().split("T")[0];
      const returnerName =
        returnerUser.displayName ||
        item.currentBorrowerName ||
        `${cleanReturnRank} ${cleanReturnMemberNo}`;

      if (scannedItem?.id === item.id) {
        setScannedItem(null);
      }
      setSelectedItemForAction(null);
      setReturnContext({
        rank: "",
        memberNumber: "",
        returnDate: new Date().toISOString().split("T")[0],
      });
      const returnSuccessMsg = t("return_success_item", { name: item.name });
      setQuickActionResult({ type: "success", message: returnSuccessMsg });

      void sendEquipmentResultEmail(
        {
          actionType: "return",
          actorUid: returnerUser.uid,
          actorName: returnerName,
          actorRank: cleanReturnRank,
          actorMemberNumber: cleanReturnMemberNo,
          previousHolderUid: item.currentBorrowerId || undefined,
          previousHolderRank: item.currentBorrowerRank || undefined,
          previousHolderMemberNumber:
            item.currentBorrowerMemberNumber || undefined,
          items: [
            {
              id: item.id,
              name: item.name,
              equipmentCode: item.equipmentCode || item.id,
            },
          ],
          returnDate: capturedReturnDate,
          resultingStatus: needsMaintenance ? "maintenance" : "available",
        },
        returnSuccessMsg,
      );
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `equipment/${item.id}`);
      setQuickActionResult({ type: "error", message: t("return_failed") });
      return false;
    }
  };

  const handleExtend = async (record: BorrowRecord) => {
    if (!checkRateLimit()) return;

    if (!extendContext.rank || !extendContext.memberNumber) {
      setQuickActionResult({
        type: "error",
        message: "請先填寫申請人的階級及隊員編號",
      });
      return;
    }

    const extensionUser = await resolveMemberByRankAndNumber(
      extendContext.rank,
      extendContext.memberNumber,
    );
    if (!extensionUser) return;

    if (!extendContext.newDutyDate || !extendContext.newDutyMatter) {
      setQuickActionResult({
        type: "error",
        message: "請填寫新的值勤日期及事項以進行延長",
      });
      return;
    }

    try {
      const cleanExtendRank = extensionUser.rank;
      const cleanExtendMemberNo = extensionUser.memberNumber;
      const extensionName = extensionUser.displayName || record.borrowerName;
      const extensionId = extensionUser.uid || record.borrowerId;
      const capturedNewDutyDate = extendContext.newDutyDate;
      const capturedNewDutyMatter = extendContext.newDutyMatter;

      const batch = writeBatch(db);
      batch.update(doc(db, "records", record.id), {
        status: "extended",
        returnDate: serverTimestamp(),
        lastUpdated: serverTimestamp(),
      });

      const newRecordRef = doc(collection(db, "records"));
      batch.set(newRecordRef, {
        equipmentId: record.equipmentId,
        equipmentName: record.equipmentName,
        borrowerId: extensionId,
        borrowerName: extensionName,
        borrowDate: serverTimestamp(),
        status: "borrowed",
        rank: cleanExtendRank,
        memberNumber: cleanExtendMemberNo,
        dutyDate: capturedNewDutyDate,
        dutyMatter: capturedNewDutyMatter,
        isExtension: true,
        originalRecordId: record.id,
      });

      batch.update(doc(db, "equipment", record.equipmentId), {
        status: "borrowed",
        currentBorrowerId: extensionId,
        currentBorrowerName: extensionName,
        currentBorrowerDutyDate: capturedNewDutyDate,
        currentBorrowerDutyMatter: capturedNewDutyMatter,
        currentBorrowerRank: cleanExtendRank,
        currentBorrowerMemberNumber: cleanExtendMemberNo,
        lastUpdated: serverTimestamp(),
      });

      await batch.commit();

      const extendedEquip = equipment.find((e) => e.id === record.equipmentId);
      void logAuditAction(
        "延長借用 Extend",
        record.equipmentId,
        `${record.equipmentName} - ${extendedEquip?.equipmentCode || record.equipmentId}`,
        `申請人: ${extensionName} (${cleanExtendRank} ${cleanExtendMemberNo}) | 新值勤日期: ${capturedNewDutyDate} | 事項: ${capturedNewDutyMatter}`,
      );

      void sendTelegramEvent("extend", {
        applicant: `${extensionName} - ${cleanExtendRank} ${cleanExtendMemberNo}`,
        equipmentName: record.equipmentName,
        newDutyDate: capturedNewDutyDate || "N/A",
        newDutyMatter: capturedNewDutyMatter || "N/A",
      });

      setExtendContext({
        rank: "",
        memberNumber: "",
        newDutyDate: new Date().toISOString().split("T")[0],
        newDutyMatter: "",
      });
      const extendSuccessMsg = t("extension_success_msg", {
        name: record.equipmentName,
      });
      setQuickActionResult({ type: "success", message: extendSuccessMsg });

      void sendEquipmentResultEmail(
        {
          actionType: "extend",
          actorUid: extensionId,
          actorName: extensionName,
          actorRank: cleanExtendRank,
          actorMemberNumber: cleanExtendMemberNo,
          items: [
            {
              id: record.equipmentId,
              name: record.equipmentName,
              equipmentCode: extendedEquip?.equipmentCode || record.equipmentId,
            },
          ],
          dutyDate: capturedNewDutyDate,
          dutyMatter: capturedNewDutyMatter,
          resultingStatus: "borrowed",
        },
        extendSuccessMsg,
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `records/${record.id}`);
    }
  };

  const searchExchangeItems = () => {
    const { originalRank, originalMemberNumber } = exchangeContext;
    if (!originalRank || !originalMemberNumber) {
      setQuickActionResult({
        type: "error",
        message: t("enter_original_borrower_info"),
      });
      return;
    }

    const cleanOrigRank = originalRank.trim().toUpperCase();
    const cleanOrigMemberNo = originalMemberNumber.trim();

    const items = equipment.filter(
      (item) =>
        (item.currentBorrowerRank || "").trim().toUpperCase() ===
          cleanOrigRank &&
        (item.currentBorrowerMemberNumber || "").trim() === cleanOrigMemberNo &&
        item.status === "borrowed",
    );

    setExchangeOriginalBorrowerItems(items);
    setSelectedExchangeItems(items.map((i) => i.id));

    if (items.length === 0) {
      setQuickActionResult({
        type: "error",
        message: t("no_items_borrowed_found"),
      });
    } else {
      const firstItemWithDuty =
        items.find((i) => i.currentBorrowerDutyDate) || items[0];
      setExchangeContext((prev) => ({
        ...prev,
        dutyDate: firstItemWithDuty.currentBorrowerDutyDate || prev.dutyDate,
        dutyMatter:
          firstItemWithDuty.currentBorrowerDutyMatter || prev.dutyMatter,
      }));
    }
  };

  const handleExchange = async () => {
    if (!checkRateLimit()) return;

    if (selectedExchangeItems.length === 0) {
      setQuickActionResult({
        type: "error",
        message: t("select_exchange_items_error"),
      });
      return;
    }

    const { receiverRank, receiverMemberNumber, dutyDate, dutyMatter } =
      exchangeContext;
    if (!receiverRank || !receiverMemberNumber) {
      setQuickActionResult({
        type: "error",
        message: t("fill_receiver_info"),
      });
      return;
    }

    const cleanReceiverRank = (receiverRank || "").trim().toUpperCase();
    const cleanReceiverMemberNumber = (receiverMemberNumber || "").trim();

    const receiverUser = await resolveMemberByRankAndNumber(
      cleanReceiverRank,
      cleanReceiverMemberNumber,
    );
    if (!receiverUser) return;

    try {
      const batch = writeBatch(db);
      const now = serverTimestamp();

      const receiverId = receiverUser.uid || user?.uid || "unknown";
      const receiverName =
        (receiverUser.displayName || "").trim() ||
        `${cleanReceiverRank} ${cleanReceiverMemberNumber}`;

      for (const itemId of selectedExchangeItems) {
        const item = equipment.find((e) => e.id === itemId);
        if (!item) continue;

        const finalDutyDate =
          (dutyDate || "").trim() ||
          item.currentBorrowerDutyDate ||
          format(new Date(), "yyyy-MM-dd");
        const finalDutyMatter =
          (dutyMatter || "").trim() || item.currentBorrowerDutyMatter || "";

        const activeRecords = records.filter(
          (r) => r.equipmentId === item.id && r.status === "borrowed",
        );
        for (const activeRec of activeRecords) {
          batch.update(doc(db, "records", activeRec.id), {
            returnDate: now,
            status: "returned",
            lastUpdated: now,
          });
        }

        const newRecordRef = doc(collection(db, "records"));
        batch.set(newRecordRef, {
          equipmentId: item.id,
          equipmentName: item.name,
          borrowerId: receiverId,
          borrowerName: receiverName,
          borrowDate: now,
          status: "borrowed",
          rank: cleanReceiverRank,
          memberNumber: cleanReceiverMemberNumber,
          dutyDate: finalDutyDate,
          dutyMatter: finalDutyMatter,
          isExtension: false,
          isExchange: true,
          originalRecordId: activeRecords[0]?.id || null,
          lastUpdated: now,
        });

        batch.update(doc(db, "equipment", item.id), {
          status: "borrowed",
          currentBorrowerId: receiverId,
          currentBorrowerName: receiverName,
          currentBorrowerRank: cleanReceiverRank,
          currentBorrowerMemberNumber: cleanReceiverMemberNumber,
          currentBorrowerDutyDate: finalDutyDate,
          currentBorrowerDutyMatter: finalDutyMatter,
          lastUpdated: now,
        });
      }

      await batch.commit();

      for (const itemId of selectedExchangeItems) {
        const item = equipment.find((e) => e.id === itemId);
        if (item) {
          void logAuditAction(
            t("exchange_process") || "裝備交換",
            item.id,
            item.name,
            `${t("original_borrower") || "原借用人"}: ${(exchangeContext.originalRank || "").trim().toUpperCase()} ${(exchangeContext.originalMemberNumber || "").trim()} -> ${t("new_receiver") || "新接收人"}: ${receiverName} (${cleanReceiverRank} ${cleanReceiverMemberNumber})`,
          );
        }
      }

      const cleanOrigRank = (exchangeContext.originalRank || "")
        .trim()
        .toUpperCase();
      const cleanOrigMemberNo = (exchangeContext.originalMemberNumber || "")
        .trim();
      const originalBorrowerUser = users.find(
        (u) =>
          (u.rank || "").trim().toUpperCase() === cleanOrigRank &&
          (u.memberNumber || "").trim() === cleanOrigMemberNo,
      );
      const exchangedItemsPayload = selectedExchangeItems
        .map((id) => {
          const eq = equipment.find((e) => e.id === id);
          if (!eq) return null;
          return {
            id: eq.id,
            name: eq.name,
            equipmentCode: eq.equipmentCode || eq.id,
          };
        })
        .filter(
          (x): x is { id: string; name: string; equipmentCode: string } =>
            x !== null,
        );

      const firstExchangedEquip = equipment.find(
        (e) => e.id === selectedExchangeItems[0],
      );
      const resolvedExchangeDutyDate =
        (dutyDate || "").trim() ||
        firstExchangedEquip?.currentBorrowerDutyDate ||
        format(new Date(), "yyyy-MM-dd");
      const resolvedExchangeDutyMatter =
        (dutyMatter || "").trim() ||
        firstExchangedEquip?.currentBorrowerDutyMatter ||
        "";

      void sendTelegramEvent("exchange", {
        originalBorrower: `${cleanOrigRank} ${cleanOrigMemberNo}`.trim(),
        newReceiver:
          `${receiverName} - ${cleanReceiverRank} ${cleanReceiverMemberNumber}`.trim(),
        items: exchangedItemsPayload.map((it) => it.name),
        dutyDate: resolvedExchangeDutyDate || "N/A",
        dutyMatter: resolvedExchangeDutyMatter || "N/A",
      });

      const previousHolderDisplay = `${
        originalBorrowerUser?.displayName ||
        firstExchangedEquip?.currentBorrowerName
          ? `${originalBorrowerUser?.displayName || firstExchangedEquip?.currentBorrowerName} - `
          : ""
      }${cleanOrigRank} ${cleanOrigMemberNo}`.trim();

      setExchangeContext({
        originalRank: "",
        originalMemberNumber: "",
        receiverRank: "",
        receiverMemberNumber: "",
        dutyDate: new Date().toISOString().split("T")[0],
        dutyMatter: "",
      });
      setExchangeOriginalBorrowerItems([]);
      setSelectedExchangeItems([]);
      const exchangeSuccessMsg = t("exchange_success_msg");
      setQuickActionResult({ type: "success", message: exchangeSuccessMsg });

      if (exchangedItemsPayload.length > 0) {
        void sendEquipmentResultEmail(
          {
            actionType: "exchange",
            actorUid: receiverId,
            actorName: receiverName,
            actorRank: cleanReceiverRank,
            actorMemberNumber: cleanReceiverMemberNumber,
            previousHolder: previousHolderDisplay,
            previousHolderUid:
              firstExchangedEquip?.currentBorrowerId ||
              originalBorrowerUser?.uid ||
              undefined,
            previousHolderRank: cleanOrigRank,
            previousHolderMemberNumber: cleanOrigMemberNo,
            items: exchangedItemsPayload,
            dutyDate: resolvedExchangeDutyDate,
            dutyMatter: resolvedExchangeDutyMatter,
            resultingStatus: "borrowed",
          },
          exchangeSuccessMsg,
        );
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, "batch-exchange");
      setQuickActionResult({ type: "error", message: t("exchange_failed") });
    }
  };

  const deleteEquipment = async (id: string) => {
    if (userProfile?.role !== "admin") return;
    const item = equipment.find((e) => e.id === id);
    if (item) {
      setEquipmentToDelete(item);
      setShowDeleteConfirm(true);
    }
  };

  const confirmDeleteEquipment = async () => {
    if (!equipmentToDelete) return;
    try {
      await deleteDoc(doc(db, "equipment", equipmentToDelete.id));
      setQuickActionResult({
        type: "success",
        message: t("equipment_deleted"),
      });
      void logAuditAction(
        t("delete_equipment_action"),
        equipmentToDelete.id,
        equipmentToDelete.name,
      );
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `equipment/${equipmentToDelete.id}`,
      );
    } finally {
      setShowDeleteConfirm(false);
      setEquipmentToDelete(null);
    }
  };

  const addAccessory = () => {
    if (!accessoryInput.name.trim() || !accessoryInput.expiryDate) return;
    setNewEquipment({
      ...newEquipment,
      accessories: [
        ...newEquipment.accessories,
        {
          name: accessoryInput.name.trim(),
          expiryDate: accessoryInput.expiryDate,
        },
      ],
    });
    setAccessoryInput({ name: "", expiryDate: "" });
  };

  const removeAccessory = (index: number) => {
    setNewEquipment({
      ...newEquipment,
      accessories: newEquipment.accessories.filter((_, i) => i !== index),
    });
  };

  const addEditAccessory = () => {
    if (
      !editingEquipment ||
      !editAccessoryInput.name.trim() ||
      !editAccessoryInput.expiryDate
    )
      return;
    setEditingEquipment({
      ...editingEquipment,
      accessories: [
        ...(editingEquipment.accessories || []),
        {
          name: editAccessoryInput.name.trim(),
          expiryDate: editAccessoryInput.expiryDate,
        },
      ],
    });
    setEditAccessoryInput({ name: "", expiryDate: "" });
  };

  const removeEditAccessory = (index: number) => {
    if (!editingEquipment) return;
    setEditingEquipment({
      ...editingEquipment,
      accessories: (editingEquipment.accessories || []).filter(
        (_, i) => i !== index,
      ),
    });
  };

  const handleAddEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !newEquipment.name ||
      !newEquipment.category ||
      !newEquipment.equipmentCode
    )
      return;

    try {
      const hexId = getUniqueHexID();
      const needsMaintenance = checkMaintenanceNeeded(newEquipment.accessories);
      await setDoc(doc(db, "equipment", hexId), {
        name: newEquipment.name,
        category: newEquipment.category,
        equipmentCode: newEquipment.equipmentCode,
        purchaseDate: newEquipment.purchaseDate || null,
        accessories:
          newEquipment.accessories.length > 0 ? newEquipment.accessories : null,
        status: needsMaintenance ? "maintenance" : "available",
        lastUpdated: serverTimestamp(),
      });
      setNewEquipment({
        name: "",
        category: "",
        equipmentCode: "",
        purchaseDate: "",
        accessories: [],
      });
      setAccessoryInput({ name: "", expiryDate: "" });
      setShowAddModal(false);

      setQrData([{ name: newEquipment.name, code: hexId }]);
      setShowQrModal(true);

      void logAuditAction(t("add_equipment_action"), hexId, newEquipment.name);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "equipment");
    }
  };

  const handleUpdateEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !editingEquipment ||
      !editingEquipment.name ||
      !editingEquipment.category ||
      !editingEquipment.equipmentCode
    )
      return;

    try {
      const updateData: any = {
        name: editingEquipment.name,
        category: editingEquipment.category,
        equipmentCode: editingEquipment.equipmentCode,
        purchaseDate: editingEquipment.purchaseDate || null,
        accessories:
          editingEquipment.accessories &&
          editingEquipment.accessories.length > 0
            ? editingEquipment.accessories
            : null,
        status:
          editingEquipment.status !== "borrowed" &&
          checkMaintenanceNeeded(editingEquipment.accessories)
            ? "maintenance"
            : editingEquipment.status,
        lastUpdated: serverTimestamp(),
      };

      if (editingEquipment.status === "available") {
        updateData.currentBorrowerId = null;
        updateData.currentBorrowerName = null;
        updateData.currentBorrowerRank = null;
        updateData.currentBorrowerMemberNumber = null;
      }

      await updateDoc(doc(db, "equipment", editingEquipment.id), updateData);
      setShowEditModal(false);
      setEditingEquipment(null);
      setEditAccessoryInput({ name: "", expiryDate: "" });

      void logAuditAction(
        t("update_equipment_action"),
        editingEquipment.id,
        editingEquipment.name,
      );
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `equipment/${editingEquipment.id}`,
      );
    }
  };

  const filteredEquipment = useMemo(
    () =>
      equipment.filter((item) => {
        const q = searchTerm.toLowerCase();
        const matchesSearch =
          item.name.toLowerCase().includes(q) ||
          item.equipmentCode.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          (item.currentBorrowerName || "").toLowerCase().includes(q) ||
          (item.currentBorrowerMemberNumber || "").toLowerCase().includes(q);
        const matchesCategory =
          filterCategory === "All" || item.category === filterCategory;
        const matchesStatus =
          filterStatus === "All" || item.status === filterStatus;
        return matchesSearch && matchesCategory && matchesStatus;
      }),
    [equipment, searchTerm, filterCategory, filterStatus],
  );

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(equipment.map((item) => item.category)))],
    [equipment],
  );

  return {
    searchTerm,
    setSearchTerm,
    filterCategory,
    setFilterCategory,
    filterStatus,
    setFilterStatus,
    filteredEquipment,
    categories,
    showAddModal,
    setShowAddModal,
    showEditModal,
    setShowEditModal,
    showQrModal,
    setShowQrModal,
    qrData,
    setQrData,
    newEquipment,
    setNewEquipment,
    accessoryInput,
    setAccessoryInput,
    editingEquipment,
    setEditingEquipment,
    editAccessoryInput,
    setEditAccessoryInput,
    isImporting,
    setIsImporting,
    isSendingTelegramBorrowed,
    activeMenuId,
    setActiveMenuId,
    isLocked,
    setIsLocked,
    lockMessage,
    showDeleteRecordConfirm,
    setShowDeleteRecordConfirm,
    recordToDelete,
    setRecordToDelete,
    scannedItem,
    setScannedItem,
    selectedItemForAction,
    setSelectedItemForAction,
    extendContext,
    setExtendContext,
    borrowContext,
    setBorrowContext,
    returnContext,
    setReturnContext,
    exchangeContext,
    setExchangeContext,
    exchangeOriginalBorrowerItems,
    selectedExchangeItems,
    setSelectedExchangeItems,
    showDeleteConfirm,
    setShowDeleteConfirm,
    equipmentToDelete,
    setEquipmentToDelete,
    pendingImport,
    setPendingImport,
    showImportConfirm,
    setShowImportConfirm,
    calculateDaysUntilReturn,
    getCurrentlyBorrowedItems,
    handleExportBorrowedListToTelegram,
    handleDeleteRecord,
    confirmDeleteRecord,
    handleBatchImport,
    handleBatchQrCodes,
    handleMigrateEquipmentIDs,
    handleImportCSV,
    executeImport,
    handlePrintQr,
    handleBorrow,
    handleReturn,
    handleExtend,
    searchExchangeItems,
    handleExchange,
    deleteEquipment,
    confirmDeleteEquipment,
    addAccessory,
    removeAccessory,
    addEditAccessory,
    removeEditAccessory,
    handleAddEquipment,
    handleUpdateEquipment,
  };
}
