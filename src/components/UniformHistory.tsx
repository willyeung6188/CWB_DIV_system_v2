import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import {
  History,
  Search,
  FileSpreadsheet,
  FileDown,
  CheckCircle2,
  AlertCircle,
  Plus,
  ArrowRightLeft,
  RotateCcw,
  Clock,
  Printer,
  FileText,
  Users,
  ClipboardList,
  LayoutGrid,
  Table2,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  PackageCheck,
  UserMinus,
  FilterX,
  Info,
} from "lucide-react";
import { format } from "date-fns";
import { UniformItem, UniformRecord } from "../types";
import { cn } from "../lib/utils";
import { exportRowsToExcel } from "../lib/excelExport";
import {
  buildMemberUniformSummaries,
  buildPendingLoanedEntries,
  buildPendingProcurementSummary,
  MemberUniformSummary,
} from "../utils/uniformHoldings";
import { parseSafeDate } from "../utils/uniformPdfTemplates";

interface PrefillRestockPayload {
  record: UniformRecord;
  itemId: string;
  itemName: string;
  size?: string;
  pendingOffset: number;
  loanedOffset: number;
}

interface UniformHistoryProps {
  uniformRecords: UniformRecord[];
  uniformItems: UniformItem[];
  uniformHistorySearch: string;
  setUniformHistorySearch: (val: string) => void;
  quickActionResult: { type: "success" | "error" | "info"; message: string } | null;
  formatDateTime: (date: any) => string;
  setSelectedUniformRecord: (record: UniformRecord) => void;
  setPicSignatureData: (val: string | null) => void;
  setMemberSignatureData: (val: string | null) => void;
  setShowSignatureModal: (val: boolean) => void;
  handleReverseUniformRecord: (record: UniformRecord) => void;
  handleExportSingleRecordPDF: (
    record: UniformRecord,
    picSig?: string,
    memberSig?: string,
  ) => void;
  handleExportMemberHistoryPDF?: (
    record: UniformRecord,
    picSig?: string,
    memberSig?: string,
  ) => void;
  handleDownloadMemberHistoryPDF?: (
    record: UniformRecord,
    picSig?: string,
    memberSig?: string,
  ) => void;
  handlePrefillRestockFromHistory?: (payload: PrefillRestockPayload) => void;
  handlePrefillDischargeReturn?: (summary: MemberUniformSummary) => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

type SubTab = "history" | "holdings" | "tracking";
type HistoryTypeFilter =
  | "all"
  | "issue"
  | "exchange"
  | "return"
  | "restock"
  | "reversal"
  | "backorder";
type ViewMode = "cards" | "table";
type PageSizeOption = 20 | 50 | "all";
type HoldingsSort = "latest" | "memberNo" | "pendingLoaned";
type TrackingFilter = "all" | "pending" | "loaned";

const getTransactionLabel = (
  type: UniformRecord["transactionType"],
  t: (key: string) => string,
) => {
  switch (type) {
    case "issue":
      return t("issue_label");
    case "exchange":
      return t("exchange_label");
    case "return":
      return t("return_label");
    case "reversal":
      return t("reversal_label");
    case "restock":
      return t("restock_label");
    default:
      return t("backorder_label");
  }
};

const UniformHistory: React.FC<UniformHistoryProps> = ({
  uniformRecords,
  uniformItems,
  uniformHistorySearch,
  setUniformHistorySearch,
  quickActionResult,
  formatDateTime,
  setSelectedUniformRecord,
  setPicSignatureData,
  setMemberSignatureData,
  setShowSignatureModal,
  handleReverseUniformRecord,
  handleExportSingleRecordPDF,
  handleExportMemberHistoryPDF,
  handleDownloadMemberHistoryPDF,
  handlePrefillRestockFromHistory,
  handlePrefillDischargeReturn,
  t,
}) => {
  const [subTab, setSubTab] = useState<SubTab>("history");

  // Feature 1 & 5: History filters, view mode & pagination
  const [typeFilter, setTypeFilter] = useState<HistoryTypeFilter>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [hideReversed, setHideReversed] = useState(false);
  const [onlyPendingOrLoaned, setOnlyPendingOrLoaned] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("cards");
  const [pageSize, setPageSize] = useState<PageSizeOption>(20);
  const [currentPage, setCurrentPage] = useState(1);

  // Feature 2: Member holdings state
  const [holdingsSearch, setHoldingsSearch] = useState("");
  const [holdingsSort, setHoldingsSort] = useState<HoldingsSort>("latest");
  const [expandedMembers, setExpandedMembers] = useState<Record<string, boolean>>({});

  // Feature 3: Tracking state
  const [trackingFilter, setTrackingFilter] = useState<TrackingFilter>("all");
  const [trackingSearch, setTrackingSearch] = useState("");

  // Shared derived summaries
  const memberSummaries = useMemo(
    () => buildMemberUniformSummaries(uniformRecords, uniformItems),
    [uniformRecords, uniformItems],
  );

  const procurementRows = useMemo(
    () => buildPendingProcurementSummary(memberSummaries),
    [memberSummaries],
  );

  const pendingLoanedEntries = useMemo(
    () => buildPendingLoanedEntries(memberSummaries),
    [memberSummaries],
  );

  // Top KPI statistics
  const kpiStats = useMemo(() => {
    const activeRecordsCount = uniformRecords.filter(
      (r) => !r.isReversed && r.transactionType !== "reversal",
    ).length;

    const membersWithHoldingsCount = memberSummaries.filter(
      (m) => m.holdings.length > 0,
    ).length;

    let totalPendingQty = 0;
    let pendingMembersCount = 0;
    let totalLoanedQty = 0;
    let loanedMembersCount = 0;

    memberSummaries.forEach((m) => {
      if (m.totalPendingQty > 0) {
        totalPendingQty += m.totalPendingQty;
        pendingMembersCount += 1;
      }
      if (m.totalLoanedQty > 0) {
        totalLoanedQty += m.totalLoanedQty;
        loanedMembersCount += 1;
      }
    });

    return {
      activeRecordsCount,
      membersWithHoldingsCount,
      totalPendingQty,
      pendingMembersCount,
      totalLoanedQty,
      loanedMembersCount,
    };
  }, [uniformRecords, memberSummaries]);

  // Filtered History Records
  const filteredRecords = useMemo(() => {
    const q = (uniformHistorySearch || "").trim().toLowerCase();
    const fromTime = dateFrom
      ? new Date(`${dateFrom}T00:00:00`).getTime()
      : null;
    const toTime = dateTo
      ? new Date(`${dateTo}T23:59:59.999`).getTime()
      : null;

    return uniformRecords.filter((record) => {
      if (typeFilter !== "all" && record.transactionType !== typeFilter) {
        return false;
      }
      if (hideReversed && (record.isReversed || record.transactionType === "reversal")) {
        return false;
      }
      if (onlyPendingOrLoaned) {
        const hasPendingOrLoaned = (record.items || []).some(
          (item) =>
            (Number(item.secondaryQuantity) || 0) !== 0 ||
            (Number(item.loanedQuantity) || 0) !== 0,
        );
        if (!hasPendingOrLoaned) return false;
      }
      if (fromTime !== null || toTime !== null) {
        const recMs = parseSafeDate(record.timestamp)?.getTime();
        if (recMs === undefined) return false;
        if (fromTime !== null && recMs < fromTime) return false;
        if (toTime !== null && recMs > toTime) return false;
      }
      if (q) {
        const matchHeader =
          (record.userName || "").toLowerCase().includes(q) ||
          (record.userMemberNo || "").toLowerCase().includes(q) ||
          (record.userRank || "").toLowerCase().includes(q) ||
          (record.remarks || "").toLowerCase().includes(q);
        const matchItem = (record.items || []).some(
          (item) =>
            (item.itemName || "").toLowerCase().includes(q) ||
            (item.size || "").toLowerCase().includes(q) ||
            (item.remarks || "").toLowerCase().includes(q),
        );
        if (!matchHeader && !matchItem) return false;
      }
      return true;
    });
  }, [
    uniformRecords,
    uniformHistorySearch,
    typeFilter,
    dateFrom,
    dateTo,
    hideReversed,
    onlyPendingOrLoaned,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    uniformHistorySearch,
    typeFilter,
    dateFrom,
    dateTo,
    hideReversed,
    onlyPendingOrLoaned,
    pageSize,
  ]);

  const totalPages =
    pageSize === "all"
      ? 1
      : Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const paginatedRecords = useMemo(() => {
    if (pageSize === "all") return filteredRecords;
    const startIdx = (safeCurrentPage - 1) * pageSize;
    return filteredRecords.slice(startIdx, startIdx + pageSize);
  }, [filteredRecords, pageSize, safeCurrentPage]);

  const rangeStart =
    filteredRecords.length === 0
      ? 0
      : pageSize === "all"
        ? 1
        : (safeCurrentPage - 1) * pageSize + 1;
  const rangeEnd =
    pageSize === "all"
      ? filteredRecords.length
      : Math.min(filteredRecords.length, safeCurrentPage * pageSize);

  const hasActiveHistoryFilters =
    Boolean(uniformHistorySearch) ||
    typeFilter !== "all" ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    hideReversed ||
    onlyPendingOrLoaned;

  const resetHistoryFilters = () => {
    setUniformHistorySearch("");
    setTypeFilter("all");
    setDateFrom("");
    setDateTo("");
    setHideReversed(false);
    setOnlyPendingOrLoaned(false);
  };

  // Filtered & Sorted Member Holdings
  const filteredMemberSummaries = useMemo(() => {
    const q = holdingsSearch.trim().toLowerCase();
    const list = memberSummaries.filter((m) => {
      if (!q) return true;
      const matchMember =
        m.userName.toLowerCase().includes(q) ||
        m.userMemberNo.toLowerCase().includes(q) ||
        m.userRank.toLowerCase().includes(q);
      const matchHolding = m.holdings.some(
        (h) =>
          h.itemName.toLowerCase().includes(q) ||
          h.displaySize.toLowerCase().includes(q),
      );
      return matchMember || matchHolding;
    });

    const sorted = [...list];
    if (holdingsSort === "memberNo") {
      sorted.sort((a, b) =>
        (a.userMemberNo || "").localeCompare(b.userMemberNo || "", undefined, {
          numeric: true,
        }),
      );
    } else if (holdingsSort === "pendingLoaned") {
      sorted.sort((a, b) => {
        const scoreA = a.totalPendingQty * 1000 + a.totalLoanedQty;
        const scoreB = b.totalPendingQty * 1000 + b.totalLoanedQty;
        if (scoreB !== scoreA) return scoreB - scoreA;
        return b.latestTimestampMs - a.latestTimestampMs;
      });
    } else {
      sorted.sort((a, b) => b.latestTimestampMs - a.latestTimestampMs);
    }
    return sorted;
  }, [memberSummaries, holdingsSearch, holdingsSort]);

  // Filtered Pending / Loaned Tracking Entries
  const filteredTrackingEntries = useMemo(() => {
    const q = trackingSearch.trim().toLowerCase();
    return pendingLoanedEntries.filter((entry) => {
      if (trackingFilter === "pending" && entry.holding.pendingQty <= 0) {
        return false;
      }
      if (trackingFilter === "loaned" && entry.holding.loanedQty <= 0) {
        return false;
      }
      if (q) {
        const match =
          entry.member.userName.toLowerCase().includes(q) ||
          entry.member.userMemberNo.toLowerCase().includes(q) ||
          entry.member.userRank.toLowerCase().includes(q) ||
          entry.holding.itemName.toLowerCase().includes(q) ||
          entry.holding.displaySize.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [pendingLoanedEntries, trackingFilter, trackingSearch]);

  // Exports
  const handleExportUniformHistoryExcel = async () => {
    const data = filteredRecords.flatMap((record) =>
      record.items.map((item) => ({
        [t("timestamp")]: formatDateTime(record.timestamp),
        [t("member_name")]: record.userName,
        [t("member_no")]: record.userMemberNo,
        [t("rank")]: record.userRank,
        [t("category")]: getTransactionLabel(record.transactionType, t),
        [t("item_name")]: item.itemName,
        [t("size")]: item.size || "-",
        [t("quantity")]: item.quantity,
        [t("pending_label")]: item.secondaryQuantity || 0,
        [t("loaned_label")]: item.loanedQuantity || 0,
        [t("action_label")]:
          item.exchangeType === "return" ? t("return_action") : t("issue_action"),
        [t("remarks_label")]: item.remarks || record.remarks || "",
      })),
    );

    await exportRowsToExcel(
      data,
      "Uniform History",
      `${t("export_uniform_filename")}_${format(new Date(), "yyyyMMdd")}.xlsx`,
    );
  };

  const handleExportUniformHistoryPDF = async () => {
    const { printAllUniformRecordsReport } = await import(
      "../utils/uniformPdfTemplates"
    );
    await printAllUniformRecordsReport(filteredRecords, t);
  };

  const handleExportMemberHoldingsExcel = async () => {
    const rows = filteredMemberSummaries.flatMap((m) =>
      m.holdings.map((h) => ({
        [t("member_name")]: m.userName,
        [t("member_no")]: m.userMemberNo,
        [t("rank")]: m.userRank,
        [t("gender_label")]: m.userGender,
        [t("item_name")]: h.itemName,
        [t("size")]: h.displaySize,
        [t("uh_holding_gross_qty")]: h.quantity,
        [t("uh_member_net_qty")]: h.netQty,
        [t("uh_member_pending_qty")]: h.pendingQty,
        [t("uh_member_loaned_qty")]: h.loanedQty,
        [t("uh_non_returnable_badge")]: h.nonReturnable ? "Yes" : "No",
      })),
    );
    await exportRowsToExcel(
      rows,
      "Member Holdings",
      `隊員制服持有總覽_${format(new Date(), "yyyyMMdd")}.xlsx`,
    );
  };

  const handleExportProcurementExcel = async () => {
    const rows = procurementRows.map((row) => ({
      [t("item_name")]: row.itemName,
      [t("size")]: row.displaySize,
      [t("uh_total_pending_order")]: row.totalPendingQty,
      [t("uh_affected_members")]: row.memberCount,
      [t("member_info_label")]: row.members
        .map(
          (m) =>
            `${m.userRank ? `[${m.userRank}] ` : ""}${m.userName}${m.userMemberNo ? ` (${m.userMemberNo})` : ""} x${m.qty}`,
        )
        .join(", "),
    }));
    await exportRowsToExcel(
      rows,
      "Procurement Summary",
      `制服待後補訂貨彙總_${format(new Date(), "yyyyMMdd")}.xlsx`,
    );
  };

  const handleExportTrackingExcel = async () => {
    const rows = filteredTrackingEntries.map((entry) => ({
      [t("member_name")]: entry.member.userName,
      [t("member_no")]: entry.member.userMemberNo,
      [t("rank")]: entry.member.userRank,
      [t("item_name")]: entry.holding.itemName,
      [t("size")]: entry.holding.displaySize,
      [t("uh_member_pending_qty")]: entry.holding.pendingQty,
      [t("uh_member_loaned_qty")]: entry.holding.loanedQty,
    }));
    await exportRowsToExcel(
      rows,
      "Pending Loaned",
      `制服後補及隊借出明細_${format(new Date(), "yyyyMMdd")}.xlsx`,
    );
  };

  const openSignModal = (record: UniformRecord) => {
    setSelectedUniformRecord(record);
    setPicSignatureData(null);
    setMemberSignatureData(null);
    setShowSignatureModal(true);
  };

  const toggleExpandMember = (memberKey: string) => {
    setExpandedMembers((prev) => ({
      ...prev,
      [memberKey]: !prev[memberKey],
    }));
  };

  const typeFilterOptions: HistoryTypeFilter[] = [
    "all",
    "issue",
    "exchange",
    "return",
    "restock",
    "reversal",
    "backorder",
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-in fade-in duration-500 pb-20">
      {/* Banner Feedback */}
      {quickActionResult && (
        <div
          className={cn(
            "p-5 rounded-3xl border-2 flex items-center gap-4 animate-in fade-in slide-in-from-top-4 duration-300",
            quickActionResult.type === "success"
              ? "bg-green-50 border-green-200 text-green-700"
              : quickActionResult.type === "info"
                ? "bg-blue-50 border-blue-200 text-blue-800"
                : "bg-red-50 border-red-200 text-red-700",
          )}
        >
          {quickActionResult.type === "success" ? (
            <CheckCircle2 size={24} className="shrink-0" />
          ) : quickActionResult.type === "info" ? (
            <Info size={24} className="shrink-0" />
          ) : (
            <AlertCircle size={24} className="shrink-0" />
          )}
          <p className="font-bold text-sm">{quickActionResult.message}</p>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-purple-50 rounded-2xl flex items-center justify-center text-purple-600 shrink-0">
            <History size={24} />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-black tracking-tight">
              {t("nav_uniform_records")}
            </h1>
            <p className="text-xs font-mono font-bold opacity-40 uppercase tracking-widest">
              {t("history_report_title")}
            </p>
          </div>
        </div>
      </div>

      {/* KPI Summary Cards (Feature 5) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <button
          type="button"
          onClick={() => setSubTab("history")}
          className={cn(
            "text-left p-4 md:p-5 rounded-3xl border bg-white shadow-sm transition-all hover:shadow-md",
            subTab === "history"
              ? "border-purple-300 ring-2 ring-purple-100"
              : "border-gray-100",
          )}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
              {t("uh_kpi_active_records")}
            </span>
            <History size={16} className="text-purple-500" />
          </div>
          <div className="text-2xl md:text-3xl font-black text-[#141414] tabular-nums">
            {kpiStats.activeRecordsCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSubTab("holdings")}
          className={cn(
            "text-left p-4 md:p-5 rounded-3xl border bg-white shadow-sm transition-all hover:shadow-md",
            subTab === "holdings"
              ? "border-blue-300 ring-2 ring-blue-100"
              : "border-gray-100",
          )}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
              {t("uh_kpi_members_with_holdings")}
            </span>
            <Users size={16} className="text-blue-500" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl md:text-3xl font-black text-[#141414] tabular-nums">
              {kpiStats.membersWithHoldingsCount}
            </span>
            <span className="text-xs font-bold text-gray-400">
              {t("uh_kpi_members_unit")}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setTrackingFilter("pending");
            setSubTab("tracking");
          }}
          className={cn(
            "text-left p-4 md:p-5 rounded-3xl border bg-white shadow-sm transition-all hover:shadow-md",
            subTab === "tracking" && trackingFilter === "pending"
              ? "border-amber-300 ring-2 ring-amber-100"
              : "border-gray-100",
          )}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
              {t("uh_kpi_total_pending")}
            </span>
            <Clock size={16} className="text-amber-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl md:text-3xl font-black text-amber-600 tabular-nums">
              {kpiStats.totalPendingQty}
            </span>
            <span className="text-xs font-bold text-gray-400">
              ({kpiStats.pendingMembersCount} {t("uh_kpi_members_unit")})
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setTrackingFilter("loaned");
            setSubTab("tracking");
          }}
          className={cn(
            "text-left p-4 md:p-5 rounded-3xl border bg-white shadow-sm transition-all hover:shadow-md",
            subTab === "tracking" && trackingFilter === "loaned"
              ? "border-indigo-300 ring-2 ring-indigo-100"
              : "border-gray-100",
          )}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
              {t("uh_kpi_total_loaned")}
            </span>
            <PackageCheck size={16} className="text-indigo-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl md:text-3xl font-black text-indigo-600 tabular-nums">
              {kpiStats.totalLoanedQty}
            </span>
            <span className="text-xs font-bold text-gray-400">
              ({kpiStats.loanedMembersCount} {t("uh_kpi_members_unit")})
            </span>
          </div>
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2 bg-gray-100/80 p-1.5 rounded-2xl w-fit border border-gray-200/60">
        <button
          type="button"
          onClick={() => setSubTab("history")}
          className={cn(
            "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs md:text-sm font-black transition-all",
            subTab === "history"
              ? "bg-white text-[#141414] shadow-sm"
              : "text-gray-500 hover:text-[#141414]",
          )}
        >
          <History size={16} />
          <span>{t("uh_tab_history")}</span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 tabular-nums">
            {uniformRecords.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("holdings")}
          className={cn(
            "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs md:text-sm font-black transition-all",
            subTab === "holdings"
              ? "bg-white text-[#141414] shadow-sm"
              : "text-gray-500 hover:text-[#141414]",
          )}
        >
          <Users size={16} />
          <span>{t("uh_tab_holdings")}</span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 tabular-nums">
            {memberSummaries.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("tracking")}
          className={cn(
            "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs md:text-sm font-black transition-all",
            subTab === "tracking"
              ? "bg-white text-[#141414] shadow-sm"
              : "text-gray-500 hover:text-[#141414]",
          )}
        >
          <ClipboardList size={16} />
          <span>{t("uh_tab_tracking")}</span>
          <span
            className={cn(
              "text-[10px] px-2 py-0.5 rounded-full tabular-nums",
              pendingLoanedEntries.length > 0
                ? "bg-amber-100 text-amber-800"
                : "bg-gray-100 text-gray-500",
            )}
          >
            {pendingLoanedEntries.length}
          </span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* SUB-TAB 1: TRANSACTION HISTORY (Features 1 & 5)                   */}
      {/* ================================================================= */}
      {subTab === "history" && (
        <div className="space-y-5">
          {/* Search + Export + Filter Panel */}
          <div className="bg-white rounded-[28px] border border-gray-100 p-5 md:p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-grow">
                <Search
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"
                  size={18}
                />
                <input
                  type="text"
                  placeholder={t("uh_search_extended_placeholder")}
                  value={uniformHistorySearch || ""}
                  onChange={(e) => setUniformHistorySearch(e.target.value)}
                  className="w-full bg-gray-50 border-2 border-gray-100 focus:bg-white focus:border-purple-500 rounded-2xl pl-11 pr-4 py-2.5 text-sm font-bold transition-all outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportUniformHistoryExcel}
                  disabled={filteredRecords.length === 0}
                  className="flex items-center gap-2 px-4 py-2.5 bg-green-600 text-white rounded-2xl text-xs md:text-sm font-bold shadow-sm hover:bg-green-700 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <FileSpreadsheet size={16} />
                  <span>{t("export_excel")}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportUniformHistoryPDF}
                  disabled={filteredRecords.length === 0}
                  className="flex items-center gap-2 px-4 py-2.5 bg-[#141414] text-white rounded-2xl text-xs md:text-sm font-bold shadow-sm hover:bg-[#333] transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <FileDown size={16} />
                  <span>{t("export_pdf_all")}</span>
                </button>
              </div>
            </div>

            {/* Transaction Type Pills */}
            <div className="flex flex-wrap gap-1.5">
              {typeFilterOptions.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setTypeFilter(opt)}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-black transition-all border",
                    typeFilter === opt
                      ? "bg-[#141414] text-white border-[#141414]"
                      : "bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100",
                  )}
                >
                  {opt === "all"
                    ? t("uh_filter_all_types")
                    : getTransactionLabel(opt, t)}
                </button>
              ))}
            </div>

            {/* Date Range + Toggles + View Switch */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-gray-100">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-500">
                  <span>{t("uh_filter_date_from")}</span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="bg-gray-50 border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#141414] outline-none focus:border-purple-500"
                  />
                </div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-500">
                  <span>{t("uh_filter_date_to")}</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="bg-gray-50 border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#141414] outline-none focus:border-purple-500"
                  />
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 bg-gray-50 border border-gray-200 px-3 py-1.5 rounded-xl cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={hideReversed}
                    onChange={(e) => setHideReversed(e.target.checked)}
                    className="rounded border-gray-300 text-purple-600 focus:ring-purple-500"
                  />
                  <span>{t("uh_filter_hide_reversed")}</span>
                </label>

                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 bg-gray-50 border border-gray-200 px-3 py-1.5 rounded-xl cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onlyPendingOrLoaned}
                    onChange={(e) => setOnlyPendingOrLoaned(e.target.checked)}
                    className="rounded border-gray-300 text-purple-600 focus:ring-purple-500"
                  />
                  <span>{t("uh_filter_only_pending_loaned")}</span>
                </label>

                {hasActiveHistoryFilters && (
                  <button
                    type="button"
                    onClick={resetHistoryFilters}
                    className="inline-flex items-center gap-1 text-xs font-black text-red-600 hover:bg-red-50 px-2.5 py-1.5 rounded-xl transition-all"
                  >
                    <FilterX size={14} />
                    <span>{t("uh_filter_reset")}</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 self-start lg:self-auto">
                <div className="inline-flex bg-gray-100 p-1 rounded-xl border border-gray-200">
                  <button
                    type="button"
                    onClick={() => setViewMode("cards")}
                    className={cn(
                      "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all",
                      viewMode === "cards"
                        ? "bg-white text-[#141414] shadow-xs"
                        : "text-gray-500 hover:text-[#141414]",
                    )}
                    title={t("uh_view_cards")}
                  >
                    <LayoutGrid size={14} />
                    <span className="hidden sm:inline">{t("uh_view_cards")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("table")}
                    className={cn(
                      "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all",
                      viewMode === "table"
                        ? "bg-white text-[#141414] shadow-xs"
                        : "text-gray-500 hover:text-[#141414]",
                    )}
                    title={t("uh_view_table")}
                  >
                    <Table2 size={14} />
                    <span className="hidden sm:inline">{t("uh_view_table")}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Empty States */}
          {uniformRecords.length === 0 ? (
            <div className="py-32 text-center bg-white rounded-[40px] border-2 border-dashed border-gray-100">
              <History size={56} className="mx-auto text-gray-200 mb-4" />
              <p className="text-gray-400 text-lg font-black uppercase tracking-widest">
                {t("no_records_found")}
              </p>
              <p className="text-gray-400 font-bold text-sm mt-2">
                {t("no_uniform_records")}
              </p>
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="py-20 text-center bg-white rounded-[32px] border border-dashed border-gray-200">
              <FilterX size={40} className="mx-auto text-gray-300 mb-3" />
              <p className="text-gray-500 font-bold text-sm">
                {t("uh_no_filtered_records")}
              </p>
              <button
                type="button"
                onClick={resetHistoryFilters}
                className="mt-4 px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-black text-[#141414] transition-all"
              >
                {t("uh_filter_reset")}
              </button>
            </div>
          ) : viewMode === "cards" ? (
            <div className="space-y-4">
              {paginatedRecords.map((record, rIdx) => (
                <div
                  key={record.id || `uniform-rec-${rIdx}`}
                  className="p-6 md:p-8 rounded-[32px] border border-gray-100 bg-white shadow-[0px_20px_50px_rgba(0,0,0,0.02)] hover:shadow-[0px_20px_50px_rgba(0,0,0,0.05)] transition-all group overflow-hidden relative"
                >
                  <div
                    className="absolute top-0 left-0 w-2 h-full transition-all group-hover:w-3"
                    style={{
                      backgroundColor:
                        record.transactionType === "issue"
                          ? "#10b981"
                          : record.transactionType === "reversal"
                            ? "#f59e0b"
                            : record.transactionType === "exchange"
                              ? "#3b82f6"
                              : record.transactionType === "return"
                                ? "#ef4444"
                                : "#f59e0b",
                    }}
                  />

                  <div className="flex flex-col md:flex-row justify-between gap-6">
                    <div className="flex items-start gap-5">
                      <div
                        className={cn(
                          "w-14 h-14 md:w-16 md:h-16 rounded-2xl flex items-center justify-center shrink-0 shadow-sm",
                          record.transactionType === "issue"
                            ? "bg-green-50 text-green-600"
                            : record.transactionType === "reversal"
                              ? "bg-amber-50 text-amber-600"
                              : record.transactionType === "exchange"
                                ? "bg-blue-50 text-blue-600"
                                : record.transactionType === "return"
                                  ? "bg-red-50 text-red-600"
                                  : "bg-amber-50 text-amber-600",
                        )}
                      >
                        {record.transactionType === "issue" ? (
                          <Plus size={28} />
                        ) : record.transactionType === "exchange" ? (
                          <ArrowRightLeft size={28} />
                        ) : record.transactionType === "return" ||
                          record.transactionType === "reversal" ? (
                          <RotateCcw size={28} />
                        ) : (
                          <Clock size={28} />
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2 mb-2">
                          <span
                            className={cn(
                              "text-xs font-black uppercase tracking-widest px-3 py-1 rounded-full",
                              record.transactionType === "issue"
                                ? "bg-green-100 text-green-700"
                                : record.transactionType === "exchange"
                                  ? "bg-blue-100 text-blue-700"
                                  : record.transactionType === "return"
                                    ? "bg-red-100 text-red-700"
                                    : record.transactionType === "reversal"
                                      ? "bg-amber-100 text-amber-900"
                                      : "bg-amber-100 text-amber-700",
                            )}
                          >
                            {getTransactionLabel(record.transactionType, t)}
                          </span>
                          {record.isReversed && (
                            <span className="text-xs font-black uppercase tracking-widest px-3 py-1 rounded-full bg-gray-100 text-gray-500">
                              {t("reversed_tag")}
                            </span>
                          )}
                          <span className="text-xs font-mono font-bold text-gray-400">
                            {formatDateTime(record.timestamp)}
                          </span>
                        </div>
                        <h4 className="text-xl md:text-2xl font-black text-[#141414] mb-1">
                          {record.userName}
                        </h4>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-gray-400">
                          <span className="bg-gray-100 px-2 py-0.5 rounded-md">
                            {(record.userRank || "").toUpperCase()}
                          </span>
                          <span>•</span>
                          <span>{record.userMemberNo}</span>
                          {record.userGender && (
                            <>
                              <span>•</span>
                              <span>{record.userGender}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col md:items-end justify-between gap-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleExportSingleRecordPDF(record)}
                          className="flex items-center gap-1.5 px-3 py-1.5 md:py-2 bg-blue-50 text-blue-800 rounded-xl text-xs md:text-sm font-black hover:bg-blue-100 transition-all border border-blue-200 shadow-sm"
                          title={t("print_single_voucher")}
                        >
                          <Printer size={14} className="text-blue-600" />
                          <span>{t("print_single_voucher_short")}</span>
                        </button>

                        {handleExportMemberHistoryPDF && (
                          <button
                            type="button"
                            onClick={() => handleExportMemberHistoryPDF(record)}
                            className="flex items-center gap-1.5 px-3 py-1.5 md:py-2 bg-amber-50 text-amber-900 rounded-xl text-xs md:text-sm font-black hover:bg-amber-100 transition-all border border-amber-200 shadow-sm"
                            title={t("print_member_history")}
                          >
                            <History size={14} className="text-amber-700" />
                            <span>{t("print_member_history_short")}</span>
                          </button>
                        )}

                        {handleDownloadMemberHistoryPDF && (
                          <button
                            type="button"
                            onClick={() => handleDownloadMemberHistoryPDF(record)}
                            className="flex items-center gap-1.5 px-3 py-1.5 md:py-2 bg-emerald-50 text-emerald-800 rounded-xl text-xs md:text-sm font-black hover:bg-emerald-100 transition-all border border-emerald-200 shadow-sm"
                            title={t("download_member_history_pdf")}
                          >
                            <FileDown size={14} className="text-emerald-700" />
                            <span>{t("download_member_history_pdf")}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openSignModal(record)}
                          className="flex items-center gap-1.5 px-3 py-1.5 md:py-2 bg-purple-50 text-purple-800 rounded-xl text-xs md:text-sm font-black hover:bg-purple-100 transition-all border border-purple-200 shadow-sm"
                          title={t("sign_and_voucher")}
                        >
                          <FileText size={14} className="text-purple-600" />
                          <span>{t("sign_and_voucher")}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleReverseUniformRecord(record)}
                          disabled={
                            record.isReversed ||
                            record.transactionType === "reversal"
                          }
                          className={cn(
                            "flex items-center gap-1.5 px-3 py-1.5 md:py-2 rounded-xl text-xs md:text-sm font-black transition-all border",
                            record.isReversed ||
                              record.transactionType === "reversal"
                              ? "bg-gray-50 text-gray-400 border-gray-100 cursor-not-allowed opacity-50"
                              : "bg-red-50 text-red-600 border-red-100 hover:bg-red-100",
                          )}
                        >
                          <RotateCcw size={14} />
                          <span>
                            {record.isReversed
                              ? t("reversed_status")
                              : t("reversal_status")}
                          </span>
                        </button>
                      </div>

                      <div className="space-y-2">
                        {(record.items || []).map((item, i) => {
                          const isRet =
                            item.exchangeType === "return" ||
                            (typeof item.quantity === "number" && item.quantity < 0);
                          const preserveSign =
                            record.transactionType === "restock" ||
                            record.transactionType === "reversal";
                          const pendingDisplay = item.secondaryQuantity
                            ? preserveSign
                              ? item.secondaryQuantity
                              : Math.abs(item.secondaryQuantity)
                            : 0;
                          const loanedDisplay = item.loanedQuantity
                            ? preserveSign
                              ? item.loanedQuantity
                              : Math.abs(item.loanedQuantity)
                            : 0;

                          return (
                            <div
                              key={
                                item.itemId
                                  ? `${record.id || "r"}-${item.itemId}-${item.exchangeType || ""}-${i}`
                                  : `${record.id || "r"}-item-${i}`
                              }
                              className="flex flex-wrap items-center gap-2 md:justify-end"
                            >
                              {record.transactionType === "exchange" && (
                                <span
                                  className={cn(
                                    "text-[9px] font-black uppercase px-2 py-0.5 rounded shadow-xs",
                                    isRet
                                      ? "bg-red-100 text-red-700 border border-red-200"
                                      : "bg-blue-100 text-blue-700 border border-blue-200",
                                  )}
                                >
                                  {isRet ? t("return_tag") : t("issue_tag")}
                                </span>
                              )}
                              <div className="text-sm font-bold text-gray-700">
                                {item.itemName}
                              </div>
                              <div
                                className={cn(
                                  "px-2 py-0.5 rounded text-xs font-black",
                                  isRet
                                    ? "bg-red-50 text-red-600 border border-red-100"
                                    : "bg-gray-100 text-[#141414]",
                                )}
                              >
                                x{Math.abs(item.quantity || 0)}
                              </div>
                              {item.size && (
                                <div className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded text-[10px] font-black">
                                  {item.size}
                                </div>
                              )}
                              {item.secondaryQuantity ? (
                                <div
                                  className={cn(
                                    "px-2 py-0.5 rounded text-[10px] font-black",
                                    preserveSign && item.secondaryQuantity < 0
                                      ? "bg-red-50 text-red-700 border border-red-200"
                                      : "bg-amber-50 text-amber-700",
                                  )}
                                >
                                  {t("pending_label")}: {pendingDisplay}
                                </div>
                              ) : null}
                              {item.loanedQuantity ? (
                                <div
                                  className={cn(
                                    "px-2 py-0.5 rounded text-[10px] font-black",
                                    preserveSign && item.loanedQuantity < 0
                                      ? "bg-red-50 text-red-700 border border-red-200"
                                      : "bg-indigo-50 text-indigo-700",
                                  )}
                                >
                                  {t("loaned_label")}: {loanedDisplay}
                                </div>
                              ) : null}
                              {item.remarks && (
                                <span className="text-[10px] text-gray-400 italic">
                                  ({item.remarks})
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {record.remarks && (
                        <div className="text-xs text-gray-500 italic bg-gray-50 p-3.5 rounded-2xl border border-gray-100 w-full md:w-auto">
                          <span className="font-bold uppercase tracking-widest text-[9px] block mb-1 opacity-50">
                            {t("remarks_bilingual")}
                          </span>
                          {record.remarks}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* Compact Table View */
            <div className="bg-white rounded-[28px] border border-gray-100 shadow-sm overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[820px]">
                <thead>
                  <tr className="bg-gray-50 text-[10px] font-black uppercase tracking-wider text-gray-500 border-b border-gray-100">
                    <th className="px-4 py-3.5">{t("timestamp")}</th>
                    <th className="px-4 py-3.5">{t("category")}</th>
                    <th className="px-4 py-3.5">{t("member_info_label")}</th>
                    <th className="px-4 py-3.5">{t("header_items")}</th>
                    <th className="px-4 py-3.5">{t("remarks_label")}</th>
                    <th className="px-4 py-3.5 text-right">{t("action_label")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs">
                  {paginatedRecords.map((record, rIdx) => (
                    <tr
                      key={record.id || `tbl-rec-${rIdx}`}
                      className="hover:bg-gray-50/70 transition-colors"
                    >
                      <td className="px-4 py-3.5 font-mono font-bold text-gray-500 whitespace-nowrap align-top">
                        {formatDateTime(record.timestamp)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap align-top">
                        <div className="flex flex-col gap-1">
                          <span
                            className={cn(
                              "text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full w-fit",
                              record.transactionType === "issue"
                                ? "bg-green-100 text-green-700"
                                : record.transactionType === "exchange"
                                  ? "bg-blue-100 text-blue-700"
                                  : record.transactionType === "return"
                                    ? "bg-red-100 text-red-700"
                                    : record.transactionType === "reversal"
                                      ? "bg-amber-100 text-amber-900"
                                      : "bg-amber-100 text-amber-700",
                            )}
                          >
                            {getTransactionLabel(record.transactionType, t)}
                          </span>
                          {record.isReversed && (
                            <span className="text-[9px] font-black text-gray-400">
                              {t("reversed_tag")}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="font-black text-[#141414]">
                          {record.userName}
                        </div>
                        <div className="text-[11px] font-bold text-gray-400">
                          {(record.userRank || "").toUpperCase()} · {record.userMemberNo}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="space-y-1">
                          {(record.items || []).map((item, i) => {
                            const isRet =
                              item.exchangeType === "return" ||
                              (typeof item.quantity === "number" && item.quantity < 0);
                            const preserveSign =
                              record.transactionType === "restock" ||
                              record.transactionType === "reversal";
                            return (
                              <div key={i} className="flex flex-wrap items-center gap-1.5">
                                {record.transactionType === "exchange" && (
                                  <span
                                    className={cn(
                                      "text-[9px] font-black px-1.5 py-0.5 rounded",
                                      isRet
                                        ? "bg-red-50 text-red-600"
                                        : "bg-blue-50 text-blue-600",
                                    )}
                                  >
                                    {isRet ? t("return_action") : t("issue_action")}
                                  </span>
                                )}
                                <span className="font-bold text-gray-700">
                                  {item.itemName}
                                </span>
                                <span className="font-black text-[#141414]">
                                  x{Math.abs(item.quantity || 0)}
                                </span>
                                {item.size && (
                                  <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 rounded">
                                    {item.size}
                                  </span>
                                )}
                                {item.secondaryQuantity ? (
                                  <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 rounded">
                                    P:{preserveSign ? item.secondaryQuantity : Math.abs(item.secondaryQuantity)}
                                  </span>
                                ) : null}
                                {item.loanedQuantity ? (
                                  <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 rounded">
                                    L:{preserveSign ? item.loanedQuantity : Math.abs(item.loanedQuantity)}
                                  </span>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-gray-500 max-w-[180px] break-words align-top">
                        {record.remarks || "-"}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleExportSingleRecordPDF(record)}
                            className="p-2 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition-all"
                            title={t("print_single_voucher")}
                          >
                            <Printer size={14} />
                          </button>
                          {handleExportMemberHistoryPDF && (
                            <button
                              type="button"
                              onClick={() => handleExportMemberHistoryPDF(record)}
                              className="p-2 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100 transition-all"
                              title={t("print_member_history")}
                            >
                              <History size={14} />
                            </button>
                          )}
                          {handleDownloadMemberHistoryPDF && (
                            <button
                              type="button"
                              onClick={() => handleDownloadMemberHistoryPDF(record)}
                              className="p-2 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-all"
                              title={t("download_member_history_pdf")}
                            >
                              <FileDown size={14} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openSignModal(record)}
                            className="p-2 rounded-lg bg-purple-50 text-purple-700 hover:bg-purple-100 transition-all"
                            title={t("sign_and_voucher")}
                          >
                            <FileText size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReverseUniformRecord(record)}
                            disabled={
                              record.isReversed ||
                              record.transactionType === "reversal"
                            }
                            className={cn(
                              "p-2 rounded-lg transition-all",
                              record.isReversed ||
                                record.transactionType === "reversal"
                                ? "bg-gray-50 text-gray-300 cursor-not-allowed"
                                : "bg-red-50 text-red-600 hover:bg-red-100",
                            )}
                            title={
                              record.isReversed
                                ? t("reversed_status")
                                : t("reversal_status")
                            }
                          >
                            <RotateCcw size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Footer */}
          {filteredRecords.length > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white rounded-2xl border border-gray-100 px-5 py-3.5 shadow-sm">
              <div className="text-xs font-bold text-gray-500">
                {t("uh_showing_range", {
                  start: rangeStart,
                  end: rangeEnd,
                  total: filteredRecords.length,
                })}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-500">
                  <span>{t("uh_per_page")}</span>
                  <select
                    value={String(pageSize)}
                    onChange={(e) =>
                      setPageSize(
                        e.target.value === "all"
                          ? "all"
                          : (Number(e.target.value) as 20 | 50),
                      )
                    }
                    className="bg-gray-50 border border-gray-200 rounded-xl px-2.5 py-1 text-xs font-black text-[#141414] outline-none"
                  >
                    <option value="20">20</option>
                    <option value="50">50</option>
                    <option value="all">{t("uh_all_option")}</option>
                  </select>
                </div>

                {pageSize !== "all" && totalPages > 1 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeCurrentPage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gray-50 border border-gray-200 text-xs font-black text-[#141414] hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ChevronLeft size={14} />
                      <span>{t("uh_prev_page")}</span>
                    </button>
                    <span className="px-2 text-xs font-mono font-bold text-gray-600">
                      {safeCurrentPage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeCurrentPage >= totalPages}
                      onClick={() =>
                        setCurrentPage((p) => Math.min(totalPages, p + 1))
                      }
                      className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gray-50 border border-gray-200 text-xs font-black text-[#141414] hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <span>{t("uh_next_page")}</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 2: MEMBER HOLDINGS OVERVIEW (Features 2 & 4)              */}
      {/* ================================================================= */}
      {subTab === "holdings" && (
        <div className="space-y-5">
          <div className="bg-white rounded-[28px] border border-gray-100 p-5 md:p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-black text-[#141414]">
                  {t("uh_member_holdings_title")}
                </h2>
                <p className="text-xs font-bold text-gray-400 mt-0.5">
                  {t("uh_member_holdings_subtitle")}
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportMemberHoldingsExcel}
                disabled={filteredMemberSummaries.length === 0}
                className="flex items-center gap-2 px-4 py-2.5 bg-green-600 text-white rounded-2xl text-xs md:text-sm font-bold shadow-sm hover:bg-green-700 transition-all disabled:opacity-40 shrink-0 w-fit"
              >
                <FileSpreadsheet size={16} />
                <span>{t("uh_export_holdings_excel")}</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-grow">
                <Search
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"
                  size={18}
                />
                <input
                  type="text"
                  placeholder={t("uh_search_extended_placeholder")}
                  value={holdingsSearch}
                  onChange={(e) => setHoldingsSearch(e.target.value)}
                  className="w-full bg-gray-50 border-2 border-gray-100 focus:bg-white focus:border-blue-500 rounded-2xl pl-11 pr-4 py-2.5 text-sm font-bold outline-none transition-all"
                />
              </div>
              <select
                value={holdingsSort}
                onChange={(e) =>
                  setHoldingsSort(e.target.value as HoldingsSort)
                }
                className="bg-gray-50 border-2 border-gray-100 rounded-2xl px-4 py-2.5 text-sm font-bold text-[#141414] outline-none focus:border-blue-500"
              >
                <option value="latest">{t("uh_sort_latest")}</option>
                <option value="memberNo">{t("uh_sort_member_no")}</option>
                <option value="pendingLoaned">
                  {t("uh_sort_pending_loaned")}
                </option>
              </select>
            </div>
          </div>

          {filteredMemberSummaries.length === 0 ? (
            <div className="py-24 text-center bg-white rounded-[32px] border border-dashed border-gray-200">
              <Users size={48} className="mx-auto text-gray-200 mb-3" />
              <p className="text-gray-400 font-bold text-sm">
                {t("uh_no_member_holdings")}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredMemberSummaries.map((summary) => {
                const isExpanded = !!expandedMembers[summary.memberKey];
                return (
                  <div
                    key={summary.memberKey}
                    className="bg-white rounded-[28px] border border-gray-100 shadow-sm overflow-hidden"
                  >
                    {/* Member Header */}
                    <div className="p-5 md:p-6 border-b border-gray-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
                          <h3 className="text-xl font-black text-[#141414]">
                            {summary.userName}
                          </h3>
                          {summary.userRank && (
                            <span className="text-xs font-black bg-gray-100 text-gray-700 px-2.5 py-0.5 rounded-lg">
                              {summary.userRank}
                            </span>
                          )}
                          {summary.userMemberNo && (
                            <span className="text-xs font-mono font-bold text-gray-500">
                              #{summary.userMemberNo}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                          <span className="bg-blue-50 text-blue-700 border border-blue-100 px-2.5 py-0.5 rounded-full">
                            {t("uh_member_net_qty")}: {summary.totalNetQty}
                          </span>
                          {summary.totalPendingQty > 0 && (
                            <span className="bg-amber-50 text-amber-700 border border-amber-200 px-2.5 py-0.5 rounded-full">
                              {t("uh_member_pending_qty")}: {summary.totalPendingQty}
                            </span>
                          )}
                          {summary.totalLoanedQty > 0 && (
                            <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-0.5 rounded-full">
                              {t("uh_member_loaned_qty")}: {summary.totalLoanedQty}
                            </span>
                          )}
                          <span className="text-gray-400">
                            · {summary.records.length} records ·{" "}
                            {formatDateTime(summary.latestRecord?.timestamp)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {handleExportMemberHistoryPDF && (
                          <button
                            type="button"
                            onClick={() =>
                              handleExportMemberHistoryPDF(summary.latestRecord)
                            }
                            className="flex items-center gap-1.5 px-3 py-2 bg-amber-50 text-amber-900 rounded-xl text-xs font-black hover:bg-amber-100 border border-amber-200 transition-all"
                          >
                            <Printer size={14} />
                            <span>{t("print_member_history_short")}</span>
                          </button>
                        )}
                        {handleDownloadMemberHistoryPDF && (
                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadMemberHistoryPDF(summary.latestRecord)
                            }
                            className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-800 rounded-xl text-xs font-black hover:bg-emerald-100 border border-emerald-200 transition-all"
                          >
                            <FileDown size={14} />
                            <span>{t("download_member_history_pdf")}</span>
                          </button>
                        )}
                        {handlePrefillDischargeReturn && (
                          <button
                            type="button"
                            disabled={summary.totalReturnableNetQty === 0}
                            onClick={() => handlePrefillDischargeReturn(summary)}
                            className={cn(
                              "flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black border transition-all",
                              summary.totalReturnableNetQty === 0
                                ? "bg-gray-50 text-gray-400 border-gray-100 cursor-not-allowed opacity-50"
                                : "bg-red-50 text-red-700 border-red-200 hover:bg-red-100",
                            )}
                          >
                            <UserMinus size={14} />
                            <span>{t("uh_discharge_return_btn")}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleExpandMember(summary.memberKey)}
                          className="flex items-center gap-1.5 px-3 py-2 bg-gray-100 hover:bg-gray-200 text-[#141414] rounded-xl text-xs font-black transition-all"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp size={14} />
                              <span>{t("uh_collapse_history")}</span>
                            </>
                          ) : (
                            <>
                              <ChevronDown size={14} />
                              <span>{t("uh_expand_history")}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Holdings Table */}
                    <div className="p-5 md:p-6">
                      {summary.holdings.length === 0 ? (
                        <p className="text-xs font-bold text-gray-400 italic">
                          {t("uh_no_member_holdings")}
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse min-w-[540px]">
                            <thead>
                              <tr className="text-[10px] font-black uppercase tracking-wider text-gray-400 border-b border-gray-100">
                                <th className="pb-2.5 pr-3">{t("item_name")}</th>
                                <th className="pb-2.5 px-3 text-center">{t("size")}</th>
                                <th className="pb-2.5 px-3 text-center">{t("uh_member_net_qty")}</th>
                                <th className="pb-2.5 px-3 text-center">{t("uh_member_pending_qty")}</th>
                                <th className="pb-2.5 px-3 text-center">{t("uh_member_loaned_qty")}</th>
                                <th className="pb-2.5 pl-3 text-right">{t("action_label")}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50 text-xs">
                              {summary.holdings.map((h) => (
                                <tr
                                  key={`${summary.memberKey}-${h.itemId || h.itemName}-${h.displaySize}`}
                                >
                                  <td className="py-2.5 pr-3">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-bold text-[#141414]">
                                        {h.itemName}
                                      </span>
                                      {h.nonReturnable && (
                                        <span className="text-[10px] font-black bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">
                                          {t("uh_non_returnable_badge")}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 text-center font-mono font-bold text-gray-600">
                                    {h.displaySize}
                                  </td>
                                  <td className="py-2.5 px-3 text-center font-black text-[#141414]">
                                    {h.netQty}
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    {h.pendingQty > 0 ? (
                                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-black border border-amber-200">
                                        {h.pendingQty}
                                      </span>
                                    ) : (
                                      <span className="text-gray-300">-</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    {h.loanedQty > 0 ? (
                                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-black border border-indigo-200">
                                        {h.loanedQty}
                                      </span>
                                    ) : (
                                      <span className="text-gray-300">-</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 pl-3 text-right">
                                    {handlePrefillRestockFromHistory &&
                                      (h.pendingQty > 0 || h.loanedQty > 0) && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handlePrefillRestockFromHistory({
                                              record: summary.latestRecord,
                                              itemId: h.itemId,
                                              itemName: h.itemName,
                                              size: h.size,
                                              pendingOffset:
                                                h.pendingQty > 0
                                                  ? -h.pendingQty
                                                  : 0,
                                              loanedOffset:
                                                h.loanedQty > 0
                                                  ? -h.loanedQty
                                                  : 0,
                                            })
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-black transition-all"
                                        >
                                          <PackageCheck size={12} />
                                          <span>{t("uh_prefill_restock_btn")}</span>
                                        </button>
                                      )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    {/* Expandable Member Transaction History */}
                    {isExpanded && (
                      <div className="bg-gray-50/70 border-t border-gray-100 p-5 md:p-6 space-y-2.5">
                        <div className="text-[11px] font-black uppercase tracking-widest text-gray-400 mb-2">
                          {t("all_records_summary")} ({summary.records.length})
                        </div>
                        {summary.records.map((rec, idx) => (
                          <div
                            key={rec.id || `mrec-${idx}`}
                            className="bg-white rounded-2xl border border-gray-100 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={cn(
                                    "text-[10px] font-black uppercase px-2 py-0.5 rounded-full",
                                    rec.transactionType === "issue"
                                      ? "bg-green-100 text-green-700"
                                      : rec.transactionType === "exchange"
                                        ? "bg-blue-100 text-blue-700"
                                        : rec.transactionType === "return"
                                          ? "bg-red-100 text-red-700"
                                          : "bg-amber-100 text-amber-800",
                                  )}
                                >
                                  {getTransactionLabel(rec.transactionType, t)}
                                </span>
                                {rec.isReversed && (
                                  <span className="text-[10px] font-black bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">
                                    {t("reversed_tag")}
                                  </span>
                                )}
                                <span className="font-mono font-bold text-gray-400">
                                  {formatDateTime(rec.timestamp)}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-x-3 gap-y-1 text-gray-700 font-bold">
                                {(rec.items || []).map((item, i) => (
                                  <span key={i}>
                                    {item.itemName} x{Math.abs(item.quantity || 0)}
                                    {item.size ? ` (${item.size})` : ""}
                                    {item.secondaryQuantity
                                      ? ` [P:${item.secondaryQuantity}]`
                                      : ""}
                                    {item.loanedQuantity
                                      ? ` [L:${item.loanedQuantity}]`
                                      : ""}
                                  </span>
                                ))}
                              </div>
                              {rec.remarks && (
                                <p className="text-gray-400 italic">
                                  {rec.remarks}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleExportSingleRecordPDF(rec)}
                                className="p-2 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition-all"
                                title={t("print_single_voucher")}
                              >
                                <Printer size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => openSignModal(rec)}
                                className="p-2 rounded-lg bg-purple-50 text-purple-700 hover:bg-purple-100 transition-all"
                                title={t("sign_and_voucher")}
                              >
                                <FileText size={14} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 3: PENDING & LOANED TRACKING (Feature 3)                  */}
      {/* ================================================================= */}
      {subTab === "tracking" && (
        <div className="space-y-6">
          {/* Procurement Order Summary Card */}
          <div className="bg-white rounded-[28px] border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-5 md:p-6 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-[#141414]">
                  {t("uh_procurement_summary_title")}
                </h2>
                <p className="text-xs font-bold text-gray-400 mt-0.5">
                  {t("uh_tracking_subtitle")}
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportProcurementExcel}
                disabled={procurementRows.length === 0}
                className="flex items-center gap-2 px-4 py-2.5 bg-amber-600 text-white rounded-2xl text-xs md:text-sm font-bold shadow-sm hover:bg-amber-700 transition-all disabled:opacity-40 shrink-0 w-fit"
              >
                <FileSpreadsheet size={16} />
                <span>{t("uh_export_procurement_excel")}</span>
              </button>
            </div>

            {procurementRows.length === 0 ? (
              <div className="p-10 text-center text-sm font-bold text-gray-400">
                {t("uh_no_pending_loaned")}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[600px]">
                  <thead>
                    <tr className="bg-amber-50/60 text-[10px] font-black uppercase tracking-wider text-amber-900 border-b border-amber-100">
                      <th className="px-5 py-3">{t("item_name")}</th>
                      <th className="px-4 py-3 text-center">{t("size")}</th>
                      <th className="px-4 py-3 text-center">
                        {t("uh_total_pending_order")}
                      </th>
                      <th className="px-4 py-3 text-center">
                        {t("uh_affected_members")}
                      </th>
                      <th className="px-5 py-3">{t("member_info_label")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-xs">
                    {procurementRows.map((row) => (
                      <tr key={row.key} className="hover:bg-gray-50/60">
                        <td className="px-5 py-3.5 font-bold text-[#141414]">
                          {row.itemName}
                        </td>
                        <td className="px-4 py-3.5 text-center font-mono font-bold text-gray-600">
                          {row.displaySize}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <span className="inline-block px-3 py-1 rounded-full bg-amber-100 text-amber-900 font-black tabular-nums">
                            {row.totalPendingQty}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-center font-bold text-gray-600 tabular-nums">
                          {row.memberCount}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-wrap gap-1.5">
                            {row.members.map((m, idx) => (
                              <span
                                key={`${row.key}-m-${idx}`}
                                className="px-2 py-0.5 rounded-lg bg-gray-100 text-gray-700 font-bold text-[11px]"
                              >
                                {m.userName}
                                {m.userMemberNo ? ` (${m.userMemberNo})` : ""} x
                                {m.qty}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Member-Item Tracking List */}
          <div className="bg-white rounded-[28px] border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-5 md:p-6 border-b border-gray-100 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-lg font-black text-[#141414]">
                  {t("uh_tracking_title")}
                </h2>
                <button
                  type="button"
                  onClick={handleExportTrackingExcel}
                  disabled={filteredTrackingEntries.length === 0}
                  className="flex items-center gap-2 px-4 py-2.5 bg-green-600 text-white rounded-2xl text-xs md:text-sm font-bold shadow-sm hover:bg-green-700 transition-all disabled:opacity-40 shrink-0 w-fit"
                >
                  <FileSpreadsheet size={16} />
                  <span>{t("uh_export_tracking_excel")}</span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
                <div className="flex flex-wrap gap-1.5 shrink-0">
                  {(["all", "pending", "loaned"] as TrackingFilter[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setTrackingFilter(f)}
                      className={cn(
                        "px-3 py-1.5 rounded-xl text-xs font-black border transition-all",
                        trackingFilter === f
                          ? "bg-[#141414] text-white border-[#141414]"
                          : "bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100",
                      )}
                    >
                      {f === "all"
                        ? t("uh_tracking_filter_all")
                        : f === "pending"
                          ? t("uh_tracking_filter_pending")
                          : t("uh_tracking_filter_loaned")}
                    </button>
                  ))}
                </div>
                <div className="relative flex-grow">
                  <Search
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
                    size={16}
                  />
                  <input
                    type="text"
                    placeholder={t("uh_search_extended_placeholder")}
                    value={trackingSearch}
                    onChange={(e) => setTrackingSearch(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 focus:bg-white focus:border-purple-500 rounded-xl pl-10 pr-4 py-2 text-xs font-bold outline-none"
                  />
                </div>
              </div>
            </div>

            {filteredTrackingEntries.length === 0 ? (
              <div className="p-12 text-center text-sm font-bold text-gray-400">
                {t("uh_no_pending_loaned")}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[660px]">
                  <thead>
                    <tr className="bg-gray-50 text-[10px] font-black uppercase tracking-wider text-gray-500 border-b border-gray-100">
                      <th className="px-5 py-3">{t("member_info_label")}</th>
                      <th className="px-4 py-3">{t("item_name")}</th>
                      <th className="px-4 py-3 text-center">{t("size")}</th>
                      <th className="px-4 py-3 text-center">
                        {t("uh_member_pending_qty")}
                      </th>
                      <th className="px-4 py-3 text-center">
                        {t("uh_member_loaned_qty")}
                      </th>
                      <th className="px-5 py-3 text-right">{t("action_label")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-xs">
                    {filteredTrackingEntries.map((entry) => (
                      <tr key={entry.key} className="hover:bg-gray-50/60">
                        <td className="px-5 py-3.5">
                          <div className="font-black text-[#141414]">
                            {entry.member.userName}
                          </div>
                          <div className="text-[11px] font-bold text-gray-400">
                            {entry.member.userRank} · {entry.member.userMemberNo}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-bold text-[#141414]">
                          {entry.holding.itemName}
                        </td>
                        <td className="px-4 py-3.5 text-center font-mono font-bold text-gray-600">
                          {entry.holding.displaySize}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          {entry.holding.pendingQty > 0 ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-black tabular-nums">
                              {entry.holding.pendingQty}
                            </span>
                          ) : (
                            <span className="text-gray-300">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          {entry.holding.loanedQty > 0 ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-black tabular-nums">
                              {entry.holding.loanedQty}
                            </span>
                          ) : (
                            <span className="text-gray-300">-</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {handlePrefillRestockFromHistory && (
                            <button
                              type="button"
                              onClick={() =>
                                handlePrefillRestockFromHistory({
                                  record: entry.member.latestRecord,
                                  itemId: entry.holding.itemId,
                                  itemName: entry.holding.itemName,
                                  size: entry.holding.size,
                                  pendingOffset:
                                    entry.holding.pendingQty > 0
                                      ? -entry.holding.pendingQty
                                      : 0,
                                  loanedOffset:
                                    entry.holding.loanedQty > 0
                                      ? -entry.holding.loanedQty
                                      : 0,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-black transition-all"
                            >
                              <PackageCheck size={14} />
                              <span>{t("uh_prefill_restock_btn")}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default UniformHistory;
