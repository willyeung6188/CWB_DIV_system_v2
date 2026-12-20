import * as React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarCog,
  Plus,
  Edit,
  Trash2,
  Clock,
  MapPin,
  Users,
  Search,
  X,
  Check,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Upload,
  Loader2,
  Hand,
  XCircle,
  Copy,
  FileDown,
  RotateCcw,
  Share2,
} from "lucide-react";
import {
  addMonths,
  endOfMonth,
  format,
  parseISO,
  startOfMonth,
} from "date-fns";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebase";
import { Duty, DutyAssignedMember, DutyRequest, UserProfile } from "../types";
import { cn } from "../lib/utils";
import {
  DutyImportParseResult,
  ParsedDutyImportRow,
  formatDutyRemarksForDisplay,
  isJointDivisionDuty,
  parseDutySpreadsheet,
} from "../utils/dutyExcelParser";
import { sendPushViaBackendOrFunction } from "../lib/pushNotifications";

interface DutyManagementProps {
  duties: Duty[];
  dutyRequests: DutyRequest[];
  users: UserProfile[];
  currentUser: any;
  currentUserProfile: UserProfile | null;
  onNotify: (payload: {
    type: "success" | "error" | "info";
    title?: string;
    message: string;
  }) => void;
  onAuditLog: (
    action: string,
    targetId: string,
    targetName: string,
    details?: string,
  ) => void | Promise<void>;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

type ManageFilter = "upcoming" | "understaffed" | "requests" | "past";
type RequestSubTab = "pending" | "processed";

interface DutyFormState {
  title: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  location: string;
  requiredCount: number;
  isJointDuty: boolean;
  assignedMembers: DutyAssignedMember[];
  remarks: string;
}

const DutyManagement: React.FC<DutyManagementProps> = ({
  duties,
  dutyRequests,
  users,
  currentUser,
  currentUserProfile,
  onNotify,
  onAuditLog,
  t,
}) => {
  const todayStr = format(new Date(), "yyyy-MM-dd");

  const [filter, setFilter] = useState<ManageFilter>("upcoming");
  const [requestSubTab, setRequestSubTab] = useState<RequestSubTab>("pending");
  const [search, setSearch] = useState("");
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(
    null,
  );
  const [rejectingRequest, setRejectingRequest] = useState<DutyRequest | null>(
    null,
  );
  const [rejectReason, setRejectReason] = useState("");
  const [isRejecting, setIsRejecting] = useState(false);

  // Export understaffed duties recruitment text modal state
  const [showExportShortageModal, setShowExportShortageModal] = useState(false);
  const [exportScope, setExportScope] = useState<
    "this_month" | "next_month" | "all"
  >("this_month");
  const [exportIncludeTbd, setExportIncludeTbd] = useState(true);
  const [exportIncludeRemarks, setExportIncludeRemarks] = useState(false);
  const [exportTextDraft, setExportTextDraft] = useState("");
  const [copiedShortageText, setCopiedShortageText] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingDuty, setEditingDuty] = useState<Duty | null>(null);
  const [memberSearch, setMemberSearch] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Import Excel/CSV state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isParsingImport, setIsParsingImport] = useState(false);
  const [isImportingDuties, setIsImportingDuties] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFileName, setImportFileName] = useState("");
  const [importParseResult, setImportParseResult] =
    useState<DutyImportParseResult | null>(null);
  const [importRows, setImportRows] = useState<ParsedDutyImportRow[]>([]);
  const [importHidePast, setImportHidePast] = useState(true);

  const [form, setForm] = useState<DutyFormState>({
    title: "",
    date: todayStr,
    endDate: todayStr,
    startTime: "09:00",
    endTime: "18:00",
    location: "",
    requiredCount: 2,
    isJointDuty: false,
    assignedMembers: [],
    remarks: "",
  });

  const activeUsers = useMemo(
    () =>
      users
        .filter((u) => !u.disabled)
        .sort((a, b) => (a.displayName || "").localeCompare(b.displayName || "")),
    [users],
  );

  const filteredRosterUsers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return activeUsers;
    return activeUsers.filter(
      (u) =>
        (u.displayName || "").toLowerCase().includes(q) ||
        (u.rank || "").toLowerCase().includes(q) ||
        (u.memberNumber || "").toLowerCase().includes(q),
    );
  }, [activeUsers, memberSearch]);

  const filteredDuties = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = duties.filter((duty) => {
      const assignedCount = (duty.assignedMembers || []).length;
      const effectiveEndDate = duty.endDate || duty.date;
      if (filter === "upcoming" && effectiveEndDate < todayStr) return false;
      if (
        filter === "understaffed" &&
        (effectiveEndDate < todayStr ||
          ((duty.requiredCount || 0) > 0 &&
            assignedCount >= duty.requiredCount))
      ) {
        return false;
      }
      if (filter === "past" && effectiveEndDate >= todayStr) return false;

      if (q) {
        const cleanedRemarks = formatDutyRemarksForDisplay(duty.remarks);
        const isJoint = isJointDivisionDuty(duty);
        const matchHeader =
          (duty.title || "").toLowerCase().includes(q) ||
          (duty.location || "").toLowerCase().includes(q) ||
          cleanedRemarks.toLowerCase().includes(q) ||
          (duty.date || "").includes(q) ||
          (duty.endDate || "").includes(q) ||
          (isJoint &&
            (q.includes("聯隊") || q.includes("joint")));
        const matchMember = (duty.assignedMembers || []).some(
          (m) =>
            (m.displayName || "").toLowerCase().includes(q) ||
            (m.rank || "").toLowerCase().includes(q) ||
            (m.memberNumber || "").toLowerCase().includes(q),
        );
        if (!matchHeader && !matchMember) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (filter === "past") {
      sorted.sort((a, b) =>
        `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`),
      );
    } else {
      sorted.sort((a, b) =>
        `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`),
      );
    }
    return sorted;
  }, [duties, filter, search, todayStr]);

  const openAddModal = () => {
    setEditingDuty(null);
    setMemberSearch("");
    setForm({
      title: "",
      date: todayStr,
      endDate: todayStr,
      startTime: "09:00",
      endTime: "18:00",
      location: "",
      requiredCount: 2,
      isJointDuty: false,
      assignedMembers: [],
      remarks: "",
    });
    setShowModal(true);
  };

  const openEditModal = (duty: Duty) => {
    setEditingDuty(duty);
    setMemberSearch("");
    setForm({
      title: duty.title || "",
      date: duty.date || todayStr,
      endDate: duty.endDate || duty.date || todayStr,
      startTime: duty.startTime || "09:00",
      endTime: duty.endTime || "18:00",
      location: duty.location || "",
      requiredCount: duty.requiredCount ?? 0,
      isJointDuty: isJointDivisionDuty(duty),
      assignedMembers: duty.assignedMembers ? [...duty.assignedMembers] : [],
      remarks: formatDutyRemarksForDisplay(duty.remarks),
    });
    setShowModal(true);
  };

  const toggleMemberSelection = (user: UserProfile) => {
    setForm((prev) => {
      const exists = prev.assignedMembers.some((m) => m.uid === user.uid);
      if (exists) {
        return {
          ...prev,
          assignedMembers: prev.assignedMembers.filter((m) => m.uid !== user.uid),
        };
      }
      return {
        ...prev,
        assignedMembers: [
          ...prev.assignedMembers,
          {
            uid: user.uid,
            displayName: user.displayName || "",
            rank: (user.rank || "").toUpperCase(),
            memberNumber: user.memberNumber || "",
          },
        ],
      };
    });
  };

  const removeSelectedMember = (uid: string) => {
    setForm((prev) => ({
      ...prev,
      assignedMembers: prev.assignedMembers.filter((m) => m.uid !== uid),
    }));
  };

  const handleSaveDuty = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = form.title.trim();
    const location = form.location.trim();
    const remarks = form.remarks.trim();
    const requiredCount = Math.floor(Number(form.requiredCount));

    if (
      !title ||
      !form.date ||
      !form.endDate ||
      !form.startTime ||
      !form.endTime ||
      !location ||
      !Number.isFinite(requiredCount) ||
      requiredCount < 0
    ) {
      onNotify({ type: "error", message: t("duty_fill_required_error") });
      return;
    }

    if (`${form.endDate} ${form.endTime}` <= `${form.date} ${form.startTime}`) {
      onNotify({ type: "error", message: t("duty_end_datetime_error") });
      return;
    }

    const assignedMembers = form.assignedMembers.map((m) => ({
      uid: m.uid,
      displayName: m.displayName,
      rank: (m.rank || "").toUpperCase(),
      memberNumber: m.memberNumber || "",
    }));
    const assignedMemberIds = assignedMembers.map((m) => m.uid);
    const dateRangeLabel =
      form.endDate !== form.date
        ? `${form.date} ${form.startTime} - ${form.endDate} ${form.endTime}`
        : `${form.date} ${form.startTime}-${form.endTime}`;

    setIsSaving(true);
    try {
      let notifyCount = 0;
      let hasDetailChanges = false;

      if (editingDuty) {
        const oldEndDate = editingDuty.endDate || editingDuty.date;
        const oldDateLabel =
          oldEndDate !== editingDuty.date
            ? `${editingDuty.date} → ${oldEndDate}`
            : editingDuty.date;
        const newDateLabel =
          form.endDate !== form.date
            ? `${form.date} → ${form.endDate}`
            : form.date;
        const oldTimeLabel = `${editingDuty.startTime}–${editingDuty.endTime}`;
        const newTimeLabel = `${form.startTime}–${form.endTime}`;
        const oldLocation = (editingDuty.location || "").trim();
        const oldTitle = (editingDuty.title || "").trim();

        const changeLines: string[] = [];
        const changedFieldKeys: string[] = [];
        if (oldDateLabel !== newDateLabel) {
          changeLines.push(`日期：${oldDateLabel} → ${newDateLabel}`);
          changedFieldKeys.push("date");
        }
        if (oldTimeLabel !== newTimeLabel) {
          changeLines.push(`時間：${oldTimeLabel} → ${newTimeLabel}`);
          changedFieldKeys.push("time");
        }
        if (oldLocation !== location) {
          changeLines.push(`地點：${oldLocation} → ${location}`);
          changedFieldKeys.push("location");
        }
        if (oldTitle !== title) {
          changeLines.push(`名稱：${oldTitle} → ${title}`);
          changedFieldKeys.push("title");
        }

        const updatePayload: Record<string, any> = {
          title,
          date: form.date,
          endDate: form.endDate,
          startTime: form.startTime,
          endTime: form.endTime,
          location,
          requiredCount,
          isJointDuty: form.isJointDuty,
          assignedMembers,
          assignedMemberIds,
          remarks,
          updatedAt: serverTimestamp(),
        };

        const changeSummary = changeLines.join("；").slice(0, 500);
        if (changeLines.length > 0) {
          hasDetailChanges = true;
          updatePayload.lastChangeSummary = changeSummary;
          updatePayload.lastChangedFields = changedFieldKeys;
          updatePayload.lastChangedAt = serverTimestamp();
        }

        await updateDoc(doc(db, "duties", editingDuty.id), updatePayload);
        void onAuditLog(
          "更新值勤 Update Duty",
          editingDuty.id,
          title,
          `日期: ${dateRangeLabel} | 地點: ${location} | 人數: ${assignedMembers.length}/${requiredCount}${changeSummary ? ` | 更改: ${changeSummary}` : ""}`,
        );

        if (hasDetailChanges && assignedMemberIds.length > 0) {
          const pushRes = await sendPushViaBackendOrFunction({
            userIds: assignedMemberIds,
            title: `⚠️ 值勤內容更改：${title}`,
            body: changeSummary,
            url: "/?tab=duties",
            tab: "duties",
            tag: `duty-change-${editingDuty.id}`,
            allowCallableFallback: false,
          });
          if (pushRes.ok && pushRes.sent > 0) {
            notifyCount = pushRes.sent;
          }
        }
      } else {
        const createdByName = currentUserProfile
          ? `${(currentUserProfile.rank || "").toUpperCase()} ${currentUserProfile.displayName || ""}`.trim()
          : currentUser?.displayName || "";
        const docRef = await addDoc(collection(db, "duties"), {
          title,
          date: form.date,
          endDate: form.endDate,
          startTime: form.startTime,
          endTime: form.endTime,
          location,
          requiredCount,
          isJointDuty: form.isJointDuty,
          assignedMembers,
          assignedMemberIds,
          remarks,
          createdBy: currentUser?.uid || "",
          createdByName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        void onAuditLog(
          "新增值勤 Add Duty",
          docRef.id,
          title,
          `日期: ${dateRangeLabel} | 地點: ${location} | 人數: ${assignedMembers.length}/${requiredCount}`,
        );
      }

      onNotify({
        type: "success",
        message:
          notifyCount > 0
            ? t("duty_saved_and_notified", { count: notifyCount })
            : hasDetailChanges
              ? t("duty_saved_changed_notice")
              : t("duty_saved_success"),
      });
      setShowModal(false);
      setEditingDuty(null);
    } catch (error: any) {
      console.error("Failed to save duty:", error);
      onNotify({
        type: "error",
        message: error?.message || "儲存值勤失敗，請檢查權限設定",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteDuty = async (duty: Duty) => {
    if (!window.confirm(t("duty_delete_confirm", { title: duty.title }))) {
      return;
    }
    try {
      await deleteDoc(doc(db, "duties", duty.id));
      void onAuditLog(
        "刪除值勤 Delete Duty",
        duty.id,
        duty.title,
        `日期: ${duty.date} ${duty.startTime}-${duty.endTime}`,
      );
      onNotify({ type: "success", message: t("duty_deleted_success") });
    } catch (error: any) {
      console.error("Failed to delete duty:", error);
      onNotify({
        type: "error",
        message: error?.message || "刪除值勤失敗，請檢查權限設定",
      });
    }
  };

  const handleImportFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setIsParsingImport(true);
    try {
      const result = await parseDutySpreadsheet(file, duties, activeUsers, todayStr);
      if (result.rows.length === 0) {
        onNotify({
          type: "info",
          message: t("duty_import_no_matches"),
        });
        return;
      }
      setImportFileName(file.name);
      setImportParseResult(result);
      setImportRows(result.rows);
      setImportHidePast(true);
      setShowImportModal(true);
    } catch (error: any) {
      console.error("Duty import parse error:", error);
      onNotify({
        type: "error",
        message: error?.message || "解析檔案失敗，請確認格式正確。",
      });
    } finally {
      setIsParsingImport(false);
    }
  };

  const visibleImportRows = useMemo(
    () => (importHidePast ? importRows.filter((r) => !r.isPast) : importRows),
    [importRows, importHidePast],
  );

  const selectedImportRows = useMemo(
    () =>
      importRows.filter((r) => r.selected && (!importHidePast || !r.isPast)),
    [importRows, importHidePast],
  );

  const selectedCreateCount = useMemo(
    () => selectedImportRows.filter((r) => !r.existingDutyId).length,
    [selectedImportRows],
  );

  const selectedUpdateCount = useMemo(
    () => selectedImportRows.filter((r) => Boolean(r.existingDutyId)).length,
    [selectedImportRows],
  );

  const unmatchedMpTotal = useMemo(
    () =>
      visibleImportRows.reduce(
        (sum, r) => sum + r.unmatchedMpValues.length,
        0,
      ),
    [visibleImportRows],
  );

  const mpColumnsDisplay = useMemo(() => {
    const labels = importParseResult?.mpColumnLabels || [];
    if (labels.length === 0) return "";
    if (labels.length <= 3) return labels.join(", ");
    return `${labels[0]}–${labels[labels.length - 1]}`;
  }, [importParseResult]);

  const toggleImportRowSelected = (rowNumber: number) => {
    setImportRows((prev) =>
      prev.map((row) =>
        row.rowNumber === rowNumber
          ? { ...row, selected: !row.selected }
          : row,
      ),
    );
  };

  const updateImportRowRequiredCount = (rowNumber: number, raw: string) => {
    const trimmed = raw.trim();
    const safeCount =
      trimmed === ""
        ? 0
        : Math.min(200, Math.max(0, Math.floor(Number(trimmed) || 0)));
    setImportRows((prev) =>
      prev.map((row) =>
        row.rowNumber === rowNumber
          ? { ...row, requiredCount: safeCount }
          : row,
      ),
    );
  };

  const setAllVisibleImportSelection = (select: boolean) => {
    setImportRows((prev) =>
      prev.map((row) => {
        if (importHidePast && row.isPast) return { ...row, selected: false };
        if (select && row.existingDutyId && !row.canUpdateRoster) return row;
        return { ...row, selected: select };
      }),
    );
  };

  const handleConfirmImportDuties = async () => {
    if (selectedImportRows.length === 0) {
      onNotify({ type: "error", message: t("duty_import_none_selected") });
      return;
    }

    setIsImportingDuties(true);
    try {
      const createdByName = currentUserProfile
        ? `${(currentUserProfile.rank || "").toUpperCase()} ${currentUserProfile.displayName || ""}`.trim()
        : currentUser?.displayName || "";

      let createdCount = 0;
      let updatedCount = 0;

      const CHUNK_SIZE = 400;
      for (let i = 0; i < selectedImportRows.length; i += CHUNK_SIZE) {
        const chunk = selectedImportRows.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((row) => {
          const safeRequiredCount = Math.min(
            200,
            Math.max(0, Math.floor(row.requiredCount || 0)),
          );
          if (row.existingDutyId) {
            const updatePayload: Record<string, any> = {
              requiredCount: safeRequiredCount,
              isJointDuty: row.isMultiDivision,
              updatedAt: serverTimestamp(),
            };
            if (row.hasLegacyDivisionRemark) {
              updatePayload.remarks = formatDutyRemarksForDisplay(
                row.existingRemarks,
              );
            }
            if (row.matchedMembers.length > 0) {
              updatePayload.assignedMembers = row.matchedMembers;
              updatePayload.assignedMemberIds = row.matchedMembers.map(
                (m) => m.uid,
              );
            }
            batch.update(doc(db, "duties", row.existingDutyId), updatePayload);
            updatedCount += 1;
          } else {
            const docRef = doc(collection(db, "duties"));
            batch.set(docRef, {
              title: row.title,
              date: row.date,
              endDate: row.endDate,
              startTime: row.startTime,
              endTime: row.endTime,
              location: row.location,
              requiredCount: safeRequiredCount,
              isJointDuty: row.isMultiDivision,
              assignedMembers: row.matchedMembers,
              assignedMemberIds: row.matchedMembers.map((m) => m.uid),
              remarks: row.remarks,
              createdBy: currentUser?.uid || "",
              createdByName,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            createdCount += 1;
          }
        });
        await batch.commit();
      }

      void onAuditLog(
        "批次匯入值勤 Batch Import Duties",
        "DUTIES_IMPORT",
        importFileName || "Excel/CSV Import",
        `新增: ${createdCount} 筆, 更新人手: ${updatedCount} 筆, 略過未派更: ${importParseResult?.ignoredNotAssigned ?? 0}, 非CWB: ${importParseResult?.ignoredNonCwb ?? 0}`,
      );

      const successMessage =
        createdCount > 0 && updatedCount > 0
          ? t("duty_import_success_mixed", {
              created: createdCount,
              updated: updatedCount,
            })
          : updatedCount > 0
            ? t("duty_import_success_updated", { updated: updatedCount })
            : t("duty_import_success", { count: createdCount });

      onNotify({
        type: "success",
        message: successMessage,
      });
      setShowImportModal(false);
      setImportParseResult(null);
      setImportRows([]);
    } catch (error: any) {
      console.error("Failed to batch import duties:", error);
      onNotify({
        type: "error",
        message: error?.message || "匯入值勤失敗，請檢查權限設定",
      });
    } finally {
      setIsImportingDuties(false);
    }
  };

  const pendingRequests = useMemo(
    () => dutyRequests.filter((r) => r.status === "pending"),
    [dutyRequests],
  );

  const processedRequests = useMemo(
    () => dutyRequests.filter((r) => r.status !== "pending"),
    [dutyRequests],
  );

  const pendingRequestsByDutyId = useMemo(() => {
    const map = new Map<string, number>();
    for (const req of pendingRequests) {
      map.set(req.dutyId, (map.get(req.dutyId) || 0) + 1);
    }
    return map;
  }, [pendingRequests]);

  const visibleRequests = useMemo(() => {
    const base =
      requestSubTab === "pending" ? pendingRequests : processedRequests;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (req) =>
        (req.displayName || "").toLowerCase().includes(q) ||
        (req.rank || "").toLowerCase().includes(q) ||
        (req.memberNumber || "").toLowerCase().includes(q) ||
        (req.dutyTitle || "").toLowerCase().includes(q) ||
        (req.dutyLocation || "").toLowerCase().includes(q) ||
        (req.dutyDate || "").includes(q) ||
        (req.note || "").toLowerCase().includes(q) ||
        (req.rejectionReason || "").toLowerCase().includes(q),
    );
  }, [requestSubTab, pendingRequests, processedRequests, search]);

  const getReviewerName = () =>
    (currentUserProfile
      ? `${(currentUserProfile.rank || "").toUpperCase()} ${currentUserProfile.displayName || ""}`.trim()
      : currentUser?.displayName || ""
    ).slice(0, 150);

  const formatReqTimestamp = (val: any): string => {
    if (!val) return "";
    try {
      const d =
        typeof val?.toDate === "function" ? val.toDate() : new Date(val);
      if (Number.isNaN(d.getTime())) return "";
      return format(d, "yyyy-MM-dd HH:mm");
    } catch {
      return "";
    }
  };

  const handleApproveRequest = async (req: DutyRequest) => {
    const liveDuty = duties.find((d) => d.id === req.dutyId);
    if (!liveDuty) {
      onNotify({ type: "error", message: t("duty_req_duty_deleted_error") });
      return;
    }

    setProcessingRequestId(req.id);
    try {
      const reviewedByName = getReviewerName();
      const batch = writeBatch(db);

      batch.update(doc(db, "duty_requests", req.id), {
        status: "approved",
        reviewedBy: currentUser?.uid || "",
        reviewedByName,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const currentMembers = liveDuty.assignedMembers || [];
      const currentIds = liveDuty.assignedMemberIds || [];
      const alreadyAssigned =
        currentIds.includes(req.userId) ||
        currentMembers.some((m) => m.uid === req.userId);

      if (!alreadyAssigned) {
        const userRecord = users.find((u) => u.uid === req.userId);
        const newMember: DutyAssignedMember = {
          uid: req.userId,
          displayName: userRecord?.displayName || req.displayName || "",
          rank: (userRecord?.rank || req.rank || "").toUpperCase(),
          memberNumber: userRecord?.memberNumber || req.memberNumber || "",
        };
        const nextMembers = [...currentMembers, newMember];
        const nextIds = Array.from(new Set([...currentIds, req.userId]));
        batch.update(doc(db, "duties", liveDuty.id), {
          assignedMembers: nextMembers,
          assignedMemberIds: nextIds,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();

      void onAuditLog(
        "接受當更請求 Approve Duty Request",
        liveDuty.id,
        liveDuty.title,
        `隊員: ${req.rank ? `[${req.rank}] ` : ""}${req.displayName}${req.memberNumber ? ` (${req.memberNumber})` : ""} | 日期: ${liveDuty.date}`,
      );

      onNotify({
        type: "success",
        message: t("duty_req_approve_success", { name: req.displayName }),
      });
    } catch (error: any) {
      console.error("Failed to approve duty request:", error);
      onNotify({
        type: "error",
        message: error?.message || "接受請求失敗，請檢查權限設定",
      });
    } finally {
      setProcessingRequestId(null);
    }
  };

  const openRejectModal = (req: DutyRequest) => {
    setRejectingRequest(req);
    setRejectReason("");
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingRequest) return;
    const trimmedReason = rejectReason.trim().slice(0, 500);
    if (!trimmedReason) {
      onNotify({
        type: "error",
        message: t("duty_req_reject_reason_required"),
      });
      return;
    }

    setIsRejecting(true);
    try {
      const reviewedByName = getReviewerName();
      await updateDoc(doc(db, "duty_requests", rejectingRequest.id), {
        status: "rejected",
        rejectionReason: trimmedReason,
        reviewedBy: currentUser?.uid || "",
        reviewedByName,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      void onAuditLog(
        "拒絕當更請求 Reject Duty Request",
        rejectingRequest.dutyId,
        rejectingRequest.dutyTitle,
        `隊員: ${rejectingRequest.rank ? `[${rejectingRequest.rank}] ` : ""}${rejectingRequest.displayName}${rejectingRequest.memberNumber ? ` (${rejectingRequest.memberNumber})` : ""} | 原因: ${trimmedReason}`,
      );

      onNotify({
        type: "info",
        message: t("duty_req_reject_success", {
          name: rejectingRequest.displayName,
        }),
      });
      setRejectingRequest(null);
      setRejectReason("");
    } catch (error: any) {
      console.error("Failed to reject duty request:", error);
      onNotify({
        type: "error",
        message: error?.message || "拒絕請求失敗，請檢查權限設定",
      });
    } finally {
      setIsRejecting(false);
    }
  };

  const WEEKDAYS_ZH = ["日", "一", "二", "三", "四", "五", "六"];

  const formatDateWithWeekday = (dateStr: string): string => {
    try {
      const wd = WEEKDAYS_ZH[parseISO(dateStr).getDay()];
      return wd ? `${dateStr} (星期${wd})` : dateStr;
    } catch {
      return dateStr;
    }
  };

  const { shortageDutiesForExport, exportPeriodLabel, exportFileTag } =
    useMemo(() => {
      const now = new Date();
      let rangeStart = "";
      let rangeEnd = "";
      let periodLabel = "近期將來";
      let fileTag = format(now, "yyyyMMdd");

      if (exportScope === "this_month") {
        rangeStart = format(startOfMonth(now), "yyyy-MM-dd");
        rangeEnd = format(endOfMonth(now), "yyyy-MM-dd");
        periodLabel = format(now, "yyyy年M月");
        fileTag = format(now, "yyyy-MM");
      } else if (exportScope === "next_month") {
        const nextM = addMonths(now, 1);
        rangeStart = format(startOfMonth(nextM), "yyyy-MM-dd");
        rangeEnd = format(endOfMonth(nextM), "yyyy-MM-dd");
        periodLabel = format(nextM, "yyyy年M月");
        fileTag = format(nextM, "yyyy-MM");
      }

      const list = duties
        .filter((duty) => {
          const effectiveEndDate = duty.endDate || duty.date;
          if (effectiveEndDate < todayStr) return false;
          if (
            rangeStart &&
            rangeEnd &&
            (effectiveEndDate < rangeStart || duty.date > rangeEnd)
          ) {
            return false;
          }
          const assignedCount = (duty.assignedMembers || []).length;
          const req = duty.requiredCount || 0;
          if (req > 0) return assignedCount < req;
          return exportIncludeTbd;
        })
        .sort((a, b) =>
          `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`),
        );

      return {
        shortageDutiesForExport: list,
        exportPeriodLabel: periodLabel,
        exportFileTag: fileTag,
      };
    }, [duties, exportScope, exportIncludeTbd, todayStr]);

  const buildShortageAppealText = () => {
    if (shortageDutiesForExport.length === 0) return "";

    const itemsText = shortageDutiesForExport
      .map((duty, idx) => {
        const effectiveEndDate = duty.endDate || duty.date;
        const isOvernight = effectiveEndDate > duty.date;
        const assignedCount = (duty.assignedMembers || []).length;
        const req = duty.requiredCount || 0;

        const dateLine = isOvernight
          ? `${formatDateWithWeekday(duty.date)} → ${formatDateWithWeekday(effectiveEndDate)}`
          : formatDateWithWeekday(duty.date);
        const natureParts = [
          isJointDivisionDuty(duty) ? "聯隊更" : "支隊更",
          ...(isOvernight ? ["跨日更"] : []),
        ];
        const staffingLine =
          req > 0
            ? `尚缺 ${req - assignedCount} 人（已編排 ${assignedCount} / 要求 ${req} 人）`
            : `人數待定（已編排 ${assignedCount} 人，誠邀支援）`;
        const cleanedRemarks = exportIncludeRemarks
          ? formatDutyRemarksForDisplay(duty.remarks)
          : "";

        const lines = [
          `${idx + 1}. 【${duty.title}】`,
          `   日期：${dateLine}`,
          `   時間：${duty.startTime} – ${duty.endTime}`,
          `   地點：${duty.location}`,
          `   性質：${natureParts.join(" · ")}`,
          `   人手：${staffingLine}`,
        ];
        if (cleanedRemarks) {
          lines.push(`   備註：${cleanedRemarks}`);
        }
        return lines.join("\n");
      })
      .join("\n\n");

    return [
      `【銅鑼灣支隊 - ${exportPeriodLabel} 尚缺人手當值呼籲】`,
      "",
      "各位長官及隊友：",
      `以下 ${exportPeriodLabel} 當值仍欠缺人手，誠邀各位抽空幫忙當值支援！如有意當值，請登入「支隊管理系統」於「值勤安排」提出當更請求，或直接聯絡值勤管理員。感謝各位支持！🙏`,
      "",
      itemsText,
      "",
      "🙏 如有興趣幫忙當值，歡迎隨時於系統內按「提出當更請求」，多謝各位隊友幫忙！",
    ].join("\n");
  };

  useEffect(() => {
    if (!showExportShortageModal) return;
    setExportTextDraft(buildShortageAppealText());
    setCopiedShortageText(false);
  }, [
    showExportShortageModal,
    exportScope,
    exportIncludeTbd,
    exportIncludeRemarks,
    shortageDutiesForExport,
  ]);

  const handleCopyShortageText = async () => {
    if (!exportTextDraft.trim()) return;
    try {
      await navigator.clipboard.writeText(exportTextDraft);
    } catch {
      const temp = document.createElement("textarea");
      temp.value = exportTextDraft;
      temp.style.position = "fixed";
      temp.style.opacity = "0";
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      document.body.removeChild(temp);
    }
    setCopiedShortageText(true);
    onNotify({ type: "success", message: t("duty_export_copied_toast") });
    window.setTimeout(() => setCopiedShortageText(false), 2500);
  };

  const handleDownloadShortageTxt = () => {
    if (!exportTextDraft.trim()) return;
    const blob = new Blob(["\ufeff" + exportTextDraft], {
      type: "text/plain;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `CWB_缺人手當值呼籲_${exportFileTag}.txt`;
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-in fade-in duration-500 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-indigo-50 text-indigo-700 rounded-2xl flex items-center justify-center shadow-sm shrink-0">
            <CalendarCog size={24} />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-black tracking-tight text-m3-on-surface">
              {t("nav_duty_manage")}
            </h1>
            <p className="text-xs font-bold text-m3-on-surface-variant opacity-70 mt-0.5">
              {t("duty_manage_subtitle")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.csv"
            onChange={handleImportFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => setShowExportShortageModal(true)}
            className="px-4 py-2.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 flex items-center gap-2 text-xs md:text-sm font-bold transition-all"
          >
            <Share2 size={16} className="text-amber-700" />
            <span>{t("duty_export_shortage_btn")}</span>
          </button>
          <button
            type="button"
            disabled={isParsingImport}
            onClick={() => fileInputRef.current?.click()}
            className="m3-button-tonal flex items-center gap-2 text-xs md:text-sm font-bold"
          >
            {isParsingImport ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Upload size={16} />
            )}
            <span>{t("duty_upload_btn")}</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="m3-button-primary flex items-center gap-2 text-xs md:text-sm font-bold shadow-md"
          >
            <Plus size={18} />
            <span>{t("duty_add_btn")}</span>
          </button>
        </div>
      </div>

      {/* Pending Duty Requests Alert Banner */}
      {pendingRequests.length > 0 && filter !== "requests" && (
        <div className="bg-amber-50 border border-amber-200 rounded-[24px] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3 text-amber-900">
            <div className="w-9 h-9 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Hand size={18} />
            </div>
            <span className="text-xs md:text-sm font-black">
              {t("duty_req_pending_banner", { count: pendingRequests.length })}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setFilter("requests");
              setRequestSubTab("pending");
            }}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors shrink-0"
          >
            {t("duty_req_go_review")}
          </button>
        </div>
      )}

      {/* Filters + Search */}
      <div className="bg-white rounded-[28px] border border-m3-outline/10 p-4 md:p-5 shadow-sm flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <div className="flex flex-wrap gap-1.5 bg-m3-surface-container p-1 rounded-2xl w-fit">
          {(
            ["upcoming", "understaffed", "requests", "past"] as ManageFilter[]
          ).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={cn(
                "px-4 py-2 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5",
                filter === tab
                  ? "bg-white text-m3-on-surface shadow-sm"
                  : "text-m3-on-surface-variant hover:text-m3-on-surface",
              )}
            >
              <span>
                {tab === "upcoming"
                  ? t("duty_tab_upcoming")
                  : tab === "understaffed"
                    ? t("duty_tab_understaffed")
                    : tab === "requests"
                      ? t("duty_tab_requests")
                      : t("duty_tab_past")}
              </span>
              {tab === "requests" && pendingRequests.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-white leading-none">
                  {pendingRequests.length}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-80">
          <Search
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/60"
            size={16}
          />
          <input
            type="text"
            placeholder={t("duty_search_placeholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-m3-surface-container border border-m3-outline/15 focus:bg-white focus:border-m3-primary rounded-2xl pl-10 pr-10 py-2.5 text-sm font-semibold outline-none transition-all"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="清除搜尋"
              title="清除搜尋"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-m3-on-surface-variant/70 hover:text-m3-on-surface hover:bg-m3-outline/15 transition-colors"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Duty Requests Review View OR Duty Cards */}
      {filter === "requests" ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {(["pending", "processed"] as RequestSubTab[]).map((sub) => {
              const count =
                sub === "pending"
                  ? pendingRequests.length
                  : processedRequests.length;
              return (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setRequestSubTab(sub)}
                  className={cn(
                    "px-4 py-1.5 rounded-full text-xs font-bold border transition-all inline-flex items-center gap-1.5",
                    requestSubTab === sub
                      ? "bg-m3-primary text-white border-m3-primary shadow-xs"
                      : "bg-white text-m3-on-surface-variant border-m3-outline/15 hover:bg-m3-surface-container",
                  )}
                >
                  <span>
                    {sub === "pending"
                      ? t("duty_req_subtab_pending")
                      : t("duty_req_subtab_processed")}
                  </span>
                  <span
                    className={cn(
                      "px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none",
                      requestSubTab === sub
                        ? "bg-white/25 text-white"
                        : "bg-m3-surface-container text-m3-on-surface-variant",
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {visibleRequests.length === 0 ? (
            <div className="py-20 text-center bg-white rounded-[32px] border border-dashed border-m3-outline/20 space-y-3">
              <Hand
                size={44}
                className="mx-auto text-m3-on-surface-variant/25"
              />
              <p className="text-sm font-bold text-m3-on-surface-variant">
                {requestSubTab === "pending"
                  ? t("duty_req_no_pending")
                  : t("duty_req_no_processed")}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {visibleRequests.map((req) => {
                const liveDuty = duties.find((d) => d.id === req.dutyId);
                const liveAssigned = liveDuty
                  ? (liveDuty.assignedMembers || []).length
                  : 0;
                const liveRequired = liveDuty?.requiredCount || 0;
                const isFull =
                  Boolean(liveDuty) &&
                  liveRequired > 0 &&
                  liveAssigned >= liveRequired;
                const isOvernight =
                  Boolean(req.dutyEndDate) &&
                  (req.dutyEndDate || req.dutyDate) > req.dutyDate;

                return (
                  <div
                    key={req.id}
                    className={cn(
                      "bg-white rounded-[28px] border p-5 md:p-6 shadow-sm space-y-4",
                      req.status === "pending"
                        ? "border-amber-200"
                        : req.status === "approved"
                          ? "border-emerald-200/80"
                          : "border-rose-200/80",
                    )}
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-black bg-m3-primary-container text-m3-on-primary-container">
                            {req.rank ? `[${req.rank}] ` : ""}
                            {req.displayName}
                            {req.memberNumber ? ` (${req.memberNumber})` : ""}
                          </span>
                          {req.status === "pending" ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                              <Clock size={11} />
                              {t("duty_req_subtab_pending")}
                            </span>
                          ) : req.status === "approved" ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 size={11} />
                              {t("duty_req_status_approved")}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              <XCircle size={11} />
                              {t("duty_req_status_rejected")}
                            </span>
                          )}
                          {!liveDuty ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-600">
                              {t("duty_req_duty_deleted_error")}
                            </span>
                          ) : liveRequired === 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                              <Users size={11} />
                              {t("duty_assigned_only_badge", {
                                count: liveAssigned,
                              })}{" "}
                              · {t("duty_headcount_tbd")}
                            </span>
                          ) : (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border",
                                isFull
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : "bg-m3-surface-container text-m3-on-surface border-m3-outline/10",
                              )}
                            >
                              <Users size={11} />
                              {liveAssigned} / {liveRequired}
                              {isFull ? ` · ${t("duty_full_badge")}` : ""}
                            </span>
                          )}
                        </div>

                        <h3 className="text-base md:text-lg font-black text-m3-on-surface">
                          {req.dutyTitle}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-m3-on-surface-variant">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock size={13} className="text-m3-primary" />
                            {isOvernight
                              ? `${req.dutyDate} ${req.dutyStartTime} – ${req.dutyEndDate} ${req.dutyEndTime}`
                              : `${req.dutyDate} · ${req.dutyStartTime} – ${req.dutyEndTime}`}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin size={13} className="text-m3-primary" />
                            {req.dutyLocation}
                          </span>
                          {formatReqTimestamp(req.createdAt) && (
                            <span className="opacity-70">
                              {formatReqTimestamp(req.createdAt)}
                            </span>
                          )}
                        </div>

                        {req.note && (
                          <div className="bg-m3-surface-container/70 border border-m3-outline/10 rounded-2xl px-3.5 py-2 text-xs font-medium text-m3-on-surface-variant flex items-start gap-2">
                            <FileText
                              size={13}
                              className="shrink-0 mt-0.5 opacity-60"
                            />
                            <span className="whitespace-pre-wrap break-words">
                              {req.note}
                            </span>
                          </div>
                        )}

                        {req.status === "rejected" && req.rejectionReason && (
                          <div className="bg-rose-50/80 border border-rose-200 rounded-2xl px-3.5 py-2 text-xs text-rose-800 space-y-0.5">
                            <p className="font-bold break-words">
                              {t("duty_req_rejection_reason_label")}：
                              {req.rejectionReason}
                            </p>
                          </div>
                        )}

                        {req.status !== "pending" && req.reviewedByName && (
                          <p className="text-[11px] font-medium text-m3-on-surface-variant/75">
                            {t("duty_req_reviewed_by", {
                              name: req.reviewedByName,
                            })}
                            {formatReqTimestamp(req.reviewedAt)
                              ? ` · ${formatReqTimestamp(req.reviewedAt)}`
                              : ""}
                          </p>
                        )}
                      </div>

                      {req.status === "pending" && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={
                              processingRequestId === req.id || !liveDuty
                            }
                            onClick={() => handleApproveRequest(req)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-xs"
                          >
                            {processingRequestId === req.id ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <Check size={14} strokeWidth={2.5} />
                            )}
                            <span>{t("duty_req_approve_btn")}</span>
                          </button>
                          <button
                            type="button"
                            disabled={processingRequestId === req.id}
                            onClick={() => openRejectModal(req)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-all"
                          >
                            <XCircle size={14} />
                            <span>{t("duty_req_reject_btn")}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : filteredDuties.length === 0 ? (
        <div className="py-24 text-center bg-white rounded-[32px] border border-dashed border-m3-outline/20 space-y-4">
          <CalendarCog
            size={48}
            className="mx-auto text-m3-on-surface-variant/25"
          />
          <p className="text-sm font-bold text-m3-on-surface-variant">
            {t("duty_no_duties")}
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="m3-button-tonal inline-flex items-center gap-2 text-xs font-bold"
          >
            <Plus size={16} />
            <span>{t("duty_add_btn")}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredDuties.map((duty) => {
            const assigned = duty.assignedMembers || [];
            const shortage = Math.max(0, (duty.requiredCount || 0) - assigned.length);
            const effectiveEndDate = duty.endDate || duty.date;
            const isOvernight = effectiveEndDate > duty.date;
            const isJoint = isJointDivisionDuty(duty);
            const displayRemarks = formatDutyRemarksForDisplay(duty.remarks);

            return (
              <div
                key={duty.id}
                className="bg-white rounded-[28px] border border-m3-outline/10 p-5 md:p-6 shadow-sm space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-3 py-1 rounded-full text-xs font-black bg-m3-surface-container text-m3-on-surface">
                        {isOvernight
                          ? `${duty.date} → ${effectiveEndDate}`
                          : duty.date}
                      </span>
                      {isOvernight && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {t("duty_overnight_badge")}
                        </span>
                      )}
                      {isJoint && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          {t("duty_joint_badge")}
                        </span>
                      )}
                      {(pendingRequestsByDutyId.get(duty.id) || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setFilter("requests");
                            setRequestSubTab("pending");
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 transition-colors"
                        >
                          <Hand size={11} />
                          {t("duty_req_card_pending_badge", {
                            count: pendingRequestsByDutyId.get(duty.id) || 0,
                          })}
                        </button>
                      )}
                      {(duty.requiredCount || 0) === 0 ? (
                        <>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-m3-surface-container/70 text-m3-on-surface-variant">
                            <Users size={12} />
                            {t("duty_assigned_only_badge", { count: assigned.length })}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                            {t("duty_headcount_tbd")}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-m3-surface-container/70 text-m3-on-surface-variant">
                            <Users size={12} />
                            {assigned.length} / {duty.requiredCount}
                          </span>
                          {shortage > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                              <AlertTriangle size={12} />
                              {t("duty_shortage_badge", { count: shortage })}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 size={12} />
                              {t("duty_full_badge")}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                    <h3 className="text-lg md:text-xl font-black text-m3-on-surface flex flex-wrap items-center gap-2">
                      <span>{duty.title}</span>
                      {duty.lastChangeSummary && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                          <AlertTriangle
                            size={12}
                            className="text-amber-600 fill-amber-200 shrink-0"
                          />
                          {t("duty_changed_badge")}
                        </span>
                      )}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs md:text-sm font-semibold text-m3-on-surface-variant">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock size={14} className="text-m3-primary" />
                        {isOvernight
                          ? `${duty.date} ${duty.startTime} – ${effectiveEndDate} ${duty.endTime}`
                          : `${duty.startTime} – ${duty.endTime}`}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin size={14} className="text-m3-primary" />
                        {duty.location}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(duty)}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-m3-primary-container text-m3-on-primary-container hover:bg-m3-primary-container/80 text-xs font-bold transition-all"
                    >
                      <Edit size={14} />
                      <span>{t("edit")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDuty(duty)}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-50 text-red-700 border border-red-100 hover:bg-red-100 text-xs font-bold transition-all"
                    >
                      <Trash2 size={14} />
                      <span>{t("delete")}</span>
                    </button>
                  </div>
                </div>

                {duty.lastChangeSummary && (
                  <div className="bg-amber-50 border border-amber-300/80 rounded-2xl px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900">
                    <AlertTriangle
                      size={16}
                      className="text-amber-600 fill-amber-200 shrink-0 mt-0.5"
                    />
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-black">
                        {t("duty_changed_notice_title")}
                        {formatReqTimestamp(duty.lastChangedAt)
                          ? ` · ${formatReqTimestamp(duty.lastChangedAt)}`
                          : ""}
                      </p>
                      <p className="font-semibold text-amber-800 break-words">
                        {duty.lastChangeSummary}
                      </p>
                    </div>
                  </div>
                )}

                {/* Assigned Members */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider">
                    {t("duty_field_assigned")} ({assigned.length})
                  </p>
                  {assigned.length === 0 ? (
                    <p className="text-xs font-semibold text-m3-on-surface-variant/60 italic">
                      {t("duty_no_assigned_yet")}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {assigned.map((m, idx) => (
                        <span
                          key={`${duty.id}-${m.uid || idx}`}
                          className="px-3 py-1 rounded-full text-xs font-bold bg-m3-surface border border-m3-outline/15 text-m3-on-surface"
                        >
                          {m.rank ? `[${m.rank}] ` : ""}
                          {m.displayName}
                          {m.memberNumber ? ` (${m.memberNumber})` : ""}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {displayRemarks && (
                  <div className="bg-m3-surface-container/70 border border-m3-outline/10 rounded-2xl px-3.5 py-2.5 text-xs font-medium text-m3-on-surface-variant flex items-start gap-2">
                    <FileText size={14} className="shrink-0 mt-0.5 opacity-60" />
                    <span className="whitespace-pre-wrap break-words">
                      {displayRemarks}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-[#191c18]/45 backdrop-blur-[2px] z-[120] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-200">
          <div className="bg-m3-surface border border-m3-outline/15 rounded-t-[32px] rounded-b-none sm:rounded-[28px] shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-5 border-b border-m3-outline/10 flex items-center justify-between bg-white">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-m3-primary-container text-m3-primary flex items-center justify-center">
                  <CalendarCog size={20} />
                </div>
                <h2 className="text-lg font-black text-m3-on-surface">
                  {editingDuty ? t("duty_edit_title") : t("duty_add_title")}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-m3-surface-container text-m3-on-surface-variant"
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={handleSaveDuty}
              className="flex flex-col flex-1 overflow-hidden"
            >
              <div className="p-6 space-y-5 overflow-y-auto flex-1">
                {/* Title */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("duty_field_title")} *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={150}
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl px-4 py-3 text-sm font-bold outline-none"
                  />
                </div>

                {/* Start & End Date / Time */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("duty_field_start_date")} *
                    </label>
                    <input
                      type="date"
                      required
                      value={form.date}
                      onChange={(e) => {
                        const newDate = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          date: newDate,
                          endDate:
                            prev.endDate === prev.date || prev.endDate < newDate
                              ? newDate
                              : prev.endDate,
                        }));
                      }}
                      className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary rounded-2xl px-4 py-3 text-sm font-bold outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("duty_field_start_time")} *
                    </label>
                    <input
                      type="time"
                      required
                      value={form.startTime}
                      onChange={(e) =>
                        setForm({ ...form, startTime: e.target.value })
                      }
                      className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary rounded-2xl px-4 py-3 text-sm font-bold outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("duty_field_end_date")} *
                    </label>
                    <input
                      type="date"
                      required
                      min={form.date}
                      value={form.endDate}
                      onChange={(e) =>
                        setForm({ ...form, endDate: e.target.value })
                      }
                      className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary rounded-2xl px-4 py-3 text-sm font-bold outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("duty_field_end_time")} *
                    </label>
                    <input
                      type="time"
                      required
                      value={form.endTime}
                      onChange={(e) =>
                        setForm({ ...form, endTime: e.target.value })
                      }
                      className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary rounded-2xl px-4 py-3 text-sm font-bold outline-none"
                    />
                  </div>
                </div>

                {/* Location & Required Count */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("duty_field_location")} *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={form.location}
                      onChange={(e) =>
                        setForm({ ...form, location: e.target.value })
                      }
                      className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary rounded-2xl px-4 py-3 text-sm font-bold outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("duty_field_required")} *
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={200}
                      placeholder={t("duty_headcount_tbd_placeholder")}
                      value={form.requiredCount > 0 ? form.requiredCount : ""}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          requiredCount:
                            e.target.value.trim() === ""
                              ? 0
                              : Math.min(200, Math.max(0, Math.floor(Number(e.target.value) || 0))),
                        })
                      }
                      className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary rounded-2xl px-4 py-3 text-sm font-bold outline-none"
                    />
                  </div>
                </div>

                {/* Joint Division Duty Toggle */}
                <label className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-blue-50/60 border border-blue-200/70 text-xs font-bold text-blue-800 cursor-pointer select-none w-fit">
                  <input
                    type="checkbox"
                    checked={form.isJointDuty}
                    onChange={(e) =>
                      setForm({ ...form, isJointDuty: e.target.checked })
                    }
                    className="w-4 h-4 rounded border-blue-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>{t("duty_field_joint")}</span>
                </label>

                {/* Member Roster Picker (strictly from system users per A4) */}
                <div className="space-y-2.5 bg-white border border-m3-outline/15 rounded-2xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold text-m3-on-surface uppercase tracking-wider">
                      {t("duty_field_assigned")}
                    </label>
                    <span className="text-xs font-bold text-m3-primary bg-m3-primary-container/60 px-2.5 py-0.5 rounded-full">
                      {form.requiredCount > 0
                        ? t("duty_selected_count", {
                            selected: form.assignedMembers.length,
                            required: form.requiredCount,
                          })
                        : `${t("duty_assigned_only_badge", { count: form.assignedMembers.length })} · ${t("duty_headcount_tbd")}`}
                    </span>
                  </div>

                  {/* Selected Chips */}
                  {form.assignedMembers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pb-2 border-b border-m3-outline/10">
                      {form.assignedMembers.map((m) => (
                        <span
                          key={m.uid}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-m3-primary text-white text-xs font-bold"
                        >
                          <span>
                            {m.rank ? `[${m.rank}] ` : ""}
                            {m.displayName}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeSelectedMember(m.uid)}
                            className="hover:opacity-75"
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Search Input */}
                  <div className="relative">
                    <Search
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/60"
                      size={15}
                    />
                    <input
                      type="text"
                      placeholder={t("duty_search_members")}
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      className="w-full bg-m3-surface-container border border-m3-outline/15 rounded-xl pl-9 pr-9 py-2 text-xs font-semibold outline-none focus:border-m3-primary"
                    />
                    {memberSearch && (
                      <button
                        type="button"
                        onClick={() => setMemberSearch("")}
                        aria-label="清除搜尋"
                        title="清除搜尋"
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-m3-on-surface-variant/70 hover:text-m3-on-surface hover:bg-m3-outline/15 transition-colors"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>

                  {/* Scrollable Roster List */}
                  <div className="max-h-48 overflow-y-auto divide-y divide-m3-outline/10 border border-m3-outline/10 rounded-xl">
                    {filteredRosterUsers.length === 0 ? (
                      <div className="p-4 text-center text-xs font-semibold text-m3-on-surface-variant">
                        -
                      </div>
                    ) : (
                      filteredRosterUsers.map((u) => {
                        const selected = form.assignedMembers.some(
                          (m) => m.uid === u.uid,
                        );
                        return (
                          <button
                            key={u.uid}
                            type="button"
                            onClick={() => toggleMemberSelection(u)}
                            className={cn(
                              "w-full flex items-center justify-between px-3.5 py-2.5 text-left transition-colors text-xs",
                              selected
                                ? "bg-m3-primary-container/35"
                                : "hover:bg-m3-surface-container/60",
                            )}
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-m3-on-surface">
                                {u.displayName}
                              </span>
                              <span className="ml-2 text-m3-on-surface-variant font-semibold">
                                {(u.rank || "").toUpperCase()}
                                {u.memberNumber ? ` · ${u.memberNumber}` : ""}
                              </span>
                            </div>
                            <div
                              className={cn(
                                "w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors",
                                selected
                                  ? "bg-m3-primary border-m3-primary text-white"
                                  : "border-m3-outline/40 bg-white",
                              )}
                            >
                              {selected && <Check size={13} strokeWidth={3} />}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Remarks */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("duty_field_remarks")}
                  </label>
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={form.remarks}
                    onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                    className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary rounded-2xl px-4 py-3 text-sm font-medium outline-none resize-none"
                  />
                </div>
              </div>

              <div className="px-6 py-4 border-t border-m3-outline/10 bg-white flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="m3-button-secondary text-xs font-bold"
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="m3-button-primary text-xs font-bold px-8"
                >
                  {isSaving ? t("processing") : t("save_changes")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Preview Modal */}
      {showImportModal && importParseResult && (
        <div className="fixed inset-0 bg-[#191c18]/45 backdrop-blur-[2px] z-[125] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-200">
          <div className="bg-m3-surface border border-m3-outline/15 rounded-t-[32px] rounded-b-none sm:rounded-[28px] shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="px-6 py-5 border-b border-m3-outline/10 flex items-center justify-between bg-white shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-m3-primary-container text-m3-primary flex items-center justify-center shrink-0">
                  <Upload size={20} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-black text-m3-on-surface truncate">
                    {t("duty_import_modal_title")}
                  </h2>
                  <p className="text-xs font-semibold text-m3-on-surface-variant truncate">
                    {importFileName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isImportingDuties}
                onClick={() => setShowImportModal(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-m3-surface-container text-m3-on-surface-variant shrink-0"
              >
                <X size={20} />
              </button>
            </div>

            {/* Summary & Controls */}
            <div className="px-6 py-4 bg-m3-surface-container/60 border-b border-m3-outline/10 space-y-3 shrink-0">
              <div className="text-xs font-bold text-m3-on-surface bg-white border border-m3-outline/15 rounded-2xl px-4 py-2.5">
                {t("duty_import_summary", {
                  total: importParseResult.totalRows,
                  matched: importParseResult.rows.length,
                  notAssigned: importParseResult.ignoredNotAssigned,
                  nonCwb: importParseResult.ignoredNonCwb,
                })}
              </div>

              {mpColumnsDisplay && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-indigo-800 bg-indigo-50/80 border border-indigo-200/70 rounded-2xl px-4 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Users size={14} className="shrink-0 text-indigo-600" />
                    <span>
                      {t("duty_import_mp_detected", { cols: mpColumnsDisplay })}
                    </span>
                  </div>
                  {unmatchedMpTotal > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-bold shrink-0">
                      <AlertTriangle size={12} />
                      {t("duty_import_mp_unmatched_summary", {
                        count: unmatchedMpTotal,
                      })}
                    </span>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-m3-on-surface-variant cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={importHidePast}
                    onChange={(e) => setImportHidePast(e.target.checked)}
                    className="rounded border-m3-outline/40 text-m3-primary focus:ring-m3-primary"
                  />
                  <span>{t("duty_import_hide_past")}</span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAllVisibleImportSelection(true)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-m3-outline/15 text-xs font-bold text-m3-on-surface hover:bg-m3-surface-container transition-all"
                  >
                    {t("duty_import_select_all")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllVisibleImportSelection(false)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-m3-outline/15 text-xs font-bold text-m3-on-surface-variant hover:bg-m3-surface-container transition-all"
                  >
                    {t("duty_import_deselect_all")}
                  </button>
                </div>
              </div>
            </div>

            {/* Preview Table */}
            <div className="flex-1 overflow-auto bg-white">
              {visibleImportRows.length === 0 ? (
                <div className="py-16 text-center text-sm font-bold text-m3-on-surface-variant">
                  {t("duty_no_duties")}
                </div>
              ) : (
                <table className="w-full text-left border-collapse min-w-[820px]">
                  <thead className="sticky top-0 bg-m3-surface-container text-[11px] font-black uppercase tracking-wider text-m3-on-surface-variant border-b border-m3-outline/15 z-10">
                    <tr>
                      <th className="w-12 px-4 py-3 text-center">#</th>
                      <th className="px-3 py-3 whitespace-nowrap">
                        {t("duty_field_date")} / 時間
                      </th>
                      <th className="px-3 py-3">
                        {t("duty_field_title")} / {t("duty_field_location")}
                      </th>
                      <th className="w-56 px-3 py-3">
                        {t("duty_import_col_manpower")}
                      </th>
                      <th className="w-28 px-3 py-3 text-center whitespace-nowrap">
                        {t("duty_field_required")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-m3-outline/10 text-xs">
                    {visibleImportRows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={cn(
                          "transition-colors",
                          row.selected
                            ? "bg-m3-primary-container/20"
                            : "hover:bg-m3-surface-container/40",
                          row.existingDutyId &&
                            !row.canUpdateRoster &&
                            "opacity-70",
                        )}
                      >
                        <td className="px-4 py-3 text-center align-top">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={() =>
                              toggleImportRowSelected(row.rowNumber)
                            }
                            className="w-4 h-4 rounded border-m3-outline/40 text-m3-primary focus:ring-m3-primary mt-0.5 cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-3 align-top whitespace-nowrap">
                          <div className="font-black text-m3-on-surface">
                            {row.isOvernight
                              ? `${row.date} → ${row.endDate}`
                              : row.date}
                          </div>
                          <div className="text-m3-on-surface-variant font-semibold mt-0.5">
                            {row.startTime} – {row.endTime}
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {!row.existingDutyId ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                {t("duty_import_badge_new")}
                              </span>
                            ) : row.canUpdateRoster ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                {t("duty_import_badge_update_roster")}
                              </span>
                            ) : row.hasMpInput &&
                              !row.hasRosterChanges &&
                              row.unmatchedMpValues.length === 0 ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                                {t("duty_import_badge_unchanged")}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                {t("duty_import_duplicate_badge")}
                              </span>
                            )}
                            {row.isOvernight && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                {t("duty_overnight_badge")}
                              </span>
                            )}
                            {row.isPast && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-600">
                                {t("duty_import_past_badge")}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-m3-on-surface">
                              {row.title}
                            </span>
                            {row.isMultiDivision && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                {t("duty_import_multidiv_hint")}
                              </span>
                            )}
                          </div>
                          <div className="text-m3-on-surface-variant font-medium mt-0.5 flex items-center gap-1">
                            <MapPin size={12} className="shrink-0 opacity-60" />
                            <span>{row.location}</span>
                          </div>
                          {row.remarks && (
                            <div className="text-[11px] text-m3-on-surface-variant/70 mt-1 break-words">
                              {row.remarks}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 align-top">
                          {!row.hasMpInput ? (
                            <span className="text-[11px] font-medium text-m3-on-surface-variant/60 italic">
                              {row.existingDutyId
                                ? t("duty_import_mp_keep_existing", {
                                    count: row.existingAssignedCount,
                                  })
                                : t("duty_import_mp_pending")}
                            </span>
                          ) : (
                            <div className="space-y-1.5">
                              {row.existingDutyId && row.canUpdateRoster && (
                                <div className="text-[10px] font-bold text-indigo-700">
                                  {t("duty_import_mp_diff", {
                                    from: row.existingAssignedCount,
                                    to: row.matchedMembers.length,
                                  })}
                                </div>
                              )}
                              {row.matchedMembers.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {row.matchedMembers.map((m) => (
                                    <span
                                      key={m.uid}
                                      className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200"
                                    >
                                      {m.rank ? `[${m.rank}] ` : ""}
                                      {m.displayName}
                                      {m.memberNumber
                                        ? ` (${m.memberNumber})`
                                        : ""}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {row.unmatchedMpValues.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {row.unmatchedMpValues.map((val, idx) => (
                                    <span
                                      key={`${row.rowNumber}-unmatched-${idx}`}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300"
                                    >
                                      <AlertTriangle size={10} />
                                      {t("duty_import_mp_not_found", {
                                        value: val,
                                      })}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-center align-top">
                          <input
                            type="number"
                            min={0}
                            max={200}
                            placeholder={t("duty_headcount_tbd_placeholder")}
                            value={row.requiredCount > 0 ? row.requiredCount : ""}
                            onChange={(e) =>
                              updateImportRowRequiredCount(
                                row.rowNumber,
                                e.target.value,
                              )
                            }
                            className="w-24 text-center bg-m3-surface border border-m3-outline/20 focus:border-m3-primary rounded-xl px-2 py-1.5 font-bold outline-none"
                          />
                          {row.requiredCount === 0 && (
                            <div className="text-[10px] font-bold text-slate-500 mt-1">
                              {t("duty_headcount_tbd")}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-m3-outline/10 bg-white flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                disabled={isImportingDuties}
                onClick={() => setShowImportModal(false)}
                className="m3-button-secondary text-xs font-bold"
              >
                {t("cancel")}
              </button>
              <button
                type="button"
                disabled={isImportingDuties || selectedImportRows.length === 0}
                onClick={handleConfirmImportDuties}
                className="m3-button-primary text-xs font-bold px-6 inline-flex items-center gap-2"
              >
                {isImportingDuties && (
                  <Loader2 size={14} className="animate-spin" />
                )}
                <span>
                  {selectedCreateCount > 0 && selectedUpdateCount > 0
                    ? t("duty_import_confirm_mixed", {
                        created: selectedCreateCount,
                        updated: selectedUpdateCount,
                      })
                    : selectedUpdateCount > 0
                      ? t("duty_import_confirm_update_only", {
                          updated: selectedUpdateCount,
                        })
                      : t("duty_import_confirm_btn", {
                          count: selectedCreateCount,
                        })}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Duty Request Modal */}
      {rejectingRequest && (
        <div className="fixed inset-0 bg-[#191c18]/45 backdrop-blur-[2px] z-[130] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-200">
          <div className="bg-m3-surface border border-m3-outline/15 rounded-t-[32px] rounded-b-none sm:rounded-[28px] shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-m3-outline/10 bg-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center">
                  <XCircle size={20} />
                </div>
                <h2 className="text-lg font-black text-m3-on-surface">
                  {t("duty_req_reject_modal_title")}
                </h2>
              </div>
              <button
                type="button"
                disabled={isRejecting}
                onClick={() => setRejectingRequest(null)}
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-m3-surface-container text-m3-on-surface-variant"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleConfirmReject} className="p-6 space-y-4">
              <div className="bg-white rounded-2xl border border-m3-outline/15 p-4 space-y-1">
                <p className="font-black text-sm text-m3-on-surface">
                  {rejectingRequest.rank ? `[${rejectingRequest.rank}] ` : ""}
                  {rejectingRequest.displayName}
                  {rejectingRequest.memberNumber
                    ? ` (${rejectingRequest.memberNumber})`
                    : ""}
                </p>
                <p className="text-xs font-semibold text-m3-on-surface-variant">
                  {rejectingRequest.dutyTitle} · {rejectingRequest.dutyDate}{" "}
                  {rejectingRequest.dutyStartTime}–{rejectingRequest.dutyEndTime}
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  {t("duty_req_rejection_reason_label")} *
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    t("duty_req_quick_reason_1"),
                    t("duty_req_quick_reason_2"),
                    t("duty_req_quick_reason_3"),
                  ].map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setRejectReason(reason)}
                      className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-m3-surface-container hover:bg-rose-50 hover:text-rose-700 border border-m3-outline/15 transition-colors"
                    >
                      {reason}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  required
                  maxLength={500}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder={t("duty_req_reject_reason_placeholder")}
                  className="w-full bg-white border border-m3-outline/20 focus:border-rose-500 focus:ring-1 focus:ring-rose-500 rounded-2xl px-4 py-3 text-sm font-medium outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isRejecting}
                  onClick={() => setRejectingRequest(null)}
                  className="m3-button-secondary text-xs font-bold"
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={isRejecting || !rejectReason.trim()}
                  className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-sm"
                >
                  {isRejecting && <Loader2 size={14} className="animate-spin" />}
                  <span>{t("duty_req_reject_confirm_btn")}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Export Understaffed Duties Appeal Text Modal */}
      {showExportShortageModal && (
        <div className="fixed inset-0 bg-[#191c18]/45 backdrop-blur-[2px] z-[130] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-200">
          <div className="bg-m3-surface border border-m3-outline/15 rounded-t-[32px] rounded-b-none sm:rounded-[28px] shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 border-b border-m3-outline/10 bg-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                  <Share2 size={20} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-black text-m3-on-surface truncate">
                    {t("duty_export_shortage_title")}
                  </h2>
                  <p className="text-xs font-semibold text-m3-on-surface-variant">
                    {exportPeriodLabel} ·{" "}
                    {t("duty_export_found_count", {
                      count: shortageDutiesForExport.length,
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExportShortageModal(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-m3-surface-container text-m3-on-surface-variant shrink-0"
              >
                <X size={20} />
              </button>
            </div>

            {/* Controls */}
            <div className="px-6 py-4 bg-m3-surface-container/60 border-b border-m3-outline/10 space-y-3 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5 bg-white p-1 rounded-2xl border border-m3-outline/10">
                  {(
                    [
                      { id: "this_month", label: t("duty_export_scope_this_month") },
                      { id: "next_month", label: t("duty_export_scope_next_month") },
                      { id: "all", label: t("duty_export_scope_all_upcoming") },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExportScope(opt.id)}
                      className={cn(
                        "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all",
                        exportScope === opt.id
                          ? "bg-amber-500 text-white shadow-xs"
                          : "text-m3-on-surface-variant hover:text-m3-on-surface",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-200">
                  {t("duty_export_found_count", {
                    count: shortageDutiesForExport.length,
                  })}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-m3-on-surface-variant cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={exportIncludeTbd}
                    onChange={(e) => setExportIncludeTbd(e.target.checked)}
                    className="rounded border-m3-outline/40 text-amber-600 focus:ring-amber-500"
                  />
                  <span>{t("duty_export_include_tbd")}</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-m3-on-surface-variant cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={exportIncludeRemarks}
                    onChange={(e) => setExportIncludeRemarks(e.target.checked)}
                    className="rounded border-m3-outline/40 text-amber-600 focus:ring-amber-500"
                  />
                  <span>{t("duty_export_include_remarks")}</span>
                </label>
              </div>
            </div>

            {/* Body */}
            <div className="p-6 flex-1 overflow-y-auto bg-white">
              {shortageDutiesForExport.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <CheckCircle2
                    size={44}
                    className="mx-auto text-emerald-500/70"
                  />
                  <p className="text-sm font-bold text-m3-on-surface-variant">
                    {t("duty_export_none_found")}
                  </p>
                </div>
              ) : (
                <textarea
                  rows={14}
                  value={exportTextDraft}
                  onChange={(e) => setExportTextDraft(e.target.value)}
                  className="w-full bg-m3-surface-container/50 border border-m3-outline/20 focus:bg-white focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl p-4 text-xs sm:text-sm font-medium leading-relaxed text-m3-on-surface outline-none resize-y"
                />
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-m3-outline/10 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                disabled={shortageDutiesForExport.length === 0}
                onClick={() => {
                  setExportTextDraft(buildShortageAppealText());
                  setCopiedShortageText(false);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-m3-on-surface-variant hover:bg-m3-surface-container disabled:opacity-40 transition-colors"
              >
                <RotateCcw size={14} />
                <span>{t("duty_export_reset_text")}</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!exportTextDraft.trim()}
                  onClick={handleDownloadShortageTxt}
                  className="m3-button-tonal text-xs font-bold px-4 inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <FileDown size={15} />
                  <span>{t("duty_export_download_txt")}</span>
                </button>
                <button
                  type="button"
                  disabled={!exportTextDraft.trim()}
                  onClick={handleCopyShortageText}
                  className={cn(
                    "px-5 py-2.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-all shadow-sm disabled:opacity-40",
                    copiedShortageText
                      ? "bg-emerald-600 text-white"
                      : "bg-m3-primary text-white hover:opacity-95",
                  )}
                >
                  {copiedShortageText ? (
                    <Check size={15} strokeWidth={2.5} />
                  ) : (
                    <Copy size={15} />
                  )}
                  <span>
                    {copiedShortageText
                      ? t("duty_export_copied_btn")
                      : t("duty_export_copy_btn")}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DutyManagement;
