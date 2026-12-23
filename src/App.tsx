/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from "react";
import { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import {
  collection,
  doc,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { format } from "date-fns";
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRightLeft,
  Bell,
  BookOpen,
  CalendarCog,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  History,
  Key,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  QrCode,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Shirt,
  UserPlus,
  X,
} from "lucide-react";
import { db, logout, subscribeForegroundMessages } from "./firebase";
import { cn } from "./lib/utils";
import { handleFirestoreError, OperationType } from "./lib/firestoreError";
import { createTranslator, type Language } from "./i18n/translations";
import { INITIAL_UNIFORM_ITEMS, RANKS } from "./data/uniformCatalog";
import { formatDateTime } from "./utils/equipmentHelpers";
import { ErrorBoundary, LoadingFallback } from "./components/ErrorBoundary";
import LoginTodoModal from "./components/LoginTodoModal";
import PushNotificationToggle from "./components/PushNotificationToggle";
import ToastNotification, { type ToastPayload } from "./components/ToastNotification";
import {
  EquipmentBorrowTab,
  EquipmentExchangeTab,
  EquipmentExtendTab,
  EquipmentInventoryTab,
  EquipmentQrScanTab,
  EquipmentReturnTab,
} from "./components/EquipmentTabs";
import { useAuthAndSession } from "./hooks/useAuthAndSession";
import { useFirestoreData } from "./hooks/useFirestoreData";
import { useEquipmentActions } from "./hooks/useEquipmentActions";
import { useUniformActions } from "./hooks/useUniformActions";
import { useAdminUserActions } from "./hooks/useAdminUserActions";
import type { AuditLog } from "./types";

const AdminPanel = lazy(() => import("./components/AdminPanel"));
const UniformHistory = lazy(() => import("./components/UniformHistory"));
const FeedbackForm = lazy(() => import("./components/FeedbackForm"));
const UserGuideModal = lazy(() => import("./components/UserGuideModal"));
const DutySchedule = lazy(() => import("./components/DutySchedule"));
const DutyManagement = lazy(() => import("./components/DutyManagement"));
const EquipmentHistoryTab = lazy(() => import("./components/EquipmentHistoryTab"));
const AuditLogTab = lazy(() => import("./components/AuditLogTab"));
const UniformVoucherTab = lazy(() => import("./components/UniformVoucherTab"));
const ProfileModal = lazy(() => import("./components/ProfileModal"));
const AddUniformModal = lazy(() =>
  import("./components/UniformModals").then((m) => ({
    default: m.AddUniformModal,
  })),
);
const EditUniformModal = lazy(() =>
  import("./components/UniformModals").then((m) => ({
    default: m.EditUniformModal,
  })),
);
const UniformReversalVoucherModal = lazy(() =>
  import("./components/UniformModals").then((m) => ({
    default: m.UniformReversalVoucherModal,
  })),
);
const UniformSignatureModal = lazy(() =>
  import("./components/UniformModals").then((m) => ({
    default: m.UniformSignatureModal,
  })),
);
const AddEquipmentModal = lazy(() =>
  import("./components/EquipmentAndUserModals").then((m) => ({
    default: m.AddEquipmentModal,
  })),
);
const EditEquipmentModal = lazy(() =>
  import("./components/EquipmentAndUserModals").then((m) => ({
    default: m.EditEquipmentModal,
  })),
);
const AddUserModal = lazy(() =>
  import("./components/EquipmentAndUserModals").then((m) => ({
    default: m.AddUserModal,
  })),
);
const EditUserModal = lazy(() =>
  import("./components/EquipmentAndUserModals").then((m) => ({
    default: m.EditUserModal,
  })),
);
const BulkPasswordModal = lazy(() =>
  import("./components/EquipmentAndUserModals").then((m) => ({
    default: m.BulkPasswordModal,
  })),
);
const QrCodeModal = lazy(() =>
  import("./components/EquipmentAndUserModals").then((m) => ({
    default: m.QrCodeModal,
  })),
);
const DeleteEquipmentModal = lazy(() =>
  import("./components/EquipmentAndUserModals").then((m) => ({
    default: m.DeleteEquipmentModal,
  })),
);
const ImportConfirmModal = lazy(() =>
  import("./components/EquipmentAndUserModals").then((m) => ({
    default: m.ImportConfirmModal,
  })),
);
const DeleteRecordModal = lazy(() =>
  import("./components/EquipmentAndUserModals").then((m) => ({
    default: m.DeleteRecordModal,
  })),
);
const ToggleUserStatusModal = lazy(() =>
  import("./components/EquipmentAndUserModals").then((m) => ({
    default: m.ToggleUserStatusModal,
  })),
);
const AmendPasswordModal = lazy(() =>
  import("./components/EquipmentAndUserModals").then((m) => ({
    default: m.AmendPasswordModal,
  })),
);
const FirstTimePasswordModal = lazy(() =>
  import("./components/EquipmentAndUserModals").then((m) => ({
    default: m.FirstTimePasswordModal,
  })),
);

type ActiveTab =
  | "inventory"
  | "borrow"
  | "return"
  | "history"
  | "qr-scan"
  | "extend"
  | "admin"
  | "exchange"
  | "uniforms"
  | "uniform-history"
  | "audit-log"
  | "feedback"
  | "duties"
  | "duty-manage";

type FontSizePreference = "sm" | "md" | "lg" | "xl";

const FONT_SIZE_OPTIONS: {
  id: FontSizePreference;
  labelKey: string;
  pct: string;
}[] = [
  { id: "sm", labelKey: "font_size_sm", pct: "90%" },
  { id: "md", labelKey: "font_size_md", pct: "100%" },
  { id: "lg", labelKey: "font_size_lg", pct: "115%" },
  { id: "xl", labelKey: "font_size_xl", pct: "130%" },
];

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}

function AppContent() {
  const [lang, setLang] = useState<Language>("zh");
  const t = useMemo(() => createTranslator(lang), [lang]);

  const [fontSize, setFontSize] = useState<FontSizePreference>(() => {
    try {
      const saved = localStorage.getItem("cwb_font_size_v1");
      if (saved === "sm" || saved === "md" || saved === "lg" || saved === "xl") {
        return saved;
      }
    } catch {
      // Ignore storage access error
    }
    return "md";
  });

  useEffect(() => {
    document.documentElement.dataset.fontSize = fontSize;
    try {
      localStorage.setItem("cwb_font_size_v1", fontSize);
    } catch {
      // Ignore storage access error
    }
  }, [fontSize]);

  const currentFontSizePct =
    FONT_SIZE_OPTIONS.find((opt) => opt.id === fontSize)?.pct || "100%";

  const toastIdRef = useRef(0);
  const [quickActionResult, setQuickActionResultState] =
    useState<ToastPayload | null>(null);
  const setQuickActionResult = useCallback(
    (next: Omit<ToastPayload, "id"> | null) => {
      if (!next) {
        setQuickActionResultState(null);
        return;
      }
      toastIdRef.current += 1;
      setQuickActionResultState({ ...next, id: toastIdRef.current });
    },
    [],
  );

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [dutyManageNavRequest, setDutyManageNavRequest] = useState<{
    filter: "upcoming" | "past" | "requests";
    nonce: number;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    try {
      const param = new URLSearchParams(window.location.search).get("tab");
      const allowed = [
        "duties",
        "duty-manage",
        "return",
        "borrow",
        "history",
        "extend",
        "exchange",
        "feedback",
      ];
      if (param && allowed.includes(param)) {
        return param as ActiveTab;
      }
    } catch {
      // Ignore URL parse error
    }
    return "borrow";
  });

  const [auditActionFilter, setAuditActionFilter] = useState<
    "all" | "extend" | "borrow" | "return" | "exchange" | "uniform" | "other"
  >("all");

  // Lifted uniform modal flags shared between lazy uniform Firestore listener and uniform actions
  const [showAddUniformModal, setShowAddUniformModal] = useState(false);
  const [showUniformVoucherModal, setShowUniformVoucherModal] = useState(false);
  const [showSignatureModal, setShowSignatureModal] = useState(false);

  // 1. Auth & session management
  const authState = useAuthAndSession({
    t,
    setQuickActionResult,
  });
  const { user, userProfile, loading } = authState;

  // 2. Bounded real-time Firestore listeners & lazy pagination
  const dataState = useFirestoreData({
    user,
    userProfile,
    activeTab,
    showSignatureModal,
    showAddUniformModal,
    showUniformVoucherModal,
  });
  const {
    equipment,
    records,
    historyRecords,
    hasMoreHistoryRecords,
    isLoadingHistoryRecords,
    loadMoreHistoryRecords,
    users,
    allDuties,
    hasLoadedPastDuties,
    hasMorePastDuties,
    isLoadingPastDuties,
    loadPastDuties,
    dutyRequests,
    pendingDutyRequestsCount,
    isDutyManager,
    seenDutyRequestKeys,
    setSeenDutyRequestKeys,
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
  } = dataState;

  // 3. Equipment actions (borrow / return / extend / exchange / QR / CSV)
  const equipState = useEquipmentActions({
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
  });

  // 4. Uniform voucher / inventory / PDF / GAS actions
  const uniformState = useUniformActions({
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
  });

  // 5. Admin user directory management
  const adminUserState = useAdminUserActions({
    user,
    userProfile,
    users,
    setIsLocked: equipState.setIsLocked,
    setQuickActionResult,
    logAuditAction,
    t,
  });

  // First-login User Guide Modal state
  const [showUserGuide, setShowUserGuide] = useState(false);
  const [neverShowUserGuide, setNeverShowUserGuide] = useState(false);
  const guideCheckedUidRef = useRef<string | null>(null);
  const getUserGuideDismissKey = (uid: string) =>
    `cwb_guide_dismissed_v1_${uid}`;

  useEffect(() => {
    if (loading || !user || !userProfile || userProfile.disabled) {
      if (!user) {
        guideCheckedUidRef.current = null;
        setShowUserGuide(false);
      }
      return;
    }
    if (guideCheckedUidRef.current === user.uid) return;
    guideCheckedUidRef.current = user.uid;

    try {
      const dismissed =
        localStorage.getItem(getUserGuideDismissKey(user.uid)) === "true";
      setNeverShowUserGuide(dismissed);
      if (!dismissed) setShowUserGuide(true);
    } catch {
      setShowUserGuide(true);
    }
  }, [loading, user, userProfile]);

  const handleCloseUserGuide = (forceDismissForever?: boolean) => {
    const shouldDismissForever =
      forceDismissForever === true || neverShowUserGuide;
    if (forceDismissForever === true) {
      setNeverShowUserGuide(true);
    }
    if (user?.uid) {
      try {
        const key = getUserGuideDismissKey(user.uid);
        if (shouldDismissForever) localStorage.setItem(key, "true");
        else localStorage.removeItem(key);
      } catch {
        // Ignore storage restrictions
      }
    }
    setShowUserGuide(false);
  };

  // Service Worker notification clicks & foreground FCM pushes
  useEffect(() => {
    if (!user) return;

    const allowedTabs = new Set([
      "duties",
      "duty-manage",
      "return",
      "borrow",
      "history",
      "extend",
      "exchange",
      "feedback",
    ]);

    const onSwMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.type !== "PUSH_NAVIGATE") return;
      let targetTab = typeof data.tab === "string" ? data.tab : "";
      if (!targetTab && typeof data.url === "string") {
        try {
          targetTab =
            new URL(data.url, window.location.origin).searchParams.get("tab") ||
            "";
        } catch {
          targetTab = "";
        }
      }
      if (!allowedTabs.has(targetTab)) return;
      if (
        targetTab === "duty-manage" &&
        userProfile?.role !== "admin" &&
        userProfile?.role !== "duty_admin"
      ) {
        setActiveTab("duties");
        return;
      }
      setActiveTab(targetTab as ActiveTab);
      setIsSidebarOpen(false);
    };

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onSwMessage);
    }

    const unsubscribeFcm = subscribeForegroundMessages((payload) => {
      const title =
        (payload.data && payload.data.title) ||
        (payload.notification && payload.notification.title) ||
        "銅鑼灣支隊 - 系統通知";
      const body =
        (payload.data && payload.data.body) ||
        (payload.notification && payload.notification.body) ||
        "您有新的通知。";
      setQuickActionResult({
        type: "info",
        title,
        message: body,
      });
    });

    return () => {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", onSwMessage);
      }
      unsubscribeFcm();
    };
  }, [user, userProfile?.role, setQuickActionResult]);

  // Audit log categorization & extension log synthesis
  const getAuditActionCategory = (
    action: string,
  ): "extend" | "borrow" | "return" | "exchange" | "uniform" | "other" => {
    const a = action || "";
    if (a.includes("延長") || a.includes("Extend")) return "extend";
    if (a.includes("交換") || a.includes("Exchange")) return "exchange";
    if (a.includes("制服") || a.includes("Uniform")) return "uniform";
    if (a.includes("借用") || a.includes("Borrow")) return "borrow";
    if (a.includes("歸還") || a.includes("Return")) return "return";
    return "other";
  };

  const displayAuditLogs = useMemo<AuditLog[]>(() => {
    const toMs = (val: any): number => {
      if (!val) return 0;
      if (typeof val?.toDate === "function") return val.toDate().getTime();
      if (typeof val?.seconds === "number") return val.seconds * 1000;
      const ms = new Date(val).getTime();
      return Number.isNaN(ms) ? 0 : ms;
    };

    const existingExtendLogs = auditLogs.filter(
      (log) =>
        (log.action || "").includes("延長") ||
        (log.action || "").includes("Extend"),
    );

    const hasMatchingExtendLog = (equipmentId: string, tsMs: number) =>
      existingExtendLogs.some(
        (log) =>
          log.targetId === equipmentId &&
          Math.abs(toMs(log.timestamp) - tsMs) <= 120000,
      );

    const eqCodeById = new Map<string, string>();
    equipment.forEach((e) => {
      eqCodeById.set(e.id, e.equipmentCode || e.id);
    });

    const allRecords = [...records, ...historyRecords];
    const coveredOriginalIds = new Set<string>();
    allRecords.forEach((r) => {
      if (r.isExtension && r.originalRecordId) {
        coveredOriginalIds.add(r.originalRecordId);
      }
    });

    const synthesizedExtensionLogs: AuditLog[] = [];
    allRecords.forEach((r) => {
      if (r.isExtension) {
        const tsMs = toMs(r.borrowDate);
        if (hasMatchingExtendLog(r.equipmentId, tsMs)) return;
        const cleanRank = (r.rank || "").toUpperCase();
        const eqCode = eqCodeById.get(r.equipmentId) || r.equipmentId;
        synthesizedExtensionLogs.push({
          id: `ext-${r.id}`,
          timestamp: r.borrowDate,
          userId: r.borrowerId || "-",
          userName: `${cleanRank} ${r.borrowerName || ""}`.trim() || "-",
          action: "延長借用 Extend",
          targetId: r.equipmentId || r.id,
          targetName: `${r.equipmentName || r.equipmentId} - ${eqCode}`,
          details: `申請人: ${r.borrowerName || "-"} (${cleanRank} ${r.memberNumber || "-"}) | 新值勤日期: ${r.dutyDate || "-"} | 事項: ${r.dutyMatter || "-"}`,
        });
      }
    });

    allRecords.forEach((r) => {
      if (r.status === "extended" && !coveredOriginalIds.has(r.id)) {
        const ts = r.returnDate || r.borrowDate;
        const tsMs = toMs(ts);
        if (hasMatchingExtendLog(r.equipmentId, tsMs)) return;
        const cleanRank = (r.rank || "").toUpperCase();
        const eqCode = eqCodeById.get(r.equipmentId) || r.equipmentId;
        synthesizedExtensionLogs.push({
          id: `ext-legacy-${r.id}`,
          timestamp: ts,
          userId: r.borrowerId || "-",
          userName: `${cleanRank} ${r.borrowerName || ""}`.trim() || "-",
          action: "延長借用 Extend",
          targetId: r.equipmentId || r.id,
          targetName: `${r.equipmentName || r.equipmentId} - ${eqCode}`,
          details: `原借用紀錄已延長 | 申請人: ${r.borrowerName || "-"} (${cleanRank} ${r.memberNumber || "-"}) | 事項: ${r.dutyMatter || "-"}`,
        });
      }
    });

    return [...auditLogs, ...synthesizedExtensionLogs].sort(
      (a, b) => toMs(b.timestamp) - toMs(a.timestamp),
    );
  }, [auditLogs, records, historyRecords, equipment]);

  const auditFilterCounts = useMemo(() => {
    const counts = {
      all: displayAuditLogs.length,
      extend: 0,
      borrow: 0,
      return: 0,
      exchange: 0,
      uniform: 0,
      other: 0,
    };
    displayAuditLogs.forEach((log) => {
      counts[getAuditActionCategory(log.action)] += 1;
    });
    return counts;
  }, [displayAuditLogs]);

  const filteredAuditLogs = useMemo(() => {
    if (auditActionFilter === "all") return displayAuditLogs;
    return displayAuditLogs.filter(
      (log) => getAuditActionCategory(log.action) === auditActionFilter,
    );
  }, [displayAuditLogs, auditActionFilter]);

  const seedInventory = async () => {
    try {
      const batch = writeBatch(db);
      INITIAL_UNIFORM_ITEMS.forEach((item, index) => {
        const docRef = doc(collection(db, "uniform_inventory"), item.id);
        batch.set(docRef, {
          ...item,
          sortOrder: index,
          lastUpdated: serverTimestamp(),
        });
      });
      await batch.commit();
      setQuickActionResult({
        type: "success",
        message: t("default_uniform_imported"),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, "uniform_inventory");
    }
  };

  const allModals = (
    <>
      {authState.showProfileModal && (
        <Suspense fallback={null}>
          <ProfileModal
            currentPassword={authState.currentPassword}
            setCurrentPassword={authState.setCurrentPassword}
            profileNewPassword={authState.profileNewPassword}
            setProfileNewPassword={authState.setProfileNewPassword}
            profileConfirmPassword={authState.profileConfirmPassword}
            setProfileConfirmPassword={authState.setProfileConfirmPassword}
            isUpdatingProfile={authState.isUpdatingProfile}
            onSubmit={authState.handleProfileUpdate}
            onClose={() => {
              authState.setShowProfileModal(false);
              authState.setCurrentPassword("");
              authState.setProfileNewPassword("");
              authState.setProfileConfirmPassword("");
            }}
            t={t}
          />
        </Suspense>
      )}

      <ToastNotification
        toast={quickActionResult}
        onClose={() => setQuickActionResult(null)}
        t={t}
      />

      <LoginTodoModal
        isOpen={showLoginTodoModal}
        onClose={(dontShowToday) => {
          if (user) {
            if (dontShowToday) {
              localStorage.setItem(
                `cwb_todo_dismiss_${user.uid}`,
                format(new Date(), "yyyy-MM-dd"),
              );
            }
            if (myReviewedDutyRequests.length > 0) {
              const newKeys = myReviewedDutyRequests.map(
                (req) => `${req.id}:${req.status}`,
              );
              const nextSeen = Array.from(
                new Set([...seenDutyRequestKeys, ...newKeys]),
              ).slice(-200);
              setSeenDutyRequestKeys(nextSeen);
              try {
                localStorage.setItem(
                  `cwb_seen_duty_req_results_${user.uid}`,
                  JSON.stringify(nextSeen),
                );
              } catch {
                // ignore storage quota errors
              }
            }
          }
          setShowLoginTodoModal(false);
        }}
        upcomingMyDuties7d={upcomingMyDuties7d}
        myBorrowedEquipment={myBorrowedEquipment}
        understaffedDuties7d={understaffedDuties7d}
        pendingDutyRequests={pendingDutyRequests}
        myReviewedDutyRequests={myReviewedDutyRequests}
        unseenReviewedDutyRequestIds={unseenReviewedDutyRequestIds}
        onDismissRequestResult={(req) => dismissDutyRequestResults([req])}
        onDismissAllRequestResults={() =>
          dismissDutyRequestResults(myReviewedDutyRequests)
        }
        canManageDuties={isDutyManager}
        onNavigate={(tab) => {
          if (tab === "duty-manage-requests") {
            setDutyManageNavRequest({ filter: "requests", nonce: Date.now() });
            setActiveTab("duty-manage");
          } else {
            setActiveTab(tab);
          }
        }}
        t={t}
      />

      {showAddUniformModal && (
        <Suspense fallback={null}>
          <AddUniformModal
            newUniformItem={uniformState.newUniformItem}
            setNewUniformItem={uniformState.setNewUniformItem}
            onSubmit={uniformState.addUniformItem}
            onClose={() => setShowAddUniformModal(false)}
            t={t}
          />
        </Suspense>
      )}

      {uniformState.editingUniformItem && (
        <Suspense fallback={null}>
          <EditUniformModal
            editingUniformItem={uniformState.editingUniformItem}
            setEditingUniformItem={uniformState.setEditingUniformItem}
            onSubmit={uniformState.updateUniformItem}
            onDelete={uniformState.deleteUniformItem}
            onNotifyError={(message) =>
              setQuickActionResult({ type: "error", message })
            }
            t={t}
          />
        </Suspense>
      )}

      {showUniformVoucherModal && (
        <Suspense fallback={null}>
          <UniformReversalVoucherModal
            uniformVoucherState={uniformState.uniformVoucherState}
            setUniformVoucherState={uniformState.setUniformVoucherState}
            uniformItems={uniformItems}
            onClose={() => {
              setShowUniformVoucherModal(false);
              uniformState.setReversalOfRecordId(null);
            }}
            onConfirmSubmit={async () => {
              await uniformState.submitUniformVoucher();
              setShowUniformVoucherModal(false);
              uniformState.setReversalOfRecordId(null);
            }}
            t={t}
          />
        </Suspense>
      )}

      {showSignatureModal && uniformState.selectedUniformRecord && (
        <Suspense fallback={null}>
          <UniformSignatureModal
            selectedUniformRecord={uniformState.selectedUniformRecord}
            signatureModalFeedback={uniformState.signatureModalFeedback}
            picSignatureData={uniformState.picSignatureData}
            setPicSignatureData={uniformState.setPicSignatureData}
            memberSignatureData={uniformState.memberSignatureData}
            setMemberSignatureData={uniformState.setMemberSignatureData}
            picSigPad={uniformState.picSigPad}
            memberSigPad={uniformState.memberSigPad}
            backendGasConfigured={uniformState.backendGasConfigured}
            fixedVoucherRecipientEmail={uniformState.fixedVoucherRecipientEmail}
            recipientEmailInput={uniformState.recipientEmailInput}
            setRecipientEmailInput={uniformState.setRecipientEmailInput}
            buildVoucherRecipientEmails={
              uniformState.buildVoucherRecipientEmails
            }
            showVoucherPreview={uniformState.showVoucherPreview}
            setShowVoucherPreview={uniformState.setShowVoucherPreview}
            voucherPreviewMode={uniformState.voucherPreviewMode}
            setVoucherPreviewMode={uniformState.setVoucherPreviewMode}
            voucherPreviewHtml={uniformState.voucherPreviewHtml}
            isPrintingVoucher={uniformState.isPrintingVoucher}
            isDownloadingHistoryPdf={uniformState.isDownloadingHistoryPdf}
            isSubmittingPdf={uniformState.isSubmittingPdf}
            onExportSingleRecordPDF={uniformState.handleExportSingleRecordPDF}
            onExportMemberHistoryPDF={uniformState.handleExportMemberHistoryPDF}
            onDownloadMemberHistoryPDF={
              uniformState.handleDownloadMemberHistoryPDF
            }
            onSubmitSignaturesToGAS={uniformState.handleSubmitSignaturesToGAS}
            onClose={() => setShowSignatureModal(false)}
            t={t}
          />
        </Suspense>
      )}

      {showUserGuide && (
        <Suspense fallback={null}>
          <UserGuideModal
            isOpen={showUserGuide}
            lang={lang}
            neverShowAgain={neverShowUserGuide}
            onChangeNeverShowAgain={setNeverShowUserGuide}
            onClose={(forceDismissForever) => {
              handleCloseUserGuide(forceDismissForever);
              setActiveTab("borrow");
            }}
            onNavigateTab={setActiveTab}
            onToggleLang={setLang}
            userDisplayName={
              userProfile?.displayName || user?.displayName || undefined
            }
          />
        </Suspense>
      )}
    </>
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-[#E4E3E0] flex items-center justify-center font-mono">
        <div className="animate-pulse flex flex-col items-center">
          <div className="w-12 h-12 border-4 border-[#141414] border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-[#141414] uppercase tracking-widest text-xs">
            {t("loading_system")}
          </p>
        </div>
      </div>
    );
  }

  if (authState.resetPasswordCode) {
    return (
      <div className="min-h-screen bg-m3-surface flex flex-col items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full m3-modal shadow-2xl border border-m3-outline/10">
          <div className="flex items-center gap-4 mb-8">
            <div className="bg-m3-primary text-m3-on-primary p-3 rounded-2xl shadow-sm">
              <Key className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                {t("reset_password_label")}
              </h1>
              <p className="text-[0.625rem] text-m3-on-surface-variant font-black uppercase tracking-widest mt-1">
                Reset Password
              </p>
            </div>
          </div>
          <p className="text-m3-on-surface-variant mb-8 text-sm leading-relaxed opacity-80">
            {t("enter_new_password")}
          </p>

          <form onSubmit={authState.handleConfirmReset} className="space-y-6 mb-8">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                {t("new_password_min")}
              </label>
              <input
                type="password"
                required
                value={authState.newPassword}
                onChange={(e) => authState.setNewPassword(e.target.value)}
                className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={authState.isConfirmingReset}
              className="w-full m3-button-primary shadow-lg py-4 flex items-center justify-center gap-3 active:scale-[0.98] transition-all"
            >
              <Check size={18} />
              {authState.isConfirmingReset ? t("processing") : t("confirm_reset")}
            </button>
          </form>

          <button
            type="button"
            onClick={() => authState.setResetPasswordCode(null)}
            className="w-full bg-m3-secondary-container/75 hover:bg-m3-secondary-container text-m3-on-secondary-container border border-m3-outline/15 py-4 px-6 rounded-full flex items-center justify-center gap-2 transition-all font-bold uppercase tracking-wide text-sm shadow-sm active:scale-[0.98]"
          >
            {t("back_to_login")}
          </button>
        </div>
        {allModals}
      </div>
    );
  }

  if (!user) {
    if (authState.isFirstTimeUse) {
      return (
        <div className="min-h-screen bg-m3-surface flex flex-col items-center justify-center p-6 font-sans">
          <div className="max-w-md w-full m3-modal shadow-xl">
            <div className="flex items-center gap-4 mb-6">
              <div className="bg-m3-primary text-m3-on-primary p-3 rounded-2xl shadow-sm">
                <UserPlus size={28} />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                  首次使用驗證
                </h1>
                <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-wider">
                  Verification Phase
                </p>
              </div>
            </div>
            <p className="text-m3-on-surface-variant mb-8 text-sm leading-relaxed">
              請輸入您的資料以驗證身份並設置密碼。只有預先登記的隊員可以進行驗證。
            </p>

            <form
              onSubmit={authState.handleFirstTimeVerify}
              className="space-y-6 mb-6"
            >
              <div className="space-y-2">
                <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  階級 Rank
                </label>
                <select
                  required
                  value={authState.firstTimeRank}
                  onChange={(e) => authState.setFirstTimeRank(e.target.value)}
                  className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none"
                >
                  <option value="">{t("select_rank")}</option>
                  {RANKS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  {t("member_number")}
                </label>
                <input
                  type="text"
                  required
                  value={authState.firstTimeMemberNumber}
                  onChange={(e) =>
                    authState.setFirstTimeMemberNumber(e.target.value)
                  }
                  className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                  placeholder=""
                />
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  電子郵件 Email
                </label>
                <input
                  type="email"
                  required
                  value={authState.firstTimeEmail}
                  onChange={(e) => authState.setFirstTimeEmail(e.target.value)}
                  className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                  placeholder="example@gmail.com"
                />
              </div>

              <button
                type="submit"
                disabled={authState.isVerifyingFirstTime}
                className="w-full m3-button-primary shadow-lg hover:shadow-xl py-4 flex items-center justify-center gap-3 active:scale-[0.98]"
              >
                <CheckCircle2 size={20} />
                {authState.isVerifyingFirstTime
                  ? t("processing")
                  : t("verify_identity")}
              </button>
            </form>

            <button
              type="button"
              onClick={() => authState.setIsFirstTimeUse(false)}
              className="w-full bg-m3-secondary-container/75 hover:bg-m3-secondary-container text-m3-on-secondary-container border border-m3-outline/15 py-4 px-6 rounded-full flex items-center justify-center gap-2 transition-all font-bold uppercase tracking-wide text-sm shadow-sm active:scale-[0.98]"
            >
              {t("back_to_login")}
            </button>
          </div>
          {allModals}
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-m3-surface flex flex-col items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full m3-modal shadow-xl border border-m3-outline/5">
          <div className="flex items-center gap-4 mb-8">
            <div className="bg-m3-primary text-m3-on-primary p-3 rounded-2xl shadow-sm">
              <Package size={28} />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                {t("system_title")}
              </h1>
              <p className="text-xs text-m3-on-surface-variant font-black uppercase tracking-[0.2em]">
                {t("inventory_management")}
              </p>
            </div>
          </div>

          <p className="text-m3-on-surface-variant mb-8 text-sm leading-relaxed opacity-80">
            支隊管理系統。請登入您的帳號以繼續操作電子化紀錄平台。
          </p>

          <form onSubmit={authState.handleEmailAuth} className="space-y-6 mb-8">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                {t("email_label")}
              </label>
              <input
                type="email"
                required
                value={authState.loginEmail}
                onChange={(e) => authState.setLoginEmail(e.target.value)}
                className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                placeholder="example@gmail.com"
              />
            </div>
            {!authState.isResettingPassword && (
              <div className="space-y-2">
                <div className="flex justify-between items-center px-1">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider">
                    {t("password_label")}
                  </label>
                </div>
                <input
                  type="password"
                  required
                  value={authState.loginPassword}
                  onChange={(e) => authState.setLoginPassword(e.target.value)}
                  className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                  placeholder="••••••••"
                />
              </div>
            )}

            {authState.authError && (
              <div className="mb-2 p-4 bg-red-50 border border-red-200 text-red-700 font-bold text-xs flex items-center gap-2 rounded-2xl animate-in fade-in duration-300">
                <AlertCircle size={16} />
                {authState.authError}
              </div>
            )}

            <button
              type="submit"
              className="w-full m3-button-primary shadow-lg hover:shadow-xl py-4 flex items-center justify-center gap-3 transition-all hover:-translate-y-0.5 active:scale-[0.98]"
            >
              <LogIn size={20} />
              <span className="font-bold tracking-wide uppercase text-sm">
                {authState.isResettingPassword
                  ? t("send_reset_email_action")
                  : t("login_secure")}
              </span>
            </button>
          </form>

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => {
                authState.setIsFirstTimeUse(true);
                authState.setAuthError(null);
              }}
              className="w-full bg-m3-primary-container text-m3-on-primary-container py-4 px-6 rounded-full flex items-center justify-center gap-2.5 hover:bg-m3-primary-container/80 transition-all font-bold uppercase tracking-wide text-sm shadow-sm active:scale-[0.98]"
            >
              <UserPlus size={18} />
              {t("first_time_use")}
            </button>

            <button
              type="button"
              onClick={() => {
                authState.setIsResettingPassword(!authState.isResettingPassword);
                authState.setAuthError(null);
              }}
              className="w-full bg-m3-secondary-container/75 hover:bg-m3-secondary-container text-m3-on-secondary-container border border-m3-outline/15 py-4 px-6 rounded-full flex items-center justify-center gap-2 transition-all font-bold uppercase tracking-wide text-sm shadow-sm active:scale-[0.98]"
            >
              {authState.isResettingPassword
                ? t("back_to_login")
                : t("forgot_password_label")}
            </button>

            <p className="text-center text-[0.625rem] font-bold text-m3-on-surface-variant/40 uppercase tracking-widest pt-1">
              Authorized Personnel Only
            </p>
          </div>
        </div>
        {allModals}
      </div>
    );
  }

  const navTabLabel =
    activeTab === "inventory"
      ? t("nav_inventory")
      : activeTab === "borrow"
        ? t("nav_borrow")
        : activeTab === "return"
          ? t("nav_return")
          : activeTab === "exchange"
            ? t("nav_exchange")
            : activeTab === "qr-scan"
              ? t("nav_qr")
              : activeTab === "extend"
                ? t("nav_extend")
                : activeTab === "duties"
                  ? t("nav_duties")
                  : activeTab === "duty-manage"
                    ? t("nav_duty_manage")
                    : activeTab === "feedback"
                      ? t("nav_feedback")
                      : activeTab === "history"
                        ? t("nav_records")
                        : activeTab === "audit-log"
                          ? t("nav_audit")
                          : activeTab === "uniforms"
                            ? t("nav_uniforms")
                            : activeTab === "uniform-history"
                              ? t("nav_uniform_records")
                              : activeTab === "admin"
                                ? t("nav_users")
                                : t("home");

  const sidebarNavButton = (
    tab: ActiveTab,
    icon: React.ReactNode,
    label: string,
    badge?: number,
  ) => (
    <button
      onClick={() => {
        setActiveTab(tab);
        setIsSidebarOpen(false);
      }}
      className={cn(
        "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
        activeTab === tab
          ? "bg-m3-primary text-m3-on-primary shadow-md"
          : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
      )}
    >
      {icon}
      <span>{label}</span>
      {badge && badge > 0 ? (
        <span className="ml-auto px-2 py-0.5 rounded-full text-[0.6875rem] font-black bg-amber-500 text-white leading-none">
          {badge}
        </span>
      ) : null}
    </button>
  );

  return (
    <div className="min-h-screen bg-m3-surface text-m3-on-surface font-sans">
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-[2px] z-40 transition-opacity animate-in fade-in duration-300"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      <aside
        className={cn(
          "fixed top-0 left-0 h-full w-72 bg-m3-surface-container border-r border-m3-outline/10 z-50 pt-safe pb-safe transition-transform duration-300 ease-in-out transform",
          isSidebarOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full",
        )}
      >
        <div className="h-full flex flex-col">
          <div className="p-6 border-b border-m3-outline/10 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <div className="bg-m3-primary p-2 rounded-xl text-m3-on-primary shadow-sm">
                <Package className="w-5 h-5" />
              </div>
              <h2 className="font-bold text-xl tracking-tight text-m3-on-surface">
                {t("menu")}
              </h2>
            </div>
            <button
              onClick={() => setIsSidebarOpen(false)}
              className="p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface-variant"
            >
              <X size={24} />
            </button>
          </div>

          <nav className="flex-grow p-4 space-y-6 overflow-y-auto m3-scrollbar">
            <div className="space-y-1">
              <p className="px-4 text-xs font-bold text-m3-on-surface-variant/40 uppercase tracking-[0.2em] mb-2">
                {t("nav_ops")}
              </p>
              {sidebarNavButton("borrow", <ArrowLeftRight size={20} />, t("nav_borrow"))}
              {sidebarNavButton("return", <RotateCcw size={20} />, t("nav_return"))}
              {sidebarNavButton("exchange", <ArrowRightLeft size={20} />, t("nav_exchange"))}
              {sidebarNavButton("extend", <RefreshCw size={20} />, t("nav_extend"))}
              {sidebarNavButton("qr-scan", <QrCode size={20} />, t("nav_qr"))}
              {sidebarNavButton("duties", <CalendarDays size={20} />, t("nav_duties"))}
              {sidebarNavButton("feedback", <MessageSquare size={20} />, t("nav_feedback"))}
              <button
                onClick={() => {
                  setShowUserGuide(true);
                  setIsSidebarOpen(false);
                }}
                className="w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all text-m3-on-surface-variant hover:bg-m3-surface-variant/20"
              >
                <BookOpen size={20} />
                {t("nav_user_guide")}
              </button>
            </div>

            {isDutyManager && (
              <div className="space-y-1">
                <p className="px-4 text-[0.84375rem] font-bold text-m3-on-surface-variant/40 uppercase tracking-[0.2em] mb-2">
                  {t("nav_mgmt")}
                </p>
                {sidebarNavButton(
                  "duty-manage",
                  <CalendarCog size={20} />,
                  t("nav_duty_manage"),
                  pendingDutyRequestsCount,
                )}
                {userProfile?.role === "admin" && (
                  <>
                    {sidebarNavButton("inventory", <LayoutDashboard size={20} />, t("nav_inventory"))}
                    {sidebarNavButton("uniforms", <Shirt size={20} />, t("nav_uniforms"))}
                    {sidebarNavButton("history", <ClipboardList size={20} />, t("nav_records"))}
                    {sidebarNavButton("uniform-history", <History size={20} />, t("nav_uniform_records"))}
                    {sidebarNavButton("audit-log", <ShieldCheck size={20} />, t("nav_audit"))}
                    {sidebarNavButton("admin", <Settings size={20} />, t("nav_users"))}
                  </>
                )}
              </div>
            )}
          </nav>

          <div className="p-6 border-t border-m3-outline/10 bg-m3-surface-container shrink-0">
            <div className="flex items-center gap-3 mb-6 px-2">
              <div className="w-10 h-10 bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center rounded-full shadow-sm font-bold text-xs">
                {user.displayName?.charAt(0) || "U"}
              </div>
              <div className="overflow-hidden">
                <p className="text-sm font-bold text-m3-on-surface truncate">
                  {user.displayName}
                </p>
                <p className="text-xs text-m3-on-surface-variant uppercase font-bold tracking-wider">
                  {userProfile?.role}
                </p>
              </div>
            </div>
            <div className="mb-3 rounded-2xl bg-white border border-m3-outline/10 p-3 space-y-2 shadow-xs">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[0.6875rem] font-bold text-m3-on-surface-variant">
                  {t("font_size_label")}
                </span>
                <span className="text-[0.625rem] font-bold px-2 py-0.5 rounded-full bg-m3-primary-container/60 text-m3-on-primary-container">
                  {currentFontSizePct}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1 bg-m3-surface-container p-1 rounded-xl">
                {FONT_SIZE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFontSize(opt.id)}
                    aria-label={`${t("font_size_label")}: ${t(opt.labelKey)}`}
                    className={cn(
                      "py-1.5 rounded-lg text-[0.6875rem] font-bold transition-all",
                      fontSize === opt.id
                        ? "bg-m3-primary text-m3-on-primary shadow-sm"
                        : "text-m3-on-surface-variant hover:text-m3-on-surface",
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
            </div>
            <PushNotificationToggle
              userId={user.uid}
              variant="sidebar"
              onNotify={setQuickActionResult}
              t={t}
            />
            <button
              onClick={logout}
              className="w-full bg-red-100 text-red-700 py-3 rounded-2xl text-sm font-bold flex items-center justify-center gap-3 hover:bg-red-200 transition-all active:scale-[0.98]"
            >
              <LogOut size={18} />
              {t("nav_logout")}
            </button>
          </div>
        </div>
      </aside>

      <header className="bg-m3-surface-container sticky top-0 z-30 border-b border-m3-outline/10 shadow-sm pt-safe">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
            <button
              data-tour-id="tour-menu-btn"
              onClick={() => setIsSidebarOpen(true)}
              className="p-2.5 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface touch-manipulation shrink-0"
              title="Open Menu"
              aria-label="Open Menu"
            >
              <Menu size={24} />
            </button>
            <div className="bg-m3-primary p-2 rounded-xl text-m3-on-primary shadow-sm hidden sm:block shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-base sm:text-lg leading-none text-m3-on-surface truncate">
                {t("system_title")}
              </h1>
              <p className="text-[0.625rem] sm:text-xs uppercase font-bold tracking-widest text-m3-on-surface-variant mt-1 truncate">
                {t("system_subtitle")}
              </p>
            </div>
          </div>

          <div
            data-tour-id="tour-header-actions"
            className="flex items-center gap-1.5 sm:gap-4 lg:gap-6 shrink-0"
          >
            <div
              className="hidden md:flex items-center bg-m3-surface-variant/20 rounded-full p-1 border border-m3-outline/5 shadow-inner"
              title={t("font_size_label")}
              aria-label={t("font_size_label")}
            >
              {FONT_SIZE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFontSize(opt.id)}
                  title={`${t("font_size_label")}：${t(opt.labelKey)} (${opt.pct})`}
                  aria-label={`${t("font_size_label")}: ${t(opt.labelKey)}`}
                  className={cn(
                    "px-2.5 py-1 rounded-full text-[0.625rem] font-bold transition-all whitespace-nowrap",
                    fontSize === opt.id
                      ? "bg-m3-primary text-m3-on-primary shadow-sm scale-105"
                      : "text-m3-on-surface-variant hover:text-m3-on-surface",
                  )}
                >
                  {t(opt.labelKey)}
                </button>
              ))}
            </div>

            <div className="flex bg-m3-surface-variant/20 rounded-full p-0.5 sm:p-1 border border-m3-outline/5 transition-all shadow-inner">
              <button
                onClick={() => setLang("zh")}
                className={cn(
                  "px-2 sm:px-3 py-1 rounded-full text-[0.625rem] font-bold transition-all uppercase tracking-tighter",
                  lang === "zh"
                    ? "bg-m3-primary text-m3-on-primary shadow-sm scale-105"
                    : "text-m3-on-surface-variant hover:text-m3-on-surface",
                )}
              >
                中
              </button>
              <button
                onClick={() => setLang("en")}
                className={cn(
                  "px-2 sm:px-3 py-1 rounded-full text-[0.625rem] font-bold transition-all uppercase tracking-tighter",
                  lang === "en"
                    ? "bg-m3-primary text-m3-on-primary shadow-sm scale-105"
                    : "text-m3-on-surface-variant hover:text-m3-on-surface",
                )}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowLoginTodoModal(true)}
              className="relative inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-m3-surface-container hover:bg-m3-surface-variant/50 border border-m3-outline/10 text-m3-on-surface transition-all"
              title={t("todo_modal_title")}
            >
              <Bell size={16} className="text-m3-primary" />
              <span className="hidden sm:inline text-xs font-bold">
                {t("todo_open_btn")}
              </span>
              {todoTotalCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-m3-error text-white text-[0.625rem] font-black flex items-center justify-center">
                  {todoTotalCount}
                </span>
              )}
            </button>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center bg-m3-primary-container text-m3-on-primary-container px-2.5 py-1 sm:px-3 sm:py-1.5 text-[0.625rem] sm:text-xs uppercase font-bold tracking-wider sm:tracking-widest rounded-full shadow-sm border border-m3-primary/10 whitespace-nowrap">
                {t("home")} / {navTabLabel}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative">
                <button
                  onClick={() =>
                    equipState.setActiveMenuId(
                      equipState.activeMenuId === "header-profile"
                        ? null
                        : "header-profile",
                    )
                  }
                  className="flex items-center gap-3 p-1.5 pr-3 hover:bg-m3-surface-variant/20 rounded-full transition-all group"
                >
                  <div className="w-8 h-8 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-full shadow-sm font-bold text-xs transition-transform group-active:scale-95">
                    {user.displayName?.charAt(0) || "U"}
                  </div>
                  <div className="hidden md:block text-left">
                    <p className="text-xs font-bold text-m3-on-surface leading-none">
                      {user.displayName}
                    </p>
                    <p className="text-[0.5625rem] text-m3-on-surface-variant uppercase font-bold tracking-tighter mt-1 opacity-60">
                      {userProfile?.role}
                    </p>
                  </div>
                  <ChevronDown
                    size={14}
                    className={cn(
                      "text-m3-on-surface-variant transition-transform duration-300",
                      equipState.activeMenuId === "header-profile" &&
                        "rotate-180",
                    )}
                  />
                </button>

                {equipState.activeMenuId === "header-profile" && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => equipState.setActiveMenuId(null)}
                    />
                    <div className="absolute right-0 mt-3 w-56 rounded-[28px] bg-m3-surface-container shadow-2xl z-20 border border-m3-outline/10 p-2 animate-in fade-in zoom-in-95 duration-200">
                      <div className="p-4 border-b border-m3-outline/5 mb-2">
                        <p className="text-sm font-bold text-m3-on-surface">
                          {user.displayName}
                        </p>
                        <p className="text-xs text-m3-on-surface-variant truncate">
                          {user.email}
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          authState.setShowProfileModal(true);
                          equipState.setActiveMenuId(null);
                        }}
                        className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                      >
                        <Lock size={18} className="text-m3-primary" />
                        {t("change_password")}
                      </button>
                      <button
                        onClick={() => {
                          setShowUserGuide(true);
                          equipState.setActiveMenuId(null);
                        }}
                        className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                      >
                        <BookOpen size={18} className="text-m3-primary" />
                        {t("nav_user_guide")}
                      </button>
                      <div className="h-px bg-m3-outline/10 my-1 mx-2" />
                      <button
                        onClick={() => {
                          void logout();
                          equipState.setActiveMenuId(null);
                        }}
                        className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-red-600 w-full text-left hover:bg-red-100 rounded-2xl transition-colors"
                      >
                        <LogOut size={18} />
                        {t("nav_logout")}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] md:pb-8">
        {equipState.isLocked && (
          <div className="mb-6 px-5 py-4 rounded-2xl bg-m3-error-container text-m3-on-error-container border border-m3-error/25 shadow-sm font-bold flex items-center gap-3 animate-in slide-in-from-top-4 duration-300">
            <AlertCircle size={22} className="shrink-0" />
            <span>{equipState.lockMessage}</span>
          </div>
        )}

        {activeTab === "inventory" && (
          <EquipmentInventoryTab
            searchTerm={equipState.searchTerm}
            setSearchTerm={equipState.setSearchTerm}
            filterCategory={equipState.filterCategory}
            setFilterCategory={equipState.setFilterCategory}
            filterStatus={equipState.filterStatus}
            setFilterStatus={equipState.setFilterStatus}
            categories={equipState.categories}
            filteredEquipment={equipState.filteredEquipment}
            userProfile={userProfile}
            activeMenuId={equipState.activeMenuId}
            setActiveMenuId={equipState.setActiveMenuId}
            onEditEquipment={(item) => {
              equipState.setEditingEquipment(item);
              equipState.setShowEditModal(true);
            }}
            onViewQrCode={(item) => {
              equipState.setQrData([{ name: item.name, code: item.id }]);
              equipState.setShowQrModal(true);
            }}
            onRequestDeleteEquipment={(item) => {
              equipState.setEquipmentToDelete(item);
              equipState.setShowDeleteConfirm(true);
            }}
            t={t}
          />
        )}

        {activeTab === "borrow" && (
          <EquipmentBorrowTab
            borrowContext={equipState.borrowContext}
            setBorrowContext={equipState.setBorrowContext}
            userProfile={userProfile}
            equipment={equipment}
            selectedItemForAction={equipState.selectedItemForAction}
            setSelectedItemForAction={equipState.setSelectedItemForAction}
            isLocked={equipState.isLocked}
            onBorrow={equipState.handleBorrow}
            t={t}
          />
        )}

        {activeTab === "return" && (
          <EquipmentReturnTab
            returnContext={equipState.returnContext}
            setReturnContext={equipState.setReturnContext}
            userProfile={userProfile}
            equipment={equipment}
            selectedItemForAction={equipState.selectedItemForAction}
            setSelectedItemForAction={equipState.setSelectedItemForAction}
            isLocked={equipState.isLocked}
            onReturn={equipState.handleReturn}
            t={t}
          />
        )}

        {activeTab === "qr-scan" && (
          <EquipmentQrScanTab
            borrowContext={equipState.borrowContext}
            setBorrowContext={equipState.setBorrowContext}
            userUid={user?.uid}
            userProfile={userProfile}
            scannedItem={equipState.scannedItem}
            onBorrow={equipState.handleBorrow}
            onGoToReturn={(item) => {
              equipState.setSelectedItemForAction(item);
              setActiveTab("return");
              setTimeout(() => {
                const el = document.getElementById("selected-item-area");
                if (el) el.scrollIntoView({ behavior: "smooth" });
              }, 100);
            }}
            t={t}
          />
        )}

        {activeTab === "extend" && (
          <EquipmentExtendTab
            extendContext={equipState.extendContext}
            setExtendContext={equipState.setExtendContext}
            userProfile={userProfile}
            equipment={equipment}
            records={records}
            isLocked={equipState.isLocked}
            onExtend={equipState.handleExtend}
            t={t}
          />
        )}

        {activeTab === "exchange" && (
          <EquipmentExchangeTab
            exchangeContext={equipState.exchangeContext}
            setExchangeContext={equipState.setExchangeContext}
            userProfile={userProfile}
            exchangeOriginalBorrowerItems={
              equipState.exchangeOriginalBorrowerItems
            }
            selectedExchangeItems={equipState.selectedExchangeItems}
            setSelectedExchangeItems={equipState.setSelectedExchangeItems}
            isLocked={equipState.isLocked}
            onSearchExchangeItems={equipState.searchExchangeItems}
            onExchange={equipState.handleExchange}
            t={t}
          />
        )}

        {activeTab === "duties" && (
          <Suspense fallback={<LoadingFallback />}>
            <DutySchedule
              duties={allDuties}
              dutyRequests={dutyRequests}
              pendingRequestsCount={pendingDutyRequestsCount}
              currentUserUid={user.uid}
              currentUserProfile={userProfile}
              currentUserRank={userProfile?.rank}
              currentUserMemberNo={userProfile?.memberNumber}
              canManageDuties={isDutyManager}
              onGoToManage={() => setActiveTab("duty-manage")}
              onLoadPastDuties={loadPastDuties}
              hasLoadedPastDuties={hasLoadedPastDuties}
              hasMorePastDuties={hasMorePastDuties}
              isLoadingPastDuties={isLoadingPastDuties}
              onNotify={setQuickActionResult}
              onAuditLog={logAuditAction}
              t={t}
            />
          </Suspense>
        )}

        {activeTab === "duty-manage" && isDutyManager && (
          <Suspense fallback={<LoadingFallback />}>
            <DutyManagement
              duties={allDuties}
              dutyRequests={dutyRequests}
              users={users}
              currentUser={user}
              currentUserProfile={userProfile}
              onNotify={setQuickActionResult}
              onAuditLog={logAuditAction}
              onLoadPastDuties={loadPastDuties}
              hasLoadedPastDuties={hasLoadedPastDuties}
              hasMorePastDuties={hasMorePastDuties}
              isLoadingPastDuties={isLoadingPastDuties}
              initialFilter={dutyManageNavRequest?.filter}
              initialFilterNonce={dutyManageNavRequest?.nonce}
              t={t}
            />
          </Suspense>
        )}

        {activeTab === "feedback" && (
          <Suspense fallback={<LoadingFallback />}>
            <FeedbackForm
              user={user}
              userProfile={userProfile}
              t={t}
              onAuditLog={logAuditAction}
            />
          </Suspense>
        )}

        {activeTab === "admin" && userProfile?.role === "admin" && (
          <Suspense fallback={<LoadingFallback />}>
            <AdminPanel
              user={user}
              userProfile={userProfile}
              users={users}
              equipment={equipment}
              activeMenuId={equipState.activeMenuId}
              isImporting={equipState.isImporting}
              isLocked={equipState.isLocked}
              t={t}
              setActiveTab={setActiveTab}
              logout={logout}
              setActiveMenuId={equipState.setActiveMenuId}
              setShowAddUserModal={adminUserState.setShowAddUserModal}
              setSelectedBulkUserIds={adminUserState.setSelectedBulkUserIds}
              setShowBulkPasswordModal={adminUserState.setShowBulkPasswordModal}
              setEditingUser={adminUserState.setEditingUser}
              setShowEditUserModal={adminUserState.setShowEditUserModal}
              handleAmendUserPassword={adminUserState.handleAmendUserPassword}
              handleToggleUserStatus={adminUserState.handleToggleUserStatus}
              updateUserRole={adminUserState.updateUserRole}
              handleMigrateEquipmentIDs={equipState.handleMigrateEquipmentIDs}
              handleBatchQrCodes={equipState.handleBatchQrCodes}
              setQrData={equipState.setQrData}
              setShowQrModal={equipState.setShowQrModal}
              setEditingEquipment={equipState.setEditingEquipment}
              setShowEditModal={equipState.setShowEditModal}
              setShowAddModal={equipState.setShowAddModal}
              deleteEquipment={equipState.deleteEquipment}
              setIsImporting={equipState.setIsImporting}
              formatDateTime={formatDateTime}
              handleImportCSV={equipState.handleImportCSV}
              onNotify={setQuickActionResult}
              onAuditLog={logAuditAction}
            />
          </Suspense>
        )}

        {activeTab === "history" && userProfile?.role === "admin" && (
          <Suspense fallback={<LoadingFallback />}>
            <EquipmentHistoryTab
              records={historyRecords}
              hasMore={hasMoreHistoryRecords}
              isLoading={isLoadingHistoryRecords}
              onLoadMore={loadMoreHistoryRecords}
              formatDateTime={formatDateTime}
              t={t}
            />
          </Suspense>
        )}

        {activeTab === "uniforms" && userProfile?.role === "admin" && (
          <Suspense fallback={<LoadingFallback />}>
            <UniformVoucherTab
              uniformItems={uniformItems}
              uniformTransactionType={uniformState.uniformTransactionType}
              setUniformTransactionType={uniformState.setUniformTransactionType}
              uniformVoucherState={uniformState.uniformVoucherState}
              setUniformVoucherState={uniformState.setUniformVoucherState}
              uniformItemSearches={uniformState.uniformItemSearches}
              setUniformItemSearches={uniformState.setUniformItemSearches}
              users={users}
              userSearchTerm={adminUserState.userSearchTerm}
              setUserSearchTerm={adminUserState.setUserSearchTerm}
              showMemberSelectModal={uniformState.showMemberSelectModal}
              setShowMemberSelectModal={uniformState.setShowMemberSelectModal}
              applyUniformDefaults={uniformState.applyUniformDefaults}
              onRankChange={uniformState.handleRankChange}
              onGenderChange={uniformState.handleGenderChange}
              onSeedInventory={seedInventory}
              onOpenUniformHistory={() => setActiveTab("uniform-history")}
              onSubmitVoucher={uniformState.submitUniformVoucher}
              t={t}
            />
          </Suspense>
        )}

        {activeTab === "uniform-history" && userProfile?.role === "admin" && (
          <Suspense fallback={<LoadingFallback />}>
            <UniformHistory
              uniformRecords={uniformRecords}
              uniformItems={uniformItems}
              uniformHistorySearch={uniformState.uniformHistorySearch}
              setUniformHistorySearch={uniformState.setUniformHistorySearch}
              quickActionResult={quickActionResult}
              formatDateTime={formatDateTime}
              setSelectedUniformRecord={uniformState.setSelectedUniformRecord}
              setPicSignatureData={uniformState.setPicSignatureData}
              setMemberSignatureData={uniformState.setMemberSignatureData}
              setShowSignatureModal={setShowSignatureModal}
              handleReverseUniformRecord={
                uniformState.handleReverseUniformRecord
              }
              handleExportSingleRecordPDF={
                uniformState.handleExportSingleRecordPDF
              }
              handleExportMemberHistoryPDF={
                uniformState.handleExportMemberHistoryPDF
              }
              handleDownloadMemberHistoryPDF={
                uniformState.handleDownloadMemberHistoryPDF
              }
              handlePrefillRestockFromHistory={
                uniformState.handlePrefillRestockFromHistory
              }
              handlePrefillDischargeReturn={
                uniformState.handlePrefillDischargeReturn
              }
              t={t}
            />
          </Suspense>
        )}

        {activeTab === "audit-log" && userProfile?.role === "admin" && (
          <Suspense fallback={<LoadingFallback />}>
            <AuditLogTab
              filteredAuditLogs={filteredAuditLogs}
              auditActionFilter={auditActionFilter}
              setAuditActionFilter={setAuditActionFilter}
              auditFilterCounts={auditFilterCounts}
              currentlyBorrowedCount={
                equipState.getCurrentlyBorrowedItems().length
              }
              isSendingTelegramBorrowed={equipState.isSendingTelegramBorrowed}
              onExportBorrowedToTelegram={
                equipState.handleExportBorrowedListToTelegram
              }
              formatDateTime={formatDateTime}
              t={t}
            />
          </Suspense>
        )}

        {equipState.showAddModal && (
          <Suspense fallback={null}>
            <AddEquipmentModal
              newEquipment={equipState.newEquipment}
              setNewEquipment={equipState.setNewEquipment}
              onSubmit={equipState.handleAddEquipment}
              onClose={() => equipState.setShowAddModal(false)}
              t={t}
            />
          </Suspense>
        )}
        {equipState.showEditModal && equipState.editingEquipment && (
          <Suspense fallback={null}>
            <EditEquipmentModal
              editingEquipment={equipState.editingEquipment}
              setEditingEquipment={equipState.setEditingEquipment}
              editAccessoryInput={equipState.editAccessoryInput}
              setEditAccessoryInput={equipState.setEditAccessoryInput}
              onAddAccessory={equipState.addEditAccessory}
              onRemoveAccessory={equipState.removeEditAccessory}
              onSubmit={equipState.handleUpdateEquipment}
              onClose={() => {
                equipState.setShowEditModal(false);
                equipState.setEditingEquipment(null);
              }}
              t={t}
            />
          </Suspense>
        )}
        {adminUserState.showAddUserModal && (
          <Suspense fallback={null}>
            <AddUserModal
              newUserProfile={adminUserState.newUserProfile}
              setNewUserProfile={adminUserState.setNewUserProfile}
              onSubmit={adminUserState.handleAddUser}
              onClose={() => adminUserState.setShowAddUserModal(false)}
              t={t}
            />
          </Suspense>
        )}
        {adminUserState.showEditUserModal && adminUserState.editingUser && (
          <Suspense fallback={null}>
            <EditUserModal
              editingUser={adminUserState.editingUser}
              setEditingUser={adminUserState.setEditingUser}
              onSubmit={adminUserState.handleUpdateUser}
              onClose={() => {
                adminUserState.setShowEditUserModal(false);
                adminUserState.setEditingUser(null);
              }}
              t={t}
            />
          </Suspense>
        )}
        {adminUserState.showBulkPasswordModal && (
          <Suspense fallback={null}>
            <BulkPasswordModal
              users={users}
              selectedBulkUserIds={adminUserState.selectedBulkUserIds}
              setSelectedBulkUserIds={adminUserState.setSelectedBulkUserIds}
              isLocked={equipState.isLocked}
              onConfirm={adminUserState.confirmBulkPasswordUpdate}
              onClose={() => adminUserState.setShowBulkPasswordModal(false)}
              t={t}
            />
          </Suspense>
        )}
        {equipState.showQrModal && equipState.qrData.length > 0 && (
          <Suspense fallback={null}>
            <QrCodeModal
              qrData={equipState.qrData}
              onPrint={equipState.handlePrintQr}
              onClose={() => {
                equipState.setShowQrModal(false);
                equipState.setQrData([]);
              }}
              t={t}
            />
          </Suspense>
        )}
        {equipState.showDeleteConfirm && equipState.equipmentToDelete && (
          <Suspense fallback={null}>
            <DeleteEquipmentModal
              equipmentToDelete={equipState.equipmentToDelete}
              onConfirm={equipState.confirmDeleteEquipment}
              onClose={() => {
                equipState.setShowDeleteConfirm(false);
                equipState.setEquipmentToDelete(null);
              }}
              t={t}
            />
          </Suspense>
        )}
        {equipState.showImportConfirm && equipState.pendingImport && (
          <Suspense fallback={null}>
            <ImportConfirmModal
              pendingImport={equipState.pendingImport}
              onImportAll={() =>
                equipState.executeImport(
                  equipState.pendingImport!.toAdd,
                  equipState.pendingImport!.toUpdate,
                )
              }
              onImportNewOnly={() =>
                equipState.executeImport(equipState.pendingImport!.toAdd, [])
              }
              onClose={() => {
                equipState.setShowImportConfirm(false);
                equipState.setPendingImport(null);
              }}
              t={t}
            />
          </Suspense>
        )}
        {equipState.showDeleteRecordConfirm && equipState.recordToDelete && (
          <Suspense fallback={null}>
            <DeleteRecordModal
              recordToDelete={equipState.recordToDelete}
              formatDateTime={formatDateTime}
              onConfirm={equipState.confirmDeleteRecord}
              onClose={() => {
                equipState.setShowDeleteRecordConfirm(false);
                equipState.setRecordToDelete(null);
              }}
              t={t}
            />
          </Suspense>
        )}
        {adminUserState.showDeleteUserConfirm && adminUserState.userToDelete && (
          <Suspense fallback={null}>
            <ToggleUserStatusModal
              userToDelete={adminUserState.userToDelete}
              onConfirm={adminUserState.confirmToggleUserStatus}
              onClose={() => {
                adminUserState.setShowDeleteUserConfirm(false);
                adminUserState.setUserToDelete(null);
              }}
              t={t}
            />
          </Suspense>
        )}
        {adminUserState.showAmendPasswordModal &&
          adminUserState.amendPasswordUser && (
            <Suspense fallback={null}>
              <AmendPasswordModal
                amendPasswordUser={adminUserState.amendPasswordUser}
                isAmendingPassword={adminUserState.isAmendingPassword}
                onConfirm={() =>
                  void adminUserState.confirmAmendUserPassword({
                    preventDefault() {},
                  } as React.FormEvent)
                }
                onClose={() => {
                  adminUserState.setShowAmendPasswordModal(false);
                  adminUserState.setAmendPasswordUser(null);
                }}
                t={t}
              />
            </Suspense>
          )}
        {authState.showFirstTimePasswordModal && (
          <Suspense fallback={null}>
            <FirstTimePasswordModal
              firstTimePassword={authState.firstTimePassword}
              setFirstTimePassword={authState.setFirstTimePassword}
              isRegisteringFirstTime={authState.isRegisteringFirstTime}
              onSubmit={authState.handleFirstTimeRegister}
              onClose={() => {
                authState.setShowFirstTimePasswordModal(false);
                authState.setFirstTimePassword("");
              }}
              t={t}
            />
          </Suspense>
        )}
      </main>

      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 bg-m3-surface-container border-t border-m3-outline/10 z-40 md:hidden grid grid-cols-6 items-center pt-1.5 px-1 pb-safe shadow-[0px_-4px_12px_rgba(0,0,0,0.05)] touch-manipulation"
      >
        {(
          [
            ["borrow", ArrowLeftRight, "nav_borrow"],
            ["return", RotateCcw, "nav_return"],
            ["exchange", ArrowRightLeft, "nav_exchange"],
            ["extend", RefreshCw, "nav_extend"],
            ["qr-scan", QrCode, "nav_scan"],
            ["duties", CalendarDays, "nav_duties"],
          ] as Array<[ActiveTab, React.ComponentType<any>, string]>
        ).map(([tab, Icon, labelKey]) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            aria-current={activeTab === tab ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-2xl transition-all min-w-0",
              activeTab === tab
                ? "text-m3-primary"
                : "text-m3-on-surface-variant opacity-60",
            )}
          >
            <Icon size={20} className={activeTab === tab ? "scale-110" : ""} />
            <span className="text-[0.625rem] font-bold leading-tight text-center tracking-tight">
              {t(labelKey)}
            </span>
          </button>
        ))}
      </nav>
      {allModals}
    </div>
  );
}
