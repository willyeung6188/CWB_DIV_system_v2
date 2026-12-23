import { useEffect, useRef, useState } from "react";
import type React from "react";
import type { User } from "firebase/auth";
import type SignatureCanvasType from "react-signature-canvas";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { format } from "date-fns";
import { auth, db } from "../firebase";
import { DEFAULT_VOUCHER_RECIPIENT_EMAIL } from "../config/systemConfig";
import { getCategoryByRank } from "../data/uniformCatalog";
import { handleFirestoreError, OperationType } from "../lib/firestoreError";
import { sendTelegramEvent } from "../lib/telegram";
import { formatDateTime } from "../utils/equipmentHelpers";
import type { MemberUniformSummary } from "../utils/uniformHoldings";
import type { ToastPayload } from "../components/ToastNotification";
import type {
  UniformCategory,
  UniformItem,
  UniformRecord,
  UniformRecordItem,
  UserProfile,
} from "../types";

export interface UseUniformActionsOptions {
  user: User | null;
  userProfile: UserProfile | null;
  users: UserProfile[];
  uniformItems: UniformItem[];
  uniformRecords: UniformRecord[];
  showAddUniformModal: boolean;
  setShowAddUniformModal: (open: boolean) => void;
  showUniformVoucherModal: boolean;
  setShowUniformVoucherModal: (open: boolean) => void;
  showSignatureModal: boolean;
  setShowSignatureModal: (open: boolean) => void;
  setActiveTab: (tab: any) => void;
  setQuickActionResult: (payload: Omit<ToastPayload, "id"> | null) => void;
  logAuditAction: (
    action: string,
    targetId: string,
    targetName: string,
    details?: string,
  ) => void | Promise<void>;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

export function useUniformActions({
  user,
  userProfile,
  users,
  uniformItems,
  uniformRecords,
  showAddUniformModal,
  setShowAddUniformModal,
  showUniformVoucherModal,
  setShowUniformVoucherModal,
  showSignatureModal,
  setShowSignatureModal,
  setActiveTab,
  setQuickActionResult,
  logAuditAction,
  t,
}: UseUniformActionsOptions) {
  const [showMemberSelectModal, setShowMemberSelectModal] = useState(false);
  const [uniformTransactionType, setUniformTransactionType] = useState<
    "issue" | "exchange" | "return" | "backorder" | "restock" | "reversal"
  >("issue");
  const [reversalOfRecordId, setReversalOfRecordId] = useState<string | null>(
    null,
  );
  const [selectedUniformRecord, setSelectedUniformRecord] =
    useState<UniformRecord | null>(null);
  const [backendGasConfigured, setBackendGasConfigured] = useState(false);

  const [isSubmittingPdf, setIsSubmittingPdf] = useState(false);
  const [isPrintingVoucher, setIsPrintingVoucher] = useState(false);
  const [isDownloadingHistoryPdf, setIsDownloadingHistoryPdf] = useState(false);
  const [signatureModalFeedback, setSignatureModalFeedback] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const [showVoucherPreview, setShowVoucherPreview] = useState(false);
  const [voucherPreviewMode, setVoucherPreviewMode] = useState<
    "single" | "history"
  >("single");
  const [voucherPreviewHtml, setVoucherPreviewHtml] = useState("");
  const [picSignatureData, setPicSignatureData] = useState<string | null>(null);
  const [memberSignatureData, setMemberSignatureData] = useState<string | null>(
    null,
  );

  const [recipientEmailInput, setRecipientEmailInput] = useState<string>("");
  const picSigPad = useRef<SignatureCanvasType>(null);
  const memberSigPad = useRef<SignatureCanvasType>(null);

  const [uniformVoucherState, setUniformVoucherState] = useState({
    rank: "",
    name: "",
    memberNo: "",
    division: "Causeway Bay Division",
    gender: "Male(男)",
    items: {} as Record<
      string,
      {
        quantity: number;
        pending?: number;
        loaned?: number;
        remarks?: string;
        size?: string;
        isOOS?: boolean;
      }
    >,
    generalRemarks: "",
  });

  const [newUniformItem, setNewUniformItem] = useState({
    name: "",
    category: "Member" as UniformCategory,
    stock: 0,
    unit: "pc",
    hasSize: false,
    sizeOptions: [] as string[],
  });
  const [editingUniformItem, setEditingUniformItem] =
    useState<UniformItem | null>(null);
  const [uniformHistorySearch, setUniformHistorySearch] = useState("");
  const [uniformItemSearches, setUniformItemSearches] = useState<
    Record<string, string>
  >({});

  // Wipe any legacy browser-cached GAS URL on startup
  useEffect(() => {
    localStorage.removeItem("VITE_GAS_URL_TEMP");
  }, []);

  useEffect(() => {
    if (!showSignatureModal || userProfile?.role !== "admin") return;
    let cancelled = false;
    (async () => {
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) return;
        const resp = await fetch("/api/uniform/gas-status", {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (resp.ok) {
          const data = await resp.json().catch(() => ({}));
          if (!cancelled) setBackendGasConfigured(Boolean(data?.configured));
        }
      } catch {
        if (!cancelled) setBackendGasConfigured(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showSignatureModal, userProfile?.role]);

  // Reset modal feedback when modal opens/closes
  useEffect(() => {
    if (!showSignatureModal) {
      setSignatureModalFeedback(null);
      setShowVoucherPreview(false);
      setVoucherPreviewMode("single");
      setVoucherPreviewHtml("");
    }
  }, [showSignatureModal]);

  const getUserRelatedUniformRecords = async (
    record: UniformRecord,
  ): Promise<UniformRecord[]> => {
    let allRecords: UniformRecord[] = uniformRecords;

    if (!allRecords || allRecords.length === 0) {
      try {
        const snap = await getDocs(
          query(collection(db, "uniform_records"), orderBy("timestamp", "desc")),
        );
        allRecords = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ...data,
            timestamp:
              data.timestamp instanceof Timestamp
                ? data.timestamp.toDate().toISOString()
                : data.timestamp,
          } as UniformRecord;
        });
      } catch (e) {
        console.warn("Error fetching uniform_records from Firestore:", e);
      }
    }

    const targetMemberNo = (record?.userMemberNo || "").trim().toLowerCase();
    const targetUserId = (record?.userId || "").trim();
    const targetUserName = (record?.userName || "").trim().toLowerCase();

    const matched = (allRecords || []).filter((r) => {
      const rMemberNo = (r?.userMemberNo || "").trim().toLowerCase();
      const rUserId = (r?.userId || "").trim();
      const rUserName = (r?.userName || "").trim().toLowerCase();

      if (targetMemberNo && rMemberNo && targetMemberNo === rMemberNo)
        return true;
      if (
        targetUserId &&
        rUserId &&
        targetUserId !== "guest-provided" &&
        targetUserId !== "guest" &&
        targetUserId === rUserId
      )
        return true;
      if (targetUserName && rUserName && targetUserName === rUserName)
        return true;
      return false;
    });

    if (record && !matched.some((r) => r.id === record.id)) {
      matched.unshift(record);
    }

    matched.sort((a, b) => {
      const tA = a.timestamp ? new Date(a.timestamp).getTime() : 0;
      const tB = b.timestamp ? new Date(b.timestamp).getTime() : 0;
      return tB - tA;
    });

    return matched;
  };

  // Build isolated live preview HTML inside Signature Modal when expanded
  useEffect(() => {
    if (!showSignatureModal || !showVoucherPreview || !selectedUniformRecord)
      return;
    let cancelled = false;

    (async () => {
      try {
        const templates = await import("../utils/uniformPdfTemplates");
        let bodyContent = "";
        let title = "Voucher Preview";

        if (voucherPreviewMode === "history") {
          const userRecords = await getUserRelatedUniformRecords(
            selectedUniformRecord,
          );
          bodyContent = templates.generateMemberHistoryHTML(
            selectedUniformRecord,
            userRecords,
            picSignatureData || undefined,
            memberSignatureData || undefined,
            t,
          );
          title = `Member Uniform Statement - ${selectedUniformRecord.userName || "Member"}`;
        } else {
          bodyContent = templates.generateSingleRecordVoucherHTML(
            selectedUniformRecord,
            picSignatureData || undefined,
            memberSignatureData || undefined,
            t,
          );
          title = `Uniform Voucher - ${selectedUniformRecord.userName || "Member"}`;
        }

        if (!cancelled) {
          setVoucherPreviewHtml(
            templates.buildFullVoucherHtmlDocument(title, bodyContent),
          );
        }
      } catch (err) {
        console.error("Failed to build voucher preview:", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    showSignatureModal,
    showVoucherPreview,
    voucherPreviewMode,
    selectedUniformRecord,
    picSignatureData,
    memberSignatureData,
    t,
  ]);

  const buildVoucherRecipientEmails = (extraEmails: string): string => {
    const seen = new Set<string>([
      DEFAULT_VOUCHER_RECIPIENT_EMAIL.toLowerCase(),
    ]);
    const extras = extraEmails
      .split(/[,;]/)
      .map((entry) => entry.trim())
      .filter((entry) => {
        if (!entry) return false;
        const lower = entry.toLowerCase();
        if (seen.has(lower)) return false;
        seen.add(lower);
        return true;
      });
    return [DEFAULT_VOUCHER_RECIPIENT_EMAIL, ...extras].join(", ");
  };

  useEffect(() => {
    if (selectedUniformRecord) {
      const targetUser = users.find(
        (u) =>
          (selectedUniformRecord.userId &&
            u.uid === selectedUniformRecord.userId) ||
          (selectedUniformRecord.userMemberNo &&
            u.memberNumber === selectedUniformRecord.userMemberNo) ||
          (selectedUniformRecord.userName &&
            u.displayName?.trim().toLowerCase() ===
              selectedUniformRecord.userName.trim().toLowerCase()),
      );
      const memberEmail = (targetUser?.email || "").trim();
      setRecipientEmailInput(
        memberEmail.toLowerCase() ===
          DEFAULT_VOUCHER_RECIPIENT_EMAIL.toLowerCase()
          ? ""
          : memberEmail,
      );
    }
  }, [selectedUniformRecord, users, user, userProfile]);

  const handleExportUniformHistoryPDF = async () => {
    const filteredRecords = uniformRecords.filter(
      (record) =>
        !uniformHistorySearch ||
        record.userName
          ?.toLowerCase()
          .includes(uniformHistorySearch.toLowerCase()) ||
        record.userMemberNo
          ?.toLowerCase()
          .includes(uniformHistorySearch.toLowerCase()),
    );
    const { printAllUniformRecordsReport } = await import(
      "../utils/uniformPdfTemplates"
    );
    await printAllUniformRecordsReport(filteredRecords, t, (msg) => {
      setQuickActionResult({ type: "error", message: msg });
    });
  };

  const handleReverseUniformRecord = (record: UniformRecord) => {
    if (record.isReversed) {
      setQuickActionResult({
        type: "error",
        message: t("already_reversed"),
      });
      return;
    }
    if (record.transactionType === "reversal") {
      setQuickActionResult({
        type: "error",
        message: t("reversal_cannot_be_reversed"),
      });
      return;
    }

    const negatedItems: Record<
      string,
      {
        quantity: number;
        pending?: number;
        loaned?: number;
        remarks?: string;
        size?: string;
      }
    > = {};

    record.items.forEach((item) => {
      negatedItems[item.itemId] = {
        quantity: -item.quantity,
        pending: item.secondaryQuantity ? -item.secondaryQuantity : 0,
        loaned: item.loanedQuantity ? -item.loanedQuantity : 0,
        remarks: `[${t("reversal_of", { id: record.id })}]`,
        size: item.size,
      };
    });

    setUniformVoucherState({
      rank: (record.userRank || "").toUpperCase(),
      name: record.userName || "",
      memberNo: record.userMemberNo || "",
      division: record.userDivision || "Causeway Bay Division",
      gender: record.userGender || "Male(男)",
      items: negatedItems,
      generalRemarks:
        `[${t("reversal_status")}] ${t("reversal_against", { id: record.id })} ` +
        (record.remarks || ""),
    });

    setUniformTransactionType("reversal");
    setReversalOfRecordId(record.id || null);
    setShowUniformVoucherModal(true);
  };

  const normalizeVoucherGender = (gender?: string): "Male" | "Female" => {
    const g = (gender || "").toLowerCase();
    return g.includes("female") || g.includes("女") ? "Female" : "Male";
  };

  const handlePrefillRestockFromHistory = (payload: {
    record: UniformRecord;
    itemId: string;
    itemName: string;
    size?: string;
    pendingOffset: number;
    loanedOffset: number;
  }) => {
    const { record, itemId, itemName, size, pendingOffset, loanedOffset } =
      payload;
    const matchedItem =
      uniformItems.find((i) => itemId && i.id === itemId) ||
      uniformItems.find((i) => itemName && i.name === itemName);
    if (!matchedItem) {
      setQuickActionResult({
        type: "error",
        message: `找不到對應的制服項目：${itemName || itemId}`,
      });
      return;
    }

    const cleanSize = size && size !== "-" && size !== "N/A" ? size : "";

    setUniformTransactionType("restock");
    setReversalOfRecordId(null);
    setUniformItemSearches({});
    setUniformVoucherState({
      rank: (record.userRank || "").toUpperCase(),
      name: record.userName || "",
      memberNo: record.userMemberNo || "",
      division: record.userDivision || "Causeway Bay Division",
      gender: normalizeVoucherGender(record.userGender),
      items: {
        [matchedItem.id]: {
          quantity: 0,
          pending: pendingOffset,
          loaned: loanedOffset,
          size: cleanSize,
          remarks: "補貨／清數",
          isOOS: false,
        },
      },
      generalRemarks: `由制服紀錄帶入補貨／清數：${matchedItem.name}${cleanSize ? ` (${cleanSize})` : ""}`,
    });
    setActiveTab("uniforms");
    setQuickActionResult({
      type: "info",
      message: t("uh_prefill_restock_notice", {
        name: record.userName || "-",
        item: `${matchedItem.name}${cleanSize ? ` (${cleanSize})` : ""}`,
      }),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handlePrefillDischargeReturn = (summary: MemberUniformSummary) => {
    const returnable = summary.holdings.filter(
      (h) => h.netQty > 0 && !h.nonReturnable,
    );
    const skippedNonReturnable = summary.holdings.filter(
      (h) => h.netQty > 0 && h.nonReturnable,
    );

    if (returnable.length === 0) {
      setQuickActionResult({
        type: "info",
        message:
          skippedNonReturnable.length > 0
            ? t("uh_discharge_skipped_non_returnable", {
                items: skippedNonReturnable.map((h) => h.itemName).join(", "),
              })
            : t("uh_no_member_holdings"),
      });
      return;
    }

    const nextItems: Record<
      string,
      {
        quantity: number;
        pending?: number;
        loaned?: number;
        remarks?: string;
        size?: string;
        isOOS?: boolean;
      }
    > = {};

    const unresolved: string[] = [];

    returnable.forEach((h) => {
      const matched =
        uniformItems.find((i) => h.itemId && i.id === h.itemId) ||
        uniformItems.find((i) => h.itemName && i.name === h.itemName);
      if (!matched) {
        unresolved.push(h.itemName);
        return;
      }

      const cleanSize =
        h.size && h.size !== "-" && h.size !== "N/A" ? h.size : "";
      const existing = nextItems[matched.id];
      if (!existing) {
        nextItems[matched.id] = {
          quantity: h.netQty,
          pending: 0,
          loaned: 0,
          size: cleanSize,
          remarks: "退隊歸還清點",
          isOOS: false,
        };
      } else {
        existing.quantity += h.netQty;
        const sizeLabel = cleanSize
          ? `${cleanSize} x${h.netQty}`
          : `x${h.netQty}`;
        existing.remarks = existing.remarks
          ? `${existing.remarks}; ${sizeLabel}`
          : sizeLabel;
      }
    });

    const prefilledCount = Object.keys(nextItems).length;
    if (prefilledCount === 0) {
      setQuickActionResult({
        type: "error",
        message: `找不到對應的制服目錄項目：${unresolved.join(", ")}`,
      });
      return;
    }

    setUniformTransactionType("return");
    setReversalOfRecordId(null);
    setUniformItemSearches({});
    setUniformVoucherState({
      rank: (summary.userRank || "").toUpperCase(),
      name: summary.userName || "",
      memberNo: summary.userMemberNo || "",
      division: summary.userDivision || "Causeway Bay Division",
      gender: normalizeVoucherGender(summary.userGender),
      items: nextItems,
      generalRemarks: "退隊歸還清點",
    });
    setActiveTab("uniforms");

    const noticeParts = [
      t("uh_discharge_return_notice", {
        name: summary.userName || "-",
        count: prefilledCount,
      }),
    ];
    if (skippedNonReturnable.length > 0) {
      noticeParts.push(
        t("uh_discharge_skipped_non_returnable", {
          items: skippedNonReturnable.map((h) => h.itemName).join(", "),
        }),
      );
    }
    if (summary.totalPendingQty > 0 || summary.totalLoanedQty > 0) {
      noticeParts.push(
        t("uh_discharge_pending_loaned_warning", {
          pending: summary.totalPendingQty,
          loaned: summary.totalLoanedQty,
        }),
      );
    }

    setQuickActionResult({
      type: "info",
      message: noticeParts.join(" "),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const downloadGeneratedPdf = (blob: Blob, pdf: any, fileName: string) => {
    try {
      const downloadUrl = URL.createObjectURL(blob);
      const downloadLink = document.createElement("a");
      downloadLink.href = downloadUrl;
      downloadLink.download = fileName;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      setTimeout(() => {
        if (document.body.contains(downloadLink)) {
          document.body.removeChild(downloadLink);
        }
        URL.revokeObjectURL(downloadUrl);
      }, 3000);
    } catch (dlErr) {
      console.warn("Direct link download failed, fallback to pdf.save:", dlErr);
      pdf.save(fileName);
    }
  };

  const handleExportSingleRecordPDF = async (
    record: UniformRecord,
    picSig?: string,
    memberSig?: string,
  ) => {
    setIsPrintingVoucher(true);
    setSignatureModalFeedback(null);
    try {
      const { printSingleRecordVoucher } = await import(
        "../utils/uniformPdfTemplates"
      );
      await printSingleRecordVoucher(record, picSig, memberSig, t, (msg) => {
        setSignatureModalFeedback({ type: "error", message: msg });
        setQuickActionResult({ type: "error", message: msg });
      });
    } catch (err: any) {
      const msg = err?.message || "列印當次紀錄憑證失敗";
      setSignatureModalFeedback({ type: "error", message: msg });
      setQuickActionResult({ type: "error", message: msg });
    } finally {
      setIsPrintingVoucher(false);
    }
  };

  const handleExportMemberHistoryPDF = async (
    record: UniformRecord,
    picSig?: string,
    memberSig?: string,
  ) => {
    setIsPrintingVoucher(true);
    setSignatureModalFeedback(null);
    try {
      const [userRecords, { printMemberHistoryVoucher }] = await Promise.all([
        getUserRelatedUniformRecords(record),
        import("../utils/uniformPdfTemplates"),
      ]);
      await printMemberHistoryVoucher(
        record,
        userRecords,
        picSig,
        memberSig,
        t,
        (msg) => {
          setSignatureModalFeedback({ type: "error", message: msg });
          setQuickActionResult({ type: "error", message: msg });
        },
      );
    } catch (err: any) {
      const msg = err?.message || "列印隊員完整往來歷史失敗";
      setSignatureModalFeedback({ type: "error", message: msg });
      setQuickActionResult({ type: "error", message: msg });
    } finally {
      setIsPrintingVoucher(false);
    }
  };

  const handleDownloadMemberHistoryPDF = async (
    record: UniformRecord,
    picSig?: string,
    memberSig?: string,
  ) => {
    setIsDownloadingHistoryPdf(true);
    setSignatureModalFeedback(null);
    try {
      const [userRecords, { createMemberHistoryPDF }] = await Promise.all([
        getUserRelatedUniformRecords(record),
        import("../utils/uniformPdfTemplates"),
      ]);
      const { pdf, blob, fileName } = await createMemberHistoryPDF(
        record,
        userRecords,
        picSig,
        memberSig,
        t,
      );
      downloadGeneratedPdf(blob, pdf, fileName);
      const successMsg = `已成功產生並下載隊員完整往來歷史 PDF【${fileName}】`;
      setSignatureModalFeedback({ type: "success", message: successMsg });
      setQuickActionResult({ type: "success", message: successMsg });
    } catch (err: any) {
      console.error("Error generating member history PDF:", err);
      const msg = `產生隊員完整歷史 PDF 失敗: ${err?.message || "發生未知錯誤"}`;
      setSignatureModalFeedback({ type: "error", message: msg });
      setQuickActionResult({ type: "error", message: msg });
    } finally {
      setIsDownloadingHistoryPdf(false);
    }
  };

  const generateRecordPDF = async (
    record: UniformRecord,
    picSig?: string,
    memberSig?: string,
  ): Promise<{
    base64: string;
    pdf: any;
    blob: Blob;
    fileName: string;
  }> => {
    const { createSingleRecordPDF } = await import(
      "../utils/uniformPdfTemplates"
    );
    return createSingleRecordPDF(record, picSig, memberSig, t);
  };

  const handleSubmitSignaturesToGAS = async () => {
    if (!selectedUniformRecord) return;
    setIsSubmittingPdf(true);
    setSignatureModalFeedback(null);

    try {
      const { base64, pdf, blob, fileName } = await generateRecordPDF(
        selectedUniformRecord,
        picSignatureData || undefined,
        memberSignatureData || undefined,
      );

      downloadGeneratedPdf(blob, pdf, fileName);

      let gasStatusMsg = "";

      if (backendGasConfigured) {
        const targetEmail = buildVoucherRecipientEmails(recipientEmailInput);
        const payload = {
          memberName: selectedUniformRecord.userName || "",
          userMemberNo: selectedUniformRecord.userMemberNo || "",
          userRank: selectedUniformRecord.userRank || "",
          userDivision: selectedUniformRecord.userDivision || "",
          recordId: selectedUniformRecord.id || "",
          email: targetEmail,
          recipientEmail: targetEmail,
          userEmail: targetEmail,
          memberEmail: targetEmail,
          operatorEmail: user?.email || userProfile?.email || "",
          fileName,
          timestamp: new Date().toISOString(),
          pdfBase64: base64,
        };

        try {
          const idToken = await auth.currentUser?.getIdToken();
          const response = await fetch("/api/uniform/gas-backup", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
            },
            body: JSON.stringify({ payload }),
          });

          const result = await response.json().catch(() => ({}));
          if (!response.ok || !result?.success) {
            gasStatusMsg = `（GAS 雲端備份回報: ${result?.error || "未能成功備份"}）`;
          } else {
            gasStatusMsg = "，並已成功同步至 GAS 雲端系統！";
          }
        } catch (fetchErr: any) {
          console.error("GAS backup proxy failed:", fetchErr);
          gasStatusMsg = "（註：GAS 雲端連線失敗，但本機已成功下載 PDF）";
        }
      } else {
        gasStatusMsg =
          "（伺服器尚未設定 GAS_WEBHOOK_URL，已直接為您下載 PDF 檔案）";
      }

      void logAuditAction(
        "簽署制服憑證 Sign Voucher",
        selectedUniformRecord.id || "-",
        selectedUniformRecord.userName || "-",
        `檔案: ${fileName}`,
      );

      setQuickActionResult({
        type: "success",
        message: `簽署完成！正式制服憑證【${fileName}】已成功產生並下載至您的電腦/裝置${gasStatusMsg}`,
      });

      setShowSignatureModal(false);
      setPicSignatureData(null);
      setMemberSignatureData(null);
    } catch (error: any) {
      console.error("Error generating or submitting PDF:", error);
      const errMsg = `產生憑證失敗: ${error?.message || "發生未知錯誤"}`;
      setSignatureModalFeedback({
        type: "error",
        message: errMsg,
      });
      setQuickActionResult({
        type: "error",
        message: errMsg,
      });
    } finally {
      setIsSubmittingPdf(false);
    }
  };

  const handleExportUniformHistoryExcel = async () => {
    const filteredRecords = uniformRecords.filter(
      (record) =>
        !uniformHistorySearch ||
        record.userName
          ?.toLowerCase()
          .includes(uniformHistorySearch.toLowerCase()) ||
        record.userMemberNo
          ?.toLowerCase()
          .includes(uniformHistorySearch.toLowerCase()),
    );

    const data = filteredRecords.flatMap((record) =>
      record.items.map((item) => ({
        [`${t("records_list")} ID`]: record.id,
        [t("date_label")]: formatDateTime(record.timestamp),
        [t("type_label")]:
          record.transactionType === "issue"
            ? t("issue_label")
            : record.transactionType === "exchange"
              ? t("exchange_label")
              : record.transactionType === "return"
                ? t("return_label")
                : record.transactionType === "reversal"
                  ? t("reversal_label")
                  : record.transactionType === "backorder"
                    ? t("backorder_label")
                    : t("restock_label"),
        [t("name")]: record.userName,
        [`${t("member_no_label")}`]: record.userMemberNo,
        [t("rank_label")]: (record.userRank || "").toUpperCase(),
        [t("gender_label")]: record.userGender || "-",
        [t("division_label")]: record.userDivision || "-",
        [t("nav_inventory")]: item.itemName,
        [`${t("nav_inventory")}ID`]: item.itemId,
        [t("quantity")]: item.quantity,
        [t("pending_label")]: item.secondaryQuantity || 0,
        [t("loaned_label")]: item.loanedQuantity || 0,
        [t("size")]: item.size || "-",
        [`${t("nav_inventory")}${t("remarks_label")}`]: item.remarks || "-",
        [`${t("general_remarks_title")}`]: record.remarks || "-",
        [t("status")]: record.isReversed
          ? t("reversed_status_excel")
          : t("effective_status"),
        [`${t("nav_users")} ID`]: record.userId,
      })),
    );

    const { exportRowsToExcel } = await import("../lib/excelExport");
    await exportRowsToExcel(
      data,
      "Uniform History",
      `${t("export_uniform_filename")}_${format(new Date(), "yyyyMMdd_HHmm")}.xlsx`,
    );
  };

  const applyUniformDefaults = (
    rank: string,
    gender: string,
    items: Record<string, any>,
  ) => {
    if (
      uniformTransactionType === "restock" ||
      uniformTransactionType === "exchange"
    ) {
      return items;
    }
    const next = { ...items };
    const normalizedRank = (rank || "").toUpperCase().trim();
    const category = getCategoryByRank(rank);

    const createItemState = (existing: any, quantity: number) => ({
      pending: 0,
      loaned: 0,
      remarks: "",
      size: "",
      isOOS: false,
      ...(existing || {}),
      quantity,
    });

    const o6Key = "O6";
    if (normalizedRank === "PAO") {
      next[o6Key] = createItemState(next[o6Key], 2);
    } else if (normalizedRank === "AO" || normalizedRank === "AO(N)") {
      next[o6Key] = createItemState(next[o6Key], 4);
    } else if (normalizedRank === "SAO" || normalizedRank === "SAO(N)") {
      next[o6Key] = createItemState(next[o6Key], 4);
    } else if (
      normalizedRank === "ASUPT" ||
      normalizedRank === "ASUPT(M)" ||
      normalizedRank === "ASUPT(N)"
    ) {
      next[o6Key] = createItemState(next[o6Key], 2);
    } else {
      delete next[o6Key];
    }

    const o7Key = "O7";
    if (normalizedRank === "SAO" || normalizedRank === "SAO(N)") {
      next[o7Key] = createItemState(next[o7Key], 1);
    } else {
      delete next[o7Key];
    }

    const o13Key = "O13";
    const o15Key = "O15";
    if (category === "Officer" || category === "President") {
      const isMale = (gender || "").includes("Male");
      const isFemale = (gender || "").includes("Female");
      if (isMale) {
        next[o13Key] = createItemState(next[o13Key], 4);
        next[o15Key] = createItemState(next[o15Key], 8);
      } else if (isFemale) {
        next[o13Key] = createItemState(next[o13Key], 3);
        next[o15Key] = createItemState(next[o15Key], 6);
      } else {
        delete next[o13Key];
        delete next[o15Key];
      }
    } else {
      delete next[o13Key];
      delete next[o15Key];
    }

    return next;
  };

  const handleRankChange = (rank: string) => {
    const updatedItems = applyUniformDefaults(
      rank,
      uniformVoucherState.gender,
      uniformVoucherState.items,
    );
    setUniformVoucherState({
      ...uniformVoucherState,
      rank,
      items: updatedItems,
    });
  };

  const handleGenderChange = (gender: string) => {
    const updatedItems = applyUniformDefaults(
      uniformVoucherState.rank,
      gender,
      uniformVoucherState.items,
    );
    setUniformVoucherState({
      ...uniformVoucherState,
      gender,
      items: updatedItems,
    });
  };

  const submitUniformVoucher = async () => {
    if (userProfile?.role !== "admin") return;

    const { rank, name, memberNo, division, gender, items, generalRemarks } =
      uniformVoucherState;
    if (!rank || !name || !memberNo) {
      setQuickActionResult({ type: "error", message: t("fill_member_profile") });
      return;
    }

    const itemEntries = Object.entries(items).filter(([compositeId, data]) => {
      const hasNonZero =
        (data as any).quantity !== 0 ||
        ((data as any).pending || 0) !== 0 ||
        ((data as any).loaned || 0) !== 0;
      if (!hasNonZero) return false;
      if (uniformTransactionType === "exchange") {
        const [id, exType] = compositeId.split("_");
        if (exType === "return") return true;
        if (exType === "issue") {
          return (items[`${id}_return`]?.quantity ?? 0) < 0;
        }
        return false;
      }
      return true;
    });
    if (itemEntries.length === 0) {
      setQuickActionResult({
        type: "error",
        message: t("at_least_one_item"),
      });
      return;
    }

    if (uniformTransactionType === "exchange") {
      const missingRemarks = itemEntries.some(
        ([_, data]: [string, any]) =>
          data.quantity >= 1 && (!data.remarks || data.remarks.trim() === ""),
      );
      if (missingRemarks) {
        setQuickActionResult({
          type: "error",
          message: t("exchange_remarks_required"),
        });
        return;
      }

      for (const [compositeId, data] of itemEntries as [string, any][]) {
        const parts = compositeId.split("_");
        const exType = parts[1] as "return" | "issue" | undefined;
        if (exType === "return" && data.quantity > 0) {
          setQuickActionResult({
            type: "error",
            message: t("return_qty_negative"),
          });
          return;
        }
        if (exType === "issue" && data.quantity < 0) {
          setQuickActionResult({
            type: "error",
            message: t("issue_qty_positive"),
          });
          return;
        }
      }
    }

    const targetUser =
      users.find((u) => u.rank === rank && u.memberNumber === memberNo) ||
      users.find((u) => u.displayName === name);

    try {
      const batch = writeBatch(db);

      const recordItems: UniformRecordItem[] = itemEntries.map(
        ([compositeId, data]: [string, any]) => {
          const parts = compositeId.split("_");
          const id = parts[0];
          const exType = parts[1] as "return" | "issue" | undefined;
          return {
            itemId: id,
            itemName: uniformItems.find((i) => i.id === id)?.name || "Unknown",
            quantity: data.quantity || 0,
            secondaryQuantity: data.pending || 0,
            loanedQuantity: data.loaned || 0,
            remarks: data.remarks || "",
            size: data.size || "N/A",
            ...(exType ? { exchangeType: exType } : {}),
          };
        },
      );

      const recordRef = doc(collection(db, "uniform_records"));
      batch.set(recordRef, {
        userId: targetUser?.uid || "guest-provided",
        userName: name,
        userRank: rank.toUpperCase(),
        userMemberNo: memberNo,
        userGender: gender,
        userDivision: division,
        transactionType: uniformTransactionType,
        items: recordItems,
        remarks: generalRemarks,
        timestamp: serverTimestamp(),
        ...(uniformTransactionType === "reversal" && reversalOfRecordId
          ? { reversedRecordId: reversalOfRecordId }
          : {}),
      });

      if (uniformTransactionType === "reversal" && reversalOfRecordId) {
        const originalRef = doc(db, "uniform_records", reversalOfRecordId);
        batch.update(originalRef, {
          isReversed: true,
          reversalRecordId: recordRef.id,
        });
      }

      for (const [compositeId, data] of itemEntries as [string, any][]) {
        const parts = compositeId.split("_");
        const id = parts[0];
        const invItem = uniformItems.find((i) => i.id === id);
        if (invItem) {
          let stockChange = 0;
          if (
            uniformTransactionType === "issue" ||
            uniformTransactionType === "backorder" ||
            uniformTransactionType === "reversal" ||
            uniformTransactionType === "exchange"
          ) {
            stockChange = -data.quantity;
          } else if (
            uniformTransactionType === "return" ||
            uniformTransactionType === "restock"
          ) {
            stockChange = data.quantity;
          }

          if (stockChange !== 0) {
            batch.update(doc(db, "uniform_inventory", id), {
              stock: (invItem.stock || 0) + stockChange,
              lastUpdated: serverTimestamp(),
            });
          }
        }
      }

      await batch.commit();

      const transactionLabel = {
        issue: t("issue_label"),
        exchange: t("exchange_label"),
        return: t("return_label"),
        backorder: t("backorder_label"),
        restock: t("restock_label"),
        reversal: t("reversal_label"),
      }[uniformTransactionType];

      const formatUniformItemSummary = (i: UniformRecordItem) => {
        const parts: string[] = [];
        if (
          (i.quantity || 0) !== 0 ||
          ((i.secondaryQuantity || 0) === 0 && (i.loanedQuantity || 0) === 0)
        ) {
          parts.push(`x${i.quantity}`);
        }
        if ((i.secondaryQuantity || 0) !== 0) {
          parts.push(`${t("pending")}: ${i.secondaryQuantity}`);
        }
        if ((i.loanedQuantity || 0) !== 0) {
          parts.push(`${t("loaned")}: ${i.loanedQuantity}`);
        }
        return `${i.itemName} ${parts.join(" ")}`;
      };

      void logAuditAction(
        `${t("uniform_management")}: ${transactionLabel}`,
        recordRef.id,
        name,
        `${t("items_label_tg")} ${recordItems.map(formatUniformItemSummary).join(", ")}`,
      );

      const uniformTelegramItems = recordItems.map((i) => {
        let line = formatUniformItemSummary(i);
        if (i.size && i.size !== "N/A" && i.size.trim() !== "") {
          line += ` (${t("size")}: ${i.size})`;
        }
        if (i.remarks && i.remarks.trim()) {
          line += ` [${t("remark_short")}: ${i.remarks}]`;
        }
        return line;
      });

      void sendTelegramEvent("uniform", {
        title: `${t("uniform_notification_title")} (${transactionLabel})`,
        memberInfo: `${name} (${rank} ${memberNo})`,
        items: uniformTelegramItems,
        remarks: generalRemarks?.trim() || "",
      });

      setQuickActionResult({
        type: "success",
        title: t("submit_success"),
        message: t("record_written_success"),
      });

      setUniformItemSearches({});
      setUniformVoucherState({
        rank: "",
        name: "",
        memberNo: "",
        division: "Causeway Bay Division",
        gender: "Male(男)",
        items: {},
        generalRemarks: "",
      });
    } catch (error: any) {
      console.error(error);
      let message = t("submit_failed_retry");
      try {
        if (error.message.includes("{")) {
          const parsed = JSON.parse(error.message);
          message = parsed.error || error.message;
        } else {
          message = error.message;
        }
      } catch {
        message = error.message;
      }
      setQuickActionResult({ type: "error", message });
    }
  };

  const addUniformItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (userProfile?.role !== "admin") return;
    try {
      const addedRef = await addDoc(collection(db, "uniform_inventory"), {
        ...newUniformItem,
        lastUpdated: serverTimestamp(),
      });
      void logAuditAction(
        "新增制服項目 Add Uniform",
        addedRef.id,
        newUniformItem.name || "-",
        `類別: ${newUniformItem.category || "-"}`,
      );
      setShowAddUniformModal(false);
      setNewUniformItem({
        name: "",
        category: "Member",
        stock: 0,
        unit: "pc",
        hasSize: false,
        sizeOptions: [],
      });
      setQuickActionResult({
        type: "success",
        message: t("uniform_item_added"),
      });
    } catch (error: any) {
      console.error(error);
      let message = "新增項目失敗，請重試。";
      try {
        if (error.message.includes("{")) {
          const parsed = JSON.parse(error.message);
          message = parsed.error || error.message;
        } else {
          message = error.message;
        }
      } catch {
        message = error.message;
      }
      setQuickActionResult({ type: "error", message });
    }
  };

  const updateUniformItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUniformItem || userProfile?.role !== "admin") return;
    try {
      await updateDoc(doc(db, "uniform_inventory", editingUniformItem.id), {
        name: editingUniformItem.name,
        category: editingUniformItem.category,
        stock: editingUniformItem.stock,
        unit: editingUniformItem.unit,
        hasSize: editingUniformItem.hasSize || false,
        sizeOptions: editingUniformItem.sizeOptions || [],
        remarks: editingUniformItem.remarks || "",
        exchangeWarning: editingUniformItem.exchangeWarning || "",
        lastUpdated: serverTimestamp(),
      });
      void logAuditAction(
        "更新制服項目 Update Uniform",
        editingUniformItem.id,
        editingUniformItem.name,
        `庫存: ${editingUniformItem.stock}`,
      );
      setEditingUniformItem(null);
      setQuickActionResult({
        type: "success",
        message: t("uniform_item_updated"),
      });
    } catch (error: any) {
      console.error(error);
      let message = "更新項目失敗，請重試。";
      try {
        if (error.message.includes("{")) {
          const parsed = JSON.parse(error.message);
          message = parsed.error || error.message;
        } else {
          message = error.message;
        }
      } catch {
        message = error.message;
      }
      setQuickActionResult({ type: "error", message });
    }
  };

  const deleteUniformItem = async (id: string) => {
    if (userProfile?.role !== "admin") return;
    if (!confirm(t("delete_uniform_confirm"))) return;
    try {
      const targetName = uniformItems.find((i) => i.id === id)?.name || id;
      await deleteDoc(doc(db, "uniform_inventory", id));
      void logAuditAction("刪除制服項目 Delete Uniform", id, targetName, "");
      setQuickActionResult({
        type: "success",
        message: t("uniform_item_deleted"),
      });
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `uniform_inventory/${id}`,
      );
    }
  };

  return {
    showAddUniformModal,
    setShowAddUniformModal,
    showMemberSelectModal,
    setShowMemberSelectModal,
    uniformTransactionType,
    setUniformTransactionType,
    showUniformVoucherModal,
    setShowUniformVoucherModal,
    reversalOfRecordId,
    setReversalOfRecordId,
    selectedUniformRecord,
    setSelectedUniformRecord,
    showSignatureModal,
    setShowSignatureModal,
    backendGasConfigured,
    isSubmittingPdf,
    isPrintingVoucher,
    isDownloadingHistoryPdf,
    signatureModalFeedback,
    showVoucherPreview,
    setShowVoucherPreview,
    voucherPreviewMode,
    setVoucherPreviewMode,
    voucherPreviewHtml,
    picSignatureData,
    setPicSignatureData,
    memberSignatureData,
    setMemberSignatureData,
    fixedVoucherRecipientEmail: DEFAULT_VOUCHER_RECIPIENT_EMAIL,
    recipientEmailInput,
    setRecipientEmailInput,
    buildVoucherRecipientEmails,
    picSigPad,
    memberSigPad,
    uniformVoucherState,
    setUniformVoucherState,
    newUniformItem,
    setNewUniformItem,
    editingUniformItem,
    setEditingUniformItem,
    uniformHistorySearch,
    setUniformHistorySearch,
    uniformItemSearches,
    setUniformItemSearches,
    handleExportUniformHistoryPDF,
    handleReverseUniformRecord,
    handlePrefillRestockFromHistory,
    handlePrefillDischargeReturn,
    handleExportSingleRecordPDF,
    handleExportMemberHistoryPDF,
    handleDownloadMemberHistoryPDF,
    handleSubmitSignaturesToGAS,
    handleExportUniformHistoryExcel,
    applyUniformDefaults,
    handleRankChange,
    handleGenderChange,
    submitUniformVoucher,
    addUniformItem,
    updateUniformItem,
    deleteUniformItem,
  };
}
