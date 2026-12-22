/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from "react";
import { useState, useEffect, useRef, lazy, Suspense, useMemo } from "react";
import type SignatureCanvasType from "react-signature-canvas";
import type { Html5QrcodeScanner as Html5QrcodeScannerType } from "html5-qrcode";

import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  doc,
  query,
  orderBy,
  serverTimestamp,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  where,
  limit,
  Timestamp,
  writeBatch,
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import type { User } from "firebase/auth";
import {
  auth,
  db,
  loginWithGoogle,
  loginWithEmail,
  registerWithEmail,
  resetPassword,
  updateDisplayName,
  adminCreateUser,
  logout,
  verifyResetCode,
  confirmReset,
  reauthenticate,
  changePassword,
  subscribeForegroundMessages,
} from "./firebase";
import {
  Equipment,
  BorrowRecord,
  UserProfile,
  EquipmentStatus,
  Accessory,
  UniformItem,
  UniformRecord,
  UniformRecordItem,
  UniformCategory,
  AuditLog,
  Duty,
  DutyRequest,
  UserRole,
} from "./types";
import { cn } from "./lib/utils";
import { escapeHtml } from "./lib/sanitize";
import { sendTelegramEvent } from "./lib/telegram";
import { StatusBadge } from "./components/StatusBadge";
import { ErrorBoundary, LoadingFallback } from "./components/ErrorBoundary";
import { createTranslator, Language } from "./i18n/translations";
import {
  CLOTHING_SIZES,
  SHOE_SIZES,
  BERET_SIZES,
  RANKS,
  INITIAL_UNIFORM_ITEMS,
  getUniformRankGroup,
  getCategoryByRank,
} from "./data/uniformCatalog";
import {
  formatDateTime,
  checkMaintenanceNeeded,
  getEquipmentReturnDeadline,
} from "./utils/equipmentHelpers";
import Papa from "papaparse";
import {
  Package,
  History,
  Plus,
  LogOut,
  LogIn,
  CheckCircle2,
  Clock,
  AlertCircle,
  CheckCircle,
  ChevronRight,
  Search,
  Filter,
  User as UserIcon,
  ArrowLeftRight,
  Shield,
  Hash,
  Calendar,
  FileText,
  QrCode,
  Camera,
  Settings,
  Trash2,
  Edit,
  X,
  Key,
  Lock,
  Check,
  RotateCcw,
  Menu,
  UserPlus,
  UserX,
  Shirt,
  Users,
  Minus,
  ArrowRight,
  ArrowRightLeft,
  List,
  RefreshCw,
  FileDown,
  FileSpreadsheet,
  Printer,
  Upload,
  AlertTriangle,
  MoreVertical,
  ChevronDown,
  LayoutDashboard,
  ClipboardList,
  ShieldCheck,
  MessageSquare,
  Send,
  Loader2,
  BookOpen,
  CalendarDays,
  CalendarCog,
  Bell,
} from "lucide-react";
import {
  format,
  addDays,
  differenceInDays,
  parseISO,
  startOfDay,
  isBefore,
  isSameDay,
} from "date-fns";
import { QRCodeSVG } from "qrcode.react";

const AdminPanel = lazy(() => import("./components/AdminPanel"));
const UniformHistory = lazy(() => import("./components/UniformHistory"));
const FeedbackForm = lazy(() => import("./components/FeedbackForm"));
const SignatureCanvas = lazy(() => import("react-signature-canvas"));
const UserGuideModal = lazy(() => import("./components/UserGuideModal"));
const DutySchedule = lazy(() => import("./components/DutySchedule"));
const DutyManagement = lazy(() => import("./components/DutyManagement"));
import LoginTodoModal from "./components/LoginTodoModal";
import PushNotificationToggle from "./components/PushNotificationToggle";
import SignedIntegerInput from "./components/SignedIntegerInput";
import ToastNotification, { type ToastPayload } from "./components/ToastNotification";
import type { MemberUniformSummary } from "./utils/uniformHoldings";

enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
) {
  const safeMessage = error instanceof Error ? error.message : String(error);
  console.error(`Firestore ${operationType} error at ${path || "unknown"}:`, safeMessage);
  throw new Error(`[Firestore ${operationType.toUpperCase()} Error] ${safeMessage}`);
}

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

  type FontSizePreference = "sm" | "md" | "lg" | "xl";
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

  const fontSizeOptions: {
    id: FontSizePreference;
    labelKey: string;
    pct: string;
  }[] = [
    { id: "sm", labelKey: "font_size_sm", pct: "90%" },
    { id: "md", labelKey: "font_size_md", pct: "100%" },
    { id: "lg", labelKey: "font_size_lg", pct: "115%" },
    { id: "xl", labelKey: "font_size_xl", pct: "130%" },
  ];
  const currentFontSizePct =
    fontSizeOptions.find((opt) => opt.id === fontSize)?.pct || "100%";

  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [records, setRecords] = useState<BorrowRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [duties, setDuties] = useState<Duty[]>([]);
  const [dutyRequests, setDutyRequests] = useState<DutyRequest[]>([]);
  const [dutiesLoaded, setDutiesLoaded] = useState(false);
  const [dutyRequestsLoaded, setDutyRequestsLoaded] = useState(false);
  const [equipmentLoaded, setEquipmentLoaded] = useState(false);
  const [seenDutyRequestKeys, setSeenDutyRequestKeys] = useState<string[]>([]);
  const [dismissedDutyRequestKeys, setDismissedDutyRequestKeys] = useState<string[]>([]);
  const [showLoginTodoModal, setShowLoginTodoModal] = useState(false);
  const [dutyManageNavRequest, setDutyManageNavRequest] = useState<{
    filter: "upcoming" | "requests";
    nonce: number;
  } | null>(null);
  const hasAutoShownTodoRef = useRef<string | null>(null);
  const lastAutoPoppedReqSigRef = useRef<string>("");
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditActionFilter, setAuditActionFilter] = useState<
    "all" | "extend" | "borrow" | "return" | "exchange" | "uniform" | "other"
  >("all");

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

    const coveredOriginalIds = new Set<string>();
    records.forEach((r) => {
      if (r.isExtension && r.originalRecordId) {
        coveredOriginalIds.add(r.originalRecordId);
      }
    });

    const synthesizedExtensionLogs: AuditLog[] = [];

    records.forEach((r) => {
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

    records.forEach((r) => {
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
  }, [auditLogs, records, equipment]);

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
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<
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
    | "duty-manage"
  >(() => {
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
        return param as any;
      }
    } catch {
      // Ignore URL parse error
    }
    return "borrow";
  });

  // Handle Service Worker notification clicks while app is open & foreground FCM pushes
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
          targetTab = new URL(data.url, window.location.origin).searchParams.get("tab") || "";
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
      setActiveTab(targetTab as any);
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
  }, [user, userProfile?.role]);

  // First-login User Guide Modal state (with per-user "never show again" persistence)
  const [showUserGuide, setShowUserGuide] = useState(false);
  const [neverShowUserGuide, setNeverShowUserGuide] = useState(false);
  const guideCheckedUidRef = React.useRef<string | null>(null);

  const getUserGuideDismissKey = (uid: string) => `cwb_guide_dismissed_v1_${uid}`;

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
      if (!dismissed) {
        setShowUserGuide(true);
      }
    } catch {
      setShowUserGuide(true);
    }
  }, [loading, user, userProfile]);

  const handleCloseUserGuide = (forceDismissForever?: boolean) => {
    const shouldDismissForever = forceDismissForever === true || neverShowUserGuide;
    if (forceDismissForever === true) {
      setNeverShowUserGuide(true);
    }
    if (user?.uid) {
      try {
        const key = getUserGuideDismissKey(user.uid);
        if (shouldDismissForever) {
          localStorage.setItem(key, "true");
        } else {
          localStorage.removeItem(key);
        }
      } catch {
        // Ignore storage restrictions
      }
    }
    setShowUserGuide(false);
  };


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
      setQuickActionResult({ type: "success", message: t("default_uniform_imported") });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, "uniform_inventory");
    }
  };

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");
  const [filterStatus, setFilterStatus] = useState<EquipmentStatus | "All">(
    "All",
  );

  // Uniforms State
  const [uniformItems, setUniformItems] = useState<UniformItem[]>([]);
  const [uniformRecords, setUniformRecords] = useState<UniformRecord[]>([]);
  const [showAddUniformModal, setShowAddUniformModal] = useState(false);
  const [showMemberSelectModal, setShowMemberSelectModal] = useState(false);
  const [uniformTransactionType, setUniformTransactionType] = useState<
    "issue" | "exchange" | "return" | "backorder" | "restock" | "reversal"
  >("issue");
  const [showUniformVoucherModal, setShowUniformVoucherModal] = useState(false);
  const [reversalOfRecordId, setReversalOfRecordId] = useState<string | null>(
    null,
  );
  const [selectedUniformRecord, setSelectedUniformRecord] =
    useState<UniformRecord | null>(null);
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [backendGasConfigured, setBackendGasConfigured] = useState(false);

  // Wipe any legacy browser-cached GAS URL on startup (GAS URL is strictly server-locked)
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
  const [isSubmittingPdf, setIsSubmittingPdf] = useState(false);
  const [isPrintingVoucher, setIsPrintingVoucher] = useState(false);
  const [isDownloadingHistoryPdf, setIsDownloadingHistoryPdf] = useState(false);
  const [signatureModalFeedback, setSignatureModalFeedback] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const [showVoucherPreview, setShowVoucherPreview] = useState(false);
  const [voucherPreviewMode, setVoucherPreviewMode] = useState<"single" | "history">("single");
  const [voucherPreviewHtml, setVoucherPreviewHtml] = useState("");
  const [picSignatureData, setPicSignatureData] = useState<string | null>(null);
  const [memberSignatureData, setMemberSignatureData] = useState<string | null>(null);

  // Reset modal feedback when modal opens/closes or record changes
  useEffect(() => {
    if (!showSignatureModal) {
      setSignatureModalFeedback(null);
      setShowVoucherPreview(false);
      setVoucherPreviewMode("single");
      setVoucherPreviewHtml("");
    }
  }, [showSignatureModal]);

  // Build isolated live preview HTML inside Signature Modal when expanded
  useEffect(() => {
    if (!showSignatureModal || !showVoucherPreview || !selectedUniformRecord) return;
    let cancelled = false;

    (async () => {
      try {
        const templates = await import("./utils/uniformPdfTemplates");
        let bodyContent = "";
        let title = "Voucher Preview";

        if (voucherPreviewMode === "history") {
          const userRecords = await getUserRelatedUniformRecords(selectedUniformRecord);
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
          setVoucherPreviewHtml(templates.buildFullVoucherHtmlDocument(title, bodyContent));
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
  const FIXED_VOUCHER_RECIPIENT_EMAIL = "yklam121159@gmail.com";
  const buildVoucherRecipientEmails = (extraEmails: string): string => {
    const seen = new Set<string>([FIXED_VOUCHER_RECIPIENT_EMAIL.toLowerCase()]);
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
    return [FIXED_VOUCHER_RECIPIENT_EMAIL, ...extras].join(", ");
  };

  const [recipientEmailInput, setRecipientEmailInput] = useState<string>("");

  useEffect(() => {
    if (selectedUniformRecord) {
      const targetUser = users.find(
        (u) =>
          (selectedUniformRecord.userId && u.uid === selectedUniformRecord.userId) ||
          (selectedUniformRecord.userMemberNo && u.memberNumber === selectedUniformRecord.userMemberNo) ||
          (selectedUniformRecord.userName && u.displayName?.trim().toLowerCase() === selectedUniformRecord.userName.trim().toLowerCase()),
      );
      const memberEmail = (targetUser?.email || "").trim();
      setRecipientEmailInput(
        memberEmail.toLowerCase() === FIXED_VOUCHER_RECIPIENT_EMAIL.toLowerCase()
          ? ""
          : memberEmail,
      );
    }
  }, [selectedUniformRecord, users, user, userProfile]);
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
  const [userSearchTerm, setUserSearchTerm] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [showBulkPasswordModal, setShowBulkPasswordModal] = useState(false);
  const [selectedBulkUserIds, setSelectedBulkUserIds] = useState<string[]>([]);
  const [showEditUserModal, setShowEditUserModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrData, setQrData] = useState<{ name: string; code: string }[]>([]);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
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
  const [newUserProfile, setNewUserProfile] = useState({
    displayName: "",
    email: "",
    password: "",
    role: "user" as UserRole,
    rank: "",
    memberNumber: "",
  });
  const [isImporting, setIsImporting] = useState(false);
  const [isImportingUsers, setIsImportingUsers] = useState(false);
  const toastIdRef = useRef(0);
  const [quickActionResult, setQuickActionResultState] =
    useState<ToastPayload | null>(null);
  const setQuickActionResult = (
    next: Omit<ToastPayload, "id"> | null,
  ) => {
    if (!next) {
      setQuickActionResultState(null);
      return;
    }
    toastIdRef.current += 1;
    setQuickActionResultState({ ...next, id: toastIdRef.current });
  };
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [resetPasswordCode, setResetPasswordCode] = useState<string | null>(
    null,
  );
  const [newPassword, setNewPassword] = useState("");
  const [isConfirmingReset, setIsConfirmingReset] = useState(false);
  const [showAmendPasswordModal, setShowAmendPasswordModal] = useState(false);
  const [amendPasswordUser, setAmendPasswordUser] =
    useState<UserProfile | null>(null);
  const [isAmendingPassword, setIsAmendingPassword] = useState(false);
  const [isFirstTimeUse, setIsFirstTimeUse] = useState(false);
  const [firstTimeRank, setFirstTimeRank] = useState("");
  const [firstTimeMemberNumber, setFirstTimeMemberNumber] = useState("");
  const [firstTimeEmail, setFirstTimeEmail] = useState("");
  const [isVerifyingFirstTime, setIsVerifyingFirstTime] = useState(false);
  const [showFirstTimePasswordModal, setShowFirstTimePasswordModal] =
    useState(false);
  const [firstTimePassword, setFirstTimePassword] = useState("");
  const [isRegisteringFirstTime, setIsRegisteringFirstTime] = useState(false);
  const [verifiedUserDocId, setVerifiedUserDocId] = useState<string | null>(
    null,
  );
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [profileNewPassword, setProfileNewPassword] = useState("");
  const [profileConfirmPassword, setProfileConfirmPassword] = useState("");
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);

  interface EquipmentEmailNotificationPayload {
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

  const [isSendingTelegramBorrowed, setIsSendingTelegramBorrowed] = useState(false);

  // Helper to accurately get all currently borrowed items (reconciling equipment and active borrow records)
  // Ensures that items that underwent exchange or extension are always included with accurate receiver/duty details
  const getCurrentlyBorrowedItems = () => {
    const borrowedMap = new Map<string, any>();

    // 1. Equipment items with status === "borrowed"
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

    // 2. Active records in case an item was exchanged or active record exists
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
        } else {
          // If record has exchange details or active receiver info, update
          if (rec.isExchange || !existing.currentBorrowerName || existing.currentBorrowerName === "未知借用人") {
            if (rec.borrowerName) existing.currentBorrowerName = rec.borrowerName;
            if (rec.rank) existing.currentBorrowerRank = rec.rank;
            if (rec.memberNumber) existing.currentBorrowerMemberNumber = rec.memberNumber;
            if (rec.dutyDate) existing.currentBorrowerDutyDate = rec.dutyDate;
            if (rec.dutyMatter) existing.currentBorrowerDutyMatter = rec.dutyMatter;
          }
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
        logAuditAction(
          "匯出借出裝備到Telegram",
          "ALL_BORROWED",
          "已借出裝備清單",
          `管理員即時匯出共 ${reportedCount} 項借出裝備資料至 Telegram 群組 (包含交換與現有借用裝備)`,
        );
      } else {
        setQuickActionResult({
          type: "error",
          message: "發送 Telegram 訊息失敗，請確認伺服器端 TELEGRAM_BOT_TOKEN 與 TELEGRAM_CHAT_ID 設定。",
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
  const [submissionHistory, setSubmissionHistory] = useState<number[]>([]);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [lockMessage, setLockMessage] = useState("");
  const [showDeleteUserConfirm, setShowDeleteUserConfirm] = useState(false);
  const [userToDelete, setUserToDelete] = useState<UserProfile | null>(null);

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
    // Check against current equipment IDs to minimize collisions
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
      // Auto unlock after 60 seconds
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
    } catch (e) {
      return null;
    }
  };

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileNewPassword !== profileConfirmPassword) {
      setQuickActionResult({ type: "error", message: t("password_mismatch") });
      return;
    }

    setIsUpdatingProfile(true);
    try {
      // 1. Re-authenticate
      await reauthenticate(currentPassword);

      // 2. Change password
      await changePassword(profileNewPassword);

      void logAuditAction(
        "更新個人密碼 Update Password",
        user.uid,
        userProfile?.displayName || user.email || "-",
        "隊員自行更新登入密碼",
      );

      setQuickActionResult({ type: "success", message: t("password_updated") });
      setShowProfileModal(false);
      setCurrentPassword("");
      setProfileNewPassword("");
      setProfileConfirmPassword("");
    } catch (error: any) {
      console.error("Profile update error:", error);
      let message = t("update_failed");
      if (
        error.code === "auth/wrong-password" ||
        error.code === "auth/invalid-credential"
      ) {
        message = t("invalid_credential");
      } else if (error.code === "auth/weak-password") {
        message = t("password_too_weak");
      } else {
        message = `${t("error")}: ${error.message || t("unknown_error")}`;
      }
      setQuickActionResult({ type: "error", message });
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  const handleFirstTimeVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsVerifyingFirstTime(true);
    try {
      const q = query(
        collection(db, "users"),
        where("email", "==", firstTimeEmail),
        where("rank", "==", firstTimeRank),
        where("memberNumber", "==", firstTimeMemberNumber),
        limit(1),
      );
      const querySnapshot = await getDocs(q);

      if (!querySnapshot.empty) {
        const userDoc = querySnapshot.docs[0];
        setVerifiedUserDocId(userDoc.id);
        setShowFirstTimePasswordModal(true);
        setIsFirstTimeUse(false);
      } else {
        setQuickActionResult({
          type: "error",
          title: t("verification_failed"),
          message: t("data_mismatch"),
        });
      }
    } catch (error) {
      console.error("First time verify error:", error);
      setQuickActionResult({
        type: "error",
        message: t("verifying_error"),
      });
    } finally {
      setIsVerifyingFirstTime(false);
    }
  };

  const handleFirstTimeRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifiedUserDocId || !firstTimePassword) return;
    setIsRegisteringFirstTime(true);
    try {
      // 1. Register the user in Auth
      await registerWithEmail(firstTimeEmail, firstTimePassword);
      // onAuthStateChanged will handle the Firestore migration
      setQuickActionResult({
        type: "success",
        message: t("setup_success"),
      });
    } catch (error: any) {
      console.error("First time register error:", error);
      let message = t("registration_failed");
      if (error.code === "auth/email-already-in-use")
        message = t("email_already_in_use");
      if (error.code === "auth/weak-password")
        message = t("password_too_weak");
      setQuickActionResult({ type: "error", message });
    } finally {
      setIsRegisteringFirstTime(false);
      setShowFirstTimePasswordModal(false);
      setFirstTimePassword("");
    }
  };

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const mode = urlParams.get("mode");
    const oobCode = urlParams.get("oobCode");

    if (mode === "resetPassword" && oobCode) {
      setResetPasswordCode(oobCode);
      // Clear URL params without refreshing
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const [showDeleteRecordConfirm, setShowDeleteRecordConfirm] = useState(false);
  const [recordToDelete, setRecordToDelete] = useState<BorrowRecord | null>(
    null,
  );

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

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordCode || !newPassword) return;
    setIsConfirmingReset(true);
    try {
      await confirmReset(resetPasswordCode, newPassword);
      setQuickActionResult({
        type: "success",
        message: t("reset_password_success_login"),
      });
      setResetPasswordCode(null);
      setNewPassword("");
    } catch (error: any) {
      console.error("Reset error:", error);
      setQuickActionResult({
        type: "error",
        message: t("reset_password_failed"),
      });
    } finally {
      setIsConfirmingReset(false);
    }
  };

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
          } else {
            console.log("QR reader element not found after multiple attempts");
          }
          return;
        }

        try {
          const { Html5QrcodeScanner } = await import("html5-qrcode");
          if (!isMounted) return;
          scanner = new Html5QrcodeScanner(
            "qr-reader",
            { fps: 10, qrbox: { width: 250, height: 250 } },
            /* verbose= */ false,
          );

          scanner.render(
            (decodedText) => {
              // Handle the scanned code - match ID (Hex code) or legacy equipment code or CWB- prefix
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
            (error) => {
              // console.warn(error);
            },
          );

          // Ensure dynamically injected html5-qrcode controls get bright white text and high contrast
          styleInterval = setInterval(() => {
            if (!isMounted) {
              if (styleInterval) clearInterval(styleInterval);
              return;
            }
            const reader = document.getElementById("qr-reader");
            if (!reader) return;
            const selects = reader.querySelectorAll("select");
            selects.forEach((sel) => {
              sel.style.color = "#ffffff";
              sel.style.backgroundColor = "#1e293b";
              sel.style.borderColor = "#3b82f6";
              sel.style.borderWidth = "2px";
              sel.style.borderRadius = "12px";
              sel.style.padding = "8px 14px";
              sel.style.fontWeight = "bold";
              const opts = sel.querySelectorAll("option");
              opts.forEach((opt) => {
                opt.style.color = "#ffffff";
                opt.style.backgroundColor = "#0f172a";
                opt.style.fontWeight = "600";
              });
            });
            const spans = reader.querySelectorAll("span, label, div, p");
            spans.forEach((s) => {
              if (s.id !== "qr-reader" && !(s as HTMLElement).classList.contains("bg-black")) {
                (s as HTMLElement).style.color = "#ffffff";
              }
            });
            const buttons = reader.querySelectorAll("button");
            buttons.forEach((b) => {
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

  const handleBatchImport = async () => {
    if (isImporting) return;
    setIsImporting(true);

    const items = [
      {
        name: "AED (01) - HS1",
        category: "AED",
        equipmentCode: "AED (01) - HS1",
      },
      {
        name: "AED (02) - LP1000",
        category: "AED",
        equipmentCode: "AED (02) - LP1000",
      },
      {
        name: "AED (03) - HS1",
        category: "AED",
        equipmentCode: "AED (03) - HS1",
      },
      {
        name: "AED (04) - HS1",
        category: "AED",
        equipmentCode: "AED (04) - HS1",
      },
      {
        name: "AED (05) - HS1",
        category: "AED",
        equipmentCode: "AED (05) - HS1",
      },
      { name: "藥袋 - 01", category: "醫療袋", equipmentCode: "藥袋 - 01" },
      { name: "藥袋 - 02", category: "醫療袋", equipmentCode: "藥袋 - 02" },
      { name: "藥袋 - 03", category: "醫療袋", equipmentCode: "藥袋 - 03" },
      { name: "藥袋 - 04", category: "醫療袋", equipmentCode: "藥袋 - 04" },
      { name: "藥袋 - 05", category: "醫療袋", equipmentCode: "藥袋 - 05" },
      { name: "藥袋 - 06", category: "醫療袋", equipmentCode: "藥袋 - 06" },
      { name: "藥袋 - 07", category: "醫療袋", equipmentCode: "藥袋 - 07" },
      { name: "藥袋 - 08", category: "醫療袋", equipmentCode: "藥袋 - 08" },
      {
        name: "Resucitation kit - 02",
        category: "醫療器材",
        equipmentCode: "Resucitation kit - 02",
      },
      {
        name: "Tramua Kit - 02",
        category: "醫療器材",
        equipmentCode: "Tramua Kit - 02",
      },
      {
        name: "Tramua Kit - 03",
        category: "醫療器材",
        equipmentCode: "Tramua Kit - 03",
      },
      {
        name: "Tramua Kit - 04",
        category: "醫療器材",
        equipmentCode: "Tramua Kit - 04",
      },
      {
        name: "O2 system - 01",
        category: "醫療器材",
        equipmentCode: "O2 system - 01",
      },
      {
        name: "Walkie - 01",
        category: "通訊設備",
        equipmentCode: "Walkie - 01",
      },
      {
        name: "Walkie - 02",
        category: "通訊設備",
        equipmentCode: "Walkie - 02",
      },
      {
        name: "Walkie - 03",
        category: "通訊設備",
        equipmentCode: "Walkie - 03",
      },
      {
        name: "Walkie - 04",
        category: "通訊設備",
        equipmentCode: "Walkie - 04",
      },
      {
        name: "Walkie - 05",
        category: "通訊設備",
        equipmentCode: "Walkie - 05",
      },
      {
        name: "Walkie - 06",
        category: "通訊設備",
        equipmentCode: "Walkie - 06",
      },
      {
        name: "Walkie - 07",
        category: "通訊設備",
        equipmentCode: "Walkie - 07",
      },
      {
        name: "Walkie - 08",
        category: "通訊設備",
        equipmentCode: "Walkie - 08",
      },
      {
        name: "Walkie - 09",
        category: "通訊設備",
        equipmentCode: "Walkie - 09",
      },
      {
        name: "Walkie - 10",
        category: "通訊設備",
        equipmentCode: "Walkie - 10",
      },
      {
        name: "Walkie - 11",
        category: "通訊設備",
        equipmentCode: "Walkie - 11",
      },
      {
        name: "Walkie - 12",
        category: "通訊設備",
        equipmentCode: "Walkie - 12",
      },
      {
        name: "Walkie - 13",
        category: "通訊設備",
        equipmentCode: "Walkie - 13",
      },
      {
        name: "Walkie - 14",
        category: "通訊設備",
        equipmentCode: "Walkie - 14",
      },
      {
        name: "Walkie - 15",
        category: "通訊設備",
        equipmentCode: "Walkie - 15",
      },
      {
        name: "Walkie - 16",
        category: "通訊設備",
        equipmentCode: "Walkie - 16",
      },
      {
        name: "Walkie - 17",
        category: "通訊設備",
        equipmentCode: "Walkie - 17",
      },
      {
        name: "Walkie - 18",
        category: "通訊設備",
        equipmentCode: "Walkie - 18",
      },
    ];

    try {
      for (const item of items) {
        // Check if item already exists to avoid duplicates
        const exists = equipment.some((e) => e.name === item.name);
        if (!exists) {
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
        `已匯入裝備清單`,
      );
      setQuickActionResult({ type: "success", message: t("bulk_import_complete") });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "equipment");
    } finally {
      setIsImporting(false);
    }
  };

  const handleBatchQrCodes = () => {
    const allQr = equipment.map((item) => ({ name: item.name, code: item.id }));
    setQrData(allQr);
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

        // 1. Create new doc with Hex ID
        const equipmentData = { ...item };
        // Remove the old id from data if it exists in the object itself (though Firestore uses doc ID)
        delete (equipmentData as any).id;

        await setDoc(doc(db, "equipment", newHexId), {
          ...equipmentData,
          lastUpdated: serverTimestamp(),
        });

        // 2. Update records referencing old ID
        const recordsQuery = query(
          collection(db, "records"),
          where("equipmentId", "==", oldId),
        );
        const recordsSnapshot = await getDocs(recordsQuery);

        if (!recordsSnapshot.empty) {
          const recordBatch = writeBatch(db);
          recordsSnapshot.docs.forEach((recordDoc) => {
            recordBatch.update(recordDoc.ref, { equipmentId: newHexId });
          });
          await recordBatch.commit();
        }

        // 3. Delete old doc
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

  const handlePrintQr = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const qrElements = document.querySelectorAll(".qr-to-print");
    let qrHtml = "";

    // We need to wait for all SVGs to be processed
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
              canvas.width = img.width * 2; // Higher resolution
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
            <script>
              window.onload = () => {
                // Optional: auto trigger print
                // window.print();
              };
            </script>
          </body>
        </html>
      `);
      printWindow.document.close();
    };

    processQr();
  };

  // Security guard for tabs
  useEffect(() => {
    if (userProfile && userProfile.role !== "admin") {
      if (activeTab === "inventory" || activeTab === "admin") {
        setActiveTab("borrow");
      }
    }
  }, [activeTab, userProfile]);

  // Session timeout handler:
  // 1) 30-minute inactivity (idle) timeout — resets on real user interaction
  // 2) 8-hour absolute session cap backed by signed Firebase auth_time
  useEffect(() => {
    localStorage.removeItem("login_timestamp");

    if (!user) return;

    let cancelled = false;
    let idleTimeoutId: ReturnType<typeof setTimeout> | null = null;
    const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes of inactivity
    const ABSOLUTE_MAX_SESSION_MS = 8 * 60 * 60 * 1000; // 8 hours max session lifetime
    const ACTIVITY_THROTTLE_MS = 5 * 1000;

    let lastActivityAt = Date.now();
    let lastThrottleResetAt = lastActivityAt;
    let authTimeMs: number | null = null;

    const triggerLogout = (message: string) => {
      if (cancelled) return;
      cancelled = true;
      if (idleTimeoutId) clearTimeout(idleTimeoutId);
      void logout();
      setQuickActionResult({
        type: "error",
        message,
      });
    };

    const checkSessionLimits = (): boolean => {
      if (cancelled) return true;
      const now = Date.now();

      if (authTimeMs !== null && now - authTimeMs >= ABSOLUTE_MAX_SESSION_MS) {
        triggerLogout("登入階段已達上限（8小時），請重新登入。");
        return true;
      }

      if (now - lastActivityAt >= IDLE_TIMEOUT_MS) {
        triggerLogout("閒置超過 30 分鐘，系統已自動登出，請重新登入。");
        return true;
      }

      return false;
    };

    const scheduleIdleTimer = () => {
      if (idleTimeoutId) clearTimeout(idleTimeoutId);
      const remainingIdleMs = Math.max(0, IDLE_TIMEOUT_MS - (Date.now() - lastActivityAt));
      idleTimeoutId = setTimeout(() => {
        checkSessionLimits();
      }, remainingIdleMs);
    };

    const recordUserActivity = () => {
      if (cancelled) return;
      const now = Date.now();
      if (now - lastActivityAt >= IDLE_TIMEOUT_MS) {
        checkSessionLimits();
        return;
      }
      if (now - lastThrottleResetAt < ACTIVITY_THROTTLE_MS) return;
      lastActivityAt = now;
      lastThrottleResetAt = now;
      scheduleIdleTimer();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (!checkSessionLimits()) {
          scheduleIdleTimer();
        }
      }
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      "pointerdown",
      "keydown",
      "touchstart",
      "wheel",
      "scroll",
    ];

    activityEvents.forEach((evt) => {
      window.addEventListener(evt, recordUserActivity, { passive: true });
    });
    document.addEventListener("visibilitychange", handleVisibilityChange);
    scheduleIdleTimer();

    // Also enforce signed Firebase auth_time absolute 8-hour cap
    void user
      .getIdTokenResult()
      .then((tokenResult: { authTime?: string }) => {
        if (cancelled) return;
        const parsed = tokenResult?.authTime ? Date.parse(tokenResult.authTime) : NaN;
        if (Number.isFinite(parsed)) {
          authTimeMs = parsed;
          checkSessionLimits();
        }
      })
      .catch((err: unknown) => {
        console.warn("Unable to read token authTime:", err);
      });

    return () => {
      cancelled = true;
      if (idleTimeoutId) clearTimeout(idleTimeoutId);
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, recordUserActivity);
      });
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [user]);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        try {
          const userDoc = await getDoc(doc(db, "users", currentUser.uid));
          let profile: UserProfile | null = null;

          if (userDoc.exists()) {
            profile = userDoc.data() as UserProfile;
          } else {
            // Try server-side claim of any pre-registered profile (avoids exposing users list to client)
            try {
              const idToken = await currentUser.getIdToken();
              const claimResp = await fetch("/api/auth/claim-profile", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${idToken}`,
                },
              });
              if (claimResp.status === 403) {
                await logout();
                setAuthError("您的帳號已被停用，請聯絡管理員。");
                setUser(null);
                setUserProfile(null);
                setLoading(false);
                return;
              }
              if (claimResp.ok) {
                const claimData = await claimResp.json().catch(() => ({}));
                if (claimData?.profile) {
                  profile = claimData.profile as UserProfile;
                }
              }
            } catch (claimErr) {
              console.warn("Pre-registered profile claim unavailable, creating standard profile:", claimErr);
            }

            if (!profile) {
              const newProfile: UserProfile = {
                uid: currentUser.uid,
                displayName: currentUser.displayName || "Anonymous",
                email: currentUser.email || "",
                role: "user",
                rank: "",
                memberNumber: "",
                createdAt: serverTimestamp(),
                disabled: false,
              };
              await setDoc(doc(db, "users", currentUser.uid), newProfile);
              profile = newProfile;
            }
          }

          if (profile?.disabled) {
            await logout();
            setAuthError("您的帳號已被停用，請聯絡管理員。");
            setUser(null);
            setUserProfile(null);
          } else {
            setUser(currentUser);
            setUserProfile(profile);
            setAuthError(null);
          }
        } catch (error) {
          console.error("Auth profile load error:", error);
          // Fail closed: do not grant session access when user profile verification fails
          await logout();
          setAuthError("無法驗證您的帳號權限，請重新登入或聯絡管理員。");
          setUser(null);
          setUserProfile(null);
        }
      } else {
        setUser(null);
        setUserProfile(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Data listeners
  useEffect(() => {
    if (!user) {
      setDuties([]);
      setDutyRequests([]);
      setDutiesLoaded(false);
      setDutyRequestsLoaded(false);
      setEquipmentLoaded(false);
      setSeenDutyRequestKeys([]);
      setDismissedDutyRequestKeys([]);
      setShowLoginTodoModal(false);
      hasAutoShownTodoRef.current = null;
      lastAutoPoppedReqSigRef.current = "";
      return;
    }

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
            (doc) => ({ id: doc.id, ...doc.data() }) as Equipment,
          ),
        );
        setEquipmentLoaded(true);
      },
      (error) => {
        setEquipmentLoaded(true);
        handleFirestoreError(error, OperationType.LIST, "equipment");
      },
    );

    let unsubscribeRec = () => {};
    const recQuery =
      userProfile?.role === "admin"
        ? query(collection(db, "records"), orderBy("borrowDate", "desc"))
        : query(collection(db, "records"), where("status", "==", "borrowed"));

    unsubscribeRec = onSnapshot(
      recQuery,
      (snapshot) => {
        setRecords(
          snapshot.docs.map((doc) => {
            const data = doc.data();
            return {
              id: doc.id,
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
          }),
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "records");
      },
    );

    let unsubscribeUsers = () => {};
    if (userProfile?.role === "admin" || userProfile?.role === "duty_admin") {
      const usersQuery = query(collection(db, "users"), orderBy("displayName"));
      unsubscribeUsers = onSnapshot(
        usersQuery,
        (snapshot) => {
          setUsers(
            snapshot.docs.map(
              (doc) => ({ uid: doc.id, ...doc.data() }) as UserProfile,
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

    const dutiesQuery = query(collection(db, "duties"), orderBy("date", "asc"));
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
    const dutyRequestsQuery = canManageDutyRequests
      ? collection(db, "duty_requests")
      : query(
          collection(db, "duty_requests"),
          where("userId", "==", user.uid),
        );
    const toIsoOrKeep = (val: any) =>
      val instanceof Timestamp ? val.toDate().toISOString() : val;
    const unsubscribeDutyRequests = onSnapshot(
      dutyRequestsQuery,
      (snapshot) => {
        const mapped = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ...data,
            createdAt: toIsoOrKeep(data.createdAt),
            updatedAt: toIsoOrKeep(data.updatedAt),
            reviewedAt: toIsoOrKeep(data.reviewedAt),
          } as DutyRequest;
        });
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

    // Uniform listeners
    const uniformInventoryQuery = query(
      collection(db, "uniform_inventory"),
      orderBy("sortOrder"),
    );
    const unsubscribeUniformInventory = onSnapshot(
      uniformInventoryQuery,
      (snapshot) => {
        setUniformItems(
          snapshot.docs.map(
            (doc) => ({ id: doc.id, ...doc.data() }) as UniformItem,
          ),
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "uniform_inventory");
      },
    );

    const uniformRecordsQuery =
      userProfile?.role === "admin"
        ? query(collection(db, "uniform_records"), orderBy("timestamp", "desc"))
        : query(collection(db, "uniform_records"), where("userId", "==", user.uid));
    const unsubscribeUniformRecords = onSnapshot(
      uniformRecordsQuery,
      (snapshot) => {
        const mapped = snapshot.docs.map((doc) => {
          const data = doc.data();
          return {
            id: doc.id,
            ...data,
            timestamp:
              data.timestamp instanceof Timestamp
                ? data.timestamp.toDate().toISOString()
                : data.timestamp,
          } as UniformRecord;
        });
        if (userProfile?.role !== "admin") {
          mapped.sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")));
        }
        setUniformRecords(mapped);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "uniform_records");
      },
    );

    let unsubscribeAudit = () => {};
    if (userProfile?.role === "admin") {
      const auditQuery = query(
        collection(db, "audit_logs"),
        orderBy("timestamp", "desc"),
        limit(300),
      );
      unsubscribeAudit = onSnapshot(
        auditQuery,
        (snapshot) => {
          setAuditLogs(
            snapshot.docs.map((doc) => {
              const data = doc.data();
              return {
                id: doc.id,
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
    }

    return () => {
      unsubscribeEq();
      unsubscribeRec();
      unsubscribeUsers();
      unsubscribeUniformInventory();
      unsubscribeUniformRecords();
      unsubscribeAudit();
      unsubscribeDuties();
      unsubscribeDutyRequests();
    };
  }, [user, userProfile?.role]);

  const isDutyManager =
    userProfile?.role === "admin" || userProfile?.role === "duty_admin";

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
        .filter((d) => !d.isCancelled && (d.endDate || d.date) >= todayStr && d.date <= next7Str)
        .sort((a, b) =>
          `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`),
        );

      const myNext7 = next7Duties.filter(isAssignedToMe);

      // Reconcile currently borrowed items (equipment + active borrow records)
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
            if (rec.memberNumber) existing.currentBorrowerMemberNumber = rec.memberNumber;
            if (rec.dutyDate) existing.currentBorrowerDutyDate = rec.dutyDate;
            if (rec.dutyMatter) existing.currentBorrowerDutyMatter = rec.dutyMatter;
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

  const dismissDutyRequestResults = (reqs: DutyRequest[]) => {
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
  };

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

  // Auto-maintenance check for expired accessories
  useEffect(() => {
    // Only admins or the app logic should trigger database updates to avoid conflicts
    // But since it's client-side, we let the admin trigger it when data is loaded
    if (userProfile?.role !== "admin" || !equipment.length) return;

    const today = startOfDay(new Date());

    // Find equipment that needs maintenance (has expired accessory) but isn't marked yet
    const toMaintenance = equipment.filter((item) => {
      // If already in maintenance, no need to update
      if (item.status === "maintenance") return false;

      // IMPORTANT: Only auto-update if status is 'available' to avoid breaking borrow/return flow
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

      updateStatuses();
    }
  }, [equipment, userProfile?.role]);

  const resolveMemberByRankAndNumber = async (
    rank: string,
    memberNumber: string,
  ): Promise<{ uid: string; displayName: string; rank: string; memberNumber: string } | null> => {
    const cleanRank = rank.trim().toUpperCase();
    const cleanMemberNo = memberNumber.trim();
    if (!cleanRank || !cleanMemberNo) return null;

    // Admins have the full directory locally; regular users have their own profile locally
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

    // For non-admins verifying another member (e.g. exchange receiver), use server-side verification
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
            body: JSON.stringify({ rank: cleanRank, memberNumber: cleanMemberNo }),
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

  const logAuditAction = async (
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
    if (!borrowerUser) {
      return false;
    }

    try {
      const cleanBorrowRank = borrowerUser.rank;
      const cleanBorrowMemberNo = borrowerUser.memberNumber;
      const borrowerName = borrowerUser.displayName || "Unknown User";
      const borrowerId = borrowerUser.uid || user.uid;
      const capturedDutyDate = borrowContext.dutyDate;
      const capturedDutyMatter = borrowContext.dutyMatter;

      // Create record
      await addDoc(collection(db, "records"), {
        equipmentId: item.id,
        equipmentName: item.name,
        borrowerId: borrowerId,
        borrowerName: borrowerName,
        borrowDate: serverTimestamp(),
        status: "borrowed",
        rank: cleanBorrowRank,
        memberNumber: cleanBorrowMemberNo,
        dutyDate: capturedDutyDate,
        dutyMatter: capturedDutyMatter,
      });

      // Update equipment status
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

      // Send Telegram Notification via authenticated backend API
      void sendTelegramEvent("borrow", {
        applicant: `${borrowerName} - ${cleanBorrowRank} ${cleanBorrowMemberNo}`,
        equipmentName: item.name,
        dutyDate: capturedDutyDate || "N/A",
        dutyMatter: capturedDutyMatter || "N/A",
      });

      // Audit Log
      logAuditAction(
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
      setQuickActionResult({
        type: "success",
        message: borrowSuccessMsg,
      });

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
    if (!returnerUser) {
      return false;
    }

    try {
      const batch = writeBatch(db);

      // Use provided return date or current time
      const rDate = returnContext.returnDate
        ? Timestamp.fromDate(
            new Date(
              returnContext.returnDate +
                "T" +
                new Date().toTimeString().split(" ")[0],
            ),
          )
        : serverTimestamp();

      // Find the active record for this equipment
      const activeRecord = records.find(
        (r) => r.equipmentId === item.id && r.status === "borrowed",
      );
      if (activeRecord) {
        batch.update(doc(db, "records", activeRecord.id), {
          returnDate: rDate,
          status: "returned",
        });
      }

      // Update equipment status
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

      // Audit Log
      logAuditAction(
        t("return_equipment_action"),
        item.id,
        item.name,
        `${t("returner")}: ${returnContext.rank.toUpperCase()} ${returnContext.memberNumber}`,
      );

      // Send Telegram Notification via authenticated backend API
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
      setSelectedItemForAction(null); // Clear selected item after return
      setReturnContext({
        rank: "",
        memberNumber: "",
        returnDate: new Date().toISOString().split("T")[0],
      });
      const returnSuccessMsg = t("return_success_item", { name: item.name });
      setQuickActionResult({
        type: "success",
        message: returnSuccessMsg,
      });

      void sendEquipmentResultEmail(
        {
          actionType: "return",
          actorUid: returnerUser.uid,
          actorName: returnerName,
          actorRank: cleanReturnRank,
          actorMemberNumber: cleanReturnMemberNo,
          previousHolderUid: item.currentBorrowerId || undefined,
          previousHolderRank: item.currentBorrowerRank || undefined,
          previousHolderMemberNumber: item.currentBorrowerMemberNumber || undefined,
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
    if (!extensionUser) {
      return;
    }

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

      // 1. Mark the current record as 'extended' (this completes the current audit segment)
      batch.update(doc(db, "records", record.id), {
        status: "extended",
        returnDate: serverTimestamp(),
        lastUpdated: serverTimestamp(),
      });

      // 2. Create a NEW record for the extended period
      const newRecordRef = doc(collection(db, "records"));
      batch.set(newRecordRef, {
        equipmentId: record.equipmentId,
        equipmentName: record.equipmentName,
        borrowerId: extensionId,
        borrowerName: extensionName,
        borrowDate: serverTimestamp(), // The start of the extension period
        status: "borrowed",
        rank: cleanExtendRank,
        memberNumber: cleanExtendMemberNo,
        dutyDate: capturedNewDutyDate,
        dutyMatter: capturedNewDutyMatter,
        isExtension: true,
        originalRecordId: record.id,
      });

      // 3. Update the equipment (to keep current view in sync with the new record)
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

      // Send Telegram Notification for extension via authenticated backend API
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
      setQuickActionResult({
        type: "success",
        message: extendSuccessMsg,
      });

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
        (item.currentBorrowerRank || "").trim().toUpperCase() === cleanOrigRank &&
        (item.currentBorrowerMemberNumber || "").trim() === cleanOrigMemberNo &&
        item.status === "borrowed",
    );

    setExchangeOriginalBorrowerItems(items);
    setSelectedExchangeItems(items.map((i) => i.id)); // Default select all

    if (items.length === 0) {
      setQuickActionResult({
        type: "error",
        message: t("no_items_borrowed_found"),
      });
    } else {
      // Auto-inherit original borrower's duty date and matter so future duty dates are preserved
      const firstItemWithDuty = items.find((i) => i.currentBorrowerDutyDate) || items[0];
      setExchangeContext((prev) => ({
        ...prev,
        dutyDate: firstItemWithDuty.currentBorrowerDutyDate || prev.dutyDate,
        dutyMatter: firstItemWithDuty.currentBorrowerDutyMatter || prev.dutyMatter,
      }));
    }
  };

  const handleExchange = async () => {
    if (!checkRateLimit()) return;

    if (selectedExchangeItems.length === 0) {
      setQuickActionResult({ type: "error", message: t("select_exchange_items_error") });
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
    if (!receiverUser) {
      return;
    }

    try {
      const batch = writeBatch(db);
      const now = serverTimestamp();

      const receiverId = receiverUser.uid || user?.uid || "unknown";
      const receiverName =
        (receiverUser.displayName || "").trim() || `${cleanReceiverRank} ${cleanReceiverMemberNumber}`;

      for (const itemId of selectedExchangeItems) {
        const item = equipment.find((e) => e.id === itemId);
        if (!item) continue;

        // Preserve original duty date and duty matter if not entered/modified
        const finalDutyDate =
          (dutyDate || "").trim() ||
          item.currentBorrowerDutyDate ||
          format(new Date(), "yyyy-MM-dd");
        const finalDutyMatter =
          (dutyMatter || "").trim() ||
          item.currentBorrowerDutyMatter ||
          "";

        // 1. Mark ALL active borrow records for this equipment as returned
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

        // 2. Borrow the item to the receiver (new record)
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

        // 3. Update equipment status with receiver info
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

      // Audit Log for exchange
      for (const itemId of selectedExchangeItems) {
        const item = equipment.find((e) => e.id === itemId);
        if (item) {
          logAuditAction(
            t("exchange_process") || "裝備交換",
            item.id,
            item.name,
            `${t("original_borrower") || "原借用人"}: ${(exchangeContext.originalRank || "").trim().toUpperCase()} ${(exchangeContext.originalMemberNumber || "").trim()} -> ${t("new_receiver") || "新接收人"}: ${receiverName} (${cleanReceiverRank} ${cleanReceiverMemberNumber})`,
          );
        }
      }

      const cleanOrigRank = (exchangeContext.originalRank || "").trim().toUpperCase();
      const cleanOrigMemberNo = (exchangeContext.originalMemberNumber || "").trim();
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
        .filter((x): x is { id: string; name: string; equipmentCode: string } => x !== null);

      const firstExchangedEquip = equipment.find((e) => e.id === selectedExchangeItems[0]);
      const resolvedExchangeDutyDate =
        (dutyDate || "").trim() ||
        firstExchangedEquip?.currentBorrowerDutyDate ||
        format(new Date(), "yyyy-MM-dd");
      const resolvedExchangeDutyMatter =
        (dutyMatter || "").trim() ||
        firstExchangedEquip?.currentBorrowerDutyMatter ||
        "";

      // Send Telegram Notification for exchange via authenticated backend API
      void sendTelegramEvent("exchange", {
        originalBorrower: `${cleanOrigRank} ${cleanOrigMemberNo}`.trim(),
        newReceiver: `${receiverName} - ${cleanReceiverRank} ${cleanReceiverMemberNumber}`.trim(),
        items: exchangedItemsPayload.map((it) => it.name),
        dutyDate: resolvedExchangeDutyDate || "N/A",
        dutyMatter: resolvedExchangeDutyMatter || "N/A",
      });

      const previousHolderDisplay = `${
        originalBorrowerUser?.displayName || firstExchangedEquip?.currentBorrowerName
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
            previousHolderUid: firstExchangedEquip?.currentBorrowerId || originalBorrowerUser?.uid || undefined,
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

  const getRoleDisplayName = (role: UserRole) =>
    role === "admin"
      ? t("admin")
      : role === "duty_admin"
        ? t("duty_admin")
        : t("standard_user");

  const updateUserRole = async (targetUser: UserProfile, newRole: UserRole) => {
    if (userProfile?.role !== "admin") return;
    if (targetUser.uid === user?.uid) {
      setQuickActionResult({ type: "error", message: t("cannot_change_own_role") });
      return;
    }

    try {
      await updateDoc(doc(db, "users", targetUser.uid), { role: newRole });
      void logAuditAction(
        "更改隊員權限 Update Role",
        targetUser.uid,
        targetUser.displayName,
        `${targetUser.role} -> ${newRole}`,
      );
      setQuickActionResult({
        type: "success",
        message: t("role_updated", {
          name: targetUser.displayName,
          role: getRoleDisplayName(newRole),
        }),
      });
    } catch (error: any) {
      // Handle potential migration (ID changed from email to UID)
      if (
        error.code === "not-found" ||
        error.message?.includes("No document to update")
      ) {
        const q = query(
          collection(db, "users"),
          where("email", "==", targetUser.email),
        );
        const querySnapshot = await getDocs(q);
        if (!querySnapshot.empty) {
          const actualDoc = querySnapshot.docs[0];
          await updateDoc(doc(db, "users", actualDoc.id), { role: newRole });
          void logAuditAction(
            "更改隊員權限 Update Role",
            actualDoc.id,
            targetUser.displayName,
            `${targetUser.role} -> ${newRole}`,
          );
          setQuickActionResult({
            type: "success",
            message: t("role_updated", {
              name: targetUser.displayName,
              role: getRoleDisplayName(newRole),
            }),
          });
          return;
        }
      }
      console.error("Error updating user role:", error);
      setQuickActionResult({
        type: "error",
        message: `更改權限失敗：${error?.message || "Firestore 拒絕寫入"}`,
      });
    }
  };

  const handleToggleUserStatus = (targetUser: UserProfile) => {
    if (userProfile?.role !== "admin") return;
    if (targetUser.uid === user?.uid) {
      setQuickActionResult({ type: "error", message: t("cannot_disable_self") });
      return;
    }
    setUserToDelete(targetUser);
    setShowDeleteUserConfirm(true);
  };

  const confirmToggleUserStatus = async () => {
    if (!userToDelete || userProfile?.role !== "admin") return;
    const targetUser = userToDelete;

    try {
      // Find the actual UID if it was migrated or if there are duplicates
      const q = query(
        collection(db, "users"),
        where("email", "==", targetUser.email),
      );
      const querySnapshot = await getDocs(q);

      let actualUid = targetUser.uid;
      if (!querySnapshot.empty) {
        // Prefer the document ID that is NOT an email if possible, or just use the first one found
        const migratedDoc = querySnapshot.docs.find(
          (d) => d.id !== targetUser.email,
        );
        actualUid = migratedDoc ? migratedDoc.id : querySnapshot.docs[0].id;
      }

      if (!actualUid) {
        throw new Error("無法確定使用者的 UID");
      }

      const idToken = await user?.getIdToken();
      const action = targetUser.disabled ? "enable" : "disable";
      const response = await fetch(`/api/admin/users/${actualUid}/${action}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });

      if (!response.ok) {
        let errorMessage = `Failed to ${action} user from Auth`;
        try {
          const errData = await response.json();
          errorMessage = errData.error || errorMessage;
        } catch (e) {
          // If response is not JSON, use status text or a generic message
          errorMessage = `Server error (${response.status}): ${response.statusText || "Forbidden"}`;
        }

        // If user not found in Auth, they might be pre-registered only, so we continue to update Firestore
        if (response.status !== 404 && response.status !== 400) {
          throw new Error(errorMessage);
        }
      }

      // Update all documents associated with this email in Firestore
      const updatePromises = querySnapshot.docs.map((d) =>
        updateDoc(doc(db, "users", d.id), {
          disabled: !targetUser.disabled,
        }),
      );
      // Also try to update the one with targetUser.uid if it wasn't in the query results
      if (!querySnapshot.docs.some((d) => d.id === targetUser.uid)) {
        updatePromises.push(
          updateDoc(doc(db, "users", targetUser.uid), {
            disabled: !targetUser.disabled,
          }),
        );
      }
      await Promise.all(updatePromises);

      void logAuditAction(
        targetUser.disabled
          ? "啟用帳號 Enable User"
          : "停用帳號 Disable User",
        targetUser.uid,
        targetUser.displayName,
        `隊員編號: ${targetUser.memberNumber || "-"}`,
      );

      setQuickActionResult({
        type: "success",
        message: t("user_status_updated_success", { status: targetUser.disabled ? t("enabled") : t("disabled") }),
      });
    } catch (error: any) {
      console.error(
        `Error ${targetUser.disabled ? "enabling" : "disabling"} user:`,
        error,
      );
      setQuickActionResult({
        type: "error",
        message: t("user_status_update_failed", { status: targetUser.disabled ? t("enabled") : t("disabled"), error: error.message }),
      });
    } finally {
      setShowDeleteUserConfirm(false);
      setUserToDelete(null);
    }
  };

  const handleAmendUserPassword = (targetUser: UserProfile) => {
    setAmendPasswordUser(targetUser);
    setShowAmendPasswordModal(true);
  };

  const confirmAmendUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amendPasswordUser) return;

    setIsAmendingPassword(true);
    try {
      await resetPassword(amendPasswordUser.email);
      void logAuditAction(
        "重設隊員密碼 Reset Password",
        amendPasswordUser.uid,
        amendPasswordUser.displayName,
        `目標電郵: ${amendPasswordUser.email}`,
      );
      setQuickActionResult({
        type: "success",
        message: t("send_password_reset_success", { email: amendPasswordUser.email }),
      });
      setShowAmendPasswordModal(false);
      setAmendPasswordUser(null);
    } catch (error: any) {
      console.error("Error sending reset email:", error);
      setQuickActionResult({
        type: "error",
        message: t("send_failed", { error: error.message }),
      });
    } finally {
      setIsAmendingPassword(false);
    }
  };

  const confirmBulkPasswordUpdate = async () => {
    if (userProfile?.role !== "admin") return;

    if (selectedBulkUserIds.length === 0) {
      setQuickActionResult({ type: "error", message: t("select_at_least_one_user") });
      return;
    }

    if (
      !window.confirm(
        t("confirm_bulk_password_reset", { count: selectedBulkUserIds.length }),
      )
    )
      return;

    setIsLocked(true);
    setQuickActionResult({
      type: "info",
      message: t("sending_bulk_password_reset"),
    });

    try {
      const selectedUsers = users.filter((u) =>
        selectedBulkUserIds.includes(u.uid),
      );
      let successCount = 0;
      let failCount = 0;

      for (const u of selectedUsers) {
        try {
          await resetPassword(u.email);
          successCount++;
        } catch (err) {
          console.error(`Failed to send reset email to ${u.email}:`, err);
          failCount++;
        }
      }

      void logAuditAction(
        "批次重設密碼 Bulk Reset",
        "BULK_USERS",
        `共 ${selectedUsers.length} 名隊員`,
        `成功: ${successCount}, 失敗: ${failCount}`,
      );
      setQuickActionResult({
        type: "success",
        message: t("bulk_send_complete", { success: successCount, error: failCount }),
      });
      setShowBulkPasswordModal(false);
    } catch (error: any) {
      console.error("Bulk reset email error:", error);
      setQuickActionResult({
        type: "error",
        message: t("bulk_send_failed", { error: error.message }),
      });
    } finally {
      setIsLocked(false);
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
      setQuickActionResult({ type: "success", message: t("equipment_deleted") });

      // Audit Log
      logAuditAction(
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

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (userProfile?.role !== "admin") return;
    if (
      !newUserProfile.email ||
      !newUserProfile.displayName ||
      !newUserProfile.password
    ) {
      setQuickActionResult({
        type: "error",
        message: "請填寫所有必要欄位（包括密碼）",
      });
      return;
    }

    try {
      // 1. Create the Auth user using secondary app
      const newUser = await adminCreateUser(
        newUserProfile.email,
        newUserProfile.password,
        newUserProfile.displayName,
      );

      // 2. Create the Firestore document
      await setDoc(doc(db, "users", newUser.uid), {
        uid: newUser.uid,
        displayName: newUserProfile.displayName,
        email: newUserProfile.email,
        role: newUserProfile.role,
        rank: newUserProfile.rank.toUpperCase(),
        memberNumber: newUserProfile.memberNumber || "",
        createdAt: serverTimestamp(),
        disabled: false,
      });

      void logAuditAction(
        "新增隊員 Add User",
        newUser.uid,
        newUserProfile.displayName,
        `${newUserProfile.rank.toUpperCase()} ${newUserProfile.memberNumber || "-"} (${newUserProfile.role})`,
      );

      setShowAddUserModal(false);
      setNewUserProfile({
        displayName: "",
        email: "",
        password: "",
        role: "user",
        rank: "",
        memberNumber: "",
      });
      setQuickActionResult({
        type: "success",
        message: t("user_created_success"),
      });
    } catch (error: any) {
      console.error("Error creating user:", error);
      let message = t("user_created_failed");
      if (error.code === "auth/email-already-in-use")
        message = t("email_already_in_use");
      if (error.code === "auth/weak-password")
        message = t("password_too_weak");
      setQuickActionResult({ type: "error", message });
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || userProfile?.role !== "admin") return;

    try {
      await updateDoc(doc(db, "users", editingUser.uid), {
        uid: editingUser.uid,
        displayName: editingUser.displayName,
        role: editingUser.role,
        rank: editingUser.rank || "",
        memberNumber: editingUser.memberNumber || "",
      });
      void logAuditAction(
        "更新隊員資料 Update User",
        editingUser.uid,
        editingUser.displayName,
        `${(editingUser.rank || "").toUpperCase()} ${editingUser.memberNumber || "-"} (${editingUser.role})`,
      );
      setShowEditUserModal(false);
      setEditingUser(null);
      setQuickActionResult({
        type: "success",
        message: "已更新用戶資料",
      });
    } catch (error: any) {
      // Handle potential migration (ID changed from email to UID)
      if (
        error.code === "not-found" ||
        error.message?.includes("No document to update")
      ) {
        const q = query(
          collection(db, "users"),
          where("email", "==", editingUser.email),
        );
        const querySnapshot = await getDocs(q);
        if (!querySnapshot.empty) {
          const actualDoc = querySnapshot.docs[0];
          await updateDoc(doc(db, "users", actualDoc.id), {
            uid: actualDoc.data()?.uid || actualDoc.id,
            displayName: editingUser.displayName,
            role: editingUser.role,
            rank: editingUser.rank || "",
            memberNumber: editingUser.memberNumber || "",
          });
          void logAuditAction(
            "更新隊員資料 Update User",
            actualDoc.id,
            editingUser.displayName,
            `${(editingUser.rank || "").toUpperCase()} ${editingUser.memberNumber || "-"} (${editingUser.role})`,
          );
          setShowEditUserModal(false);
          setEditingUser(null);
          setQuickActionResult({
            type: "success",
            message: "已更新用戶資料",
          });
          return;
        }
      }
      console.error("Error updating user profile:", error);
      setQuickActionResult({
        type: "error",
        message: `更新用戶資料失敗：${error?.message || "Firestore 拒絕寫入"}`,
      });
    }
  };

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
    const { printAllUniformRecordsReport } = await import("./utils/uniformPdfTemplates");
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

    // Pre-fill the voucher state with negated items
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
        `[${t("reversal_status")}] ${t("reversal_against", { id: record.id })} ` + (record.remarks || ""),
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

    const cleanSize =
      size && size !== "-" && size !== "N/A" ? size : "";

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
        const sizeLabel = cleanSize ? `${cleanSize} x${h.netQty}` : `x${h.netQty}`;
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

  const getUserRelatedUniformRecords = async (
    record: UniformRecord,
  ): Promise<UniformRecord[]> => {
    let allRecords: UniformRecord[] = uniformRecords;

    if (!allRecords || allRecords.length === 0) {
      try {
        const snap = await getDocs(
          query(collection(db, "uniform_records"), orderBy("timestamp", "desc")),
        );
        allRecords = snap.docs.map((doc) => {
          const data = doc.data();
          return {
            id: doc.id,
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

      if (targetMemberNo && rMemberNo && targetMemberNo === rMemberNo) return true;
      if (
        targetUserId &&
        rUserId &&
        targetUserId !== "guest-provided" &&
        targetUserId !== "guest" &&
        targetUserId === rUserId
      )
        return true;
      if (targetUserName && rUserName && targetUserName === rUserName) return true;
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
      const { printSingleRecordVoucher } = await import("./utils/uniformPdfTemplates");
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
        import("./utils/uniformPdfTemplates"),
      ]);
      await printMemberHistoryVoucher(record, userRecords, picSig, memberSig, t, (msg) => {
        setSignatureModalFeedback({ type: "error", message: msg });
        setQuickActionResult({ type: "error", message: msg });
      });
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
        import("./utils/uniformPdfTemplates"),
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
    const { createSingleRecordPDF } = await import("./utils/uniformPdfTemplates");
    return createSingleRecordPDF(record, picSig, memberSig, t);
  };

  const generateRecordPDFBase64 = async (
    record: UniformRecord,
    picSig?: string,
    memberSig?: string,
  ): Promise<string> => {
    const result = await generateRecordPDF(record, picSig, memberSig);
    return result.base64;
  };

  const handleSubmitSignaturesToGAS = async () => {
    if (!selectedUniformRecord) return;
    setIsSubmittingPdf(true);
    setSignatureModalFeedback(null);

    try {
      // 1. Generate the official PDF voucher inside isolated iframe
      const { base64, pdf, blob, fileName } = await generateRecordPDF(
        selectedUniformRecord,
        picSignatureData || undefined,
        memberSignatureData || undefined,
      );

      // 2. Automatically trigger download in user's browser
      downloadGeneratedPdf(blob, pdf, fileName);

      // 3. Send to Google Apps Script (GAS) via strictly server-locked Admin backend proxy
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
          fileName: fileName,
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
        gasStatusMsg = "（伺服器尚未設定 GAS_WEBHOOK_URL，已直接為您下載 PDF 檔案）";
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
        [t("status")]: record.isReversed ? t("reversed_status_excel") : t("effective_status"),
        [`${t("nav_users")} ID`]: record.userId,
      })),
    );

    const { exportRowsToExcel } = await import("./lib/excelExport");
    await exportRowsToExcel(
      data,
      "Uniform History",
      `${t("export_uniform_filename")}_${format(new Date(), "yyyyMMdd_HHmm")}.xlsx`,
    );
  };

  const downloadUserTemplate = () => {
    const headers = ["名稱", "電子郵件", "權限角色", "階級", "隊員編號"];
    const example = ["張三", "zhangsan@example.com", "user", "SGT", "12345"];
    const csvContent = [headers.join(","), example.join(",")].join("\n");

    const blob = new Blob([`\ufeff${csvContent}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "user_import_template.csv");
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleBatchImportUsers = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file || userProfile?.role !== "admin") return;

    setIsImportingUsers(true);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        let successCount = 0;
        let errorCount = 0;

        try {
          for (const row of results.data as any[]) {
            const displayName = row["名稱"] || row["displayName"];
            const email = row["電子郵件"] || row["email"];
            const role = row["權限角色"] || row["role"];
            const rank = row["階級"] || row["rank"];
            const memberNumber = row["隊員編號"] || row["memberNumber"];

            if (!email || !displayName) {
              errorCount++;
              continue;
            }

            try {
              // Check if user already exists (by email query to handle both pre-reg and migrated users)
              const q = query(
                collection(db, "users"),
                where("email", "==", email),
              );
              const querySnapshot = await getDocs(q);

              if (querySnapshot.empty) {
                const newUserRef = doc(collection(db, "users"));
                const newUid = newUserRef.id;
                await setDoc(newUserRef, {
                  uid: newUid,
                  displayName,
                  email,
                  role: (role?.toLowerCase() === "admin"
                    ? "admin"
                    : role?.toLowerCase() === "duty_admin"
                      ? "duty_admin"
                      : "user") as UserRole,
                  rank: rank || "",
                  memberNumber: memberNumber || "",
                  createdAt: serverTimestamp(),
                  disabled: false,
                });
                successCount++;
              } else {
                // Already exists, skip
                errorCount++;
              }
            } catch (err) {
              console.error(`Error importing ${email}:`, err);
              errorCount++;
            }
          }

          void logAuditAction(
            "批次匯入隊員 Batch Import Users",
            "USERS_IMPORT",
            "隊員名冊匯入",
            `成功: ${successCount}, 失敗/跳過: ${errorCount}`,
          );
          setQuickActionResult({
            type: "success",
            message: t("import_result_v2", { success: successCount, error: errorCount }),
          });
        } catch (error) {
          console.error("Import error:", error);
          setQuickActionResult({
            type: "error",
            message: t("import_processing_error"),
          });
        } finally {
          setIsImportingUsers(false);
          // Clear input
          e.target.value = "";
        }
      },
      error: (error) => {
        console.error("CSV parsing error:", error);
        setQuickActionResult({ type: "error", message: t("csv_parse_error") });
        setIsImportingUsers(false);
      },
    });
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
    const r = (rank || "").toUpperCase().trim();

    // Map rank to the ones in state
    const normalizedRank = r;
    const category = getCategoryByRank(rank);

    // Exchange mode returns early above, so defaults only apply to non-prefixed keys
    const prefixes = [""];

    const createItemState = (existing: any, quantity: number) => ({
      pending: 0,
      loaned: 0,
      remarks: "",
      size: "",
      isOOS: false,
      ...(existing || {}),
      quantity,
    });

    prefixes.forEach((pref) => {
      // Defaults for Officer Star (O6)
      const o6Key = `${pref}O6`;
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

      // Defaults for Rank Bar (O7)
      const o7Key = `${pref}O7`;
      if (normalizedRank === "SAO" || normalizedRank === "SAO(N)") {
        next[o7Key] = createItemState(next[o7Key], 1);
      } else {
        delete next[o7Key];
      }

      // Defaults for Buttons (O13, O15)
      const o13Key = `${pref}O13`;
      const o15Key = `${pref}O15`;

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
    });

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

    // Validation for Exchange: Remarks mandatory if quantity >= 1
    // Updated: This restriction does not apply to the backorder (pending) column.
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

      // Check for negative return quantities and positive issue quantities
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

      // If it's a reversal, mark the original as reversed
      if (uniformTransactionType === "reversal" && reversalOfRecordId) {
        const originalRef = doc(db, "uniform_records", reversalOfRecordId);
        batch.update(originalRef, {
          isReversed: true,
          reversalRecordId: recordRef.id,
        });
      }

      // Stock adjustments
      for (const [compositeId, data] of itemEntries as [string, any][]) {
        const parts = compositeId.split("_");
        const id = parts[0];
        const exType = parts[1];
        const invItem = uniformItems.find((i) => i.id === id);
        if (invItem) {
          let stockChange = 0;
          if (
            uniformTransactionType === "issue" ||
            uniformTransactionType === "backorder" ||
            uniformTransactionType === "reversal"
          ) {
            stockChange = -data.quantity;
          } else if (
            uniformTransactionType === "return" ||
            uniformTransactionType === "restock"
          ) {
            stockChange = data.quantity;
          } else if (uniformTransactionType === "exchange") {
            // For exchange:
            // if return part is negative (e.g. -1), stockChange should be +1
            // if issue part is positive (e.g. 1), stockChange should be -1
            stockChange = -data.quantity;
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
        if ((i.quantity || 0) !== 0 || ((i.secondaryQuantity || 0) === 0 && (i.loanedQuantity || 0) === 0)) {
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

      // Audit Log
      logAuditAction(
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
      } catch (e) {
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
      setQuickActionResult({ type: "success", message: t("uniform_item_added") });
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
      } catch (e) {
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
      setQuickActionResult({ type: "success", message: t("uniform_item_updated") });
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
      } catch (e) {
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
      setQuickActionResult({ type: "success", message: t("uniform_item_deleted") });
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `uniform_inventory/${id}`,
      );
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

      // Auto-generate QR code for the new equipment
      setQrData([{ name: newEquipment.name, code: hexId }]);
      setShowQrModal(true);

      // Audit Log
      logAuditAction(t("add_equipment_action"), hexId, newEquipment.name);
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

      // If manually set to available, clear borrower info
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

      // Audit Log
      logAuditAction(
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

  const filteredEquipment = equipment.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.category.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory =
      filterCategory === "All" || item.category === filterCategory;
    const matchesStatus =
      filterStatus === "All" || item.status === filterStatus;
    return matchesSearch && matchesCategory && matchesStatus;
  });

  const categories = [
    "All",
    ...Array.from(new Set(equipment.map((item) => item.category))),
  ];

  const allModals = (
    <>
      {/* Profile Settings Modal */}
      {showProfileModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[110] flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
          <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
            <div className="flex items-center gap-4 mb-8 text-m3-primary">
              <div className="bg-m3-primary text-m3-on-primary p-3 rounded-2xl shadow-md">
                <Lock size={30} />
              </div>
              <div>
                <h2 className="text-2xl font-bold tracking-tight">{t("change_password")}</h2>
                <p className="text-[0.625rem] font-bold uppercase tracking-widest mt-1 opacity-60">
                  Change Password
                </p>
              </div>
            </div>

            <form onSubmit={handleProfileUpdate} className="space-y-6">
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="block text-[0.625rem] font-bold text-m3-on-surface-variant uppercase tracking-widest ml-1">
                    {t("current_password")}
                  </label>
                  <div className="relative group">
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all focus:ring-1 focus:ring-m3-primary/30"
                      placeholder="••••••••"
                    />
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/30 group-focus-within:text-m3-primary transition-colors">
                      <Lock size={18} />
                    </div>
                  </div>
                </div>

                <div className="h-px bg-m3-outline/5 my-2" />

                <div className="space-y-2">
                  <label className="block text-[0.625rem] font-bold text-m3-on-surface-variant uppercase tracking-widest ml-1">
                    {t("new_password")} {t("password_min_length")}
                  </label>
                  <div className="relative group">
                    <input
                      type="password"
                      required
                      value={profileNewPassword}
                      onChange={(e) => setProfileNewPassword(e.target.value)}
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all focus:ring-1 focus:ring-m3-primary/30"
                      placeholder="••••••••"
                    />
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/30 group-focus-within:text-m3-primary transition-colors">
                      <Key size={18} />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-[0.625rem] font-bold text-m3-on-surface-variant uppercase tracking-widest ml-1">
                    {t("confirm_new_password")}
                  </label>
                  <div className="relative group">
                    <input
                      type="password"
                      required
                      value={profileConfirmPassword}
                      onChange={(e) =>
                        setProfileConfirmPassword(e.target.value)
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all focus:ring-1 focus:ring-m3-primary/30"
                      placeholder="••••••••"
                    />
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/30 group-focus-within:text-m3-primary transition-colors">
                      <CheckCircle size={18} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex gap-4 pt-4 sticky bottom-0 bg-m3-surface-container md:bg-transparent -mx-6 px-6 pb-6 md:pb-0 md:mx-0 md:px-0 md:relative">
                <button
                  type="submit"
                  disabled={isUpdatingProfile}
                  className="flex-1 m3-button-primary py-4 font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all border-none"
                >
                  {isUpdatingProfile ? t("processing") : `${t("update")} Update`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileModal(false);
                    setCurrentPassword("");
                    setProfileNewPassword("");
                    setProfileConfirmPassword("");
                  }}
                  className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest text-xs active:scale-95 transition-all border-none"
                >
                  {t("cancel")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unified Floating Toast Notification */}
      <ToastNotification
        toast={quickActionResult}
        onClose={() => setQuickActionResult(null)}
        t={t}
      />

      {/* Login To-Do & Next 7 Days Duties Modal */}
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

      {/* Add Uniform Modal */}
      {showAddUniformModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[110] flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
          <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
            <div className="flex justify-between items-center mb-8">
              <h2 className="text-lg md:text-2xl font-black uppercase tracking-tight">
                {t("add_uniform_title")}
              </h2>
              <button onClick={() => setShowAddUniformModal(false)}>
                <X size={24} />
              </button>
            </div>
            <form onSubmit={addUniformItem} className="space-y-6">
              <div>
                <label className="block text-sm uppercase tracking-widest font-mono mb-2 font-bold">
                  {t("description")}
                </label>
                <input
                  type="text"
                  required
                  value={newUniformItem.name || ""}
                  onChange={(e) =>
                    setNewUniformItem({
                      ...newUniformItem,
                      name: e.target.value,
                    })
                  }
                  className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                  placeholder={t("uniform_remarks_placeholder")}
                />
              </div>
              <div className="flex items-center gap-2 mb-4">
                <input
                  type="checkbox"
                  checked={newUniformItem.hasSize}
                  onChange={(e) =>
                    setNewUniformItem({
                      ...newUniformItem,
                      hasSize: e.target.checked,
                    })
                  }
                />
                <label className="text-xs font-bold font-mono">
                  {t("has_sizes")}
                </label>
              </div>
              {newUniformItem.hasSize && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-[0.625rem] uppercase tracking-widest font-mono mb-2 font-bold text-blue-600">
                      {t("size_preset")}
                    </label>
                    <div className="flex flex-wrap gap-2 mb-2">
                      <button
                        type="button"
                        onClick={() =>
                          setNewUniformItem({
                            ...newUniformItem,
                            sizeOptions: CLOTHING_SIZES,
                          })
                        }
                        className="px-2 py-1 bg-blue-50 text-blue-700 text-[0.625rem] rounded font-bold hover:bg-blue-100 transition-colors"
                      >
                        Clothing Sizes
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setNewUniformItem({
                            ...newUniformItem,
                            sizeOptions: SHOE_SIZES,
                          })
                        }
                        className="px-2 py-1 bg-green-50 text-green-700 text-[0.625rem] rounded font-bold hover:bg-green-100 transition-colors"
                      >
                        Shoe Sizes
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setNewUniformItem({
                            ...newUniformItem,
                            sizeOptions: BERET_SIZES,
                          })
                        }
                        className="px-2 py-1 bg-amber-50 text-amber-700 text-[0.625rem] rounded font-bold hover:bg-amber-100 transition-colors"
                      >
                        Beret Sizes
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[0.625rem] uppercase tracking-widest font-mono mb-2 font-bold">
                      {t("size_options_label")}
                    </label>
                    <input
                      type="text"
                      value={newUniformItem.sizeOptions.join(", ")}
                      onChange={(e) =>
                        setNewUniformItem({
                          ...newUniformItem,
                          sizeOptions: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter((s) => s !== ""),
                        })
                      }
                      className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                      placeholder="S, M, L, XL"
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-sm uppercase tracking-widest font-mono mb-2 font-bold">
                  {t("category")}
                </label>
                <select
                  value={newUniformItem.category || "Member"}
                  onChange={(e) =>
                    setNewUniformItem({
                      ...newUniformItem,
                      category: e.target.value as UniformCategory,
                    })
                  }
                  className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold bg-white"
                >
                  <option value="Member">MEMBER ({t("member")})</option>
                  <option value="Officer">OFFICER ({t("officer")})</option>
                  <option value="President">President ({t("president")})</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[0.625rem] uppercase tracking-widest font-mono mb-2 font-bold">
                    {t("stock_label")}
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    required
                    value={newUniformItem.stock !== undefined && !isNaN(newUniformItem.stock) ? newUniformItem.stock : 0}
                    onChange={(e) =>
                      setNewUniformItem({
                        ...newUniformItem,
                        stock: parseInt(e.target.value) || 0,
                      })
                    }
                    className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[0.625rem] uppercase tracking-widest font-mono mb-2 font-bold">
                    {t("unit")}
                  </label>
                  <input
                    type="text"
                    required
                    value={newUniformItem.unit || ""}
                    onChange={(e) =>
                      setNewUniformItem({
                        ...newUniformItem,
                        unit: e.target.value,
                      })
                    }
                    className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                    placeholder="pc / pair / pcs"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full bg-[#141414] text-white p-4 font-black uppercase tracking-widest hover:bg-[#333]"
              >
                {t("confirm_create")}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Uniform Modal */}
      {editingUniformItem && (
        <div className="fixed inset-0 bg-[#141414]/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
          <div className="bg-white border-4 border-[#141414] p-8 max-w-md w-full shadow-[16px_16px_0px_0px_rgba(20,20,20,1)]">
            <div className="flex justify-between items-center mb-8">
              <h2 className="text-lg md:text-2xl font-black uppercase tracking-tight">
                {t("edit_uniform_title")}
              </h2>
              <button onClick={() => setEditingUniformItem(null)}>
                <X size={24} />
              </button>
            </div>
            <form onSubmit={updateUniformItem} className="space-y-6">
              <div>
                <label className="block text-sm uppercase tracking-widest font-mono mb-2 font-bold">
                  {t("description")}
                </label>
                <input
                  type="text"
                  required
                  value={editingUniformItem.name || ""}
                  onChange={(e) =>
                    setEditingUniformItem({
                      ...editingUniformItem,
                      name: e.target.value,
                    })
                  }
                  className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                />
              </div>
              <div>
                <label className="block text-sm uppercase tracking-widest font-mono mb-2 font-bold">
                  {t("category")}
                </label>
                <select
                  value={editingUniformItem.category || "Member"}
                  onChange={(e) =>
                    setEditingUniformItem({
                      ...editingUniformItem,
                      category: e.target.value as UniformCategory,
                    })
                  }
                  className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold bg-white"
                >
                  <option value="Member">Member ({t("member")})</option>
                  <option value="Officer">Officer ({t("officer")})</option>
                  <option value="President">President ({t("president")})</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[0.625rem] uppercase tracking-widest font-mono mb-2 font-bold">
                    {t("stock_label")}
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    required
                    value={editingUniformItem.stock !== undefined ? editingUniformItem.stock : 0}
                    onChange={(e) =>
                      setEditingUniformItem({
                        ...editingUniformItem,
                        stock: parseInt(e.target.value) || 0,
                      })
                    }
                    className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[0.625rem] uppercase tracking-widest font-mono mb-2 font-bold">
                    {t("unit")}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingUniformItem.unit || ""}
                    onChange={(e) =>
                      setEditingUniformItem({
                        ...editingUniformItem,
                        unit: e.target.value,
                      })
                    }
                    className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="editHasSize"
                  checked={editingUniformItem.hasSize}
                  onChange={(e) =>
                    setEditingUniformItem({
                      ...editingUniformItem,
                      hasSize: e.target.checked,
                    })
                  }
                />
                <label
                  htmlFor="editHasSize"
                  className="text-xs font-bold font-mono"
                >
                  {t("has_sizes")}
                </label>
              </div>

              {editingUniformItem.hasSize && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-[0.625rem] uppercase tracking-widest font-mono mb-2 font-bold text-blue-600">
                      {t("size_preset")}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUniformItem({
                            ...editingUniformItem,
                            sizeOptions: CLOTHING_SIZES,
                          })
                        }
                        className="px-2 py-1 bg-blue-50 text-blue-700 text-[0.625rem] rounded font-bold hover:bg-blue-100 transition-colors"
                      >
                        Clothing Sizes
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUniformItem({
                            ...editingUniformItem,
                            sizeOptions: SHOE_SIZES,
                          })
                        }
                        className="px-2 py-1 bg-green-50 text-green-700 text-[0.625rem] rounded font-bold hover:bg-green-100 transition-colors"
                      >
                        Shoe Sizes
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUniformItem({
                            ...editingUniformItem,
                            sizeOptions: BERET_SIZES,
                          })
                        }
                        className="px-2 py-1 bg-amber-50 text-amber-700 text-[0.625rem] rounded font-bold hover:bg-amber-100 transition-colors"
                      >
                        Beret Sizes
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[0.625rem] uppercase tracking-widest font-mono mb-2 font-bold">
                      {t("size_options_label")}
                    </label>
                    <input
                      type="text"
                      value={(editingUniformItem.sizeOptions || []).join(", ")}
                      onChange={(e) =>
                        setEditingUniformItem({
                          ...editingUniformItem,
                          sizeOptions: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter((s) => s !== ""),
                        })
                      }
                      className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                      placeholder="S, M, L, XL"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm uppercase tracking-widest font-mono mb-2 font-bold">
                  {t("uniform_remarks_label")}
                </label>
                <input
                  type="text"
                  value={editingUniformItem.remarks || ""}
                  onChange={(e) =>
                    setEditingUniformItem({
                      ...editingUniformItem,
                      remarks: e.target.value,
                    })
                  }
                  className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                  placeholder={t("uniform_remarks_placeholder")}
                />
              </div>

              <div>
                <label className="block text-sm uppercase tracking-widest font-mono mb-2 font-bold text-amber-600">
                  {t("exchange_warning_label")}
                </label>
                <input
                  type="text"
                  value={editingUniformItem.exchangeWarning || ""}
                  onChange={(e) =>
                    setEditingUniformItem({
                      ...editingUniformItem,
                      exchangeWarning: e.target.value,
                    })
                  }
                  className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                  placeholder={t("exchange_warning_placeholder")}
                />
              </div>

              <div className="flex gap-4">
                <button
                  type="submit"
                  className="flex-1 bg-[#141414] text-white p-4 font-black uppercase tracking-widest hover:bg-[#333]"
                >
                  {t("update")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const defaultItem: any = INITIAL_UNIFORM_ITEMS.find(
                      (i) => i.id === (editingUniformItem as any).id,
                    );
                    if (defaultItem) {
                      setEditingUniformItem({
                        ...editingUniformItem,
                        name: defaultItem.name,
                        category: defaultItem.category,
                        unit: defaultItem.unit,
                        allowedRanks: defaultItem.allowedRanks,
                        hasSize: defaultItem.hasSize || false,
                        sizeOptions: defaultItem.sizeOptions || [],
                        remarks: defaultItem.remarks || "",
                        exchangeWarning: defaultItem.exchangeWarning || "",
                      });
                    } else {
                      setQuickActionResult({
                        type: "error",
                        message: t("default_definition_not_found"),
                      });
                    }
                  }}
                  className="flex-1 border-2 border-[#141414] p-4 font-black uppercase tracking-widest hover:bg-gray-50 transition-all flex items-center justify-center gap-2"
                >
                  <RefreshCw size={14} />
                  {t("restore_default")}
                </button>
                <button
                  type="button"
                  onClick={() => deleteUniformItem(editingUniformItem.id)}
                  className="flex-1 border-2 border-red-600 text-red-600 p-4 font-black uppercase tracking-widest hover:bg-red-50"
                >
                  {t("delete")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showUniformVoucherModal && (
        <div className="fixed inset-0 bg-[#141414]/90 backdrop-blur-md z-[150] flex items-center justify-center p-4">
          <div className="bg-white rounded-[40px] w-full max-w-6xl max-h-[90vh] overflow-hidden shadow-[0px_40px_100px_rgba(0,0,0,0.4)] border border-white/20 flex flex-col animate-in zoom-in-95 duration-300">
            {/* Modal Header */}
            <div className="p-8 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-amber-500 text-white rounded-2xl flex items-center justify-center shadow-lg">
                  <RotateCcw size={24} />
                </div>
                <div>
                  <h2 className="text-lg md:text-2xl font-black tracking-tight">
                    {t("reversal_correction")}
                  </h2>
                  <p className="text-xs font-mono font-bold opacity-40 uppercase tracking-widest">
                    {t("adjust_items_below")}
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowUniformVoucherModal(false);
                  setReversalOfRecordId(null);
                }}
                className="w-12 h-12 rounded-2xl bg-white border border-gray-100 flex items-center justify-center hover:bg-red-50 hover:text-red-500 transition-all shadow-sm"
              >
                <X size={24} />
              </button>
            </div>

            {/* Modal Content - Scrollable */}
            <div className="flex-1 overflow-y-auto p-8 custom-scrollbar">
              <div className="space-y-8">
                {/* Basic Info */}
                <div className="bg-gray-50 rounded-[32px] p-8 border border-gray-100">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div>
                      <label className="block text-[0.625rem] font-black text-gray-400 uppercase tracking-widest mb-2">
                        {t("rank_label")}
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={uniformVoucherState.rank || ""}
                        className="w-full bg-white/50 border border-transparent rounded-xl px-4 py-3 font-bold opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-[0.625rem] font-black text-gray-400 uppercase tracking-widest mb-2">
                        {t("name_label")}
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={uniformVoucherState.name || ""}
                        className="w-full bg-white/50 border border-transparent rounded-xl px-4 py-3 font-bold opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-[0.625rem] font-black text-gray-400 uppercase tracking-widest mb-2">
                        {t("member_no_label")}
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={uniformVoucherState.memberNo || ""}
                        className="w-full bg-white/50 border border-transparent rounded-xl px-4 py-3 font-bold opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-[0.625rem] font-black text-gray-400 uppercase tracking-widest mb-2">
                        {t("type_label")}
                      </label>
                      <div className="bg-amber-100 text-amber-700 px-4 py-3 rounded-xl font-black text-center text-xs uppercase tracking-widest border border-amber-200">
                        {t("reversal_type")}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Items List */}
                <div className="border border-gray-100 rounded-[32px] overflow-hidden shadow-sm">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="bg-gray-50 text-[0.625rem] font-black text-gray-400 uppercase tracking-widest">
                        <th className="px-8 py-4">{t("item_header")}</th>
                        <th className="px-8 py-4 text-center">{t("quantity")}</th>
                        <th className="px-8 py-4 text-center">{t("pending")}</th>
                        <th className="px-8 py-4 text-center">{t("loaned")}</th>
                        <th className="px-8 py-4">{t("header_remarks")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {uniformItems
                        .filter(
                          (item) =>
                            uniformVoucherState.items[item.id] &&
                            (Math.abs(
                              uniformVoucherState.items[item.id].quantity,
                            ) > 0 ||
                              Math.abs(
                                uniformVoucherState.items[item.id].pending || 0,
                              ) > 0 ||
                              Math.abs(
                                uniformVoucherState.items[item.id].loaned || 0,
                              ) > 0),
                        )
                        .map((item, idx) => {
                          const rawState = (uniformVoucherState.items[item.id] || {}) as any;
                          const state = {
                            quantity: rawState.quantity ?? 0,
                            pending: rawState.pending ?? 0,
                            loaned: rawState.loaned ?? 0,
                            remarks: rawState.remarks ?? "",
                            size: rawState.size ?? "",
                          };
                          const updateItemState = (
                            updates: Partial<typeof state>,
                          ) => {
                            setUniformVoucherState({
                              ...uniformVoucherState,
                              items: {
                                ...uniformVoucherState.items,
                                [item.id]: { ...state, ...updates },
                              },
                            });
                          };

                          return (
                            <tr
                              key={item.id || `rev-item-${idx}`}
                              className="hover:bg-blue-50/30 transition-colors"
                            >
                              <td className="px-8 py-6">
                                <div className="font-black text-gray-900">
                                  {item.name}
                                </div>
                                <div className="text-xs font-mono text-gray-400">
                                  {item.id}{" "}
                                  {state.size ? `| SIZE: ${state.size}` : ""}
                                </div>
                              </td>
                              <td className="px-8 py-6">
                                <div className="flex items-center justify-center gap-4 bg-white border border-gray-100 rounded-xl p-1 w-32 mx-auto">
                                  <button
                                    onClick={() =>
                                      updateItemState({
                                        quantity: state.quantity - 1,
                                      })
                                    }
                                    className="p-1.5 hover:bg-gray-100 rounded-lg"
                                  >
                                    <Minus size={14} />
                                  </button>
                                  <span
                                    className={cn(
                                      "font-mono font-black text-lg w-10 text-center",
                                      state.quantity < 0
                                        ? "text-red-500"
                                        : "text-green-600",
                                    )}
                                  >
                                    {state.quantity}
                                  </span>
                                  <button
                                    onClick={() =>
                                      updateItemState({
                                        quantity: state.quantity + 1,
                                      })
                                    }
                                    className="p-1.5 hover:bg-gray-100 rounded-lg"
                                  >
                                    <Plus size={14} />
                                  </button>
                                </div>
                              </td>
                              <td className="px-8 py-6 text-center">
                                <SignedIntegerInput
                                  value={state.pending ?? 0}
                                  allowNegative={true}
                                  compact
                                  ariaLabel={t("pending")}
                                  onChange={(val) =>
                                    updateItemState({ pending: val })
                                  }
                                />
                              </td>
                              <td className="px-8 py-6 text-center">
                                <SignedIntegerInput
                                  value={state.loaned ?? 0}
                                  allowNegative={true}
                                  compact
                                  ariaLabel={t("loaned")}
                                  onChange={(val) =>
                                    updateItemState({ loaned: val })
                                  }
                                />
                              </td>
                              <td className="px-8 py-6">
                                <input
                                  type="text"
                                  value={state.remarks || ""}
                                  onChange={(e) =>
                                    updateItemState({ remarks: e.target.value })
                                  }
                                  className="w-full bg-white border border-gray-100 rounded-xl px-4 py-2 text-sm font-bold"
                                  placeholder={`${t("remark_short")}...`}
                                />
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>

                {/* General Remarks */}
                <div>
                  <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-2 px-6">
                    {t("general_remarks_upper")}
                  </label>
                  <textarea
                    value={uniformVoucherState.generalRemarks || ""}
                    onChange={(e) =>
                      setUniformVoucherState({
                        ...uniformVoucherState,
                        generalRemarks: e.target.value,
                      })
                    }
                    className="w-full bg-gray-50 border border-gray-100 rounded-[24px] p-6 font-bold focus:bg-white focus:border-amber-500 transition-all outline-none"
                    rows={3}
                  />
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 md:p-8 border-t border-gray-100 bg-white md:bg-gray-50/50 flex flex-col sm:flex-row justify-end gap-3 md:gap-4 shadow-[0px_-10px_30px_rgba(0,0,0,0.02)] fixed bottom-0 left-0 w-full z-40 md:relative md:z-auto">
              <button
                onClick={() => setShowUniformVoucherModal(false)}
                className="px-8 py-4 rounded-2xl font-black uppercase tracking-widest text-gray-400 hover:text-gray-600 transition-all"
              >
                {t("cancel")}
              </button>
              <button
                onClick={async () => {
                  await submitUniformVoucher();
                  setShowUniformVoucherModal(false);
                  setReversalOfRecordId(null);
                }}
                className="px-12 py-4 rounded-2xl font-black uppercase tracking-widest text-white bg-amber-500 shadow-lg shadow-amber-500/20 hover:scale-[1.02] transition-all active:scale-[0.98]"
              >
                {t("confirm_submit_reversal")}
              </button>
            </div>
          </div>
        </div>
      )}

      {showSignatureModal && selectedUniformRecord && (
        <div className="fixed inset-0 bg-[#141414]/90 backdrop-blur-md z-[200] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[40px] w-full max-w-4xl shadow-[0px_40px_100px_rgba(0,0,0,0.4)] border border-white/20 flex flex-col p-8 my-auto">
            <div className="flex justify-between items-center mb-8">
              <div>
                <h2 className="text-2xl font-black tracking-tight text-m3-on-surface">
                  {t("digital_signature_preview")}
                </h2>
                <p className="text-xs font-mono font-bold opacity-40 uppercase tracking-widest text-m3-on-surface-variant">
                  {t("sign_before_pdf")}
                </p>
              </div>
              <button
                onClick={() => setShowSignatureModal(false)}
                className="w-12 h-12 rounded-2xl bg-m3-surface-container flex items-center justify-center hover:bg-m3-error/10 hover:text-m3-error transition-all font-bold"
              >
                <X size={24} />
              </button>
            </div>

            {signatureModalFeedback && (
              <div
                className={cn(
                  "mb-6 p-4 rounded-2xl border flex items-center gap-3 text-xs font-bold",
                  signatureModalFeedback.type === "success"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : signatureModalFeedback.type === "info"
                      ? "bg-blue-50 border-blue-200 text-blue-800"
                      : "bg-red-50 border-red-200 text-red-700",
                )}
              >
                {signatureModalFeedback.type === "success" ? (
                  <CheckCircle2 size={18} className="shrink-0" />
                ) : (
                  <AlertCircle size={18} className="shrink-0" />
                )}
                <span>{signatureModalFeedback.message}</span>
              </div>
            )}

            <div className="space-y-8 mb-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* PIC Signature */}
                <div className="space-y-4">
                  <label className="block text-[0.625rem] font-black text-m3-on-surface-variant uppercase tracking-widest text-center">
                    {t("pic_signature_label")}
                  </label>
                  <div className="border-2 border-dashed border-m3-outline/20 rounded-3xl p-4 bg-m3-surface-container flex flex-col items-center">
                    {picSignatureData ? (
                      <img
                        src={picSignatureData}
                        className="max-h-[150px] object-contain"
                        alt="PIC Signature"
                      />
                    ) : (
                      <Suspense fallback={<div className="h-[150px] flex items-center justify-center text-xs opacity-60">Loading signature pad...</div>}>
                        <SignatureCanvas
                          ref={picSigPad}
                          penColor="#141414"
                          canvasProps={{
                            width: 350,
                            height: 150,
                            className: "sigCanvas w-full cursor-crosshair touch-none",
                          }}
                        />
                      </Suspense>
                    )}
                    <div className="flex gap-2 mt-4">
                      {!picSignatureData ? (
                        <>
                          <button
                            onClick={() => picSigPad.current?.clear()}
                            className="px-4 py-2 text-xs font-black uppercase tracking-widest bg-m3-surface border border-m3-outline/20 rounded-xl hover:bg-m3-surface-container transition-all"
                          >
                            {t("clear_sig")}
                          </button>
                          <button
                            onClick={() => {
                              if (picSigPad.current?.isEmpty()) return;
                              setPicSignatureData(
                                picSigPad.current
                                  ?.getCanvas()
                                  .toDataURL("image/png") || null,
                              );
                            }}
                            className="px-4 py-2 text-xs font-black uppercase tracking-widest bg-m3-primary text-m3-on-primary rounded-xl hover:opacity-80 transition-all shadow-sm"
                          >
                            {t("confirm_sig")}
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => setPicSignatureData(null)}
                          className="px-4 py-2 text-xs font-black uppercase tracking-widest bg-m3-surface-container-high text-m3-on-surface-variant rounded-xl hover:bg-m3-surface-container-highest transition-all"
                        >
                          {t("re_sign")}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Member Signature */}
                <div className="space-y-4">
                  <label className="block text-[0.625rem] font-black text-m3-on-surface-variant uppercase tracking-widest text-center">
                    {t("member_signature_label")}
                  </label>
                  <div className="border-2 border-dashed border-m3-outline/20 rounded-3xl p-4 bg-m3-surface-container flex flex-col items-center">
                    {memberSignatureData ? (
                      <img
                        src={memberSignatureData}
                        className="max-h-[150px] object-contain"
                        alt="Member Signature"
                      />
                    ) : (
                      <Suspense fallback={<div className="h-[150px] flex items-center justify-center text-xs opacity-60">Loading signature pad...</div>}>
                        <SignatureCanvas
                          ref={memberSigPad}
                          penColor="#141414"
                          canvasProps={{
                            width: 350,
                            height: 150,
                            className: "sigCanvas w-full cursor-crosshair touch-none",
                          }}
                        />
                      </Suspense>
                    )}
                    <div className="flex gap-2 mt-4">
                      {!memberSignatureData ? (
                        <>
                          <button
                            onClick={() => memberSigPad.current?.clear()}
                            className="px-4 py-2 text-xs font-black uppercase tracking-widest bg-m3-surface border border-m3-outline/20 rounded-xl hover:bg-m3-surface-container transition-all"
                          >
                            {t("clear_sig")}
                          </button>
                          <button
                            onClick={() => {
                              if (memberSigPad.current?.isEmpty()) return;
                              setMemberSignatureData(
                                memberSigPad.current
                                  ?.getCanvas()
                                  .toDataURL("image/png") || null,
                              );
                            }}
                            className="px-4 py-2 text-xs font-black uppercase tracking-widest bg-m3-primary text-m3-on-primary rounded-xl hover:opacity-80 transition-all shadow-sm"
                          >
                            {t("confirm_sig")}
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => setMemberSignatureData(null)}
                          className="px-4 py-2 text-xs font-black uppercase tracking-widest bg-m3-surface-container-high text-m3-on-surface-variant rounded-xl hover:bg-m3-surface-container-highest transition-all"
                        >
                          {t("re_sign")}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* GAS Webhook Status (Strictly Server-Locked, Read-Only) */}
              <div className="bg-m3-surface-container/60 rounded-[24px] p-6 border border-m3-outline/10 space-y-2 mt-4 text-left">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider flex items-center gap-1.5">
                    <Lock size={12} className="text-m3-primary" />
                    Google Apps Script 雲端備份 (GAS Webhook)
                  </label>
                  <span
                    className={cn(
                      "text-[0.625rem] font-mono font-bold px-2.5 py-1 rounded-lg",
                      backendGasConfigured
                        ? "text-m3-primary bg-m3-primary/10"
                        : "text-amber-700 bg-amber-100",
                    )}
                  >
                    {backendGasConfigured
                      ? "🔒 已由伺服器鎖定配置 SERVER LOCKED"
                      : "🔒 僅限伺服器環境變數設定 NOT CONFIGURED"}
                  </span>
                </div>
                <p className="text-xs text-m3-on-surface-variant leading-relaxed opacity-85">
                  {backendGasConfigured
                    ? "雲端備份 Webhook 已於伺服器端鎖定配置，任何使用者皆無法於前端檢視或修改，簽署完成後將自動經後端安全傳送。"
                    : "基於安全考量，GAS Webhook 網址已鎖定為僅由伺服器環境變數（GAS_WEBHOOK_URL）設定，前端不可修改。簽署後仍會自動下載 PDF 檔案。"}
                </p>

                <div className="pt-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider mb-1">
                    {t("recipient_email_label")}
                  </label>
                  <div className="w-full flex flex-wrap items-center gap-2 bg-white border border-m3-outline/20 rounded-xl px-3 py-2 focus-within:border-m3-primary focus-within:ring-1 focus-within:ring-m3-primary transition-all shadow-sm">
                    <span className="inline-flex items-center gap-1 shrink-0 rounded-lg bg-m3-surface-container px-2.5 py-1 text-xs font-mono font-bold text-m3-primary border border-m3-outline/15 select-all">
                      🔒 {FIXED_VOUCHER_RECIPIENT_EMAIL}
                    </span>
                    <span className="text-xs font-mono text-m3-on-surface-variant/60">,</span>
                    <input
                      type="text"
                      value={recipientEmailInput}
                      onChange={(e) => setRecipientEmailInput(e.target.value)}
                      placeholder="隊員或長官電子郵件 (例如: member@example.com)"
                      className="min-w-[200px] flex-1 bg-transparent py-1 text-xs font-mono text-[#141414] outline-none"
                    />
                  </div>
                  <p className="mt-1.5 text-[0.6875rem] font-mono text-m3-on-surface-variant/75 break-all">
                    將發送至：{buildVoucherRecipientEmails(recipientEmailInput)}
                  </p>
                </div>
              </div>

              {/* Expandable Live Voucher Layout Preview */}
              <div className="bg-m3-surface-container/60 rounded-[24px] border border-m3-outline/10 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                  <button
                    type="button"
                    onClick={() => setShowVoucherPreview((prev) => !prev)}
                    className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-m3-primary hover:opacity-80 transition-all"
                  >
                    <FileText size={16} />
                    <span>
                      {showVoucherPreview ? t("hide_preview") : t("preview_voucher_layout")}
                    </span>
                    <ChevronDown
                      size={16}
                      className={cn(
                        "transition-transform duration-200",
                        showVoucherPreview ? "rotate-180" : "",
                      )}
                    />
                  </button>

                  {showVoucherPreview && (
                    <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-m3-outline/15 shadow-xs">
                      <button
                        type="button"
                        onClick={() => setVoucherPreviewMode("single")}
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-[0.6875rem] font-bold transition-all",
                          voucherPreviewMode === "single"
                            ? "bg-m3-primary text-white shadow-xs"
                            : "text-m3-on-surface-variant hover:bg-m3-surface-container",
                        )}
                      >
                        {t("preview_single_tab")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setVoucherPreviewMode("history")}
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-[0.6875rem] font-bold transition-all",
                          voucherPreviewMode === "history"
                            ? "bg-m3-primary text-white shadow-xs"
                            : "text-m3-on-surface-variant hover:bg-m3-surface-container",
                        )}
                      >
                        {t("preview_history_tab")}
                      </button>
                    </div>
                  )}
                </div>

                {showVoucherPreview && (
                  <div className="px-4 pb-5 pt-1 border-t border-m3-outline/10 bg-[#eef2ec]">
                    <iframe
                      title="Voucher Layout Preview"
                      sandbox=""
                      srcDoc={voucherPreviewHtml}
                      className="w-full h-[460px] rounded-2xl border border-m3-outline/20 bg-white shadow-sm"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap justify-end items-center gap-2.5 border-t border-m3-outline/10 pt-6">
              <button
                type="button"
                onClick={() => setShowSignatureModal(false)}
                className="px-5 py-3.5 rounded-2xl font-black uppercase tracking-widest text-xs text-m3-on-surface-variant hover:text-m3-on-surface transition-all"
              >
                {t("cancel")}
              </button>
              <button
                type="button"
                disabled={isPrintingVoucher}
                onClick={() => {
                  void handleExportSingleRecordPDF(
                    selectedUniformRecord,
                    picSignatureData || undefined,
                    memberSignatureData || undefined,
                  );
                }}
                className="px-4 py-3.5 rounded-2xl font-black text-xs bg-blue-50 text-blue-800 hover:bg-blue-100 transition-all flex items-center justify-center gap-2 border border-blue-200 shadow-sm disabled:opacity-50"
              >
                <Printer size={16} />
                <span>{t("print_single_voucher")}</span>
              </button>
              <button
                type="button"
                disabled={isPrintingVoucher}
                onClick={() => {
                  void handleExportMemberHistoryPDF(
                    selectedUniformRecord,
                    picSignatureData || undefined,
                    memberSignatureData || undefined,
                  );
                }}
                className="px-4 py-3.5 rounded-2xl font-black text-xs bg-amber-50 text-amber-900 hover:bg-amber-100 transition-all flex items-center justify-center gap-2 border border-amber-200 shadow-sm disabled:opacity-50"
              >
                <History size={16} />
                <span>{t("print_member_history")}</span>
              </button>
              <button
                type="button"
                disabled={isDownloadingHistoryPdf}
                onClick={() => {
                  void handleDownloadMemberHistoryPDF(
                    selectedUniformRecord,
                    picSignatureData || undefined,
                    memberSignatureData || undefined,
                  );
                }}
                className="px-4 py-3.5 rounded-2xl font-black text-xs bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition-all flex items-center justify-center gap-2 border border-emerald-200 shadow-sm disabled:opacity-50"
              >
                {isDownloadingHistoryPdf ? (
                  <div className="w-4 h-4 border-2 border-emerald-700 border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  <FileDown size={16} />
                )}
                <span>{t("download_member_history_pdf")}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitSignaturesToGAS()}
                disabled={isSubmittingPdf || (!picSignatureData && !memberSignatureData)}
                className={cn(
                  "px-6 py-3.5 rounded-2xl font-black uppercase tracking-wider text-xs text-white transition-all shadow-lg flex items-center justify-center gap-2",
                  (isSubmittingPdf || (!picSignatureData && !memberSignatureData))
                    ? "bg-m3-outline/20 text-m3-on-surface/30 cursor-not-allowed"
                    : "m3-button-primary shadow-m3-primary/20",
                )}
              >
                {isSubmittingPdf ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    <span>{t("processing")}...</span>
                  </>
                ) : (
                  <>
                    <FileDown size={16} />
                    <span>{t("generate_and_download_pdf")}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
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
            userDisplayName={userProfile?.displayName || user?.displayName || undefined}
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

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      if (isResettingPassword) {
        await resetPassword(loginEmail);
        setQuickActionResult({
          type: "success",
          title: t("reset_password_request_success"),
          message: t("reset_password_email_sent"),
        });
        setIsResettingPassword(false);
      } else {
        await loginWithEmail(loginEmail, loginPassword);
      }
    } catch (error: any) {
      console.error("Auth error:", error);
      let message = t("auth_failed");
      if (error.code === "auth/user-not-found") message = t("user_not_found");
      if (error.code === "auth/wrong-password") message = t("wrong_password");
      if (error.code === "auth/invalid-credential")
        message = t("invalid_credential");
      if (error.code === "auth/invalid-email") message = t("invalid_email");
      if (error.code === "auth/too-many-requests")
        message = t("too_many_requests");
      if (error.code === "auth/operation-not-allowed")
        message = t("operation_not_allowed");
      setAuthError(message);
    }
  };

  if (resetPasswordCode) {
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

          <form onSubmit={handleConfirmReset} className="space-y-6 mb-8">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                {t("new_password_min")}
              </label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={isConfirmingReset}
              className="w-full m3-button-primary shadow-lg py-4 flex items-center justify-center gap-3 active:scale-[0.98] transition-all"
            >
              <Check size={18} />
              {isConfirmingReset ? t("processing") : t("confirm_reset")}
            </button>
          </form>

          <button
            type="button"
            onClick={() => setResetPasswordCode(null)}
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
    if (isFirstTimeUse) {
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

            <form onSubmit={handleFirstTimeVerify} className="space-y-6 mb-6">
              <div className="space-y-2">
                <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  階級 Rank
                </label>
                <select
                  required
                  value={firstTimeRank}
                  onChange={(e) => setFirstTimeRank(e.target.value)}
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
                  value={firstTimeMemberNumber}
                  onChange={(e) => setFirstTimeMemberNumber(e.target.value)}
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
                  value={firstTimeEmail}
                  onChange={(e) => setFirstTimeEmail(e.target.value)}
                  className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                  placeholder="example@gmail.com"
                />
              </div>

              <button
                type="submit"
                disabled={isVerifyingFirstTime}
                className="w-full m3-button-primary shadow-lg hover:shadow-xl py-4 flex items-center justify-center gap-3 active:scale-[0.98]"
              >
                <CheckCircle2 size={20} />
                {isVerifyingFirstTime
                  ? t("processing")
                  : t("verify_identity")}
              </button>
            </form>

            <button
              type="button"
              onClick={() => setIsFirstTimeUse(false)}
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

          <form onSubmit={handleEmailAuth} className="space-y-6 mb-8">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                {t("email_label")}
              </label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                placeholder="example@gmail.com"
              />
            </div>
            {!isResettingPassword && (
              <div className="space-y-2">
                <div className="flex justify-between items-center px-1">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider">
                    {t("password_label")}
                  </label>
                </div>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                  placeholder="••••••••"
                />
              </div>
            )}

            {authError && (
              <div className="mb-2 p-4 bg-red-50 border border-red-200 text-red-700 font-bold text-xs flex items-center gap-2 rounded-2xl animate-in fade-in duration-300">
                <AlertCircle size={16} />
                {authError}
              </div>
            )}

            <button
              type="submit"
              className="w-full m3-button-primary shadow-lg hover:shadow-xl py-4 flex items-center justify-center gap-3 transition-all hover:-translate-y-0.5 active:scale-[0.98]"
            >
              <LogIn size={20} />
              <span
                className="font-bold tracking-wide uppercase text-sm"
                style={{}}
              >
                {isResettingPassword ? t("send_reset_email_action") : t("login_secure")}
              </span>
            </button>
          </form>

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => {
                setIsFirstTimeUse(true);
                setAuthError(null);
              }}
              className="w-full bg-m3-primary-container text-m3-on-primary-container py-4 px-6 rounded-full flex items-center justify-center gap-2.5 hover:bg-m3-primary-container/80 transition-all font-bold uppercase tracking-wide text-sm shadow-sm active:scale-[0.98]"
            >
              <UserPlus size={18} />
              {t("first_time_use")}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsResettingPassword(!isResettingPassword);
                setAuthError(null);
              }}
              className="w-full bg-m3-secondary-container/75 hover:bg-m3-secondary-container text-m3-on-secondary-container border border-m3-outline/15 py-4 px-6 rounded-full flex items-center justify-center gap-2 transition-all font-bold uppercase tracking-wide text-sm shadow-sm active:scale-[0.98]"
            >
              {isResettingPassword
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

  return (
    <div className="min-h-screen bg-m3-surface text-m3-on-surface font-sans">
      {/* Sidebar Overlay */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-[2px] z-40 transition-opacity animate-in fade-in duration-300"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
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
            {/* Operations Group */}
            <div className="space-y-1">
              <p className="px-4 text-xs font-bold text-m3-on-surface-variant/40 uppercase tracking-[0.2em] mb-2">
                {t("nav_ops")}
              </p>
              <button
                onClick={() => {
                  setActiveTab("borrow");
                  setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                  activeTab === "borrow"
                    ? "bg-m3-primary text-m3-on-primary shadow-md"
                    : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                )}
              >
                <ArrowLeftRight size={20} />
                {t("nav_borrow")}
              </button>
              <button
                onClick={() => {
                  setActiveTab("return");
                  setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                  activeTab === "return"
                    ? "bg-m3-primary text-m3-on-primary shadow-md"
                    : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                )}
              >
                <RotateCcw size={20} />
                {t("nav_return")}
              </button>
              <button
                onClick={() => {
                  setActiveTab("exchange");
                  setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                  activeTab === "exchange"
                    ? "bg-m3-primary text-m3-on-primary shadow-md"
                    : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                )}
              >
                <ArrowRightLeft size={20} />
                {t("nav_exchange")}
              </button>
              <button
                onClick={() => {
                  setActiveTab("extend");
                  setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                  activeTab === "extend"
                    ? "bg-m3-primary text-m3-on-primary shadow-md"
                    : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                )}
              >
                <RefreshCw size={20} />
                {t("nav_extend")}
              </button>
              <button
                onClick={() => {
                  setActiveTab("qr-scan");
                  setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                  activeTab === "qr-scan"
                    ? "bg-m3-primary text-m3-on-primary shadow-md"
                    : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                )}
              >
                <QrCode size={20} />
                {t("nav_qr")}
              </button>
              <button
                onClick={() => {
                  setActiveTab("duties");
                  setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                  activeTab === "duties"
                    ? "bg-m3-primary text-m3-on-primary shadow-md"
                    : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                )}
              >
                <CalendarDays size={20} />
                {t("nav_duties")}
              </button>
              <button
                onClick={() => {
                  setActiveTab("feedback");
                  setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                  activeTab === "feedback"
                    ? "bg-m3-primary text-m3-on-primary shadow-md"
                    : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                )}
              >
                <MessageSquare size={20} />
                {t("nav_feedback")}
              </button>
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

            {/* Duty Manager / Admin Group */}
            {isDutyManager && (
              <div className="space-y-1">
                <p className="px-4 text-[0.84375rem] font-bold text-m3-on-surface-variant/40 uppercase tracking-[0.2em] mb-2">
                  {t("nav_mgmt")}
                </p>
                <button
                  onClick={() => {
                    setActiveTab("duty-manage");
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                    activeTab === "duty-manage"
                      ? "bg-m3-primary text-m3-on-primary shadow-md"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                  )}
                >
                  <CalendarCog size={20} />
                  <span>{t("nav_duty_manage")}</span>
                  {pendingDutyRequestsCount > 0 && (
                    <span className="ml-auto px-2 py-0.5 rounded-full text-[0.6875rem] font-black bg-amber-500 text-white leading-none">
                      {pendingDutyRequestsCount}
                    </span>
                  )}
                </button>
                {userProfile?.role === "admin" && (
                  <>
                <button
                  onClick={() => {
                    setActiveTab("inventory");
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                    activeTab === "inventory"
                      ? "bg-m3-primary text-m3-on-primary shadow-md"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                  )}
                >
                  <LayoutDashboard size={20} />
                  {t("nav_inventory")}
                </button>
                <button
                  onClick={() => {
                    setActiveTab("uniforms");
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                    activeTab === "uniforms"
                      ? "bg-m3-primary text-m3-on-primary shadow-md"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                  )}
                >
                  <Shirt size={20} />
                  {t("nav_uniforms")}
                </button>
                <button
                  onClick={() => {
                    setActiveTab("history");
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                    activeTab === "history"
                      ? "bg-m3-primary text-m3-on-primary shadow-md"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                  )}
                >
                  <ClipboardList size={20} />
                  {t("nav_records")}
                </button>
                <button
                  onClick={() => {
                    setActiveTab("uniform-history");
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                    activeTab === "uniform-history"
                      ? "bg-m3-primary text-m3-on-primary shadow-md"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                  )}
                >
                  <History size={20} />
                  {t("nav_uniform_records")}
                </button>
                <button
                  onClick={() => {
                    setActiveTab("audit-log");
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                    activeTab === "audit-log"
                      ? "bg-m3-primary text-m3-on-primary shadow-md"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                  )}
                >
                  <ShieldCheck size={20} />
                  {t("nav_audit")}
                </button>
                <button
                  onClick={() => {
                    setActiveTab("admin");
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                    activeTab === "admin"
                      ? "bg-m3-primary text-m3-on-primary shadow-md"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                  )}
                >
                  <Settings size={20} />
                  {t("nav_users")}
                </button>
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
            {/* Font Size Selector (Mobile & Desktop) */}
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
                {fontSizeOptions.map((opt) => (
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

      {/* Header */}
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

          <div data-tour-id="tour-header-actions" className="flex items-center gap-1.5 sm:gap-4 lg:gap-6 shrink-0">
            {/* Font Size Toggle (Desktop/Tablet Header) */}
            <div
              className="hidden md:flex items-center bg-m3-surface-variant/20 rounded-full p-1 border border-m3-outline/5 shadow-inner"
              title={t("font_size_label")}
              aria-label={t("font_size_label")}
            >
              {fontSizeOptions.map((opt) => (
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
            {/* Language Toggle */}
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
                {t("home")} /{" "}
                {activeTab === "inventory"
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
                                            : t("home")}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="relative">
                <button
                  onClick={() =>
                    setActiveMenuId(
                      activeMenuId === "header-profile"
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
                      activeMenuId === "header-profile" && "rotate-180",
                    )}
                  />
                </button>

                {activeMenuId === "header-profile" && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setActiveMenuId(null)}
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
                          setShowProfileModal(true);
                          setActiveMenuId(null);
                        }}
                        className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                      >
                        <Lock size={18} className="text-m3-primary" />
                        {t("change_password")}
                      </button>
                      <button
                        onClick={() => {
                          setShowUserGuide(true);
                          setActiveMenuId(null);
                        }}
                        className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                      >
                        <BookOpen size={18} className="text-m3-primary" />
                        {t("nav_user_guide")}
                      </button>
                      <div className="h-px bg-m3-outline/10 my-1 mx-2" />
                      <button
                        onClick={() => {
                          logout();
                          setActiveMenuId(null);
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
        {isLocked && (
          <div className="mb-6 px-5 py-4 rounded-2xl bg-m3-error-container text-m3-on-error-container border border-m3-error/25 shadow-sm font-bold flex items-center gap-3 animate-in slide-in-from-top-4 duration-300">
            <AlertCircle size={22} className="shrink-0" />
            <span>{lockMessage}</span>
          </div>
        )}
        {activeTab === "inventory" && (
          <div className="space-y-8">
            {/* Controls */}
            <div className="flex flex-col lg:flex-row gap-6 justify-between items-start lg:items-center bg-m3-surface-container rounded-[32px] p-6 shadow-sm border border-m3-outline/10">
              <div className="flex flex-col sm:flex-row gap-4 w-full lg:w-auto">
                <div className="relative group flex-grow sm:flex-grow-0">
                  <Search
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant group-focus-within:text-m3-primary transition-colors"
                    size={18}
                  />
                  <input
                    type="text"
                    placeholder={t("search_placeholder")}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-12 pr-4 py-3 bg-m3-surface border border-m3-outline/20 rounded-2xl focus:outline-none focus:border-m3-primary focus:ring-1 focus:ring-m3-primary w-full sm:w-80 font-medium transition-all"
                  />
                </div>
                <div className="flex gap-4">
                  <div className="relative group flex-1 sm:flex-none">
                    <Filter
                      className="absolute left-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant group-focus-within:text-m3-primary transition-colors"
                      size={18}
                    />
                    <select
                      value={filterCategory}
                      onChange={(e) => setFilterCategory(e.target.value)}
                      className="pl-12 pr-10 py-3 bg-m3-surface border border-m3-outline/20 rounded-2xl focus:outline-none focus:border-m3-primary transition-all appearance-none font-bold cursor-pointer min-w-[140px]"
                    >
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="relative group flex-1 sm:flex-none">
                    <Filter
                      className="absolute left-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant group-focus-within:text-m3-primary transition-colors"
                      size={18}
                    />
                    <select
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value as any)}
                      className="pl-12 pr-10 py-3 bg-m3-surface border border-m3-outline/20 rounded-2xl focus:outline-none focus:border-m3-primary transition-all appearance-none font-bold cursor-pointer min-w-[140px]"
                    >
                      <option value="All">{t("all_status")}</option>
                      <option value="available">{t("available")}</option>
                      <option value="borrowed">{t("borrowed")}</option>
                      <option value="maintenance">{t("maintenance")}</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Inventory Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredEquipment.map((item) => (
                <div key={item.id} className="m3-card m3-card-elevated group">
                  <div className="p-6">
                    <div className="flex justify-between items-start mb-6">
                      <span className="text-[0.625rem] font-bold uppercase tracking-widest bg-m3-surface-variant/30 text-m3-on-surface-variant px-3 py-1.5 rounded-lg border border-m3-outline/10 shadow-sm">
                        {item.category}
                      </span>
                      <StatusBadge status={item.status} t={t} />
                    </div>

                    <h3 className="text-xl font-bold text-m3-on-surface mb-2 group-hover:text-m3-primary transition-colors line-clamp-1">
                      {item.name}
                    </h3>

                    <div className="grid grid-cols-2 gap-4 mb-6 text-xs font-bold text-m3-on-surface-variant/70">
                      <div className="bg-m3-surface rounded-xl p-3 border border-m3-outline/5">
                        <p className="uppercase tracking-widest text-[0.5625rem] mb-1 opacity-60">
                          {t("equipment_code")}
                        </p>
                        <p className="text-m3-on-surface">
                          {item.equipmentCode}
                        </p>
                      </div>
                      <div className="bg-m3-surface rounded-xl p-3 border border-m3-outline/5 text-right">
                        <p className="uppercase tracking-widest text-[0.5625rem] text-m3-primary/70 mb-1">
                          HEX ID (QR)
                        </p>
                        <p className="text-m3-primary">{item.id}</p>
                      </div>
                      {item.purchaseDate && (
                        <div className="col-span-2 bg-m3-surface rounded-xl p-3 border border-m3-outline/5">
                          <p className="uppercase tracking-widest text-[0.5625rem] mb-1 opacity-60">
                            {t("purchase_date")}
                          </p>
                          <p className="text-m3-on-surface">
                            {item.purchaseDate}
                          </p>
                        </div>
                      )}
                    </div>

                    {item.accessories && item.accessories.length > 0 && (
                      <div className="mb-6 p-4 bg-m3-primary-container/20 rounded-2xl border border-m3-primary/10">
                        <p className="text-xs font-bold text-m3-primary uppercase tracking-widest mb-3 flex items-center gap-2">
                          <Settings size={14} /> {t("accessories")}
                        </p>
                        <div className="space-y-2">
                          {item.accessories.map((acc, idx) => (
                            <div
                              key={idx}
                              className="flex justify-between items-center text-xs"
                            >
                              <span className="font-bold text-m3-on-surface">
                                {acc.name}
                              </span>
                              <span
                                className={cn(
                                  "px-2 py-0.5 rounded-full font-bold text-xs shadow-sm",
                                  acc.expiryDate &&
                                    differenceInDays(
                                      parseISO(acc.expiryDate),
                                      new Date(),
                                    ) < 30
                                    ? "bg-m3-error-container text-m3-on-error-container"
                                    : "bg-m3-secondary-container text-m3-on-secondary-container",
                                )}
                              >
                                {acc.expiryDate || t("no_expiry")}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {item.status === "borrowed" && (
                      <div className="p-4 bg-m3-secondary-container/20 border border-m3-secondary-container/10 rounded-2xl mb-4">
                        <p className="text-xs font-bold text-m3-on-secondary-container uppercase tracking-widest mb-3 opacity-70">
                          {t("borrower_info")}
                        </p>
                        <div className="space-y-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-m3-secondary-container text-m3-on-secondary-container flex items-center justify-center rounded-full shadow-sm text-xs font-bold ring-2 ring-m3-secondary-container/30">
                              {item.currentBorrowerRank?.charAt(0) || "U"}
                            </div>
                            <div className="overflow-hidden">
                              <p className="text-sm font-bold text-m3-on-surface truncate">
                                {item.currentBorrowerName}
                              </p>
                              <p className="text-sm text-m3-on-surface-variant font-medium">
                                {(
                                  item.currentBorrowerRank || ""
                                ).toUpperCase() || "-"}{" "}
                                | {item.currentBorrowerMemberNumber || "-"}
                              </p>
                            </div>
                          </div>
                          <div className="space-y-1 pt-2 border-t border-m3-secondary-container/20">
                            <div className="flex justify-between items-center text-[0.625rem]">
                              <span className="text-m3-on-surface-variant font-medium uppercase tracking-wider">
                                {t("duty_matter")}
                              </span>
                              <span className="font-bold text-amber-600">
                                {item.currentBorrowerDutyMatter || "-"}
                              </span>
                            </div>
                            <div className="flex justify-between items-center text-[0.625rem]">
                              <span className="text-m3-on-surface-variant font-medium uppercase tracking-wider">
                                {t("duty_date")}
                              </span>
                              <span className="font-bold text-amber-600">
                                {item.currentBorrowerDutyDate || "-"}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                    {userProfile?.role === "admin" && (
                      <div className="absolute top-4 right-4 z-10">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuId(
                              activeMenuId === item.id ? null : item.id,
                            );
                          }}
                          className="p-2 hover:bg-m3-surface-variant/30 rounded-full transition-all text-m3-on-surface-variant"
                        >
                          <MoreVertical size={20} />
                        </button>

                        {activeMenuId === item.id && (
                          <>
                            <div
                              className="fixed inset-0 z-10"
                              onClick={() => setActiveMenuId(null)}
                            />
                            <div className="absolute right-0 mt-2 w-48 rounded-[24px] bg-m3-surface-container shadow-2xl z-20 border border-m3-outline/10 p-2 animate-in fade-in zoom-in-95 duration-200">
                              <button
                                onClick={() => {
                                  setEditingEquipment(item);
                                  setShowEditModal(true);
                                  setActiveMenuId(null);
                                }}
                                className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                              >
                                <Edit size={18} className="text-blue-500" />
                                {t("edit_equipment")}
                              </button>
                              <button
                                onClick={() => {
                                  setQrData([
                                    { name: item.name, code: item.id },
                                  ]);
                                  setShowQrModal(true);
                                  setActiveMenuId(null);
                                }}
                                className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                              >
                                <QrCode size={18} className="text-m3-primary" />
                                {t("view_qr_code")}
                              </button>
                              <div className="h-px bg-m3-outline/10 my-1 mx-2" />
                              <button
                                onClick={() => {
                                  setEquipmentToDelete(item);
                                  setShowDeleteConfirm(true);
                                  setActiveMenuId(null);
                                }}
                                className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-red-600 w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                              >
                                <Trash2 size={18} />
                                {t("delete_equipment")}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "borrow" && (
          <div className="space-y-8">
            {/* Duty Information Context */}
            <DutyInfoForm
              borrowContext={borrowContext}
              setBorrowContext={setBorrowContext}
              userProfile={userProfile}
              t={t}
            />

            {selectedItemForAction &&
              selectedItemForAction.status === "available" && (
                <div
                  id="selected-item-area"
                  className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 animate-in zoom-in-95 duration-300 mb-6 relative overflow-hidden"
                >
                  <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
                  <div className="flex items-center justify-between mb-8 relative z-10">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-md">
                        <Package size={24} />
                      </div>
                      <div>
                        <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface uppercase">
                          {selectedItemForAction.name}
                        </h2>
                        <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                          {selectedItemForAction.equipmentCode} | {t("ready_to_borrow")}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => setSelectedItemForAction(null)}
                      className="p-2 text-m3-on-surface-variant hover:bg-m3-error-container hover:text-m3-on-error-container rounded-full transition-all"
                    >
                      <X size={28} />
                    </button>
                  </div>

                  <div className="p-6 bg-m3-primary-container/20 rounded-2xl border border-m3-primary/20 text-m3-on-surface mb-8 relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div>
                      <p className="text-[0.625rem] text-m3-primary font-bold uppercase tracking-widest mb-2 opacity-70">
                        {t("borrower_approval")}
                      </p>
                      <div className="text-lg font-bold flex items-center gap-2">
                        <span className="text-m3-primary">
                          {borrowContext.rank}
                        </span>
                        <span className="text-m3-on-surface">
                          {borrowContext.memberNumber}
                        </span>
                      </div>
                    </div>
                    <div className="h-10 w-px bg-m3-primary/10 hidden md:block" />
                    <div>
                      <p className="text-[0.625rem] text-m3-primary font-bold uppercase tracking-widest mb-2 opacity-70">
                        {t("date_and_matter")}
                      </p>
                      <div className="text-sm font-bold flex flex-col">
                        <span>{borrowContext.dutyDate || "-"}</span>
                        <span className="text-m3-on-surface-variant">
                          {borrowContext.dutyMatter || "-"}
                        </span>
                      </div>
                    </div>
                    <div className="h-10 w-px bg-m3-primary/10 hidden md:block" />
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-green-100 text-green-700 flex items-center justify-center rounded-full">
                        <Check size={20} />
                      </div>
                      <p className="text-xs font-bold text-green-700 uppercase tracking-widest">
                        {t("verified")}
                      </p>
                    </div>
                  </div>

                  <div className="flex justify-end relative z-10">
                    <button
                      onClick={async () => {
                        const success = await handleBorrow(
                          selectedItemForAction,
                        );
                        if (success) setSelectedItemForAction(null);
                      }}
                      disabled={isLocked}
                      className="m3-button-primary px-6 md:px-10 py-4 font-bold text-base md:text-lg flex items-center gap-2 md:gap-3 disabled:opacity-30 disabled:cursor-not-allowed group shadow-lg w-full md:w-auto justify-center"
                    >
                      {t("confirm_borrow")}
                      <ArrowRight className="group-hover:translate-x-1 transition-transform" />
                    </button>
                  </div>
                </div>
              )}

            <div data-tour-id="tour-borrow-list" className="space-y-6">
              {/* Available Items (Quick List) */}
              <div className="space-y-6">
                <div className="flex items-center justify-between border-b border-m3-outline/10 pb-4">
                  <h3 className="text-xl font-bold text-m3-on-surface tracking-tight">
                    {t("available_list")}
                  </h3>
                  <span className="bg-green-100 text-green-700 text-[0.625rem] px-3 py-1 font-bold rounded-full shadow-sm border border-green-200 uppercase tracking-wider">
                    {equipment.filter((e) => e.status === "available").length}{" "}
                    {t("available")}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {equipment
                    .filter((e) => e.status === "available")
                    .map((item) => (
                      <div
                        key={item.id}
                        className="bg-m3-surface-container-low rounded-[24px] p-5 flex items-center justify-between group transition-all shadow-sm border border-m3-outline/5 hover:border-m3-primary/20"
                      >
                        <div className="overflow-hidden mr-4">
                          <p className="text-[0.625rem] font-bold text-m3-on-surface-variant uppercase tracking-widest mb-0.5 opacity-60 truncate">
                            {item.equipmentCode}
                          </p>
                          <p className="font-bold text-m3-on-surface truncate">
                            {item.name}
                          </p>
                        </div>
                        <button
                          onClick={() => setSelectedItemForAction(item)}
                          className="m3-button-primary py-2 px-4 text-sm font-bold uppercase tracking-widest shadow-sm shrink-0"
                        >
                          {t("select")}
                        </button>
                      </div>
                    ))}
                  {equipment.filter((e) => e.status === "available").length ===
                    0 && (
                    <div className="col-span-full py-16 text-center border border-dashed border-m3-outline/30 rounded-[32px] text-m3-on-surface-variant font-medium text-sm">
                      <Package className="mx-auto mb-3 opacity-20" size={48} />
                      {t("no_items_available")}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "return" && (
          <div className="space-y-8">
            <div data-tour-id="tour-return-identity-card" className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
              <div className="flex items-center justify-between mb-8 relative z-10">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-md">
                    <ArrowLeftRight size={24} />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                      {t("nav_return")}
                    </h2>
                    <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                      {t("return_process")}
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      setReturnContext({
                        rank: "",
                        memberNumber: "",
                        returnDate: new Date().toISOString().split("T")[0],
                      });
                    }}
                    className="m3-button-tonal py-2.5 px-5 text-xs font-bold flex items-center gap-2 group"
                  >
                    <RotateCcw
                      size={14}
                      className="group-hover:rotate-180 transition-transform duration-500"
                    />
                    {t("reset")}
                  </button>
                  <button
                    onClick={() => {
                      if (userProfile) {
                        setReturnContext({
                          ...returnContext,
                          rank: (userProfile.rank || "").toUpperCase(),
                          memberNumber: userProfile.memberNumber || "",
                        });
                      }
                    }}
                    className="m3-button-primary py-2.5 px-5 text-xs font-bold flex items-center gap-2"
                  >
                    <UserIcon size={14} />
                    {t("self_return")}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 relative z-10">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Shield size={14} /> {t("rank")}
                  </label>
                  <select
                    value={returnContext.rank || ""}
                    onChange={(e) =>
                      setReturnContext({
                        ...returnContext,
                        rank: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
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
                  <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Hash size={14} /> {t("member_number")}
                  </label>
                  <input
                    type="text"
                    value={returnContext.memberNumber || ""}
                    onChange={(e) =>
                      setReturnContext({
                        ...returnContext,
                        memberNumber: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                  />
                </div>
                <div data-tour-id="tour-return-date-field" className="space-y-2">
                  <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Calendar size={14} /> {t("return_date")}
                  </label>
                  <input
                    type="date"
                    value={returnContext.returnDate || ""}
                    onChange={(e) =>
                      setReturnContext({
                        ...returnContext,
                        returnDate: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                  />
                </div>
              </div>
            </div>

            {selectedItemForAction &&
              selectedItemForAction.status === "borrowed" && (
                <div
                  id="selected-item-area"
                  className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 animate-in zoom-in-95 duration-300 mb-6 relative overflow-hidden"
                >
                  <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full -mr-16 -mt-16 blur-2xl" />
                  <div className="flex items-center justify-between mb-8 relative z-10">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-amber-500 text-white flex items-center justify-center rounded-2xl shadow-md">
                        <Package size={24} />
                      </div>
                      <div>
                        <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface uppercase">
                          {selectedItemForAction.name}
                        </h2>
                        <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                          {selectedItemForAction.equipmentCode} | {t("ready_to_return")}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => setSelectedItemForAction(null)}
                      className="p-2 text-m3-on-surface-variant hover:bg-m3-error-container hover:text-m3-on-error-container rounded-full transition-all"
                    >
                      <X size={28} />
                    </button>
                  </div>
                  <div className="p-6 bg-m3-secondary-container/20 rounded-2xl border border-m3-secondary-container/20 text-m3-on-surface mb-8 relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div>
                      <p className="text-[0.625rem] text-m3-on-secondary-container font-bold uppercase tracking-widest mb-2 opacity-70">
                        {t("borrowing_record")}
                      </p>
                      <div className="text-lg font-bold flex items-center gap-2">
                        <span className="text-m3-on-surface">
                          {selectedItemForAction.currentBorrowerName}
                        </span>
                        <span className="text-m3-on-surface-variant text-sm font-medium">
                          (
                          {(
                            selectedItemForAction.currentBorrowerRank || ""
                          ).toUpperCase()}{" "}
                          {selectedItemForAction.currentBorrowerMemberNumber})
                        </span>
                      </div>
                    </div>
                    <div className="h-10 w-px bg-m3-secondary-container/10 hidden md:block" />
                    {(selectedItemForAction.currentBorrowerDutyDate ||
                      selectedItemForAction.currentBorrowerDutyMatter) && (
                      <div className="flex flex-col">
                        <p className="text-[0.625rem] text-m3-on-secondary-container font-bold uppercase tracking-widest mb-2 opacity-70">
                          {t("date_and_matter")}
                        </p>
                        <div className="text-sm font-bold flex flex-col">
                          {selectedItemForAction.currentBorrowerDutyDate && (
                            <span>
                              {selectedItemForAction.currentBorrowerDutyDate}
                            </span>
                          )}
                          {selectedItemForAction.currentBorrowerDutyMatter && (
                            <span className="text-m3-on-surface-variant">
                              {selectedItemForAction.currentBorrowerDutyMatter}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                    <div className="h-10 w-px bg-m3-secondary-container/10 hidden md:block" />
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-amber-100 text-amber-700 flex items-center justify-center rounded-full">
                        <ArrowLeftRight size={20} />
                      </div>
                      <p className="text-xs font-bold text-amber-700 uppercase tracking-widest">
                        {t("return_check")}
                      </p>
                    </div>
                  </div>

                  <div className="flex justify-end relative z-10">
                    <button
                      onClick={() => handleReturn(selectedItemForAction)}
                      disabled={isLocked}
                      className="bg-amber-500 text-white px-10 py-4 rounded-2xl font-bold text-lg flex items-center gap-3 disabled:opacity-30 disabled:cursor-not-allowed group shadow-lg hover:bg-amber-600 transition-all w-full md:w-auto justify-center"
                    >
                      {t("confirm_return")}
                      <ArrowLeftRight className="group-hover:rotate-180 transition-transform duration-500" />
                    </button>
                  </div>
                </div>
              )}

            <div data-tour-id="tour-return-list" className="space-y-6">
              <div className="flex items-center justify-between border-b border-m3-outline/10 pb-4">
                <h3 className="text-xl font-bold text-m3-on-surface tracking-tight">
                  {t("borrowed_items_list")}
                </h3>
                <span className="bg-m3-secondary-container text-m3-on-secondary-container text-[0.625rem] px-3 py-1 font-bold rounded-full shadow-sm">
                  {
                    equipment.filter(
                      (e) =>
                        e.status === "borrowed" &&
                        (!returnContext.rank ||
                          e.currentBorrowerRank === returnContext.rank) &&
                        (!returnContext.memberNumber ||
                          e.currentBorrowerMemberNumber ===
                            returnContext.memberNumber),
                    ).length
                  }{" "}
                  ITEMS
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {equipment
                  .filter(
                    (e) =>
                      e.status === "borrowed" &&
                      returnContext.rank &&
                      e.currentBorrowerRank === returnContext.rank &&
                      returnContext.memberNumber &&
                      e.currentBorrowerMemberNumber ===
                        returnContext.memberNumber,
                  )
                  .map((item) => (
                    <div
                      key={item.id}
                      className="bg-m3-surface-container-low rounded-[24px] p-6 group transition-all shadow-sm border border-m3-outline/5"
                    >
                      <div className="flex justify-between items-start mb-4">
                        <span className="text-[0.625rem] font-bold text-m3-on-surface-variant bg-m3-surface-variant/30 px-2.5 py-1 rounded-lg border border-m3-outline/10 uppercase tracking-wider">
                          {item.equipmentCode}
                        </span>
                        <Package size={18} className="text-m3-primary/30" />
                      </div>
                      <h4 className="font-bold text-m3-on-surface mb-1 truncate">
                        {item.name}
                      </h4>
                      <p className="text-[0.625rem] text-m3-on-surface-variant font-medium mb-4">
                        {item.currentBorrowerName} (
                        {(item.currentBorrowerRank || "").toUpperCase()}{" "}
                        {item.currentBorrowerMemberNumber})
                      </p>

                      {(item.currentBorrowerDutyDate ||
                        item.currentBorrowerDutyMatter) && (
                        <div className="mb-4 space-y-1.5 pt-3 border-t border-m3-outline/5">
                          {item.currentBorrowerDutyDate && (
                            <div className="flex items-center gap-2 text-[0.625rem] font-bold text-m3-on-surface-variant">
                              <Calendar size={12} className="opacity-50" />
                              <span>{item.currentBorrowerDutyDate}</span>
                            </div>
                          )}
                          {item.currentBorrowerDutyMatter && (
                            <div className="flex items-center gap-2 text-[0.625rem] font-bold text-amber-600">
                              <FileText size={12} className="opacity-50" />
                              <span className="truncate">
                                {item.currentBorrowerDutyMatter}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      <button
                        onClick={() => handleReturn(item)}
                        className="m3-button-tonal w-full py-2.5 text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2"
                      >
                        <ArrowLeftRight size={14} />
                        歸還裝備 Return
                      </button>
                    </div>
                  ))}
                {(!returnContext.rank || !returnContext.memberNumber) && (
                  <div className="col-span-full py-12 text-center border-2 border-dashed border-gray-300 text-gray-400 font-mono text-sm uppercase">
                    請輸入階級及隊員編號以查詢借用中的裝備
                  </div>
                )}
                {returnContext.rank &&
                  returnContext.memberNumber &&
                  equipment.filter(
                    (e) =>
                      e.status === "borrowed" &&
                      e.currentBorrowerRank === returnContext.rank &&
                      e.currentBorrowerMemberNumber ===
                        returnContext.memberNumber,
                  ).length === 0 && (
                    <div className="col-span-full py-12 text-center border-2 border-dashed border-gray-300 text-gray-400 font-mono text-sm uppercase">
                      該隊員目前沒有借用中的裝備
                    </div>
                  )}
              </div>
            </div>
          </div>
        )}

        {activeTab === "qr-scan" && (
          <div className="space-y-8">
            <DutyInfoForm
              borrowContext={borrowContext}
              setBorrowContext={setBorrowContext}
              userProfile={userProfile}
              t={t}
            />

            <div className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
              <div className="flex items-center gap-4 mb-8 relative z-10">
                <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-md">
                  <Camera size={24} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("nav_qr")}
                  </h2>
                  <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                    {t("scan_qr_code")}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 relative z-10">
                <div className="space-y-4">
                  <div
                    id="qr-reader"
                    data-tour-id="tour-qr-reader-box"
                    className="bg-black text-white overflow-hidden rounded-[24px] border-4 border-m3-outline/10 shadow-lg aspect-video md:aspect-square flex items-center justify-center"
                  >
                    {/* QR reader will be initialized here */}
                  </div>
                  <p className="text-xs font-bold text-m3-on-surface-variant text-center uppercase tracking-widest bg-m3-surface-variant/20 py-2 rounded-xl">
                    {t("scan_instruction")}
                  </p>
                </div>

                <div data-tour-id="tour-qr-result-panel" className="space-y-6">
                  {scannedItem ? (
                    <div className="bg-m3-surface-container-low rounded-[32px] p-8 space-y-6 animate-in zoom-in-95 duration-500 relative overflow-hidden flex flex-col h-full shadow-sm border border-m3-outline/10">
                      <div className="absolute top-0 right-0 w-24 h-24 bg-m3-primary/5 rounded-full -mr-12 -mt-12 blur-xl" />
                      <div className="flex justify-between items-start relative z-10">
                        <div className="space-y-1">
                          <p className="text-[0.625rem] font-bold text-m3-on-surface-variant bg-m3-surface-variant/30 px-2.5 py-1 rounded-lg border border-m3-outline/10 uppercase tracking-widest mb-2 inline-block">
                            {scannedItem.equipmentCode}
                          </p>
                          <h3 className="text-2xl font-bold text-m3-on-surface tracking-tight uppercase leading-tight">
                            {scannedItem.name}
                          </h3>
                          <div className="flex items-center gap-3 mt-3">
                            <span className="text-[0.625rem] font-bold bg-m3-secondary-container text-m3-on-secondary-container px-2 py-1 rounded-full shadow-sm">
                              {t("equipment_id")}: {scannedItem.id}
                            </span>
                            <p className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider">
                              {scannedItem.category}
                            </p>
                          </div>
                        </div>
                        <div
                          className={cn(
                            "px-4 py-2 rounded-2xl text-[0.6875rem] font-bold uppercase tracking-widest shadow-sm",
                            scannedItem.status === "available"
                              ? "bg-green-100 text-green-700"
                              : "bg-amber-100 text-amber-700",
                          )}
                        >
                          {scannedItem.status === "available"
                            ? t("available")
                            : t("borrowed")}
                        </div>
                      </div>

                      {scannedItem.accessories &&
                        scannedItem.accessories.length > 0 && (
                          <div className="p-4 bg-m3-secondary-container/10 border border-m3-secondary-container/20 rounded-2xl relative z-10">
                            <p className="text-[0.625rem] font-bold text-m3-on-secondary-container uppercase tracking-widest mb-4 flex items-center gap-2 opacity-70">
                              <Settings size={14} /> {t("accessories_and_expiry")}
                            </p>
                            <div className="space-y-2">
                              {scannedItem.accessories.map((acc, idx) => (
                                <div
                                  key={idx}
                                  className="flex justify-between items-center text-xs font-bold border-b border-m3-outline/5 pb-2 last:border-0 last:pb-0"
                                >
                                  <span className="text-m3-on-surface">
                                    {acc.name}
                                  </span>
                                  <span
                                    className={cn(
                                      "px-2 py-0.5 rounded-lg font-bold text-[0.625rem]",
                                      acc.expiryDate &&
                                        differenceInDays(
                                          parseISO(acc.expiryDate),
                                          new Date(),
                                        ) < 30
                                        ? "bg-m3-error-container text-m3-on-error-container"
                                        : "bg-m3-primary-container text-m3-on-primary-container",
                                    )}
                                  >
                                    {acc.expiryDate || t("no_expiry")}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                      <div className="mt-auto pt-4 relative z-10">
                        {scannedItem.status === "available" ? (
                            <button
                              onClick={() => handleBorrow(scannedItem)}
                              className="m3-button-primary w-full py-4 font-bold uppercase tracking-widest shadow-lg flex items-center justify-center gap-3 group"
                            >
                              {t("select_to_borrow")}
                              <ArrowRight className="group-hover:translate-x-1 transition-transform" />
                            </button>
                        ) : (
                          <div className="space-y-4">
                            <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-amber-800 text-sm font-bold flex flex-col gap-2">
                              <div className="flex items-center gap-2">
                                <UserIcon size={16} />
                                <span>
                                  {t("borrowed_by", { name: scannedItem.currentBorrowerName })} (
                                  {(
                                    scannedItem.currentBorrowerRank || ""
                                  ).toUpperCase()}{" "}
                                  {scannedItem.currentBorrowerMemberNumber})
                                </span>
                              </div>
                              {(scannedItem.currentBorrowerDutyDate ||
                                scannedItem.currentBorrowerDutyMatter) && (
                                <div className="text-[0.625rem] opacity-70 border-t border-amber-200/50 pt-2 flex flex-col gap-1">
                                  {scannedItem.currentBorrowerDutyDate && (
                                    <div className="flex items-center gap-1">
                                      <Calendar size={10} /> {t("duty_date_label")}:{" "}
                                      {scannedItem.currentBorrowerDutyDate}
                                    </div>
                                  )}
                                  {scannedItem.currentBorrowerDutyMatter && (
                                    <div className="flex items-center gap-1">
                                      <FileText size={10} /> {t("duty_matter_label")}:{" "}
                                      {scannedItem.currentBorrowerDutyMatter}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                            {(scannedItem.currentBorrowerId === user?.uid ||
                              userProfile?.role === "admin") && (
                              <button
                                onClick={() => {
                                  setSelectedItemForAction(scannedItem);
                                  setActiveTab("return");
                                  // Scroll to the selected item area
                                  setTimeout(() => {
                                    const el =
                                      document.getElementById(
                                        "selected-item-area",
                                      );
                                    if (el)
                                      el.scrollIntoView({ behavior: "smooth" });
                                  }, 100);
                                }}
                                className="m3-button-tonal w-full py-4 font-bold uppercase tracking-widest shadow-md flex items-center justify-center gap-3 group border-none"
                              >
                                {t("return_voucher_label")}
                                <ArrowLeftRight className="group-hover:rotate-180 transition-transform duration-500" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center border-2 border-dashed border-m3-outline/20 rounded-[32px] p-12 text-center bg-m3-surface/30">
                      <div className="w-20 h-20 bg-m3-surface-container-high rounded-full flex items-center justify-center mb-6 shadow-inner">
                        <QrCode
                          size={40}
                          className="text-m3-on-surface-variant opacity-40"
                        />
                      </div>
                      <div>
                        <p className="font-bold text-m3-on-surface-variant uppercase tracking-widest text-lg mb-2">
                          {t("waiting_scan")}
                        </p>
                        <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-[0.2em] opacity-60">
                          {t("scan_qr_details")}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "extend" && (
          <div className="space-y-8">
            {/* Identity Verification */}
            <div data-tour-id="tour-extend-identity-card" className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
              <div className="flex items-center justify-between mb-8 relative z-10">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-md">
                    <UserIcon size={24} />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                      {t("verification_to_extend")}
                    </h2>
                    <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                      {t("verify_identity_to_extend")}
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      setExtendContext({
                        rank: "",
                        memberNumber: "",
                        newDutyDate: new Date().toISOString().split("T")[0],
                        newDutyMatter: "",
                      });
                    }}
                    className="m3-button-tonal py-2.5 px-5 text-xs font-bold flex items-center gap-2 group"
                  >
                    <RotateCcw
                      size={14}
                      className="group-hover:rotate-180 transition-transform duration-500"
                    />
                    {t("reset")}
                  </button>
                  <button
                    onClick={() => {
                      if (userProfile) {
                        setExtendContext({
                          ...extendContext,
                          rank: (userProfile.rank || "").toUpperCase(),
                          memberNumber: userProfile.memberNumber || "",
                        });
                      }
                    }}
                    className="m3-button-primary py-2.5 px-5 text-xs font-bold flex items-center gap-2"
                  >
                    <UserIcon size={14} />
                    {t("fill_myself")}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 relative z-10">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Shield size={14} /> {t("rank")}
                  </label>
                  <select
                    value={extendContext.rank || ""}
                    onChange={(e) =>
                      setExtendContext({
                        ...extendContext,
                        rank: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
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
                  <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Hash size={14} /> {t("member_no")}
                  </label>
                  <input
                    type="text"
                    value={extendContext.memberNumber || ""}
                    onChange={(e) =>
                      setExtendContext({
                        ...extendContext,
                        memberNumber: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                  />
                </div>
              </div>
            </div>

            {/* Extension Details */}
            <div data-tour-id="tour-extend-details-card" className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full -mr-16 -mt-16 blur-2xl" />
              <div className="flex items-center gap-4 mb-8 relative z-10">
                <div className="w-12 h-12 bg-amber-500 text-white flex items-center justify-center rounded-2xl shadow-md">
                  <Clock size={24} />
                </div>
                <div>
                    <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                      {t("extend_details")}
                    </h2>
                    <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                      {t("extend_details_subtitle")}
                    </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 relative z-10">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Calendar size={14} /> {t("new_duty_date_label")}
                  </label>
                  <input
                    type="date"
                    value={extendContext.newDutyDate || ""}
                    onChange={(e) =>
                      setExtendContext({
                        ...extendContext,
                        newDutyDate: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                  />
                </div>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <FileText size={14} /> {t("new_duty_matter_label")}
                  </label>
                  <input
                    type="text"
                    value={extendContext.newDutyMatter || ""}
                    onChange={(e) =>
                      setExtendContext({
                        ...extendContext,
                        newDutyMatter: e.target.value,
                      })
                    }
                    placeholder={t("extend_duty_placeholder")}
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                  />
                </div>
              </div>
            </div>

            {/* Borrowed Items for Extension */}
            <div data-tour-id="tour-extend-list" className="space-y-6">
              <div className="flex items-center justify-between border-b border-m3-outline/10 pb-4">
                  <h3 className="text-xl font-bold text-m3-on-surface tracking-tight">
                  {t("renewable_list")}
                </h3>
                <span className="bg-m3-secondary-container text-m3-on-secondary-container text-[0.625rem] px-3 py-1 font-bold rounded-full shadow-sm uppercase tracking-wider">
                  {t("items_count", {
                    count: records.filter(
                      (r) =>
                        r.status === "borrowed" &&
                        r.rank === extendContext.rank &&
                        r.memberNumber === extendContext.memberNumber,
                    ).length,
                  })}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {records
                  .filter(
                    (r) =>
                      r.status === "borrowed" &&
                      r.rank === extendContext.rank &&
                      r.memberNumber === extendContext.memberNumber,
                  )
                  .map((record) => (
                    <div
                      key={record.id}
                      className="bg-m3-surface-container-low rounded-[32px] p-6 group transition-all flex flex-col justify-between shadow-sm hover:shadow-md border border-m3-outline/5 relative overflow-hidden"
                    >
                      <div className="absolute top-0 right-0 w-16 h-16 bg-m3-primary/5 rounded-full -mr-8 -mt-8 blur-xl opacity-0 group-hover:opacity-100 transition-opacity" />
                      <div className="relative z-10">
                        <div className="flex justify-between items-start mb-4">
                          <span className="text-[0.625rem] font-bold text-m3-on-surface-variant bg-m3-surface-variant/30 px-2.5 py-1 rounded-lg border border-m3-outline/10 uppercase tracking-widest">
                            {equipment.find((e) => e.id === record.equipmentId)
                              ?.equipmentCode || t("unknown")}
                          </span>
                          <Package
                            size={18}
                            className="text-m3-primary opacity-20"
                          />
                        </div>
                        <h4 className="text-lg font-bold text-m3-on-surface mb-3 truncate">
                          {record.equipmentName}
                        </h4>
                        <div className="space-y-2 p-3 bg-m3-surface/50 rounded-xl border border-m3-outline/5 text-xs font-bold text-m3-on-surface-variant">
                          <p className="flex items-center gap-2">
                            <Calendar size={12} className="opacity-40" />{" "}
                            {record.dutyDate}
                          </p>
                          <p className="flex items-center gap-2">
                            <FileText size={12} className="opacity-40" />{" "}
                            {record.dutyMatter}
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => handleExtend(record)}
                        disabled={isLocked}
                        className="m3-button-primary w-full py-3 mt-6 font-bold uppercase tracking-widest shadow-md flex items-center justify-center gap-2 disabled:opacity-30 disabled:cursor-not-allowed group transition-all"
                      >
                        {t("extend_action")}
                        <Clock
                          size={16}
                          className="group-hover:rotate-12 transition-transform"
                        />
                      </button>
                    </div>
                  ))}

                {extendContext.rank &&
                  extendContext.memberNumber &&
                  records.filter(
                    (r) =>
                      r.status === "borrowed" &&
                      r.rank === extendContext.rank &&
                      r.memberNumber === extendContext.memberNumber,
                  ).length === 0 && (
                    <div className="col-span-full py-16 text-center border border-dashed border-m3-outline/30 rounded-[32px] text-m3-on-surface-variant font-medium text-sm">
                      <Search className="mx-auto mb-3 opacity-20" size={48} />
                      {t("no_items_found_member")}
                    </div>
                  )}

                {(!extendContext.rank || !extendContext.memberNumber) && (
                  <div className="col-span-full py-16 text-center border border-dashed border-m3-outline/30 rounded-[32px] text-m3-on-surface-variant font-medium text-sm">
                    <UserIcon className="mx-auto mb-3 opacity-20" size={48} />
                    {t("enter_credentials_load")}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === "exchange" && (
          <div className="space-y-8">
            {/* Step 1: Original Borrower */}
            <div data-tour-id="tour-exchange-card" className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
              <div className="flex items-center justify-between mb-8 relative z-10">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-md">
                    <UserIcon size={24} />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                      {t("original_borrower")}
                    </h2>
                    <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                      {t("original_borrower_info")}
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      setExchangeContext({
                        ...exchangeContext,
                        originalRank: "",
                        originalMemberNumber: "",
                      });
                    }}
                    className="m3-button-tonal py-2.5 px-5 text-xs font-bold flex items-center gap-2 group"
                  >
                    <RotateCcw
                      size={14}
                      className="group-hover:rotate-180 transition-transform duration-500"
                    />
                    {t("reset")}
                  </button>
                  <button
                    onClick={() => {
                      if (userProfile) {
                        setExchangeContext({
                          ...exchangeContext,
                          originalRank: (userProfile.rank || "").toUpperCase(),
                          originalMemberNumber: userProfile.memberNumber || "",
                        });
                      }
                    }}
                    className="m3-button-primary py-2.5 px-5 text-xs font-bold flex items-center gap-2"
                  >
                    <UserIcon size={14} />
                    {t("fill_myself_borrower")}
                  </button>
                </div>
              </div>

              <div data-tour-id="tour-exchange-holder-inputs" className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-end relative z-10">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Shield size={14} /> {t("rank")}
                  </label>
                  <select
                    value={exchangeContext.originalRank || ""}
                    onChange={(e) =>
                      setExchangeContext({
                        ...exchangeContext,
                        originalRank: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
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
                  <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Hash size={14} /> {t("member_no")}
                  </label>
                  <input
                    type="text"
                    value={exchangeContext.originalMemberNumber || ""}
                    onChange={(e) =>
                      setExchangeContext({
                        ...exchangeContext,
                        originalMemberNumber: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                  />
                </div>
                <button
                  onClick={searchExchangeItems}
                  className="m3-button-primary py-4 px-6 font-bold uppercase tracking-widest text-xs flex items-center justify-center gap-2"
                >
                  <Search size={16} />
                  {t("load_items")}
                </button>
              </div>

              {exchangeOriginalBorrowerItems.length > 0 && (
                <div className="mt-10 pt-8 border-t border-m3-outline/10 relative z-10">
                  <h3 className="text-sm font-bold text-m3-on-surface uppercase tracking-widest mb-6 flex items-center gap-3">
                    <Package size={18} className="text-m3-primary" />{" "}
                    {t("select_exchange_items")}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {exchangeOriginalBorrowerItems.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => {
                          if (selectedExchangeItems.includes(item.id)) {
                            setSelectedExchangeItems(
                              selectedExchangeItems.filter(
                                (id) => id !== item.id,
                              ),
                            );
                          } else {
                            setSelectedExchangeItems([
                              ...selectedExchangeItems,
                              item.id,
                            ]);
                          }
                        }}
                        className={cn(
                          "rounded-[24px] p-5 cursor-pointer transition-all flex items-center justify-between group relative overflow-hidden",
                          selectedExchangeItems.includes(item.id)
                            ? "bg-m3-primary text-m3-on-primary ring-4 ring-m3-primary/20 shadow-lg"
                            : "bg-m3-surface-container border border-m3-outline/10 hover:border-m3-primary shadow-sm",
                        )}
                      >
                        <div className="overflow-hidden mr-4">
                          <p
                            className={cn(
                              "text-[0.625rem] font-bold uppercase tracking-widest mb-1 opacity-60 truncate",
                              selectedExchangeItems.includes(item.id)
                                ? "text-m3-on-primary"
                                : "text-m3-on-surface-variant",
                            )}
                          >
                            {item.equipmentCode}
                          </p>
                          <p className="font-bold uppercase truncate">
                            {item.name}
                          </p>
                          {(item.currentBorrowerDutyDate ||
                            item.currentBorrowerDutyMatter) && (
                            <div
                              className={cn(
                                "mt-2 text-[0.5625rem] font-bold uppercase opacity-70",
                                selectedExchangeItems.includes(item.id)
                                  ? "text-m3-on-primary"
                                  : "text-m3-on-surface-variant",
                              )}
                            >
                              {item.currentBorrowerDutyDate && (
                                <span className="flex items-center gap-1">
                                  <Calendar size={8} />{" "}
                                  {item.currentBorrowerDutyDate}
                                </span>
                              )}
                              {item.currentBorrowerDutyMatter && (
                                <span className="flex items-center gap-1 mt-0.5">
                                  <FileText size={8} />{" "}
                                  {item.currentBorrowerDutyMatter}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        {selectedExchangeItems.includes(item.id) && (
                          <div className="w-8 h-8 bg-m3-on-primary text-m3-primary rounded-full flex items-center justify-center shadow-md">
                            <Check size={18} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Receiver */}
            {exchangeOriginalBorrowerItems.length > 0 && (
              <div className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full -mr-16 -mt-16 blur-2xl" />
                <div className="flex items-center justify-between mb-8 relative z-10">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-amber-500 text-white flex items-center justify-center rounded-2xl shadow-md">
                      <ArrowRightLeft size={24} />
                    </div>
                    <div>
                    <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                      {t("receiver_party")}
                    </h2>
                    <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                      {t("receiver_info")}
                    </p>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <button
                      onClick={() => {
                        setExchangeContext({
                          ...exchangeContext,
                          receiverRank: "",
                          receiverMemberNumber: "",
                        });
                      }}
                      className="m3-button-tonal py-2.5 px-5 text-xs font-bold flex items-center gap-2 group"
                    >
                      <RotateCcw
                        size={14}
                        className="group-hover:rotate-180 transition-transform duration-500"
                      />
                      {t("reset")}
                    </button>
                    <button
                      onClick={() => {
                        if (userProfile) {
                          setExchangeContext({
                            ...exchangeContext,
                            receiverRank: (
                              userProfile.rank || ""
                            ).toUpperCase(),
                            receiverMemberNumber:
                              userProfile.memberNumber || "",
                          });
                        }
                      }}
                      className="m3-button-primary py-2.5 px-5 text-xs font-bold flex items-center gap-2"
                    >
                      <UserIcon size={14} />
                      {t("fill_myself_receiver")}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-10 relative z-10">
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      <Shield size={14} /> {t("rank")}
                    </label>
                    <select
                      value={exchangeContext.receiverRank || ""}
                      onChange={(e) =>
                        setExchangeContext({
                          ...exchangeContext,
                          receiverRank: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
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
                    <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      <Hash size={14} /> {t("member_no")}
                    </label>
                    <input
                      type="text"
                      value={exchangeContext.receiverMemberNumber || ""}
                      onChange={(e) =>
                        setExchangeContext({
                          ...exchangeContext,
                          receiverMemberNumber: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      <Calendar size={14} /> {t("duty_date")}
                    </label>
                    <input
                      type="date"
                      value={exchangeContext.dutyDate || ""}
                      onChange={(e) =>
                        setExchangeContext({
                          ...exchangeContext,
                          dutyDate: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      <FileText size={14} /> {t("duty_matter")}
                    </label>
                    <input
                      type="text"
                      value={exchangeContext.dutyMatter || ""}
                      onChange={(e) =>
                        setExchangeContext({
                          ...exchangeContext,
                          dutyMatter: e.target.value,
                        })
                      }
                      placeholder={t("duty_placeholder")}
                      className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                    />
                  </div>
                </div>

                <div className="flex justify-end relative z-10">
                  <button
                    onClick={handleExchange}
                    disabled={isLocked || selectedExchangeItems.length === 0}
                    className="m3-button-primary px-10 py-5 font-bold text-lg flex items-center gap-3 disabled:opacity-30 disabled:cursor-not-allowed group shadow-lg w-full md:w-auto justify-center bg-amber-500 hover:bg-amber-600 border-none"
                  >
                    {t("confirm_exchange_action")}
                    <ArrowRightLeft className="group-hover:rotate-180 transition-transform duration-500" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "duties" && (
          <Suspense fallback={<LoadingFallback />}>
            <DutySchedule
              duties={duties}
              dutyRequests={dutyRequests}
              pendingRequestsCount={pendingDutyRequestsCount}
              currentUserUid={user.uid}
              currentUserProfile={userProfile}
              currentUserRank={userProfile?.rank}
              currentUserMemberNo={userProfile?.memberNumber}
              canManageDuties={isDutyManager}
              onGoToManage={() => setActiveTab("duty-manage")}
              onNotify={setQuickActionResult}
              onAuditLog={logAuditAction}
              t={t}
            />
          </Suspense>
        )}

        {activeTab === "duty-manage" && isDutyManager && (
          <Suspense fallback={<LoadingFallback />}>
            <DutyManagement
              duties={duties}
              dutyRequests={dutyRequests}
              users={users}
              currentUser={user}
              currentUserProfile={userProfile}
              onNotify={setQuickActionResult}
              onAuditLog={logAuditAction}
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
              activeMenuId={activeMenuId}
              isImporting={isImporting}
              isLocked={isLocked}
              t={t}
              setActiveTab={setActiveTab}
              logout={logout}
              setActiveMenuId={setActiveMenuId}
              setShowAddUserModal={setShowAddUserModal}
              setSelectedBulkUserIds={setSelectedBulkUserIds}
              setShowBulkPasswordModal={setShowBulkPasswordModal}
              setEditingUser={setEditingUser}
              setShowEditUserModal={setShowEditUserModal}
              handleAmendUserPassword={handleAmendUserPassword}
              handleToggleUserStatus={handleToggleUserStatus}
              updateUserRole={updateUserRole}
              handleMigrateEquipmentIDs={handleMigrateEquipmentIDs}
              handleBatchQrCodes={handleBatchQrCodes}
              setQrData={setQrData}
              setShowQrModal={setShowQrModal}
              setEditingEquipment={setEditingEquipment}
              setShowEditModal={setShowEditModal}
              setShowAddModal={setShowAddModal}
              deleteEquipment={deleteEquipment}
              setIsImporting={setIsImporting}
              formatDateTime={formatDateTime}
              handleImportCSV={handleImportCSV}
              onNotify={setQuickActionResult}
              onAuditLog={logAuditAction}
            />
          </Suspense>
        )}

        {activeTab === "history" && userProfile?.role === "admin" && (
          <div className="bg-m3-surface-container rounded-[32px] shadow-sm border border-m3-outline/10">
            <div className="md:hidden space-y-4 p-4">
              {records.map((record) => (
                <div
                  key={record.id}
                  className="bg-m3-surface border border-m3-outline/10 rounded-[24px] p-5 shadow-sm"
                >
                  <div className="flex justify-between items-start mb-4">
                    <div className="font-bold text-lg text-m3-on-surface">
                      {record.equipmentName}
                    </div>
                    <span
                      className={cn(
                        "px-3 py-1 rounded-full text-[0.625rem] font-bold uppercase tracking-wider",
                        record.status === "borrowed"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-green-100 text-green-700",
                      )}
                    >
                      {record.status === "borrowed" ? t("borrowing_status_label") : t("returned_status_label")}
                    </span>
                  </div>
                  <div className="space-y-3">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-m3-on-surface-variant opacity-60 font-bold uppercase tracking-widest">
                        Borrower
                      </span>
                      <span className="font-bold text-m3-on-surface">
                        {record.borrowerName} ({record.memberNumber})
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-m3-on-surface-variant opacity-60 font-bold uppercase tracking-widest">
                        Rank
                      </span>
                      <span className="bg-m3-secondary-container text-m3-on-secondary-container px-2 py-0.5 rounded text-[0.5625rem] font-black uppercase">
                        {record.rank}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-m3-on-surface-variant opacity-60 font-bold uppercase tracking-widest">
                        Duty
                      </span>
                      <span className="font-bold text-m3-on-surface">
                        {record.dutyMatter || "-"}
                      </span>
                    </div>
                    <div className="pt-3 border-t border-m3-outline/5 flex justify-between items-center text-[0.625rem]">
                      <span className="text-m3-on-surface-variant/40 font-bold uppercase tracking-widest">
                        Date / Time
                      </span>
                      <span className="font-mono font-bold text-m3-on-surface-variant">
                        {formatDateTime(record.borrowDate)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
              {records.length === 0 && (
                <div className="py-20 text-center">
                  <History
                    size={48}
                    className="mx-auto text-m3-on-surface-variant/10 mb-4"
                  />
                  <p className="text-m3-on-surface-variant/40 font-bold tracking-tight">
                    {t("no_records_found")}
                  </p>
                </div>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto relative rounded-t-[32px]">
              <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl pointer-events-none" />
              <table className="w-full text-left border-collapse relative z-10">
                <thead>
                  <tr className="bg-m3-surface-container-highest/50 text-m3-on-surface-variant font-bold text-xs uppercase tracking-[0.15em]">
                    <th className="px-6 py-5">{t("item_header")}</th>
                    <th className="px-6 py-5">{t("borrower_header")}</th>
                    <th className="px-6 py-5">{t("rank_header")}</th>
                    <th className="px-6 py-5">{t("duty_header")}</th>
                    <th className="px-6 py-5">{t("date_header")}</th>
                    <th className="px-6 py-5 text-right w-32">{t("status_header")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-m3-outline/10 text-m3-on-surface">
                  {records.map((record) => (
                    <tr
                      key={record.id}
                      className="hover:bg-m3-surface-variant/5 transition-colors group"
                    >
                      <td className="px-6 py-4">
                        <div className="font-bold text-m3-on-surface">
                          {record.equipmentName}
                        </div>
                      </td>
                      <td className="px-6 py-4 font-medium">
                        {record.borrowerName} ({record.memberNumber})
                      </td>
                      <td className="px-6 py-4">
                        <span className="bg-m3-secondary-container text-m3-on-secondary-container px-2 py-1 rounded-md text-[0.625rem] font-bold uppercase tracking-wider">
                          {record.rank}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm">
                        {record.dutyMatter || "-"}
                      </td>
                      <td className="px-6 py-4 text-sm">
                        {formatDateTime(record.borrowDate)}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <span
                          className={cn(
                            "px-3 py-1 rounded-full text-[0.625rem] font-bold uppercase tracking-wider",
                            record.status === "borrowed"
                              ? "bg-amber-100 text-amber-700"
                              : "bg-green-100 text-green-700",
                          )}
                        >
                          {record.status === "borrowed" ? t("borrowing_status_label") : t("returned_status_label")}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {records.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-6 py-20 text-center">
                        <History
                          size={48}
                          className="mx-auto text-m3-on-surface-variant/10 mb-4"
                        />
                        <p className="text-m3-on-surface-variant/40 font-bold tracking-tight">
                          {t("no_records_found")}
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Uniform Management Tab */}
        {activeTab === "uniforms" && userProfile?.role === "admin" && (
          <div className="max-w-7xl mx-auto space-y-8 animate-in fade-in duration-500 pb-20">
            {/* Voucher Header Area */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
              <div className="flex items-center gap-4">
                <div className="bg-m3-primary p-4 rounded-2xl shadow-lg">
                  <Shirt size={32} className="text-m3-on-primary" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-m3-on-surface tracking-tight uppercase">
                    {t("uniform_management")}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                {uniformItems.length === 0 && (
                  <button
                    onClick={seedInventory}
                    className="m3-button-primary bg-amber-500 hover:bg-amber-600 border-none px-6 py-3 flex items-center gap-2"
                  >
                    <List size={18} />
                    <span>{t("init_items")}</span>
                  </button>
                )}
                <button
                  onClick={() => setShowMemberSelectModal(true)}
                  className="m3-button-tonal px-6 py-3 flex items-center gap-2"
                >
                  <Users size={18} />
                  <span>{t("members_list")}</span>
                </button>
                <button
                  onClick={() => setActiveTab("uniform-history")}
                  className="m3-button-tonal px-6 py-3 flex items-center gap-2"
                >
                  <History size={18} />
                  <span>{t("history")}</span>
                </button>
              </div>
            </div>

            {/* Member Basic info section */}
            <div className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
              <div className="flex items-center justify-between mb-8 relative z-10">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-m3-primary container text-m3-on-primary-container bg-m3-primary-container rounded-2xl flex items-center justify-center shadow-sm">
                    <UserIcon size={24} />
                  </div>
                  <h2 className="text-xl font-bold text-m3-on-surface">
                    {t("member_basic_info")}
                  </h2>
                </div>
                <button
                  onClick={() => setShowMemberSelectModal(true)}
                  className="text-xs font-bold text-m3-primary hover:underline flex items-center gap-1"
                >
                  {t("select_from_list")}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative z-10">
                {/* Action Type */}
                <div className="space-y-3">
                  <label className="text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1 flex items-center gap-2">
                    <Package size={14} /> {t("action_type")}
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-3 lg:grid-cols-5 gap-2 p-1.5 bg-m3-surface-container-high rounded-2xl border border-m3-outline/5 shadow-inner">
                    {(
                      [
                        "issue",
                        "exchange",
                        "return",
                        "restock",
                        "reversal",
                      ] as const
                    ).map((type) => (
                      <button
                        key={type}
                        onClick={() => {
                          if (type === "restock") {
                            setUniformVoucherState((prev) => {
                              const resetItems: typeof prev.items = {};
                              Object.entries(prev.items).forEach(([k, v]) => {
                                resetItems[k] = {
                                  ...v,
                                  quantity: 0,
                                  isOOS: false,
                                };
                              });
                              return { ...prev, items: resetItems };
                            });
                          }
                          setUniformTransactionType(type);
                        }}
                        className={cn(
                          "py-2.5 px-2 text-[0.5625rem] font-bold rounded-xl transition-all uppercase tracking-wider text-center flex flex-col items-center justify-center gap-1",
                          uniformTransactionType === type
                            ? "bg-m3-primary text-m3-on-primary shadow-md"
                            : "text-m3-on-surface-variant hover:bg-m3-surface-container-highest",
                        )}
                      >
                        {type === "issue"
                          ? t("issue_label")
                          : type === "exchange"
                            ? t("exchange_label")
                            : type === "return"
                              ? t("return_label")
                              : type === "restock"
                                ? t("restock_label")
                                : t("reversal_label")}
                        <span className="text-[0.4375rem] opacity-70 scale-90">
                          {type.toUpperCase()}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Rank */}
                <div className="space-y-3">
                  <label className="text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1 flex items-center gap-2">
                    <Shield size={14} /> {t("rank")}
                  </label>
                  <select
                    value={uniformVoucherState.rank || ""}
                    onChange={(e) => handleRankChange(e.target.value)}
                    className="w-full bg-m3-surface border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl px-6 py-4 font-bold transition-all outline-none shadow-sm appearance-none"
                  >
                    <option value="">{t("select_rank")}</option>
                    {RANKS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Name */}
                <div className="space-y-3">
                  <label className="text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1 flex items-center gap-2">
                    <UserIcon size={14} /> {t("name")}
                  </label>
                  <input
                    type="text"
                    placeholder={t("full_name_placeholder")}
                    value={uniformVoucherState.name || ""}
                    onChange={(e) =>
                      setUniformVoucherState({
                        ...uniformVoucherState,
                        name: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl px-6 py-4 font-bold transition-all outline-none shadow-sm"
                  />
                </div>

                {/* No */}
                <div className="space-y-3">
                  <label className="text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1 flex items-center gap-2">
                    <Hash size={14} /> {t("member_no")}
                  </label>
                  <input
                    type="text"
                    placeholder={t("member_no_placeholder")}
                    value={uniformVoucherState.memberNo || ""}
                    onChange={(e) =>
                      setUniformVoucherState({
                        ...uniformVoucherState,
                        memberNo: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl px-6 py-4 font-bold transition-all outline-none shadow-sm"
                  />
                </div>

                {/* Division */}
                <div className="space-y-3">
                  <label className="text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("division_label")}
                  </label>
                  <select
                    value={uniformVoucherState.division || "Causeway Bay Division"}
                    onChange={(e) =>
                      setUniformVoucherState({
                        ...uniformVoucherState,
                        division: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl px-6 py-4 font-bold transition-all outline-none shadow-sm appearance-none"
                  >
                    <option value="Causeway Bay Division">
                      Causeway Bay Division
                    </option>
                    <option value="Other Division">Other Division</option>
                  </select>
                </div>

                {/* Gender */}
                <div className="space-y-3">
                  <label className="text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("gender_label")}
                  </label>
                  <select
                    value={uniformVoucherState.gender || "Male"}
                    onChange={(e) => handleGenderChange(e.target.value)}
                    className="w-full bg-m3-surface border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl px-6 py-4 font-bold transition-all outline-none shadow-sm appearance-none"
                  >
                    <option value="Male">{t("male")}</option>
                    <option value="Female">{t("female")}</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Master List Section */}
            {(uniformTransactionType === "exchange"
              ? [
                  {
                    title: t("return_section"),
                    prefix: "return_",
                    icon: <History size={20} />,
                  },
                  {
                    title: t("reissue_section"),
                    prefix: "issue_",
                    icon: <Shirt size={20} />,
                  },
                ]
              : [
                  {
                    title: t("master_list"),
                    prefix: "",
                    icon: <List size={20} />,
                  },
                ]
            ).map((tableConfig, configIdx, arr) => {
              const tableSearchKey = tableConfig.prefix || "master";
              const currentItemSearch =
                uniformItemSearches[tableSearchKey] || "";
              const isExchangeReturn =
                uniformTransactionType === "exchange" &&
                tableConfig.prefix === "return_";
              const isExchangeReissue =
                uniformTransactionType === "exchange" &&
                tableConfig.prefix === "issue_";

              const allowedIds = !uniformVoucherState.rank
                ? null
                : (() => {
                    const category = getCategoryByRank(uniformVoucherState.rank);
                    if (category === "Officer") {
                      return [
                        "1",
                        "3b",
                        "4",
                        "6",
                        "7",
                        "O6",
                        "O7",
                        "O8",
                        "O9",
                        "O10",
                        "O11",
                        "O12",
                        "O13",
                        "O14",
                        "O15",
                        "13",
                        "14",
                        "15",
                        "16",
                        "17",
                      ];
                    }
                    if (category === "President") {
                      return [
                        "O6",
                        "O7",
                        "P3",
                        "O8",
                        "P5",
                        "P6",
                        "O11",
                        "O12",
                        "O13",
                        "O14",
                        "O15",
                        "3b",
                        "17",
                      ];
                    }
                    return [
                      "1",
                      "2",
                      "3",
                      "4",
                      "5",
                      "6",
                      "7",
                      "8",
                      "9",
                      "10",
                      "11",
                      "12",
                      "13",
                      "14",
                      "15",
                      "16",
                      "17",
                    ];
                  })();

              const baseTableItems = uniformItems
                .filter((item) => {
                  if (allowedIds && !allowedIds.includes(item.id)) {
                    return false;
                  }
                  if (isExchangeReissue) {
                    return (
                      (uniformVoucherState.items[`${item.id}_return`]
                        ?.quantity ?? 0) < 0
                    );
                  }
                  return true;
                })
                .sort((a, b) => (a.sortOrder || 999) - (b.sortOrder || 999));

              const filteredTableItems = baseTableItems.filter((item) => {
                if (!currentItemSearch) return true;
                const q = currentItemSearch.toLowerCase();
                return (
                  item.name.toLowerCase().includes(q) ||
                  item.id.toLowerCase().includes(q)
                );
              });

              return (
              <div
                key={tableSearchKey}
                className="bg-m3-surface-container rounded-[32px] border border-m3-outline/10 shadow-sm mb-6"
              >
                <div className="p-8 border-b border-m3-outline/5 bg-m3-surface-container-low relative rounded-t-[32px]">
                  <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
                  <h2 className="text-xl font-bold flex items-center gap-3 relative z-10 text-m3-on-surface">
                    <div className="w-10 h-10 bg-amber-100 text-amber-700 rounded-xl flex items-center justify-center shadow-sm">
                      {tableConfig.icon}
                    </div>
                    {tableConfig.title}
                    <span className="text-xs font-bold bg-amber-50 text-amber-600 px-3 py-1 rounded-full border border-amber-200">
                      {t("target_rank")}: {getUniformRankGroup(uniformVoucherState.rank)}
                    </span>
                  </h2>
                  {!(isExchangeReissue && baseTableItems.length === 0 && !currentItemSearch) && (
                    <div className="relative w-full md:w-80 z-10 mt-4">
                      <Search
                        className="absolute left-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/50"
                        size={16}
                      />
                      <input
                        type="text"
                        placeholder={t("search_items")}
                        value={currentItemSearch}
                        onChange={(e) =>
                          setUniformItemSearches((prev) => ({
                            ...prev,
                            [tableSearchKey]: e.target.value,
                          }))
                        }
                        className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:border-m3-primary transition-all shadow-sm"
                      />
                    </div>
                  )}
                </div>

                {isExchangeReissue && baseTableItems.length === 0 ? (
                  <div className="p-10 text-center text-sm text-m3-on-surface-variant flex flex-col items-center justify-center gap-3">
                    <Shirt size={24} />
                    <span>{t("reissue_empty_hint")}</span>
                  </div>
                ) : (
                  <>
                <div className="md:hidden space-y-4 p-4 border-b border-m3-outline/10">
                  {filteredTableItems.length === 0 ? (
                    <div className="p-6 text-center text-sm text-m3-on-surface-variant">
                      {t("reissue_no_match")}
                    </div>
                  ) : (
                  filteredTableItems.map((item, idx) => {
                      const stateKey = tableConfig.prefix
                        ? `${item.id}_${tableConfig.prefix.replace("_", "")}`
                        : item.id;
                      const rawState = uniformVoucherState.items[stateKey];
                      const state = {
                        quantity: rawState?.quantity ?? 0,
                        loaned: rawState?.loaned ?? 0,
                        pending: rawState?.pending ?? 0,
                        remarks: rawState?.remarks ?? "",
                        isOOS: rawState?.isOOS ?? false,
                        size: rawState?.size ?? (item.sizeOptions?.[0] || ""),
                      };

                      const updateItemState = (newData: Partial<any>) => {
                        setUniformVoucherState((prev) => {
                          const prevRaw = prev.items[stateKey];
                          const prevState = {
                            quantity: prevRaw?.quantity ?? 0,
                            loaned: prevRaw?.loaned ?? 0,
                            pending: prevRaw?.pending ?? 0,
                            remarks: prevRaw?.remarks ?? "",
                            isOOS: prevRaw?.isOOS ?? false,
                            size: prevRaw?.size ?? (item.sizeOptions?.[0] || ""),
                          };
                          const nextItemState = { ...prevState, ...newData };
                          const nextItems = {
                            ...prev.items,
                            [stateKey]: nextItemState,
                          };
                          if (isExchangeReturn && nextItemState.quantity >= 0) {
                            delete nextItems[`${item.id}_issue`];
                          }
                          return {
                            ...prev,
                            items: nextItems,
                          };
                        });
                      };

                      return (
                        <div
                          key={`${tableConfig.prefix || "m"}-${item.id || idx}`}
                          className="bg-m3-surface border border-m3-outline/10 rounded-[24px] p-5 shadow-sm"
                        >
                          <div className="flex justify-between items-start mb-4">
                            <div>
                              <div className="font-bold text-m3-on-surface">
                                {item.name}
                              </div>
                              <div className="text-[0.625rem] font-mono text-m3-on-surface-variant/60 uppercase tracking-widest mt-1">
                                #{item.id} | {item.unit}
                              </div>
                            </div>
                            {item.sizeOptions && (
                              <select
                                value={state.size || ""}
                                onChange={(e) => updateItemState({ size: e.target.value })}
                                className="bg-m3-surface-container-highest px-3 py-1.5 rounded-xl text-xs font-bold border-none outline-none"
                              >
                                {item.sizeOptions.map((s) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            )}
                          </div>

                          <div
                            className={cn(
                              "grid gap-4 mb-4",
                              uniformTransactionType === "issue" ||
                                (uniformTransactionType === "exchange" &&
                                  tableConfig.prefix === "issue_")
                                ? "grid-cols-2"
                                : "grid-cols-1",
                            )}
                          >
                            <div className="bg-m3-surface-container-low p-3 rounded-2xl text-center">
                              <p className="text-[0.5625rem] font-bold text-m3-on-surface-variant/40 uppercase tracking-widest mb-2">
                                {t("quantity")}
                              </p>
                              <div className="flex items-center justify-center gap-3">
                                <button
                                  type="button"
                                  disabled={uniformTransactionType === "restock"}
                                  onClick={() => {
                                    if (uniformTransactionType === "restock") return;
                                    const isExchangeReturn =
                                      uniformTransactionType === "exchange" &&
                                      tableConfig.prefix === "return_";
                                    const allowNegative =
                                      uniformTransactionType === "reversal" ||
                                      uniformTransactionType === "return" ||
                                      isExchangeReturn;
                                    const newQty = allowNegative
                                      ? state.quantity - 1
                                      : Math.max(0, state.quantity - 1);
                                    const updates: Partial<typeof state> = {
                                      quantity: newQty,
                                    };
                                    if (state.isOOS) {
                                      updates.pending = -newQty;
                                    }
                                    updateItemState(updates);
                                  }}
                                  className={cn(
                                    "p-1.5 rounded-lg text-m3-on-surface-variant",
                                    uniformTransactionType === "restock"
                                      ? "cursor-not-allowed opacity-30"
                                      : "hover:bg-m3-surface-variant/30",
                                  )}
                                >
                                  <Minus size={14} />
                                </button>
                                <span
                                  className={cn(
                                    "font-mono font-bold text-lg",
                                    uniformTransactionType === "restock"
                                      ? "opacity-50 text-m3-on-surface"
                                      : state.quantity < 0
                                        ? "text-red-500"
                                        : state.quantity > 0
                                          ? "text-m3-primary"
                                          : "text-m3-on-surface-variant",
                                  )}
                                >
                                  {state.quantity}
                                </span>
                                <button
                                  type="button"
                                  disabled={
                                    uniformTransactionType === "restock" ||
                                    (isExchangeReturn && state.quantity >= 0)
                                  }
                                  onClick={() => {
                                    if (
                                      uniformTransactionType === "restock" ||
                                      (isExchangeReturn && state.quantity >= 0)
                                    )
                                      return;
                                    const newQty = isExchangeReturn
                                      ? Math.min(0, state.quantity + 1)
                                      : state.quantity + 1;
                                    const updates: Partial<typeof state> = {
                                      quantity: newQty,
                                    };
                                    if (state.isOOS) {
                                      updates.pending = -newQty;
                                    }
                                    updateItemState(updates);
                                  }}
                                  className={cn(
                                    "p-1.5 rounded-lg text-m3-on-surface-variant",
                                    uniformTransactionType === "restock" ||
                                      (isExchangeReturn && state.quantity >= 0)
                                      ? "cursor-not-allowed opacity-30"
                                      : "hover:bg-m3-surface-variant/30",
                                  )}
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                            </div>
                            {(uniformTransactionType === "issue" ||
                              (uniformTransactionType === "exchange" &&
                                tableConfig.prefix === "issue_")) && (
                              <div className="bg-m3-surface-container-low p-3 rounded-2xl text-center">
                                <p className="text-[0.5625rem] font-bold text-m3-on-surface-variant/40 uppercase tracking-widest mb-2">
                                  {t("out_of_stock")}
                                </p>
                                <input
                                  type="checkbox"
                                  checked={!!state.isOOS}
                                  onChange={(e) => {
                                    const isChecked = e.target.checked;
                                    updateItemState({
                                      isOOS: isChecked,
                                      pending: isChecked
                                        ? -state.quantity
                                        : state.pending,
                                      remarks: isChecked
                                        ? "缺貨"
                                        : state.remarks === "缺貨"
                                          ? ""
                                          : state.remarks,
                                    });
                                  }}
                                  className="w-5 h-5 rounded-lg border-2 border-m3-outline text-m3-primary focus:ring-m3-primary"
                                />
                              </div>
                            )}
                          </div>

                          {!(
                            (uniformTransactionType === "exchange" &&
                              tableConfig.prefix === "return_") ||
                            uniformTransactionType === "return"
                          ) && (
                            <div className="grid grid-cols-2 gap-4 mb-4">
                              <div className="space-y-1">
                                <p className="text-[0.5625rem] font-bold text-m3-on-surface-variant/60 uppercase tracking-widest ml-1">
                                  {t("pending")}
                                  {uniformTransactionType === "restock" && " (+/-)"}
                                </p>
                                <SignedIntegerInput
                                  value={state.pending ?? 0}
                                  allowNegative={
                                    uniformTransactionType === "restock" ||
                                    uniformTransactionType === "reversal"
                                  }
                                  compact
                                  ariaLabel={t("pending")}
                                  onChange={(val) => updateItemState({ pending: val })}
                                />
                              </div>
                              <div className="space-y-1">
                                <p className="text-[0.5625rem] font-bold text-m3-on-surface-variant/60 uppercase tracking-widest ml-1">
                                  {t("loaned")}
                                  {uniformTransactionType === "restock" && " (+/-)"}
                                </p>
                                <SignedIntegerInput
                                  value={state.loaned ?? 0}
                                  allowNegative={
                                    uniformTransactionType === "restock" ||
                                    uniformTransactionType === "reversal"
                                  }
                                  compact
                                  ariaLabel={t("loaned")}
                                  onChange={(val) => updateItemState({ loaned: val })}
                                />
                              </div>
                            </div>
                          )}

                          <input
                            type="text"
                            placeholder="Remarks..."
                            value={state.remarks || ""}
                            onChange={(e) => updateItemState({ remarks: e.target.value })}
                            className="w-full bg-m3-surface border border-m3-outline/20 rounded-xl px-4 py-3 text-xs font-medium"
                          />
                        </div>
                      );
                    })
                  )}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-m3-surface-container-highest/30 text-[0.625rem] font-bold uppercase tracking-wider text-m3-on-surface-variant shadow-sm">
                        <th className="w-8 px-2 lg:px-3 py-3.5 text-center whitespace-nowrap">#</th>
                        <th className="min-w-[140px] px-2 lg:px-3 py-3.5 whitespace-nowrap">{t("description")}</th>
                        <th className="w-12 px-2 lg:px-3 py-3.5 text-center whitespace-nowrap">{t("unit")}</th>
                        <th className="w-[98px] lg:w-[112px] px-2 lg:px-3 py-3.5 text-center whitespace-nowrap">{t("quantity")}</th>
                        {(uniformTransactionType === "issue" ||
                          (uniformTransactionType === "exchange" &&
                            tableConfig.prefix === "issue_")) && (
                          <th className="w-12 px-2 lg:px-3 py-3.5 text-center whitespace-nowrap">{t("out_of_stock")}</th>
                        )}
                        {!(
                          (uniformTransactionType === "exchange" &&
                            tableConfig.prefix === "return_") ||
                          uniformTransactionType === "return"
                        ) && (
                          <th className="w-[98px] lg:w-[112px] px-2 lg:px-3 py-3.5 text-center whitespace-nowrap">
                            {t("pending")}
                            {uniformTransactionType === "restock" && (
                              <span className="ml-1 text-[0.5625rem] opacity-70">(+/-)</span>
                            )}
                          </th>
                        )}
                        {!(
                          (uniformTransactionType === "exchange" &&
                            tableConfig.prefix === "return_") ||
                          uniformTransactionType === "return"
                        ) && (
                          <th className="w-[98px] lg:w-[112px] px-2 lg:px-3 py-3.5 text-center whitespace-nowrap">
                            {t("loaned")}
                            {uniformTransactionType === "restock" && (
                              <span className="ml-1 text-[0.5625rem] opacity-70">(+/-)</span>
                            )}
                          </th>
                        )}
                        <th className="w-[124px] lg:w-[160px] xl:w-[200px] px-2 lg:px-3 py-3.5 whitespace-nowrap">{t("item_remarks")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-m3-outline/5">
                      {filteredTableItems.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-4 py-8 text-center text-sm text-m3-on-surface-variant"
                          >
                            {t("reissue_no_match")}
                          </td>
                        </tr>
                      ) : (
                      filteredTableItems.map((item, idx) => {
                          const stateKey = tableConfig.prefix
                            ? `${item.id}_${tableConfig.prefix.replace("_", "")}`
                            : item.id;
                          const rawState = uniformVoucherState.items[stateKey];
                          const state = {
                            quantity: rawState?.quantity ?? 0,
                            pending: rawState?.pending ?? 0,
                            loaned: rawState?.loaned ?? 0,
                            remarks: rawState?.remarks ?? "",
                            size: rawState?.size ?? (item.sizeOptions?.[0] || ""),
                            isOOS: rawState?.isOOS ?? false,
                          };

                          const updateItemState = (
                            updates: Partial<typeof state>,
                          ) => {
                            setUniformVoucherState((prev) => {
                              const prevRaw = prev.items[stateKey];
                              const prevState = {
                                quantity: prevRaw?.quantity ?? 0,
                                pending: prevRaw?.pending ?? 0,
                                loaned: prevRaw?.loaned ?? 0,
                                remarks: prevRaw?.remarks ?? "",
                                size:
                                  prevRaw?.size ?? (item.sizeOptions?.[0] || ""),
                                isOOS: prevRaw?.isOOS ?? false,
                              };
                              const nextItemState = {
                                ...prevState,
                                ...updates,
                              };
                              const nextItems = {
                                ...prev.items,
                                [stateKey]: nextItemState,
                              };
                              if (
                                isExchangeReturn &&
                                nextItemState.quantity >= 0
                              ) {
                                delete nextItems[`${item.id}_issue`];
                              }
                              return {
                                ...prev,
                                items: nextItems,
                              };
                            });
                          };

                          return (
                            <tr
                              key={`${tableConfig.prefix || "d"}-${item.id || idx}`}
                              className="hover:bg-m3-primary/5 group transition-colors"
                            >
                              <td className="px-2 lg:px-3 py-4 align-middle text-center text-xs font-bold text-m3-on-surface-variant opacity-50">
                                {idx + 1}
                              </td>
                              <td className="px-2 lg:px-3 py-4 align-middle">
                                <div className="flex flex-col gap-1">
                                  <span className="text-sm font-bold leading-snug break-words text-m3-on-surface group-hover:text-m3-primary transition-colors">
                                    {item.name}
                                  </span>
                                  <span className="text-[0.625rem] font-mono text-m3-on-surface-variant opacity-60 tracking-wider">
                                    ID: {item.id}
                                  </span>

                                  {(item.remarks || item.exchangeWarning) && (
                                    <div className="mt-1 flex flex-col gap-1">
                                      {item.remarks && (
                                        <span className="text-[0.6875rem] text-m3-on-surface-variant italic font-medium">
                                          *{item.remarks}
                                        </span>
                                      )}
                                      {item.exchangeWarning && (
                                        <span className="text-[0.6875rem] text-amber-600 font-bold bg-amber-50 px-2 py-0.5 rounded-lg w-fit border border-amber-100 flex items-center gap-1 animate-pulse">
                                          <AlertTriangle size={12} />{" "}
                                          {item.exchangeWarning}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {item.hasSize && (
                                    <div className="mt-2 space-y-1">
                                      <p className="text-[0.5625rem] font-bold text-m3-on-surface-variant uppercase tracking-widest ml-1 opacity-70">
                                        {t("size")}
                                      </p>
                                      <select
                                        value={state.size || ""}
                                        onChange={(e) =>
                                          updateItemState({
                                            size: e.target.value,
                                          })
                                        }
                                        className="bg-m3-surface border border-m3-outline/20 rounded-xl px-2.5 py-1.5 text-xs font-bold focus:outline-none focus:border-m3-primary focus:ring-1 focus:ring-m3-primary w-full max-w-[120px] shadow-sm appearance-none"
                                      >
                                        <option value="">
                                          {t("please_select")}
                                        </option>
                                        {item.sizeOptions?.map((s) => (
                                          <option key={s} value={s}>
                                            {s}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  )}
                                </div>
                              </td>
                              <td className="px-2 lg:px-3 py-4 align-middle text-center text-[0.625rem] font-bold text-m3-on-surface-variant uppercase">
                                {item.unit || "pc"}
                              </td>
                              <td className="px-2 lg:px-3 py-4 align-middle">
                                <div className="flex items-center justify-center gap-1 bg-m3-surface-container-low border border-m3-outline/10 rounded-xl p-1 w-[88px] lg:w-[100px] mx-auto shadow-inner">
                                  <button
                                    disabled={uniformTransactionType === "restock"}
                                    onClick={() => {
                                      if (uniformTransactionType === "restock") return;
                                      const isExchangeReturn =
                                        uniformTransactionType === "exchange" &&
                                        tableConfig.prefix === "return_";
                                      const allowNegative =
                                        uniformTransactionType === "reversal" ||
                                        uniformTransactionType === "return" ||
                                        isExchangeReturn;
                                      const newQty = allowNegative
                                        ? state.quantity - 1
                                        : Math.max(0, state.quantity - 1);
                                      const updates: Partial<typeof state> = {
                                        quantity: newQty,
                                      };
                                      if (state.isOOS) {
                                        updates.pending = -newQty;
                                      }
                                      updateItemState(updates);
                                    }}
                                    className={`flex shrink-0 h-6 w-6 lg:h-7 lg:w-7 items-center justify-center rounded-lg bg-m3-surface transition-all border border-m3-outline/5 shadow-sm active:scale-95 ${
                                      uniformTransactionType === "restock"
                                        ? "cursor-not-allowed opacity-30"
                                        : "hover:bg-m3-primary hover:text-m3-on-primary"
                                    }`}
                                  >
                                    <Minus size={12} />
                                  </button>
                                  <span
                                    className={`min-w-0 flex-1 text-center font-mono text-xs lg:text-sm font-bold text-m3-on-surface ${
                                      uniformTransactionType === "restock" ? "opacity-50" : ""
                                    }`}
                                  >
                                    {state.quantity}
                                  </span>
                                  <button
                                    disabled={
                                      uniformTransactionType === "restock" ||
                                      (isExchangeReturn && state.quantity >= 0)
                                    }
                                    onClick={() => {
                                      if (
                                        uniformTransactionType === "restock" ||
                                        (isExchangeReturn && state.quantity >= 0)
                                      )
                                        return;
                                      const newQty = isExchangeReturn
                                        ? Math.min(0, state.quantity + 1)
                                        : state.quantity + 1;
                                      const updates: Partial<typeof state> = {
                                        quantity: newQty,
                                      };
                                      if (state.isOOS) {
                                        updates.pending = -newQty;
                                      }
                                      updateItemState(updates);
                                    }}
                                    className={`flex shrink-0 h-6 w-6 lg:h-7 lg:w-7 items-center justify-center rounded-lg bg-m3-surface transition-all border border-m3-outline/5 shadow-sm active:scale-95 ${
                                      uniformTransactionType === "restock" ||
                                      (isExchangeReturn && state.quantity >= 0)
                                        ? "cursor-not-allowed opacity-30"
                                        : "hover:bg-m3-primary hover:text-m3-on-primary"
                                    }`}
                                  >
                                    <Plus size={12} />
                                  </button>
                                </div>
                              </td>
                              {(uniformTransactionType === "issue" ||
                                (uniformTransactionType === "exchange" &&
                                  tableConfig.prefix === "issue_")) && (
                                <td className="px-2 lg:px-3 py-4 align-middle text-center">
                                  <input
                                    type="checkbox"
                                    className="w-5 h-5 m3-checkbox shadow-sm"
                                    checked={!!state.isOOS}
                                    onChange={(e) => {
                                      const isChecked = e.target.checked;
                                      updateItemState({
                                        isOOS: isChecked,
                                        pending: isChecked
                                          ? -state.quantity
                                          : state.pending,
                                        remarks: isChecked
                                          ? "缺貨"
                                          : state.remarks === "缺貨"
                                            ? ""
                                            : state.remarks,
                                      });
                                    }}
                                  />
                                </td>
                              )}
                              {!(
                               (uniformTransactionType === "exchange" &&
                                 tableConfig.prefix === "return_") ||
                               uniformTransactionType === "return"
                             ) && (
                               <td className="px-2 lg:px-3 py-4 align-middle text-center text-m3-on-surface-variant font-medium">
                                  <SignedIntegerInput
                                    value={state.pending ?? 0}
                                    allowNegative={
                                      uniformTransactionType === "restock" ||
                                      uniformTransactionType === "reversal"
                                    }
                                    ariaLabel={t("pending")}
                                    compact
                                    className="w-[88px] lg:w-[100px]"
                                    onChange={(val) =>
                                      updateItemState({ pending: val })
                                    }
                                  />
                                </td>
                              )}
                              {!(
                                (uniformTransactionType === "exchange" &&
                                  tableConfig.prefix === "return_") ||
                                uniformTransactionType === "return"
                              ) && (
                                <td className="px-2 lg:px-3 py-4 align-middle text-center">
                                  <SignedIntegerInput
                                    value={state.loaned ?? 0}
                                    allowNegative={
                                      uniformTransactionType === "restock" ||
                                      uniformTransactionType === "reversal"
                                    }
                                    ariaLabel={t("loaned")}
                                    compact
                                    className="w-[88px] lg:w-[100px]"
                                    onChange={(val) =>
                                      updateItemState({ loaned: val })
                                    }
                                  />
                                </td>
                              )}
                              <td className="px-2 lg:px-3 py-4 align-middle">
                                <input
                                  type="text"
                                  value={state.remarks || ""}
                                  placeholder="備註 Notes..."
                                  onChange={(e) =>
                                    updateItemState({ remarks: e.target.value })
                                  }
                                  className="w-full bg-m3-surface border border-m3-outline/20 rounded-xl px-2.5 py-2 text-xs font-medium focus:outline-none focus:bg-white focus:border-m3-primary focus:ring-1 focus:ring-m3-primary transition-all shadow-sm"
                                />
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                  </>
                )}

                {configIdx === arr.length - 1 && (
                  <div className="p-6 sm:p-8 bg-m3-surface-container-low border-t border-m3-outline/5 flex flex-col gap-4 sm:gap-5 relative overflow-hidden rounded-b-[32px]">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full -mr-16 -mt-16 blur-2xl" />
                    <div className="flex items-center gap-3 text-xs font-bold text-m3-on-surface-variant tracking-wider bg-m3-surface/50 border border-m3-outline/10 px-5 py-3.5 rounded-xl shadow-inner relative z-10 w-full">
                      <AlertCircle size={18} className="text-amber-500 shrink-0" />
                      <span>
                        當退隊歸還制服時，必須出示此份「已簽收之發放裝備制服表」
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:justify-end items-stretch sm:items-center gap-3 sm:gap-4 w-full relative z-10">
                      <button
                        onClick={() => {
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
                        }}
                        className="w-full sm:w-auto m3-button-tonal px-6 py-3.5 rounded-2xl font-bold uppercase tracking-wider text-sm text-[#141414] whitespace-nowrap text-center"
                      >
                        重置 Reset
                      </button>
                      <button
                        onClick={submitUniformVoucher}
                        className="w-full sm:w-auto m3-button-primary px-8 py-3.5 rounded-2xl font-bold uppercase tracking-wider text-sm text-white shadow-lg transform hover:-translate-y-0.5 transition-all active:translate-y-0 whitespace-nowrap text-center"
                      >
                        提交此申請單 Submit Requisition
                      </button>
                    </div>
                  </div>
                )}
              </div>
              );
            })}

            {/* Member Selection UI */}
            {showMemberSelectModal && (
              <div className="fixed inset-0 bg-m3-surface-variant/80 backdrop-blur-md z-[200] flex items-center justify-center p-4">
                <div className="bg-m3-surface-container-high rounded-[40px] p-10 max-w-2xl w-full shadow-2xl border border-m3-outline/10 animate-in zoom-in duration-300">
                  <div className="flex justify-between items-center mb-8">
                    <h3 className="text-2xl font-bold tracking-tight flex items-center gap-4 text-m3-on-surface">
                      <div className="w-12 h-12 bg-m3-primary-container text-m3-on-primary-container rounded-2xl flex items-center justify-center shadow-sm">
                        <Users size={24} />
                      </div>
                      選取隊員 Member Selection
                    </h3>
                    <button
                      onClick={() => {
                        setShowMemberSelectModal(false);
                        setUserSearchTerm("");
                      }}
                      className="w-12 h-12 rounded-2xl bg-m3-surface-container-highest hover:bg-m3-error hover:text-white flex items-center justify-center hover:rotate-90 transition-all duration-300 shadow-sm"
                    >
                      <X size={24} />
                    </button>
                  </div>

                  <div className="mb-6">
                    <div className="relative">
                      <Search
                        className="absolute left-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/50"
                        size={20}
                      />
                      <input
                        type="text"
                        placeholder="搜尋姓名、編號或階級 Search..."
                        value={userSearchTerm || ""}
                        onChange={(e) => setUserSearchTerm(e.target.value)}
                        className="w-full m3-input-field pl-12 pr-6 py-4"
                        autoFocus
                      />
                    </div>
                  </div>

                  <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-4 custom-scrollbar">
                    {users
                      .filter(
                        (u) =>
                          !userSearchTerm ||
                          u.displayName
                            ?.toLowerCase()
                            .includes(userSearchTerm.toLowerCase()) ||
                          u.memberNumber
                            ?.toLowerCase()
                            .includes(userSearchTerm.toLowerCase()) ||
                          u.rank
                            ?.toLowerCase()
                            .includes(userSearchTerm.toLowerCase()),
                      )
                      .map((u, idx) => (
                        <button
                          key={u.uid || u.email || `user-picker-${idx}`}
                              onClick={() => {
                                const rankStr = (u.rank || "").trim();
                                const normalizedRank =
                                  RANKS.find(
                                    (r) =>
                                      r.toUpperCase() ===
                                      rankStr.toUpperCase(),
                                  ) || rankStr;

                                const updatedItems = applyUniformDefaults(
                                  normalizedRank,
                                  uniformVoucherState.gender,
                                  uniformVoucherState.items,
                                );
                                setUniformVoucherState({
                                  ...uniformVoucherState,
                                  rank: normalizedRank,
                                  name: u.displayName || "",
                                  memberNo: u.memberNumber || "",
                                  items: updatedItems,
                                });
                                setShowMemberSelectModal(false);
                                setUserSearchTerm("");
                              }}
                          className="w-full flex items-center justify-between p-6 rounded-3xl border border-m3-outline/10 bg-m3-surface hover:bg-m3-primary hover:text-m3-on-primary transition-all hover:scale-[1.01] text-left group shadow-sm active:scale-95"
                        >
                          <div className="flex items-center gap-5">
                            <div className="w-14 h-14 bg-m3-surface-container-highest rounded-2xl flex items-center justify-center font-bold text-m3-on-surface-variant group-hover:bg-m3-on-primary group-hover:text-m3-primary transition-all shadow-inner text-xl">
                              {u.displayName.charAt(0)}
                            </div>
                            <div>
                              <p className="font-bold text-lg leading-tight group-hover:text-m3-on-primary transition-colors">
                                {u.displayName}
                              </p>
                              <p className="text-[0.6875rem] font-bold opacity-60 uppercase tracking-widest mt-1 text-m3-on-surface-variant group-hover:text-m3-on-primary/80">
                                {u.rank} | {u.memberNumber}
                              </p>
                            </div>
                          </div>
                          <ArrowRightLeft className="text-m3-on-surface-variant/20 group-hover:text-m3-on-primary/50 transition-colors" />
                        </button>
                      ))}
                    {users.filter(
                      (u) =>
                        !userSearchTerm ||
                        u.displayName
                          ?.toLowerCase()
                          .includes(userSearchTerm.toLowerCase()) ||
                        u.memberNumber
                          ?.toLowerCase()
                          .includes(userSearchTerm.toLowerCase()) ||
                        u.rank
                          ?.toLowerCase()
                          .includes(userSearchTerm.toLowerCase()),
                    ).length === 0 && (
                      <div className="py-20 text-center bg-m3-surface-container rounded-[32px] border-2 border-dashed border-m3-outline/10">
                        <Search
                          size={48}
                          className="mx-auto text-m3-on-surface-variant/10 mb-4"
                        />
                        <p className="text-m3-on-surface-variant/40 font-bold tracking-tight">
                          {t("no_match_found")}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "uniform-history" && userProfile?.role === "admin" && (
          <Suspense fallback={<LoadingFallback />}>
            <UniformHistory 
              uniformRecords={uniformRecords}
              uniformItems={uniformItems}
              uniformHistorySearch={uniformHistorySearch}
              setUniformHistorySearch={setUniformHistorySearch}
              quickActionResult={quickActionResult}
              formatDateTime={formatDateTime}
              setSelectedUniformRecord={setSelectedUniformRecord}
              setPicSignatureData={setPicSignatureData}
              setMemberSignatureData={setMemberSignatureData}
              setShowSignatureModal={setShowSignatureModal}
              handleReverseUniformRecord={handleReverseUniformRecord}
              handleExportSingleRecordPDF={handleExportSingleRecordPDF}
              handleExportMemberHistoryPDF={handleExportMemberHistoryPDF}
              handleDownloadMemberHistoryPDF={handleDownloadMemberHistoryPDF}
              handlePrefillRestockFromHistory={handlePrefillRestockFromHistory}
              handlePrefillDischargeReturn={handlePrefillDischargeReturn}
              t={t}
            />
          </Suspense>
        )}

        {/* Audit Log Tab */}
        {activeTab === "audit-log" && userProfile?.role === "admin" && (
          <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in duration-500 pb-20">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-orange-50 rounded-2xl flex items-center justify-center text-orange-600">
                  <ShieldCheck size={24} />
                </div>
                <div>
                  <h1 className="text-xl md:text-3xl font-black tracking-tight">
                    {t("audit_log_title")}
                  </h1>
                  <p className="text-xs font-mono font-bold opacity-40 uppercase tracking-widest">
                    {t("system_audit_subtitle")}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 w-full md:w-auto">
                <button
                  onClick={handleExportBorrowedListToTelegram}
                  disabled={isSendingTelegramBorrowed}
                  className="w-full md:w-auto px-5 py-3 rounded-2xl bg-[#0088cc] hover:bg-[#0077b5] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  title="即時匯出現時已借出裝備清單到 Telegram"
                >
                  {isSendingTelegramBorrowed ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Send size={16} />
                  )}
                  <span>匯出借出清單到 Telegram</span>
                  <span className="bg-white/20 text-white text-[0.625rem] px-2 py-0.5 rounded-full font-mono font-bold">
                    {getCurrentlyBorrowedItems().length}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "all", label: "全部" },
                  { id: "extend", label: "延長借用" },
                  { id: "borrow", label: "借用" },
                  { id: "return", label: "歸還" },
                  { id: "exchange", label: "交換" },
                  { id: "uniform", label: "制服" },
                  { id: "other", label: "其他" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAuditActionFilter(opt.id)}
                  className={cn(
                    "px-3.5 py-2 rounded-2xl text-xs font-bold transition-all border flex items-center gap-1.5",
                    auditActionFilter === opt.id
                      ? "bg-m3-primary text-m3-on-primary border-m3-primary shadow-sm"
                      : "bg-white text-m3-on-surface-variant border-m3-outline/15 hover:bg-m3-surface-container",
                  )}
                >
                  <span>{opt.label}</span>
                  <span
                    className={cn(
                      "px-1.5 py-0.5 rounded-full text-[0.625rem] font-bold tabular-nums",
                      auditActionFilter === opt.id
                        ? "bg-white/20 text-white"
                        : "bg-gray-100 text-gray-500",
                    )}
                  >
                    {auditFilterCounts[opt.id]}
                  </span>
                </button>
              ))}
            </div>

            <div className="bg-white rounded-[32px] border border-gray-100 shadow-sm overflow-hidden">
              <div className="md:hidden space-y-4 p-4">
                {filteredAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="bg-gray-50 border border-gray-100 rounded-[24px] p-5 shadow-sm"
                  >
                    <div className="flex justify-between items-start mb-3">
                      <div className="font-bold text-sm text-[#141414]">
                        {log.userName}
                      </div>
                      <span
                        className={cn(
                          "px-2.5 py-0.5 rounded-full text-[0.5625rem] font-black uppercase tracking-wider",
                          log.action.includes("延長") ||
                            log.action.includes("Extend")
                            ? "bg-purple-50 text-purple-700"
                            : log.action.includes("值勤") ||
                                log.action.includes("Duty")
                              ? "bg-indigo-50 text-indigo-700"
                              : log.action.includes("交換") ||
                                log.action.includes("Exchange")
                              ? "bg-amber-50 text-amber-700"
                              : log.action.includes("制服") ||
                                  log.action.includes("Uniform")
                                ? "bg-emerald-50 text-emerald-700"
                                : log.action.includes("反饋") ||
                                    log.action.includes("Feedback")
                                  ? "bg-cyan-50 text-cyan-700"
                                  : log.action.includes("借用") ||
                                      log.action.includes("Borrow")
                                    ? "bg-blue-50 text-blue-600"
                                    : log.action.includes("歸還") ||
                                        log.action.includes("Return")
                                      ? "bg-green-50 text-green-600"
                                      : log.action.includes("刪除") ||
                                          log.action.includes("Delete")
                                        ? "bg-red-50 text-red-600"
                                        : log.action.includes("新增") ||
                                            log.action.includes("Add")
                                          ? "bg-purple-50 text-purple-600"
                                          : "bg-gray-100 text-gray-600",
                        )}
                      >
                        {log.action}
                      </span>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-[0.625rem]">
                        <span className="text-gray-400 font-bold uppercase tracking-widest">
                          {t("target_label")}
                        </span>
                        <span className="font-bold">{log.targetName}</span>
                      </div>
                      <div className="flex justify-between text-[0.625rem]">
                        <span className="text-gray-400 font-bold uppercase tracking-widest">
                          {t("time_label")}
                        </span>
                        <span className="font-mono text-gray-500">
                          {formatDateTime(log.timestamp)}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-gray-100 mt-2 text-[0.625rem] text-gray-500 line-clamp-2">
                        {log.details || "-"}
                      </div>
                    </div>
                  </div>
                ))}
                {filteredAuditLogs.length === 0 && (
                  <div className="py-10 text-center text-gray-400 font-bold uppercase tracking-widest text-xs">
                    {t("no_logs_found")}
                  </div>
                )}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      <th className="px-6 py-4 text-xs font-black uppercase tracking-widest text-gray-400">
                        {t("timestamp")}
                      </th>
                      <th className="px-6 py-4 text-xs font-black uppercase tracking-widest text-gray-400">
                        {t("operator_label")}
                      </th>
                      <th className="px-6 py-4 text-xs font-black uppercase tracking-widest text-gray-400">
                        {t("action_label")}
                      </th>
                      <th className="px-6 py-4 text-xs font-black uppercase tracking-widest text-gray-400">
                        {t("target_label")}
                      </th>
                      <th className="px-6 py-4 text-xs font-black uppercase tracking-widest text-gray-400">
                        {t("details_label")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {filteredAuditLogs.map((log) => (
                      <tr
                        key={log.id}
                        className="hover:bg-gray-50/50 transition-colors"
                      >
                        <td className="px-6 py-4 font-mono text-xs text-gray-500 whitespace-nowrap">
                          {formatDateTime(log.timestamp)}
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-bold text-sm text-[#141414]">
                            {log.userName}
                          </div>
                          <div className="text-[0.625rem] text-gray-400 font-mono">
                            {log.userId.substring(0, 8)}...
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={cn(
                              "px-3 py-1 rounded-full text-[0.625rem] font-black uppercase tracking-wider whitespace-nowrap",
                              log.action.includes("延長") ||
                                log.action.includes("Extend")
                                ? "bg-purple-50 text-purple-700"
                                : log.action.includes("值勤") ||
                                    log.action.includes("Duty")
                                  ? "bg-indigo-50 text-indigo-700"
                                  : log.action.includes("交換") ||
                                    log.action.includes("Exchange")
                                  ? "bg-amber-50 text-amber-700"
                                  : log.action.includes("制服") ||
                                      log.action.includes("Uniform")
                                    ? "bg-emerald-50 text-emerald-700"
                                    : log.action.includes("反饋") ||
                                        log.action.includes("Feedback")
                                      ? "bg-cyan-50 text-cyan-700"
                                      : log.action.includes("借用") ||
                                          log.action.includes("Borrow")
                                        ? "bg-blue-50 text-blue-600"
                                        : log.action.includes("歸還") ||
                                            log.action.includes("Return")
                                          ? "bg-green-50 text-green-600"
                                          : log.action.includes("刪除") ||
                                              log.action.includes("Delete")
                                            ? "bg-red-50 text-red-600"
                                            : log.action.includes("新增") ||
                                                log.action.includes("Add")
                                              ? "bg-purple-50 text-purple-600"
                                              : "bg-gray-100 text-gray-600",
                            )}
                          >
                            {log.action}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-bold text-sm text-[#141414]">
                            {log.targetName}
                          </div>
                          <div className="text-[0.625rem] text-gray-400 font-mono">
                            {log.targetId}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-500 max-w-sm break-words">
                          {log.details || "-"}
                        </td>
                      </tr>
                    ))}
                    {filteredAuditLogs.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-20 text-center text-gray-400 font-bold uppercase tracking-widest"
                        >
                          No audit logs found
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Add Equipment Modal */}
        {showAddModal && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
            <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
              <div className="flex justify-between items-center mb-8">
                <div className="flex items-center gap-3">
                  <div className="bg-m3-primary text-m3-on-primary p-2.5 rounded-xl">
                    <Package size={24} />
                  </div>
                  <h2 className="text-xl md:text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("add_equipment")}
                  </h2>
                </div>
                <button
                  onClick={() => setShowAddModal(false)}
                  className="p-2 hover:bg-m3-surface-variant/20 rounded-full transition-all text-m3-on-surface-variant"
                >
                  <Plus className="rotate-45" size={24} />
                </button>
              </div>

              <form onSubmit={handleAddEquipment} className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("equipment_code")}
                    </label>
                    <input
                      type="text"
                      required
                      value={newEquipment.equipmentCode || ""}
                      onChange={(e) =>
                        setNewEquipment({
                          ...newEquipment,
                          equipmentCode: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container transition-all border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm"
                      placeholder={t("equipment_code_placeholder")}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("purchase_date")}
                    </label>
                    <input
                      type="date"
                      value={newEquipment.purchaseDate || ""}
                      onChange={(e) =>
                        setNewEquipment({
                          ...newEquipment,
                          purchaseDate: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container transition-all border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("name")}
                  </label>
                  <input
                    type="text"
                    required
                    value={newEquipment.name || ""}
                    onChange={(e) =>
                      setNewEquipment({ ...newEquipment, name: e.target.value })
                    }
                    className="w-full bg-m3-surface-container transition-all border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm"
                    placeholder={t("equipment_name_placeholder")}
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("category")}
                  </label>
                  <input
                    type="text"
                    required
                    value={newEquipment.category || ""}
                    onChange={(e) =>
                      setNewEquipment({
                        ...newEquipment,
                        category: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container transition-all border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm"
                    placeholder={t("category_placeholder")}
                  />
                </div>

                <div className="pt-4 sticky bottom-0 bg-m3-surface-container md:bg-transparent -mx-6 px-6 pb-6 md:pb-0 md:mx-0 md:px-0 md:relative">
                  <button
                    type="submit"
                    className="w-full m3-button-primary py-4 font-bold uppercase tracking-widest text-sm shadow-lg hover:shadow-xl transition-all"
                  >
                    {t("confirm_create_equipment")}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Edit Equipment Modal */}
        {showEditModal && editingEquipment && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
            <div className="m3-modal w-full md:max-w-lg shadow-2xl border border-m3-outline/10 relative overflow-visible rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300 flex flex-col max-h-[90vh]">
              <button
                onClick={() => {
                  setShowEditModal(false);
                  setEditingEquipment(null);
                }}
                className="absolute top-6 right-6 p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface-variant"
              >
                <Plus className="rotate-45" size={24} />
              </button>

              <div className="flex items-center gap-4 mb-8">
                <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-sm">
                  <Edit size={24} />
                </div>
                <div>
                  <h2 className="text-xl md:text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("edit_equipment")}
                  </h2>
                  <p className="text-[0.625rem] text-m3-on-surface-variant font-bold uppercase tracking-widest mt-1">
                    Update Equipment Details
                  </p>
                </div>
              </div>

              <form onSubmit={handleUpdateEquipment} className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("equipment_code")}
                    </label>
                    <input
                      type="text"
                      required
                      value={editingEquipment.equipmentCode || ""}
                      onChange={(e) =>
                        setEditingEquipment({
                          ...editingEquipment,
                          equipmentCode: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("purchase_date")}
                    </label>
                    <input
                      type="date"
                      value={editingEquipment.purchaseDate || ""}
                      onChange={(e) =>
                        setEditingEquipment({
                          ...editingEquipment,
                          purchaseDate: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("accessories")}
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={editAccessoryInput.name || ""}
                      onChange={(e) =>
                        setEditAccessoryInput({
                          ...editAccessoryInput,
                          name: e.target.value,
                        })
                      }
                      className="flex-[2] bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
                      placeholder={t("name")}
                    />
                    <input
                      type="date"
                      value={editAccessoryInput.expiryDate || ""}
                      onChange={(e) =>
                        setEditAccessoryInput({
                          ...editAccessoryInput,
                          expiryDate: e.target.value,
                        })
                      }
                      className="flex-[1.5] bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
                    />
                    <button
                      type="button"
                      onClick={addEditAccessory}
                      className="m3-button-tonal bg-m3-primary/10 text-m3-primary px-4 py-3 rounded-2xl border-none shadow-sm"
                    >
                      {t("add")}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto p-1">
                    {(editingEquipment.accessories || []).map((acc, index) => (
                      <span
                        key={`edit-acc-${index}-${acc.name}`}
                        className="bg-m3-surface-container-high text-m3-on-surface border border-m3-outline/10 px-3 py-1.5 rounded-full text-[0.625rem] font-bold flex items-center gap-2 shadow-sm"
                      >
                        <span className="opacity-60">{acc.expiryDate || t("no_expiry")}</span>
                        <span>{acc.name}</span>
                        <button
                          type="button"
                          onClick={() => removeEditAccessory(index)}
                          className="text-m3-error hover:scale-110 transition-transform"
                        >
                          <Plus className="rotate-45" size={14} />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("name")}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingEquipment.name || ""}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        name: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("category")}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingEquipment.category || ""}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        category: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("status")}
                  </label>
                  <select
                    value={editingEquipment.status || "available"}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        status: e.target.value as any,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none"
                  >
                    <option value="available">{t("available")}</option>
                    <option value="borrowed">{t("borrowed")}</option>
                    <option value="maintenance">{t("maintenance")}</option>
                  </select>
                  <p className="text-xs text-m3-error mt-1 font-bold uppercase tracking-tight">
                    {t("admin_status_notice")}
                  </p>
                </div>

                <div className="pt-4">
                  <button
                    type="submit"
                    className="w-full m3-button-primary py-4 font-bold uppercase tracking-widest text-sm shadow-lg hover:shadow-xl transition-all"
                  >
                    {t("confirm_update_equipment")}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Add User Modal */}
        {showAddUserModal && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
            <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 relative overflow-visible rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
              <button
                onClick={() => setShowAddUserModal(false)}
                className="absolute top-6 right-6 p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface-variant"
              >
                <Plus className="rotate-45" size={24} />
              </button>

              <div className="flex items-center gap-4 mb-8">
                <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-sm">
                  <UserIcon size={24} />
                </div>
                <div>
                  <h2 className="text-xl md:text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("add_user")}
                  </h2>
                  <p className="text-[0.625rem] text-m3-on-surface-variant font-bold uppercase tracking-widest mt-1">
                    Pre-register New User
                  </p>
                </div>
              </div>

              <form onSubmit={handleAddUser} className="space-y-5">
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("display_name")}
                  </label>
                  <input
                    type="text"
                    required
                    value={newUserProfile.displayName || ""}
                    onChange={(e) =>
                      setNewUserProfile({
                        ...newUserProfile,
                        displayName: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                    placeholder={t("display_name")}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("member_no")}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={newUserProfile.memberNumber || ""}
                      onChange={(e) =>
                        setNewUserProfile({
                          ...newUserProfile,
                          memberNumber: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("rank")}
                    </label>
                    <select
                      value={newUserProfile.rank || ""}
                      onChange={(e) =>
                        setNewUserProfile({
                          ...newUserProfile,
                          rank: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none text-sm"
                    >
                      <option value="">{t("select_rank")}</option>
                      {RANKS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    電子郵件 Email
                  </label>
                  <input
                    type="email"
                    required
                    value={newUserProfile.email || ""}
                    onChange={(e) =>
                      setNewUserProfile({
                        ...newUserProfile,
                        email: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                    placeholder="example@gmail.com"
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    初始密碼 Password
                  </label>
                  <input
                    type="password"
                    required
                    value={newUserProfile.password || ""}
                    onChange={(e) =>
                      setNewUserProfile({
                        ...newUserProfile,
                        password: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                    placeholder="••••••••"
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    權限角色 Role
                  </label>
                  <select
                    value={newUserProfile.role || "user"}
                    onChange={(e) =>
                      setNewUserProfile({
                        ...newUserProfile,
                        role: e.target.value as UserRole,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none"
                  >
                    <option value="user">User (一般使用者)</option>
                    <option value="duty_admin">Duty Admin (值勤管理員)</option>
                    <option value="admin">Admin (管理員)</option>
                  </select>
                </div>
                <div className="pt-4 sticky bottom-0 bg-m3-surface-container md:bg-transparent -mx-6 px-6 pb-6 md:pb-0 md:mx-0 md:px-0 md:relative">
                  <button
                    type="submit"
                    className="w-full m3-button-primary py-4 font-bold uppercase tracking-widest text-sm shadow-lg hover:shadow-xl transition-all"
                  >
                    {t("confirm_create_account")}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showEditUserModal && editingUser && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
            <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 relative rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
              <button
                onClick={() => {
                  setShowEditUserModal(false);
                  setEditingUser(null);
                }}
                className="absolute top-6 right-6 p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface-variant"
              >
                <X size={24} />
              </button>

              <div className="flex items-center gap-4 mb-8">
                <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-sm">
                  <Edit size={24} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("edit_user_title")}
                  </h2>
                  <p className="text-[0.625rem] text-m3-on-surface-variant font-bold uppercase tracking-widest mt-1">
                    Edit User Profile
                  </p>
                </div>
              </div>

              <form onSubmit={handleUpdateUser} className="space-y-5">
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("display_name")}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingUser.displayName || ""}
                    onChange={(e) =>
                      setEditingUser({
                        ...editingUser,
                        displayName: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("member_no")}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={editingUser.memberNumber || ""}
                      onChange={(e) =>
                        setEditingUser({
                          ...editingUser,
                          memberNumber: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("rank")}
                    </label>
                    <select
                      value={editingUser.rank || ""}
                      onChange={(e) =>
                        setEditingUser({
                          ...editingUser,
                          rank: e.target.value as any,
                        })
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none text-sm"
                    >
                      <option value="">{t("select_rank")}</option>
                      {RANKS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("email_immutable")}
                  </label>
                  <input
                    type="email"
                    disabled
                    value={editingUser.email || ""}
                    className="w-full bg-m3-surface-container/50 border border-m3-outline/10 rounded-2xl p-4 text-m3-on-surface-variant font-bold opacity-60 cursor-not-allowed"
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("role_label")}
                  </label>
                  <select
                    value={editingUser.role || "user"}
                    onChange={(e) =>
                      setEditingUser({
                        ...editingUser,
                        role: e.target.value as UserRole,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none"
                  >
                    <option value="user">{t("standard_user")}</option>
                    <option value="duty_admin">{t("duty_admin")}</option>
                    <option value="admin">{t("admin")}</option>
                  </select>
                </div>
                <div className="pt-4 sticky bottom-0 bg-m3-surface-container md:bg-transparent -mx-6 px-6 pb-6 md:pb-0 md:mx-0 md:px-0 md:relative">
                  <button
                    type="submit"
                    className="w-full m3-button-primary py-4 font-bold uppercase tracking-widest text-sm shadow-lg border-none hover:shadow-xl transition-all"
                  >
                    {t("save_changes")}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Bulk Password Modal */}
        {showBulkPasswordModal && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
            <div className="m3-modal w-full md:max-w-4xl shadow-2xl border border-m3-outline/10 relative max-h-[90vh] flex flex-col rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
              <button
                onClick={() => setShowBulkPasswordModal(false)}
                className="absolute top-6 right-6 p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface-variant"
              >
                <Plus className="rotate-45" size={24} />
              </button>

              <div className="flex items-center gap-4 mb-8 shrink-0">
                <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-sm">
                  <FileText size={24} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("reset_password_bulk")}
                  </h2>
                  <p className="text-[0.625rem] text-m3-on-surface-variant font-bold uppercase tracking-widest mt-1">
                    Select users to send reset emails
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-8 overflow-hidden">
                {/* Left Column: User Selection */}
                <div className="flex flex-col overflow-hidden border border-m3-outline/20 rounded-2xl bg-m3-surface-container-low min-h-[300px]">
                  <div className="p-4 bg-m3-primary text-m3-on-primary flex justify-between items-center shrink-0">
                    <span className="text-xs font-bold uppercase tracking-widest text-m3-on-primary">
                      {t("select_users")} ({selectedBulkUserIds.length})
                    </span>
                    <div className="flex gap-4">
                      <button
                        onClick={() =>
                          setSelectedBulkUserIds(users.map((u) => u.uid))
                        }
                        className="text-[0.625rem] font-bold uppercase hover:underline transition-all"
                      >
                        {t("select_all")}
                      </button>
                      <button
                        onClick={() => setSelectedBulkUserIds([])}
                        className="text-[0.625rem] font-bold uppercase hover:underline transition-all"
                      >
                        {t("deselect_all")}
                      </button>
                    </div>
                  </div>
                  <div className="overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 bg-m3-surface-container flex-grow scrollbar-hide">
                    {users.map((u) => (
                      <label
                        key={u.uid}
                        className="flex items-center gap-3 p-3 hover:bg-m3-primary/10 rounded-xl transition-all cursor-pointer group border border-m3-outline/10"
                      >
                        <input
                          type="checkbox"
                          checked={selectedBulkUserIds.includes(u.uid)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedBulkUserIds([
                                ...selectedBulkUserIds,
                                u.uid,
                              ]);
                            } else {
                              setSelectedBulkUserIds(
                                selectedBulkUserIds.filter(
                                  (id) => id !== u.uid,
                                ),
                              );
                            }
                          }}
                          className="w-5 h-5 rounded-lg border-2 border-m3-primary/30 checked:bg-m3-primary transition-all"
                        />
                        <div className="flex flex-col">
                          <span className="font-bold text-sm text-m3-on-surface group-hover:text-m3-primary transition-colors">
                            {u.displayName}
                          </span>
                          <span className="text-[0.625rem] font-bold text-m3-on-surface-variant/60 uppercase tracking-widest">
                            {u.rank} | {u.memberNumber}
                          </span>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-4 bg-m3-error-container/20 text-m3-error font-bold text-xs rounded-2xl mt-4 border border-m3-error/20 flex items-center gap-3">
                <AlertTriangle size={18} />
                <span>
                  {t("bulk_reset_warning")}
                </span>
              </div>

              <div className="flex gap-4 mt-8 shrink-0">
                <button
                  onClick={() => setShowBulkPasswordModal(false)}
                  className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest text-sm active:scale-95 transition-all outline-none border-none"
                >
                  {t("cancel")}
                </button>
                <button
                  onClick={confirmBulkPasswordUpdate}
                  disabled={isLocked || selectedBulkUserIds.length === 0}
                  className="flex-1 m3-button-primary py-4 font-bold uppercase tracking-widest text-sm disabled:opacity-50 active:scale-95 transition-all shadow-lg border-none"
                >
                  {t("confirm_bulk_send")} ({selectedBulkUserIds.length})
                </button>
              </div>
            </div>
          </div>
        )}

        {/* QR Code Modal */}
        {showQrModal && qrData.length > 0 && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
            <div className="m3-modal w-full md:max-w-2xl shadow-2xl border border-m3-outline/10 relative max-h-[90vh] overflow-y-auto scrollbar-hide rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
              <button
                onClick={() => {
                  setShowQrModal(false);
                  setQrData([]);
                }}
                className="absolute top-6 right-6 p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface-variant"
              >
                <Plus className="rotate-45" size={24} />
              </button>

              <div className="flex items-center gap-4 mb-8">
                <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-sm">
                  <QrCode size={24} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("qr_generate_title")}
                  </h2>
                  <p className="text-[0.625rem] text-m3-on-surface-variant font-bold uppercase tracking-widest mt-1">
                    Equipment Identification
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-8">
                {qrData.map((qr, index) => (
                  <div
                    key={index}
                    className="bg-white border border-m3-outline/20 rounded-[28px] p-8 flex flex-col items-center gap-4 shadow-sm qr-to-print"
                  >
                    <div className="bg-white p-4 rounded-2xl shadow-inner border border-m3-outline/5">
                      <QRCodeSVG value={qr.code} size={150} level="H" />
                    </div>
                    <div className="text-center">
                      <p className="font-bold text-m3-on-surface uppercase tracking-tight">
                        {qr.name}
                      </p>
                      <p className="font-mono text-[0.625rem] font-bold text-m3-primary bg-m3-primary/10 px-3 py-1 rounded-full mt-2 inline-block">
                        HEX: {qr.code}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex gap-4">
                <button
                  onClick={handlePrintQr}
                  className="flex-1 m3-button-primary py-4 font-bold uppercase tracking-widest text-sm shadow-lg hover:shadow-xl active:scale-95 transition-all outline-none border-none"
                >
                  {t("print_qr")}
                </button>
                <button
                  onClick={() => {
                    setShowQrModal(false);
                    setQrData([]);
                  }}
                  className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest text-sm active:scale-95 transition-all outline-none border-none"
                >
                  {t("close")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {showDeleteConfirm && equipmentToDelete && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="m3-modal max-w-md w-full shadow-2xl border border-m3-outline/10">
              <div className="flex items-center gap-4 mb-6 text-m3-error">
                <div className="bg-m3-error-container text-m3-on-error-container p-3 rounded-2xl shadow-sm">
                  <Trash2 size={28} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {t("confirm_deletion")}
                  </h2>
                  <p className="text-[0.625rem] font-bold uppercase tracking-widest mt-1 opacity-60">
                    Confirm Deletion
                  </p>
                </div>
              </div>

              <p className="text-m3-on-surface mb-4 font-medium">
                {t("delete_equipment_confirm")}
              </p>
              <div className="bg-m3-surface-container-high rounded-[24px] p-6 mb-8 border border-m3-outline/5">
                <p className="text-[0.625rem] font-bold text-m3-on-surface-variant uppercase tracking-widest mb-1 opacity-50">
                  裝備名稱 Name
                </p>
                <p className="font-bold text-xl text-m3-on-surface">
                  {equipmentToDelete.name}
                </p>
                <p className="text-xs font-mono font-bold mt-2 text-m3-on-surface-variant bg-m3-surface-container p-2 rounded-lg inline-block">
                  {equipmentToDelete.equipmentCode}
                </p>
              </div>

              <div className="flex gap-4">
                <button
                  onClick={confirmDeleteEquipment}
                  className="flex-1 bg-m3-error text-m3-on-error py-4 rounded-2xl font-bold uppercase tracking-widest hover:bg-red-700 transition-all shadow-md hover:shadow-lg active:scale-95 border-none"
                >
                  {t("confirm_delete")}
                </button>
                <button
                  onClick={() => {
                    setShowDeleteConfirm(false);
                    setEquipmentToDelete(null);
                  }}
                  className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest border-none"
                >
                  {t("cancel")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Import Confirmation Modal */}
        {showImportConfirm && pendingImport && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="m3-modal max-w-md w-full shadow-2xl border border-m3-outline/10">
              <div className="flex items-center gap-4 mb-6 text-amber-600">
                <div className="bg-amber-100 text-amber-700 p-3 rounded-2xl shadow-sm">
                  <AlertCircle size={28} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {t("import_confirmation")}
                  </h2>
                  <p className="text-[0.625rem] font-bold uppercase tracking-widest mt-1 opacity-60">
                    Import Confirmation
                  </p>
                </div>
              </div>

              <p className="text-m3-on-surface mb-4 font-medium">
                {t("duplicate_id_notice")}
              </p>
              <div className="space-y-3 mb-8">
                <div className="bg-green-50 border border-green-200 p-4 rounded-2xl flex justify-between items-center">
                  <p className="text-sm font-bold text-green-800 uppercase tracking-tight">
                    新增裝備 New Items
                  </p>
                  <span className="bg-green-600 text-white px-3 py-1 rounded-full text-xs font-bold">
                    {pendingImport.toAdd.length}
                  </span>
                </div>
                <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl">
                  <div className="flex justify-between items-center mb-1">
                    <p className="text-sm font-bold text-amber-800 uppercase tracking-tight">
                      更新裝備 Duplicate Items
                    </p>
                    <span className="bg-amber-600 text-white px-3 py-1 rounded-full text-xs font-bold">
                      {pendingImport.toUpdate.length}
                    </span>
                  </div>
                  <p className="text-[0.625rem] text-amber-700 font-bold leading-relaxed opacity-80 uppercase tracking-widest mt-2">
                    注意：這將會覆蓋資料庫中現有的裝備內容。
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <button
                  onClick={() =>
                    executeImport(pendingImport.toAdd, pendingImport.toUpdate)
                  }
                  className="w-full m3-button-primary bg-m3-primary text-m3-on-primary py-4 font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all border-none"
                >
                  {t("import_all")}
                </button>
                <button
                  onClick={() => executeImport(pendingImport.toAdd, [])}
                  className="w-full m3-button-tonal py-4 font-bold uppercase tracking-widest text-xs active:scale-95 transition-all border-none"
                >
                  {t("import_new_only")}
                </button>
                <button
                  onClick={() => {
                    setShowImportConfirm(false);
                    setPendingImport(null);
                  }}
                  className="w-full py-3 text-xs font-bold uppercase tracking-widest text-m3-on-surface-variant hover:text-m3-on-surface transition-colors"
                >
                  {t("cancel_import")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Record Confirmation Modal */}
        {showDeleteRecordConfirm && recordToDelete && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="m3-modal max-w-md w-full shadow-2xl border border-m3-outline/10">
              <div className="flex items-center gap-4 mb-6 text-m3-error">
                <div className="bg-m3-error-container text-m3-on-error-container p-3 rounded-2xl shadow-sm">
                  <Trash2 size={28} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {t("delete_borrow_record")}
                  </h2>
                  <p className="text-[0.625rem] font-bold uppercase tracking-widest mt-1 opacity-60">
                    Delete Borrowing Record
                  </p>
                </div>
              </div>

              <p className="text-m3-on-surface mb-4 font-medium">
                {t("delete_record_confirm")}
              </p>
              <div className="bg-m3-surface-container-high rounded-[24px] p-6 mb-8 border border-m3-outline/5 space-y-2">
                <p className="font-bold text-lg text-m3-on-surface">
                  {recordToDelete.equipmentName}
                </p>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-m3-on-surface-variant">
                    {recordToDelete.borrowerName}
                  </span>
                  <span className="bg-m3-surface-container px-2 py-0.5 rounded text-[0.625rem] font-mono border border-m3-outline/5">
                    {recordToDelete.rank} {recordToDelete.memberNumber}
                  </span>
                </div>
                <p className="text-[0.625rem] font-mono font-bold text-m3-on-surface-variant bg-m3-surface-container/50 p-2 rounded-lg inline-block">
                  {formatDateTime(recordToDelete.borrowDate)}
                </p>
              </div>

              <div className="flex gap-4">
                <button
                  onClick={confirmDeleteRecord}
                  className="flex-1 bg-m3-error text-m3-on-error py-4 rounded-2xl font-bold uppercase tracking-widest hover:bg-red-700 transition-all shadow-md hover:shadow-lg active:scale-95 border-none text-xs"
                >
                  {t("confirm_delete")}
                </button>
                <button
                  onClick={() => {
                    setShowDeleteRecordConfirm(false);
                    setRecordToDelete(null);
                  }}
                  className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest border-none text-xs"
                >
                  {t("cancel")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Disable/Enable User Confirmation Modal */}
        {showDeleteUserConfirm && userToDelete && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="m3-modal max-w-md w-full shadow-2xl border border-m3-outline/10">
              <div
                className={cn(
                  "flex items-center gap-4 mb-6",
                  userToDelete.disabled ? "text-green-600" : "text-m3-error",
                )}
              >
                <div
                  className={cn(
                    "p-3 rounded-2xl shadow-sm",
                    userToDelete.disabled
                      ? "bg-green-100"
                      : "bg-m3-error-container text-m3-on-error-container",
                  )}
                >
                  {userToDelete.disabled ? (
                    <Check size={28} />
                  ) : (
                    <UserX size={28} />
                  )}
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {userToDelete.disabled ? t("enable_user") : t("disable_user")}
                  </h2>
                  <p className="text-[0.625rem] font-bold uppercase tracking-widest mt-1 opacity-60">
                    {userToDelete.disabled
                      ? "Enable User Account"
                      : "Disable User Account"}
                  </p>
                </div>
              </div>

              <p className="text-m3-on-surface mb-4 font-medium">
                {t("user_status_confirm_msg_short", { action: userToDelete.disabled ? t("enable") : t("disable") })}
              </p>
              <div className="bg-m3-surface-container-high rounded-[24px] p-6 mb-8 border border-m3-outline/5 space-y-2">
                <p className="font-bold text-xl text-m3-on-surface">
                  {userToDelete.displayName}
                </p>
                <p className="text-xs font-mono font-bold text-m3-on-surface-variant">
                  {userToDelete.email}
                </p>
                <div className="flex items-center gap-2 mt-2">
                  <span className="bg-m3-surface-container px-2 py-1 rounded text-[0.625rem] font-bold text-m3-on-surface-variant border border-m3-outline/5 uppercase tracking-widest">
                    {userToDelete.rank} {userToDelete.memberNumber}
                  </span>
                </div>
              </div>

              <p className="text-[0.6875rem] font-bold uppercase tracking-widest mb-8 text-m3-on-surface-variant opacity-70 leading-relaxed">
                {userToDelete.disabled
                  ? t("user_enabled_desc")
                  : t("user_disabled_desc")}
              </p>

              <div className="flex gap-4">
                <button
                  onClick={confirmToggleUserStatus}
                  className={cn(
                    "flex-1 py-4 rounded-2xl font-bold uppercase tracking-widest text-xs shadow-md hover:shadow-lg active:scale-95 transition-all border-none",
                    userToDelete.disabled
                      ? "bg-green-600 text-white hover:bg-green-700"
                      : "bg-m3-error text-m3-on-error hover:bg-red-700",
                  )}
                >
                  {t("confirm_action", { action: userToDelete.disabled ? t("enable") : t("disable") })}
                </button>
                <button
                  onClick={() => {
                    setShowDeleteUserConfirm(false);
                    setUserToDelete(null);
                  }}
                  className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest border-none text-xs"
                >
                  {t("cancel")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Amend Password Modal */}
        {showAmendPasswordModal && amendPasswordUser && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="m3-modal max-w-md w-full shadow-2xl border border-m3-outline/10">
              <div className="flex items-center gap-4 mb-6 text-m3-primary">
                <div className="bg-m3-primary/10 text-m3-primary p-3 rounded-2xl shadow-sm">
                  <FileText size={28} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {t("send_reset_email")}
                  </h2>
                  <p className="text-[0.625rem] font-bold uppercase tracking-widest mt-1 opacity-60">
                    Request Password Reset Email
                  </p>
                </div>
              </div>

              <div className="bg-m3-surface-container-high rounded-[24px] p-6 mb-8 border border-m3-outline/5 space-y-1">
                <p className="text-[0.5625rem] font-bold text-m3-on-surface-variant uppercase tracking-widest opacity-60">
                  {t("target_label")} Target
                </p>
                <p className="font-bold text-lg text-m3-on-surface">
                  {amendPasswordUser.displayName}
                </p>
                <p className="text-xs font-mono font-bold text-m3-on-surface-variant opacity-70">
                  {amendPasswordUser.email}
                </p>
              </div>

              <div className="space-y-6">
                <div className="p-4 bg-m3-primary/10 text-m3-primary font-bold text-xs rounded-2xl border border-m3-primary/20 leading-relaxed">
                  {t("reset_password_prompt")}
                </div>

                <div className="flex gap-4">
                  <button
                    onClick={confirmAmendUserPassword}
                    disabled={isAmendingPassword}
                    className="flex-1 m3-button-primary py-4 font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all border-none"
                  >
                    {isAmendingPassword ? `${t("processing")}...` : t("agree_and_send")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAmendPasswordModal(false);
                      setAmendPasswordUser(null);
                    }}
                    className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest text-xs active:scale-95 transition-all border-none"
                  >
                    {t("cancel")}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* First Time Password Modal */}
        {showFirstTimePasswordModal && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="m3-modal max-w-md w-full shadow-2xl border border-m3-outline/10">
              <div className="flex items-center gap-4 mb-8 text-m3-primary">
                <div className="bg-m3-primary text-m3-on-primary p-3 rounded-2xl shadow-md">
                  <Key size={30} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {t("set_new_password")}
                  </h2>
                  <p className="text-[0.625rem] font-bold uppercase tracking-widest mt-1 opacity-60">
                    Set Your Password
                  </p>
                </div>
              </div>

              <div className="bg-m3-secondary-container/30 rounded-2xl p-5 mb-8 border border-m3-secondary/10 flex items-start gap-4">
                <div className="bg-white p-2 rounded-full text-m3-primary">
                  <CheckCircle2 size={18} />
                </div>
                <p className="text-sm font-medium text-m3-on-surface leading-normal">
                  {t("reset_password_success")}
                </p>
              </div>

              <form onSubmit={handleFirstTimeRegister} className="space-y-8">
                <div className="space-y-3">
                  <label className="block text-[0.625rem] font-bold text-m3-on-surface-variant uppercase tracking-widest ml-1">
                    {t("password_login_label")}
                  </label>
                  <div className="relative group">
                    <input
                      type="password"
                      required
                      value={firstTimePassword}
                      onChange={(e) => setFirstTimePassword(e.target.value)}
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all focus:ring-1 focus:ring-m3-primary/30"
                      placeholder="••••••••"
                      autoFocus
                    />
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/30 group-focus-within:text-m3-primary transition-colors">
                      <Lock size={18} />
                    </div>
                  </div>
                </div>

                <div className="flex gap-4">
                  <button
                    type="submit"
                    disabled={isRegisteringFirstTime}
                    className="flex-1 m3-button-primary py-4 font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all border-none"
                  >
                    {isRegisteringFirstTime ? `${t("processing")}...` : t("confirm_set")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowFirstTimePasswordModal(false);
                      setFirstTimePassword("");
                    }}
                    className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest text-xs active:scale-95 transition-all border-none"
                  >
                    {t("cancel")}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
        {/* Bottom Navigation (Mobile Only) */}
        <nav
          aria-label="Mobile Navigation"
          className="fixed bottom-0 left-0 right-0 bg-m3-surface-container border-t border-m3-outline/10 z-40 md:hidden grid grid-cols-6 items-center pt-1.5 px-1 pb-safe shadow-[0px_-4px_12px_rgba(0,0,0,0.05)] touch-manipulation"
        >
          <button
            type="button"
            onClick={() => setActiveTab("borrow")}
            aria-current={activeTab === "borrow" ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-2xl transition-all min-w-0",
              activeTab === "borrow" ? "text-m3-primary" : "text-m3-on-surface-variant opacity-60"
            )}
          >
            <ArrowLeftRight size={20} className={activeTab === "borrow" ? "scale-110" : ""} />
            <span className="text-[0.625rem] font-bold leading-tight text-center tracking-tight">{t("nav_borrow")}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("return")}
            aria-current={activeTab === "return" ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-2xl transition-all min-w-0",
              activeTab === "return" ? "text-m3-primary" : "text-m3-on-surface-variant opacity-60"
            )}
          >
            <RotateCcw size={20} className={activeTab === "return" ? "scale-110" : ""} />
            <span className="text-[0.625rem] font-bold leading-tight text-center tracking-tight">{t("nav_return")}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("exchange")}
            aria-current={activeTab === "exchange" ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-2xl transition-all min-w-0",
              activeTab === "exchange" ? "text-m3-primary" : "text-m3-on-surface-variant opacity-60"
            )}
          >
            <ArrowRightLeft size={20} className={activeTab === "exchange" ? "scale-110" : ""} />
            <span className="text-[0.625rem] font-bold leading-tight text-center tracking-tight">{t("nav_exchange")}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("extend")}
            aria-current={activeTab === "extend" ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-2xl transition-all min-w-0",
              activeTab === "extend" ? "text-m3-primary" : "text-m3-on-surface-variant opacity-60"
            )}
          >
            <RefreshCw size={20} className={activeTab === "extend" ? "scale-110" : ""} />
            <span className="text-[0.625rem] font-bold leading-tight text-center tracking-tight">{t("nav_extend")}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("qr-scan")}
            aria-current={activeTab === "qr-scan" ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-2xl transition-all min-w-0",
              activeTab === "qr-scan" ? "text-m3-primary" : "text-m3-on-surface-variant opacity-60"
            )}
          >
            <QrCode size={20} className={activeTab === "qr-scan" ? "scale-110" : ""} />
            <span className="text-[0.625rem] font-bold leading-tight text-center tracking-tight">{t("nav_scan")}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("duties")}
            aria-current={activeTab === "duties" ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-2xl transition-all min-w-0",
              activeTab === "duties" ? "text-m3-primary" : "text-m3-on-surface-variant opacity-60"
            )}
          >
            <CalendarDays size={20} className={activeTab === "duties" ? "scale-110" : ""} />
            <span className="text-[0.625rem] font-bold leading-tight text-center tracking-tight">{t("nav_duties")}</span>
          </button>
        </nav>
      {allModals}
    </div>
  );
}


function DutyInfoForm({
  borrowContext,
  setBorrowContext,
  userProfile,
  t,
}: {
  borrowContext: {
    rank: string;
    memberNumber: string;
    dutyDate: string;
    dutyMatter: string;
  };
  setBorrowContext: React.Dispatch<
    React.SetStateAction<{
      rank: string;
      memberNumber: string;
      dutyDate: string;
      dutyMatter: string;
    }>
  >;
  userProfile: UserProfile | null;
  t: (key: string, variables?: Record<string, string | number>) => string;
}) {
  const fillMyself = () => {
    if (userProfile) {
      setBorrowContext({
        ...borrowContext,
        rank: (userProfile.rank || "").toUpperCase(),
        memberNumber: userProfile.memberNumber || "",
      });
    }
  };

  const resetForm = () => {
    setBorrowContext({
      rank: "",
      memberNumber: "",
      dutyDate: new Date().toISOString().split("T")[0],
      dutyMatter: "",
    });
  };

  return (
    <div className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 overflow-hidden relative">
      <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
      <div className="flex items-center justify-between mb-8 relative z-10">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-md">
            <UserIcon size={24} />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
              {t("borrower_info")}
            </h2>
            <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
              {t("borrower_info_subtitle")}
            </p>
          </div>
        </div>
        <div className="flex gap-3">
          <button
            onClick={resetForm}
            className="m3-button-tonal py-2.5 px-5 text-xs font-bold flex items-center gap-2 group"
          >
            <RotateCcw
              size={14}
              className="group-hover:rotate-180 transition-transform duration-500"
            />
            {t("reset")}
          </button>
          <button
            data-tour-id="tour-borrow-fill-myself"
            onClick={fillMyself}
            className="m3-button-primary py-2.5 px-5 text-xs font-bold flex items-center gap-2"
          >
            <UserIcon size={14} />
            {t("fill_myself")}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 relative z-10">
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
            <Shield size={14} /> {t("rank")}
          </label>
          <select
            value={borrowContext.rank || ""}
            onChange={(e) =>
              setBorrowContext({ ...borrowContext, rank: e.target.value })
            }
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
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
          <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
            <Hash size={14} /> {t("member_no")}
          </label>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={borrowContext.memberNumber || ""}
            onChange={(e) =>
              setBorrowContext({
                ...borrowContext,
                memberNumber: e.target.value,
              })
            }
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
          />
        </div>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
            <Calendar size={14} /> {t("duty_date")}
          </label>
          <input
            type="date"
            value={borrowContext.dutyDate || ""}
            onChange={(e) =>
              setBorrowContext({ ...borrowContext, dutyDate: e.target.value })
            }
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
          />
        </div>
        <div data-tour-id="tour-duty-matter-field" className="space-y-2">
          <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
            <FileText size={14} /> {t("duty_matter")}
          </label>
          <input
            type="text"
            value={borrowContext.dutyMatter || ""}
            onChange={(e) =>
              setBorrowContext({ ...borrowContext, dutyMatter: e.target.value })
            }
            placeholder={t("duty_matter_placeholder")}
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
          />
        </div>
      </div>
    </div>
  );
}
