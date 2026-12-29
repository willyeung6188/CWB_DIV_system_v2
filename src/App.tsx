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
import { escapeHtml, generateStrongRandomPassword } from "./lib/sanitize";
import { sendAdminWelcomeEmail } from "./lib/welcomeEmail";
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
  Sun,
  Moon,
  Monitor,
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
const EquipmentHistoryTab = lazy(
  () => import("./components/EquipmentHistoryTab"),
);
const AuditLogTab = lazy(() => import("./components/AuditLogTab"));
const UniformVoucherTab = lazy(
  () => import("./components/UniformVoucherTab"),
);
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
import {
  EquipmentInventoryTab,
  EquipmentBorrowTab,
  EquipmentReturnTab,
  EquipmentQrScanTab,
  EquipmentExtendTab,
  EquipmentExchangeTab,
} from "./components/EquipmentTabs";
const AddEquipmentModal = lazy(() => import("./components/EquipmentAndUserModals").then((m) => ({ default: m.AddEquipmentModal })));
const EditEquipmentModal = lazy(() => import("./components/EquipmentAndUserModals").then((m) => ({ default: m.EditEquipmentModal })));
const AddUserModal = lazy(() => import("./components/EquipmentAndUserModals").then((m) => ({ default: m.AddUserModal })));
const EditUserModal = lazy(() => import("./components/EquipmentAndUserModals").then((m) => ({ default: m.EditUserModal })));
const BulkPasswordModal = lazy(() => import("./components/EquipmentAndUserModals").then((m) => ({ default: m.BulkPasswordModal })));
const QrCodeModal = lazy(() => import("./components/EquipmentAndUserModals").then((m) => ({ default: m.QrCodeModal })));
const DeleteEquipmentModal = lazy(() => import("./components/EquipmentAndUserModals").then((m) => ({ default: m.DeleteEquipmentModal })));
const ImportConfirmModal = lazy(() => import("./components/EquipmentAndUserModals").then((m) => ({ default: m.ImportConfirmModal })));
const DeleteRecordModal = lazy(() => import("./components/EquipmentAndUserModals").then((m) => ({ default: m.DeleteRecordModal })));
const ToggleUserStatusModal = lazy(() => import("./components/EquipmentAndUserModals").then((m) => ({ default: m.ToggleUserStatusModal })));
const AmendPasswordModal = lazy(() => import("./components/EquipmentAndUserModals").then((m) => ({ default: m.AmendPasswordModal })));
const FirstTimePasswordModal = lazy(() => import("./components/EquipmentAndUserModals").then((m) => ({ default: m.FirstTimePasswordModal })));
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

const formatTgMember = (
  rank?: string,
  name?: string,
  memberNumber?: string,
): string => {
  const cleanRank = (rank || "").trim().toUpperCase();
  const cleanName = (name || "").trim();
  const cleanNumber = (memberNumber || "").trim();
  return [
    cleanRank ? `[${cleanRank}]` : "",
    cleanName,
    cleanNumber ? `(${cleanNumber})` : "",
  ]
    .filter(Boolean)
    .join(" ");
};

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

  type ThemePreference = "light" | "dark" | "system";
  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem("cwb_theme_v1");
      if (saved === "light" || saved === "dark" || saved === "system") {
        return saved;
      }
    } catch {
      // Ignore storage access error
    }
    return "light";
  });

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = (e: MediaQueryListEvent) => {
      setSystemPrefersDark(e.matches);
    };
    setSystemPrefersDark(mql.matches);
    if (typeof mql.addEventListener === "function") {
      mql.addEventListener("change", handleChange);
      return () => mql.removeEventListener("change", handleChange);
    }
    mql.addListener(handleChange);
    return () => mql.removeListener(handleChange);
  }, []);

  const resolvedTheme: "light" | "dark" =
    themePreference === "system"
      ? systemPrefersDark
        ? "dark"
        : "light"
      : themePreference;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", resolvedTheme === "dark");
    root.dataset.theme = resolvedTheme;
    root.style.colorScheme = resolvedTheme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        "content",
        resolvedTheme === "dark" ? "#101411" : "#1b6d34",
      );
    }
    try {
      localStorage.setItem("cwb_theme_v1", themePreference);
    } catch {
      // Ignore storage access error
    }
  }, [themePreference, resolvedTheme]);

  const toggleThemeQuick = () => {
    setThemePreference(resolvedTheme === "dark" ? "light" : "dark");
  };

  const themeOptions: {
    id: ThemePreference;
    labelKey: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
  }[] = [
    { id: "light", labelKey: "theme_light", icon: Sun },
    { id: "dark", labelKey: "theme_dark", icon: Moon },
    { id: "system", labelKey: "theme_system", icon: Monitor },
  ];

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
  const [expandedSidebarSection, setExpandedSidebarSection] = useState<
    "theme" | "fontSize" | null
  >(null);

  useEffect(() => {
    if (!isSidebarOpen) {
      setExpandedSidebarSection(null);
    }
  }, [isSidebarOpen]);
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
    sendWelcomeEmail: true,
  });
  const [isAddingUser, setIsAddingUser] = useState(false);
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
        memberName: formatTgMember(
          cleanBorrowRank,
          borrowerName,
          cleanBorrowMemberNo,
        ),
        items: [
          {
            name: item.name,
            equipmentCode: item.equipmentCode || item.id,
          },
        ],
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

      const cleanReturnRank = returnerUser.rank;
      const cleanReturnMemberNo = returnerUser.memberNumber;
      const capturedReturnDate =
        returnContext.returnDate || new Date().toISOString().split("T")[0];
      const returnerName =
        returnerUser.displayName ||
        item.currentBorrowerName ||
        `${cleanReturnRank} ${cleanReturnMemberNo}`;
      const previousHolderLabel = formatTgMember(
        item.currentBorrowerRank,
        item.currentBorrowerName,
        item.currentBorrowerMemberNumber,
      );

      // Send Telegram Notification via authenticated backend API
      void sendTelegramEvent("return", {
        memberName: formatTgMember(
          cleanReturnRank,
          returnerName,
          cleanReturnMemberNo,
        ),
        previousHolder: previousHolderLabel || undefined,
        items: [
          {
            name: item.name,
            equipmentCode: item.equipmentCode || item.id,
          },
        ],
        returnDate: formatDateTime(new Date()),
        resultingStatus: needsMaintenance ? "maintenance" : "available",
      });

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
        memberName: formatTgMember(
          cleanExtendRank,
          extensionName,
          cleanExtendMemberNo,
        ),
        items: [
          {
            name: record.equipmentName,
            equipmentCode: extendedEquip?.equipmentCode || record.equipmentId,
          },
        ],
        dutyDate: capturedNewDutyDate || "N/A",
        dutyMatter: capturedNewDutyMatter || "N/A",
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
        previousHolder: formatTgMember(
          cleanOrigRank,
          originalBorrowerUser?.displayName ||
            firstExchangedEquip?.currentBorrowerName ||
            "",
          cleanOrigMemberNo,
        ),
        memberName: formatTgMember(
          cleanReceiverRank,
          receiverName,
          cleanReceiverMemberNumber,
        ),
        items: exchangedItemsPayload.map((it) => ({
          name: it.name,
          equipmentCode: it.equipmentCode,
        })),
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
    if (userProfile?.role !== "admin" || isAddingUser) return;

    const cleanEmail = newUserProfile.email.trim();
    const cleanDisplayName = newUserProfile.displayName.trim();
    const shouldSendWelcome = newUserProfile.sendWelcomeEmail !== false;
    const rawPassword = newUserProfile.password.trim();

    if (!cleanEmail || !cleanDisplayName) {
      setQuickActionResult({
        type: "error",
        message: t("fill_required_name_email"),
      });
      return;
    }

    if (!shouldSendWelcome && !rawPassword) {
      setQuickActionResult({
        type: "error",
        message: t("fill_all_required_fields"),
      });
      return;
    }

    const effectivePassword = rawPassword || generateStrongRandomPassword(24);
    const cleanRank = newUserProfile.rank.toUpperCase();
    const cleanMemberNumber = newUserProfile.memberNumber || "";

    setIsAddingUser(true);
    try {
      // 1. Create the Auth user using secondary app
      const newUser = await adminCreateUser(
        cleanEmail,
        effectivePassword,
        cleanDisplayName,
      );

      // 2. Create the Firestore document
      await setDoc(doc(db, "users", newUser.uid), {
        uid: newUser.uid,
        displayName: cleanDisplayName,
        email: cleanEmail,
        role: newUserProfile.role,
        rank: cleanRank,
        memberNumber: cleanMemberNumber,
        createdAt: serverTimestamp(),
        disabled: false,
      });

      // 3. Send welcome email with username & password reset link (when enabled)
      let emailAuditNote = "歡迎電郵: 未勾選";
      let toastType: "success" | "info" = "success";
      let toastMessage = t("user_created_success");

      if (shouldSendWelcome) {
        const mailResult = await sendAdminWelcomeEmail({
          email: cleanEmail,
          displayName: cleanDisplayName,
          role: newUserProfile.role,
          rank: cleanRank,
          memberNumber: cleanMemberNumber,
          fallbackToFirebaseReset: true,
        });

        if (mailResult.ok && mailResult.method === "resend_welcome") {
          emailAuditNote = "歡迎電郵: 已發送 (Resend)";
          toastMessage = t("user_created_welcome_sent", { email: cleanEmail });
        } else if (mailResult.ok && mailResult.method === "firebase_reset_fallback") {
          emailAuditNote = "歡迎電郵: 改以 Firebase 重設密碼電郵發送";
          toastType = "info";
          toastMessage = t("user_created_reset_fallback", { email: cleanEmail });
        } else {
          const errMsg = mailResult.error || "Unknown error";
          emailAuditNote = `歡迎電郵: 發送失敗 (${errMsg})`;
          toastType = "info";
          toastMessage = t("user_created_email_failed", { error: errMsg });
        }
      }

      void logAuditAction(
        "新增隊員 Add User",
        newUser.uid,
        cleanDisplayName,
        `${cleanRank} ${cleanMemberNumber || "-"} (${newUserProfile.role}) | ${emailAuditNote}`,
      );

      setShowAddUserModal(false);
      setNewUserProfile({
        displayName: "",
        email: "",
        password: "",
        role: "user",
        rank: "",
        memberNumber: "",
        sendWelcomeEmail: true,
      });
      setQuickActionResult({
        type: toastType,
        message: toastMessage,
      });
    } catch (error: any) {
      console.error("Error creating user:", error);
      let message = t("user_created_failed");
      if (error.code === "auth/email-already-in-use")
        message = t("email_already_in_use");
      if (error.code === "auth/weak-password")
        message = t("password_too_weak");
      setQuickActionResult({ type: "error", message });
    } finally {
      setIsAddingUser(false);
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
        transactionLabel,
        memberName: formatTgMember(rank, name, memberNo),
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
        <Suspense fallback={null}>
          <ProfileModal
            currentPassword={currentPassword}
            setCurrentPassword={setCurrentPassword}
            profileNewPassword={profileNewPassword}
            setProfileNewPassword={setProfileNewPassword}
            profileConfirmPassword={profileConfirmPassword}
            setProfileConfirmPassword={setProfileConfirmPassword}
            isUpdatingProfile={isUpdatingProfile}
            onSubmit={handleProfileUpdate}
            onClose={() => {
              setShowProfileModal(false);
              setCurrentPassword("");
              setProfileNewPassword("");
              setProfileConfirmPassword("");
            }}
            t={t}
          />
        </Suspense>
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

      {/* Uniform Modals (Lazy-loaded) */}
      {showAddUniformModal && (
        <Suspense fallback={null}>
          <AddUniformModal
            newUniformItem={newUniformItem}
            setNewUniformItem={setNewUniformItem}
            onSubmit={addUniformItem}
            onClose={() => setShowAddUniformModal(false)}
            t={t}
          />
        </Suspense>
      )}

      {editingUniformItem && (
        <Suspense fallback={null}>
          <EditUniformModal
            editingUniformItem={editingUniformItem}
            setEditingUniformItem={setEditingUniformItem}
            onSubmit={updateUniformItem}
            onDelete={deleteUniformItem}
            onNotifyError={(message) => setQuickActionResult({ type: "error", message })}
            t={t}
          />
        </Suspense>
      )}

      {showUniformVoucherModal && (
        <Suspense fallback={null}>
          <UniformReversalVoucherModal
            uniformVoucherState={uniformVoucherState}
            setUniformVoucherState={setUniformVoucherState}
            uniformItems={uniformItems}
            onClose={() => {
              setShowUniformVoucherModal(false);
              setReversalOfRecordId(null);
            }}
            onConfirmSubmit={async () => {
              await submitUniformVoucher();
              setShowUniformVoucherModal(false);
              setReversalOfRecordId(null);
            }}
            t={t}
          />
        </Suspense>
      )}

      {showSignatureModal && selectedUniformRecord && (
        <Suspense fallback={null}>
          <UniformSignatureModal
            selectedUniformRecord={selectedUniformRecord}
            signatureModalFeedback={signatureModalFeedback}
            picSignatureData={picSignatureData}
            setPicSignatureData={setPicSignatureData}
            memberSignatureData={memberSignatureData}
            setMemberSignatureData={setMemberSignatureData}
            picSigPad={picSigPad}
            memberSigPad={memberSigPad}
            backendGasConfigured={backendGasConfigured}
            fixedVoucherRecipientEmail={FIXED_VOUCHER_RECIPIENT_EMAIL}
            recipientEmailInput={recipientEmailInput}
            setRecipientEmailInput={setRecipientEmailInput}
            buildVoucherRecipientEmails={buildVoucherRecipientEmails}
            showVoucherPreview={showVoucherPreview}
            setShowVoucherPreview={setShowVoucherPreview}
            voucherPreviewMode={voucherPreviewMode}
            setVoucherPreviewMode={setVoucherPreviewMode}
            voucherPreviewHtml={voucherPreviewHtml}
            isPrintingVoucher={isPrintingVoucher}
            isDownloadingHistoryPdf={isDownloadingHistoryPdf}
            isSubmittingPdf={isSubmittingPdf}
            onExportSingleRecordPDF={handleExportSingleRecordPDF}
            onExportMemberHistoryPDF={handleExportMemberHistoryPDF}
            onDownloadMemberHistoryPDF={handleDownloadMemberHistoryPDF}
            onSubmitSignaturesToGAS={handleSubmitSignaturesToGAS}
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
            userDisplayName={userProfile?.displayName || user?.displayName || undefined}
          />
        </Suspense>
      )}
    </>
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-m3-surface flex items-center justify-center font-mono">
        <div className="animate-pulse flex flex-col items-center">
          <div className="w-12 h-12 border-4 border-m3-primary border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-m3-on-surface uppercase tracking-widest text-xs">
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
      <div className="relative min-h-screen bg-m3-surface flex flex-col items-center justify-center p-6 font-sans">
        <button
          type="button"
          onClick={toggleThemeQuick}
          aria-label={
            resolvedTheme === "dark"
              ? t("theme_toggle_to_light")
              : t("theme_toggle_to_dark")
          }
          title={
            resolvedTheme === "dark"
              ? t("theme_toggle_to_light")
              : t("theme_toggle_to_dark")
          }
          className="fixed top-4 right-4 z-20 p-2.5 rounded-full bg-m3-surface-container border border-m3-outline/15 text-m3-on-surface shadow-sm hover:bg-m3-surface-variant/50 transition-all"
        >
          {resolvedTheme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
        </button>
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
                className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={isConfirmingReset}
              className="w-full m3-button-primary shadow-lg px-6 py-3.5 flex items-center justify-center gap-3 active:scale-[0.98] transition-all"
            >
              <Check size={18} />
              {isConfirmingReset ? t("processing") : t("confirm_reset")}
            </button>
          </form>

          <button
            type="button"
            onClick={() => setResetPasswordCode(null)}
            className="w-full bg-m3-secondary-container/75 hover:bg-m3-secondary-container text-m3-on-secondary-container border border-m3-outline/15 px-6 py-3.5 rounded-full flex items-center justify-center gap-2 transition-all font-bold uppercase tracking-wide text-sm shadow-sm active:scale-[0.98]"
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
        <div className="relative min-h-screen bg-m3-surface flex flex-col items-center justify-center p-6 font-sans">
          <button
            type="button"
            onClick={toggleThemeQuick}
            aria-label={
              resolvedTheme === "dark"
                ? t("theme_toggle_to_light")
                : t("theme_toggle_to_dark")
            }
            title={
              resolvedTheme === "dark"
                ? t("theme_toggle_to_light")
                : t("theme_toggle_to_dark")
            }
            className="fixed top-4 right-4 z-20 p-2.5 rounded-full bg-m3-surface-container border border-m3-outline/15 text-m3-on-surface shadow-sm hover:bg-m3-surface-variant/50 transition-all"
          >
            {resolvedTheme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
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
                  className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none"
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
                  className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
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
                  className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                  placeholder="example@gmail.com"
                />
              </div>

              <button
                type="submit"
                disabled={isVerifyingFirstTime}
                className="w-full m3-button-primary shadow-lg hover:shadow-xl px-6 py-3.5 flex items-center justify-center gap-3 active:scale-[0.98]"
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
              className="w-full bg-m3-secondary-container/75 hover:bg-m3-secondary-container text-m3-on-secondary-container border border-m3-outline/15 px-6 py-3.5 rounded-full flex items-center justify-center gap-2 transition-all font-bold uppercase tracking-wide text-sm shadow-sm active:scale-[0.98]"
            >
              {t("back_to_login")}
            </button>
          </div>
          {allModals}
        </div>
      );
    }

    return (
      <div className="relative min-h-screen bg-m3-surface flex flex-col items-center justify-center p-6 font-sans">
        <button
          type="button"
          onClick={toggleThemeQuick}
          aria-label={
            resolvedTheme === "dark"
              ? t("theme_toggle_to_light")
              : t("theme_toggle_to_dark")
          }
          title={
            resolvedTheme === "dark"
              ? t("theme_toggle_to_light")
              : t("theme_toggle_to_dark")
          }
          className="fixed top-4 right-4 z-20 p-2.5 rounded-full bg-m3-surface-container border border-m3-outline/15 text-m3-on-surface shadow-sm hover:bg-m3-surface-variant/50 transition-all"
        >
          {resolvedTheme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
        </button>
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
                className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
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
                  className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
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
              className="w-full m3-button-primary shadow-lg hover:shadow-xl px-6 py-3.5 flex items-center justify-center gap-3 transition-all hover:-translate-y-0.5 active:scale-[0.98]"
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
            {/* Hidden: First-time setup button replaced by admin welcome email flow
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
            */}

            <button
              type="button"
              onClick={() => {
                setIsResettingPassword(!isResettingPassword);
                setAuthError(null);
              }}
              className="w-full bg-m3-secondary-container/75 hover:bg-m3-secondary-container text-m3-on-secondary-container border border-m3-outline/15 px-6 py-3.5 rounded-full flex items-center justify-center gap-2 transition-all font-bold uppercase tracking-wide text-sm shadow-sm active:scale-[0.98]"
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
          "fixed inset-y-0 left-0 w-72 max-w-[85vw] bg-m3-surface-container border-r border-m3-outline/10 z-50 pt-safe pb-safe pl-safe transition-transform duration-300 ease-in-out transform",
          isSidebarOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full",
        )}
      >
        <div className="h-full flex flex-col">
          <div className="px-5 py-4 border-b border-m3-outline/10 flex items-center justify-between shrink-0">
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

          <div className="flex-1 min-h-0 flex flex-col overflow-y-auto m3-scrollbar [@media(min-height:680px)]:overflow-hidden">
            <nav className="p-4 space-y-5 shrink-0 [@media(min-height:680px)]:shrink [@media(min-height:680px)]:flex-1 [@media(min-height:680px)]:min-h-0 [@media(min-height:680px)]:overflow-y-auto m3-scrollbar">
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

            <div className="mt-auto p-4 border-t border-m3-outline/10 bg-m3-surface-container shrink-0">
              <div className="flex items-center gap-3 mb-3.5 px-1.5">
                <div className="w-9 h-9 bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center rounded-full shadow-sm font-bold text-xs shrink-0">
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
              {/* Appearance Selector (Collapsible) */}
              <div className="mb-2.5 rounded-2xl bg-white dark:bg-m3-surface-container-high border border-m3-outline/10 shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedSidebarSection((prev) =>
                      prev === "theme" ? null : "theme",
                    )
                  }
                  aria-expanded={expandedSidebarSection === "theme"}
                  className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-m3-surface-variant/15 transition-colors"
                >
                  <span className="text-xs font-bold text-m3-on-surface-variant flex items-center gap-2">
                    {(() => {
                      const CurrentThemeIcon =
                        themeOptions.find((opt) => opt.id === themePreference)
                          ?.icon || Sun;
                      return (
                        <CurrentThemeIcon
                          size={14}
                          className="text-m3-primary shrink-0"
                        />
                      );
                    })()}
                    {t("theme_label")}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="text-[0.625rem] font-bold px-2 py-0.5 rounded-full bg-m3-primary-container/60 text-m3-on-primary-container">
                      {t(
                        themeOptions.find((opt) => opt.id === themePreference)
                          ?.labelKey || "theme_light",
                      )}
                    </span>
                    <ChevronDown
                      size={14}
                      className={cn(
                        "text-m3-on-surface-variant transition-transform duration-200",
                        expandedSidebarSection === "theme" && "rotate-180",
                      )}
                    />
                  </span>
                </button>
                {expandedSidebarSection === "theme" && (
                  <div className="px-3 pb-3 pt-0.5">
                    <div className="grid grid-cols-3 gap-1 bg-m3-surface-container p-1 rounded-xl">
                      {themeOptions.map((opt) => {
                        const Icon = opt.icon;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setThemePreference(opt.id)}
                            aria-label={`${t("theme_label")}: ${t(opt.labelKey)}`}
                            className={cn(
                              "py-1.5 px-1 rounded-lg text-[0.6875rem] font-bold transition-all flex items-center justify-center gap-1",
                              themePreference === opt.id
                                ? "bg-m3-primary text-m3-on-primary shadow-sm"
                                : "text-m3-on-surface-variant hover:text-m3-on-surface",
                            )}
                          >
                            <Icon size={12} />
                            <span>{t(opt.labelKey)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
              {/* Font Size Selector (Collapsible) */}
              <div className="mb-2.5 rounded-2xl bg-white dark:bg-m3-surface-container-high border border-m3-outline/10 shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedSidebarSection((prev) =>
                      prev === "fontSize" ? null : "fontSize",
                    )
                  }
                  aria-expanded={expandedSidebarSection === "fontSize"}
                  className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-m3-surface-variant/15 transition-colors"
                >
                  <span className="text-xs font-bold text-m3-on-surface-variant flex items-center gap-2">
                    <span className="text-[0.6875rem] font-black leading-none text-m3-primary w-3.5 text-center shrink-0">
                      Aa
                    </span>
                    {t("font_size_label")}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="text-[0.625rem] font-bold px-2 py-0.5 rounded-full bg-m3-primary-container/60 text-m3-on-primary-container">
                      {currentFontSizePct}
                    </span>
                    <ChevronDown
                      size={14}
                      className={cn(
                        "text-m3-on-surface-variant transition-transform duration-200",
                        expandedSidebarSection === "fontSize" && "rotate-180",
                      )}
                    />
                  </span>
                </button>
                {expandedSidebarSection === "fontSize" && (
                  <div className="px-3 pb-3 pt-0.5">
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
                )}
              </div>
              <PushNotificationToggle
                userId={user.uid}
                variant="sidebar"
                onNotify={setQuickActionResult}
                t={t}
              />
              <button
                onClick={logout}
                className="w-full bg-red-100 text-red-700 py-2.5 rounded-2xl text-sm font-bold flex items-center justify-center gap-3 hover:bg-red-200 transition-all active:scale-[0.98]"
              >
                <LogOut size={18} />
                {t("nav_logout")}
              </button>
            </div>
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
            {/* Theme Quick Toggle */}
            <button
              type="button"
              onClick={toggleThemeQuick}
              title={
                resolvedTheme === "dark"
                  ? t("theme_toggle_to_light")
                  : t("theme_toggle_to_dark")
              }
              aria-label={
                resolvedTheme === "dark"
                  ? t("theme_toggle_to_light")
                  : t("theme_toggle_to_dark")
              }
              className="p-2 rounded-full bg-m3-surface-variant/20 hover:bg-m3-surface-variant/50 border border-m3-outline/10 text-m3-on-surface transition-all shrink-0"
            >
              {resolvedTheme === "dark" ? (
                <Sun size={16} className="text-amber-400" />
              ) : (
                <Moon size={16} className="text-m3-on-surface-variant" />
              )}
            </button>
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
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-m3-error text-m3-on-error text-[0.625rem] font-black flex items-center justify-center">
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

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] md:pb-8">
        {isLocked && (
          <div className="mb-6 px-5 py-4 rounded-2xl bg-m3-error-container text-m3-on-error-container border border-m3-error/25 shadow-sm font-bold flex items-center gap-3 animate-in slide-in-from-top-4 duration-300">
            <AlertCircle size={22} className="shrink-0" />
            <span>{lockMessage}</span>
          </div>
        )}
        {activeTab === "inventory" && (
          <EquipmentInventoryTab
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            filterCategory={filterCategory}
            setFilterCategory={setFilterCategory}
            filterStatus={filterStatus}
            setFilterStatus={setFilterStatus}
            categories={categories}
            filteredEquipment={filteredEquipment}
            userProfile={userProfile}
            activeMenuId={activeMenuId}
            setActiveMenuId={setActiveMenuId}
            onEditEquipment={(item) => {
              setEditingEquipment(item);
              setShowEditModal(true);
            }}
            onViewQrCode={(item) => {
              setQrData([{ name: item.name, code: item.id }]);
              setShowQrModal(true);
            }}
            onRequestDeleteEquipment={(item) => {
              setEquipmentToDelete(item);
              setShowDeleteConfirm(true);
            }}
            t={t}
          />
        )}

        {activeTab === "borrow" && (
          <EquipmentBorrowTab
            borrowContext={borrowContext}
            setBorrowContext={setBorrowContext}
            userProfile={userProfile}
            equipment={equipment}
            selectedItemForAction={selectedItemForAction}
            setSelectedItemForAction={setSelectedItemForAction}
            isLocked={isLocked}
            onBorrow={handleBorrow}
            t={t}
          />
        )}

        {activeTab === "return" && (
          <EquipmentReturnTab
            returnContext={returnContext}
            setReturnContext={setReturnContext}
            userProfile={userProfile}
            equipment={equipment}
            selectedItemForAction={selectedItemForAction}
            setSelectedItemForAction={setSelectedItemForAction}
            isLocked={isLocked}
            onReturn={handleReturn}
            t={t}
          />
        )}

        {activeTab === "qr-scan" && (
          <EquipmentQrScanTab
            borrowContext={borrowContext}
            setBorrowContext={setBorrowContext}
            userUid={user?.uid}
            userProfile={userProfile}
            scannedItem={scannedItem}
            onBorrow={handleBorrow}
            onGoToReturn={(item) => {
              setSelectedItemForAction(item);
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
            extendContext={extendContext}
            setExtendContext={setExtendContext}
            userProfile={userProfile}
            equipment={equipment}
            records={records}
            isLocked={isLocked}
            onExtend={handleExtend}
            t={t}
          />
        )}

        {activeTab === "exchange" && (
          <EquipmentExchangeTab
            exchangeContext={exchangeContext}
            setExchangeContext={setExchangeContext}
            userProfile={userProfile}
            exchangeOriginalBorrowerItems={exchangeOriginalBorrowerItems}
            selectedExchangeItems={selectedExchangeItems}
            setSelectedExchangeItems={setSelectedExchangeItems}
            isLocked={isLocked}
            onSearchExchangeItems={searchExchangeItems}
            onExchange={handleExchange}
            t={t}
          />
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
          <Suspense fallback={<LoadingFallback />}>
            <EquipmentHistoryTab
              records={records}
              hasMore={false}
              isLoading={false}
              onLoadMore={() => {}}
              formatDateTime={formatDateTime}
              t={t}
            />
          </Suspense>
        )}

        {/* Uniform Management Tab */}
        {activeTab === "uniforms" && userProfile?.role === "admin" && (
          <Suspense fallback={<LoadingFallback />}>
            <UniformVoucherTab
              uniformItems={uniformItems}
              uniformTransactionType={uniformTransactionType}
              setUniformTransactionType={setUniformTransactionType}
              uniformVoucherState={uniformVoucherState}
              setUniformVoucherState={setUniformVoucherState}
              uniformItemSearches={uniformItemSearches}
              setUniformItemSearches={setUniformItemSearches}
              users={users}
              userSearchTerm={userSearchTerm}
              setUserSearchTerm={setUserSearchTerm}
              showMemberSelectModal={showMemberSelectModal}
              setShowMemberSelectModal={setShowMemberSelectModal}
              applyUniformDefaults={applyUniformDefaults}
              onRankChange={handleRankChange}
              onGenderChange={handleGenderChange}
              onSeedInventory={seedInventory}
              onOpenUniformHistory={() => setActiveTab("uniform-history")}
              onSubmitVoucher={submitUniformVoucher}
              t={t}
            />
          </Suspense>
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
          <Suspense fallback={<LoadingFallback />}>
            <AuditLogTab
              filteredAuditLogs={filteredAuditLogs}
              auditActionFilter={auditActionFilter}
              setAuditActionFilter={setAuditActionFilter}
              auditFilterCounts={auditFilterCounts}
              currentlyBorrowedCount={getCurrentlyBorrowedItems().length}
              isSendingTelegramBorrowed={isSendingTelegramBorrowed}
              onExportBorrowedToTelegram={handleExportBorrowedListToTelegram}
              formatDateTime={formatDateTime}
              t={t}
            />
          </Suspense>
        )}

        {/* Equipment & User Modals (Lazy-loaded) */}
        {showAddModal && (
          <Suspense fallback={null}>
            <AddEquipmentModal
              newEquipment={newEquipment}
              setNewEquipment={setNewEquipment}
              onSubmit={handleAddEquipment}
              onClose={() => setShowAddModal(false)}
              t={t}
            />
          </Suspense>
        )}
        {showEditModal && editingEquipment && (
          <Suspense fallback={null}>
            <EditEquipmentModal
              editingEquipment={editingEquipment}
              setEditingEquipment={setEditingEquipment}
              editAccessoryInput={editAccessoryInput}
              setEditAccessoryInput={setEditAccessoryInput}
              onAddAccessory={addEditAccessory}
              onRemoveAccessory={removeEditAccessory}
              onSubmit={handleUpdateEquipment}
              onClose={() => {
                setShowEditModal(false);
                setEditingEquipment(null);
              }}
              t={t}
            />
          </Suspense>
        )}
        {showAddUserModal && (
          <Suspense fallback={null}>
            <AddUserModal
              newUserProfile={newUserProfile}
              setNewUserProfile={setNewUserProfile}
              onSubmit={handleAddUser}
              onClose={() => !isAddingUser && setShowAddUserModal(false)}
              isSubmitting={isAddingUser}
              t={t}
            />
          </Suspense>
        )}
        {showEditUserModal && editingUser && (
          <Suspense fallback={null}>
            <EditUserModal
              editingUser={editingUser}
              setEditingUser={setEditingUser}
              onSubmit={handleUpdateUser}
              onClose={() => {
                setShowEditUserModal(false);
                setEditingUser(null);
              }}
              t={t}
            />
          </Suspense>
        )}
        {showBulkPasswordModal && (
          <Suspense fallback={null}>
            <BulkPasswordModal
              users={users}
              selectedBulkUserIds={selectedBulkUserIds}
              setSelectedBulkUserIds={setSelectedBulkUserIds}
              isLocked={isLocked}
              onConfirm={confirmBulkPasswordUpdate}
              onClose={() => setShowBulkPasswordModal(false)}
              t={t}
            />
          </Suspense>
        )}
        {showQrModal && qrData.length > 0 && (
          <Suspense fallback={null}>
            <QrCodeModal
              qrData={qrData}
              onPrint={handlePrintQr}
              onClose={() => {
                setShowQrModal(false);
                setQrData([]);
              }}
              t={t}
            />
          </Suspense>
        )}
        {showDeleteConfirm && equipmentToDelete && (
          <Suspense fallback={null}>
            <DeleteEquipmentModal
              equipmentToDelete={equipmentToDelete}
              onConfirm={confirmDeleteEquipment}
              onClose={() => {
                setShowDeleteConfirm(false);
                setEquipmentToDelete(null);
              }}
              t={t}
            />
          </Suspense>
        )}
        {showImportConfirm && pendingImport && (
          <Suspense fallback={null}>
            <ImportConfirmModal
              pendingImport={pendingImport}
              onImportAll={() => executeImport(pendingImport.toAdd, pendingImport.toUpdate)}
              onImportNewOnly={() => executeImport(pendingImport.toAdd, [])}
              onClose={() => {
                setShowImportConfirm(false);
                setPendingImport(null);
              }}
              t={t}
            />
          </Suspense>
        )}
        {showDeleteRecordConfirm && recordToDelete && (
          <Suspense fallback={null}>
            <DeleteRecordModal
              recordToDelete={recordToDelete}
              formatDateTime={formatDateTime}
              onConfirm={confirmDeleteRecord}
              onClose={() => {
                setShowDeleteRecordConfirm(false);
                setRecordToDelete(null);
              }}
              t={t}
            />
          </Suspense>
        )}
        {showDeleteUserConfirm && userToDelete && (
          <Suspense fallback={null}>
            <ToggleUserStatusModal
              userToDelete={userToDelete}
              onConfirm={confirmToggleUserStatus}
              onClose={() => {
                setShowDeleteUserConfirm(false);
                setUserToDelete(null);
              }}
              t={t}
            />
          </Suspense>
        )}
        {showAmendPasswordModal && amendPasswordUser && (
          <Suspense fallback={null}>
            <AmendPasswordModal
              amendPasswordUser={amendPasswordUser}
              isAmendingPassword={isAmendingPassword}
              onConfirm={() => void confirmAmendUserPassword({ preventDefault() {} } as React.FormEvent)}
              onClose={() => {
                setShowAmendPasswordModal(false);
                setAmendPasswordUser(null);
              }}
              t={t}
            />
          </Suspense>
        )}
        {showFirstTimePasswordModal && (
          <Suspense fallback={null}>
            <FirstTimePasswordModal
              firstTimePassword={firstTimePassword}
              setFirstTimePassword={setFirstTimePassword}
              isRegisteringFirstTime={isRegisteringFirstTime}
              onSubmit={handleFirstTimeRegister}
              onClose={() => {
                setShowFirstTimePasswordModal(false);
                setFirstTimePassword("");
              }}
              t={t}
            />
          </Suspense>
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
