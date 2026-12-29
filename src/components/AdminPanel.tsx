import * as React from "react";
import { 
  Shield, RefreshCw, LogOut, User as UserIcon, Plus, FileSpreadsheet, 
  Key, MoreVertical, Edit, Check, UserX, Trash2, QrCode, FileDown, Upload, Package, Bug,
  BellRing, Loader2, X, Send, Smartphone, AlertTriangle
} from "lucide-react";

const AdminDiagnostics = React.lazy(() => import("./AdminDiagnostics"));
import Papa from "papaparse";
import { format } from "date-fns";
import {
  collection,
  doc,
  writeBatch,
  serverTimestamp,
  setDoc,
  updateDoc,
  onSnapshot,
} from "firebase/firestore";
import { db, auth, adminCreateUser } from "../firebase";
import { UserProfile, Equipment, UserRole, PushTokenRecord } from "../types";
import { cn } from "../lib/utils";
import { sanitizeSpreadsheetCell, generateStrongRandomPassword } from "../lib/sanitize";
import { sendAdminWelcomeEmail } from "../lib/welcomeEmail";
import {
  sendPushViaBackendOrFunction,
  showLocalPreviewNotification,
} from "../lib/pushNotifications";
import { StatusBadge } from "./StatusBadge";

interface AdminPanelProps {
  user: any;
  userProfile: UserProfile | null;
  users: UserProfile[];
  equipment: Equipment[];
  activeMenuId: string | null;
  isImporting: boolean;
  isLocked: boolean;
  t: (key: string, variables?: Record<string, string | number>) => string;
  setActiveTab: (tab: any) => void;
  logout: () => void;
  setActiveMenuId: (id: string | null) => void;
  setShowAddUserModal: (show: boolean) => void;
  setSelectedBulkUserIds: (ids: string[]) => void;
  setShowBulkPasswordModal: (show: boolean) => void;
  setEditingUser: (user: UserProfile) => void;
  setShowEditUserModal: (show: boolean) => void;
  handleAmendUserPassword: (user: UserProfile) => void;
  handleToggleUserStatus: (user: UserProfile) => void;
  updateUserRole: (user: UserProfile, newRole: UserRole) => void;
  handleMigrateEquipmentIDs: () => void;
  handleBatchQrCodes: () => void;
  setQrData: (data: { name: string; code: string }[]) => void;
  setShowQrModal: (show: boolean) => void;
  setEditingEquipment: (eq: Equipment) => void;
  setShowEditModal: (show: boolean) => void;
  setShowAddModal: (show: boolean) => void;
  deleteEquipment: (id: string) => void;
  setIsImporting: (val: boolean) => void;
  formatDateTime: (date: any) => string;
  handleImportCSV: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onNotify?: (payload: {
    type: "success" | "error" | "info";
    title?: string;
    message: string;
  }) => void;
  onAuditLog?: (
    action: string,
    targetId: string,
    targetName: string,
    details?: string,
  ) => void | Promise<void>;
}

const AdminPanel: React.FC<AdminPanelProps> = ({
  user,
  userProfile,
  users,
  equipment,
  activeMenuId,
  isImporting,
  isLocked,
  t,
  setActiveTab,
  logout,
  setActiveMenuId,
  setShowAddUserModal,
  setSelectedBulkUserIds,
  setShowBulkPasswordModal,
  setEditingUser,
  setShowEditUserModal,
  handleAmendUserPassword,
  handleToggleUserStatus,
  updateUserRole,
  handleMigrateEquipmentIDs,
  handleBatchQrCodes,
  setQrData,
  setShowQrModal,
  setEditingEquipment,
  setShowEditModal,
  setShowAddModal,
  deleteEquipment,
  setIsImporting,
  formatDateTime,
  handleImportCSV: propHandleImportCSV,
  onNotify,
  onAuditLog,
}) => {
  const [adminSubTab, setAdminSubTab] = React.useState<"console" | "debug">("console");
  const [pushTokens, setPushTokens] = React.useState<(PushTokenRecord & { id: string })[]>([]);
  const [showPushTestModal, setShowPushTestModal] = React.useState(false);
  const [pushTargetUid, setPushTargetUid] = React.useState<string>("");
  const [pushTestTitle, setPushTestTitle] = React.useState<string>("銅鑼灣支隊 - 內部測試通知");
  const [pushTestBody, setPushTestBody] = React.useState<string>("");
  const [pushTestTab, setPushTestTab] = React.useState<"duties" | "return" | "duty-manage">("duties");
  const [isSendingPushTest, setIsSendingPushTest] = React.useState(false);
  const [pushTestResult, setPushTestResult] = React.useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  React.useEffect(() => {
    if (userProfile?.role !== "admin") {
      setPushTokens([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, "push_tokens"),
      (snap) => {
        setPushTokens(
          snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as PushTokenRecord) }),
          ),
        );
      },
      (err) => {
        console.warn("AdminPanel push_tokens listener warning:", err);
      },
    );
    return () => unsub();
  }, [userProfile?.role]);

  const pushTokensByUserId = React.useMemo(() => {
    const map = new Map<string, (PushTokenRecord & { id: string })[]>();
    for (const tok of pushTokens) {
      if (!tok.userId) continue;
      const list = map.get(tok.userId) || [];
      list.push(tok);
      map.set(tok.userId, list);
    }
    return map;
  }, [pushTokens]);

  const sortedUsersForPushTest = React.useMemo(
    () =>
      [...users]
        .filter((u) => !u.disabled)
        .sort((a, b) => (a.displayName || "").localeCompare(b.displayName || "")),
    [users],
  );

  const openPushTestModal = (targetUser?: UserProfile) => {
    const chosen =
      targetUser ||
      sortedUsersForPushTest.find((u) => u.uid === user?.uid) ||
      sortedUsersForPushTest[0] ||
      null;
    const chosenUid = chosen?.uid || "";
    const chosenName = chosen?.displayName || "";
    setPushTargetUid(chosenUid);
    setPushTestTitle("銅鑼灣支隊 - 內部測試通知");
    setPushTestBody(
      chosenName
        ? `您好 ${chosenName}，這是一則由管理員發出的手機推播測試訊息。`
        : "這是一則由管理員發出的手機推播測試訊息。",
    );
    setPushTestTab("duties");
    setPushTestResult(null);
    setShowPushTestModal(true);
  };

  const selectedPushUser = React.useMemo(
    () => users.find((u) => u.uid === pushTargetUid) || null,
    [users, pushTargetUid],
  );

  const selectedUserTokens = React.useMemo(
    () => (pushTargetUid ? pushTokensByUserId.get(pushTargetUid) || [] : []),
    [pushTokensByUserId, pushTargetUid],
  );

  const handleSendPushTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pushTargetUid) return;
    const title = pushTestTitle.trim();
    const body = pushTestBody.trim();
    if (!title || !body) {
      setPushTestResult({ ok: false, message: "請填寫通知標題及內容。" });
      return;
    }

    setIsSendingPushTest(true);
    setPushTestResult(null);
    try {
      const targetUrl = `/?tab=${pushTestTab}`;
      const res = await sendPushViaBackendOrFunction({
        userIds: [pushTargetUid],
        title,
        body,
        url: targetUrl,
        tab: pushTestTab,
        tag: "cwb-admin-test",
        allowCallableFallback: true,
      });

      if (res.ok) {
        const viaLabel =
          res.via === "cloud_function" ? "Cloud Functions" : "後端 API";
        const msg =
          res.sent > 0
            ? `發送成功（經 ${viaLabel}）：已送達 ${res.sent} 台裝置${res.removed > 0 ? `，並自動清除 ${res.removed} 個失效 Token` : ""}。`
            : `已完成呼叫（經 ${viaLabel}），但該使用者目前沒有可送達的有效裝置 Token。`;
        setPushTestResult({ ok: res.sent > 0, message: msg });
        onNotify?.({
          type: res.sent > 0 ? "success" : "info",
          message: msg,
        });
        void onAuditLog?.(
          "測試手機通知 Test Push Notification",
          pushTargetUid,
          selectedPushUser?.displayName || pushTargetUid,
          `標題: ${title} | 結果: ${res.sent} 台已送達 (${viaLabel})`,
        );
      } else {
        setPushTestResult({
          ok: false,
          message: res.error || "發送測試通知失敗，請確認後端憑證或 Cloud Functions 已部署。",
        });
      }
    } finally {
      setIsSendingPushTest(false);
    }
  };

  const handleLocalPreviewPush = async () => {
    try {
      await showLocalPreviewNotification({
        title: pushTestTitle.trim() || "銅鑼灣支隊 - 本機預覽通知",
        body: pushTestBody.trim() || "這是本機 PWA 通知顯示預覽。",
        url: `/?tab=${pushTestTab}`,
        tab: pushTestTab,
      });
      setPushTestResult({
        ok: true,
        message: "已觸發本機通知預覽（請留意系統通知列）。",
      });
    } catch (err: any) {
      setPushTestResult({
        ok: false,
        message: err?.message || "無法顯示本機通知預覽。",
      });
    }
  };
  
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

  const handleImportCSV = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || userProfile?.role !== "admin") return;

    setIsImporting(true);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        try {
          const toAdd: any[] = [];
          const toUpdate: any[] = [];

          for (const row of results.data as any[]) {
            const name = row[t("csv_header_name")];
            const category = row[t("csv_header_category")];
            const equipmentCode = row[t("csv_header_uid")];
            const purchaseDate = row[t("csv_header_purchase_date")];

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
                category: category || t("others_category"),
                equipmentCode,
                purchaseDate: purchaseDate || null,
              });
            }
          }

          if (toUpdate.length > 0) {
             // For simplicity in the child component, we'll just confirm or alert
             if (confirm(t("import_confirm", { count1: toUpdate.length, count2: toAdd.length }))) {
               await executeImport(toAdd, toUpdate);
             }
          } else if (toAdd.length > 0) {
            await executeImport(toAdd, []);
          } else {
            onNotify?.({ type: "error", message: t("import_invalid") });
          }
        } catch (error) {
          console.error("Import error:", error);
          onNotify?.({ type: "error", message: t("import_failed") });
        } finally {
          setIsImporting(false);
          if (event.target) event.target.value = "";
        }
      },
    });
  };

  const executeImport = async (toAdd: any[], toUpdate: any[]) => {
    setIsImporting(true);
    try {
      for (const item of toAdd) {
        const hexId = getUniqueHexID();
        await setDoc(doc(db, "equipment", hexId), {
          ...item,
          id: hexId,
          status: "available",
          lastUpdated: serverTimestamp(),
        });
      }

      for (const item of toUpdate) {
        const { id, ...data } = item;
        await updateDoc(doc(db, "equipment", id), {
          ...data,
          lastUpdated: serverTimestamp(),
        });
      }
      void onAuditLog?.(
        "批次匯入裝備 Batch Import Equipment",
        "EQUIPMENT_IMPORT",
        "裝備名冊匯入",
        `新增: ${toAdd.length}, 更新: ${toUpdate.length}`,
      );
      onNotify?.({ type: "success", message: t("import_success") });
    } catch (error) {
      console.error("Execution error:", error);
      onNotify?.({ type: "error", message: t("import_error") });
    } finally {
      setIsImporting(false);
    }
  };

  const handleExportCSV = () => {
    const exportData = equipment.map((item) => ({
      [t("csv_header_name")]: sanitizeSpreadsheetCell(item.name),
      [t("csv_header_category")]: sanitizeSpreadsheetCell(item.category),
      [t("csv_header_uid")]: sanitizeSpreadsheetCell(item.equipmentCode),
      [t("csv_header_purchase_date")]: sanitizeSpreadsheetCell(item.purchaseDate || ""),
      [t("csv_header_status")]: sanitizeSpreadsheetCell(item.status === "available" ? t("available_status") : t("borrowed_status")),
      [t("csv_header_borrower")]: sanitizeSpreadsheetCell(item.currentBorrowerName || ""),
      [t("csv_header_last_updated")]: sanitizeSpreadsheetCell(formatDateTime(item.lastUpdated)),
    }));

    const csv = Papa.unparse(exportData);
    const blob = new Blob(["\ufeff" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      `equipment_list_${format(new Date(), "yyyyMMdd")}.csv`,
    );
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportUsersCSV = () => {
    if (userProfile?.role !== "admin") return;

    const exportData = users.map((u) => {
      return {
        [t("csv_header_name")]: sanitizeSpreadsheetCell(u.displayName),
        [t("csv_header_member_no")]: sanitizeSpreadsheetCell(u.memberNumber || ""),
        [t("csv_header_rank")]: sanitizeSpreadsheetCell(u.rank || ""),
        [t("csv_header_email")]: sanitizeSpreadsheetCell(u.email),
        [t("csv_header_role")]: sanitizeSpreadsheetCell(u.role),
        [t("csv_header_status")]: sanitizeSpreadsheetCell(u.disabled ? t("status_disabled") : t("status_normal")),
      };
    });

    const csv = Papa.unparse(exportData);
    const blob = new Blob(["\ufeff" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      `user_list_${format(new Date(), "yyyyMMdd")}.csv`,
    );
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const downloadUserTemplate = () => {
    const headers = [t("csv_header_name"), t("csv_header_email"), t("csv_header_role"), t("csv_header_rank"), t("csv_header_member_no")];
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

    onNotify?.({ type: "info", message: t("import_starting") });
    
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        let successCount = 0;
        let errorCount = 0;

        try {
          for (const row of results.data as any[]) {
            const displayName = row[t("csv_header_name")] || row["displayName"];
            const email = row[t("csv_header_email")] || row["email"];
            const role = row[t("csv_header_role")] || row["role"] || "user";
            const rank = row[t("csv_header_rank")] || row["rank"] || "";
            const memberNumber = row[t("csv_header_member_no")] || row["memberNumber"] || "";

            if (!displayName || !email) continue;

            try {
              const idToken = await auth.currentUser?.getIdToken();
              const normalizedRole =
                role === "admin"
                  ? "admin"
                  : role === "duty_admin"
                    ? "duty_admin"
                    : "user";
              let createdViaServer = false;
              let welcomeSentByServer = false;

              if (idToken) {
                const resp = await fetch("/api/admin/users/create", {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${idToken}`,
                  },
                  body: JSON.stringify({
                    email,
                    displayName,
                    role: normalizedRole,
                    rank: rank.toUpperCase(),
                    memberNumber,
                    sendWelcomeEmail: true,
                    appUrl: window.location.origin,
                  }),
                });
                if (resp.ok) {
                  createdViaServer = true;
                  const respData = await resp.json().catch(() => ({} as any));
                  welcomeSentByServer = respData?.welcomeEmail?.sent === true;
                }
              }

              if (!createdViaServer) {
                // Fallback: use cryptographically strong random password (never a hardcoded default)
                const randomPassword = generateStrongRandomPassword(24);
                const newUser = await adminCreateUser(email, randomPassword, displayName);
                await setDoc(doc(db, "users", newUser.uid), {
                  uid: newUser.uid,
                  displayName,
                  email,
                  role: normalizedRole,
                  rank: rank.toUpperCase(),
                  memberNumber,
                  createdAt: serverTimestamp(),
                  disabled: false,
                });
              }

              if (!welcomeSentByServer) {
                // Send branded welcome email with username & password reset link (falls back to Firebase reset email)
                const mailRes = await sendAdminWelcomeEmail({
                  email,
                  displayName,
                  role: normalizedRole,
                  rank: rank.toUpperCase(),
                  memberNumber,
                  fallbackToFirebaseReset: true,
                });
                if (!mailRes.ok) {
                  console.warn(`Welcome/reset email skipped for ${email}:`, mailRes.error || "Unknown error");
                }
              }
              successCount++;
            } catch (err) {
              console.error(`Error creating user ${email}:`, err);
              errorCount++;
            }
          }
          void onAuditLog?.(
            "批次匯入隊員 Batch Import Users",
            "USERS_IMPORT",
            "隊員名冊匯入",
            `成功: ${successCount}, 失敗: ${errorCount}`,
          );
          onNotify?.({
            type: "success",
            message: t("import_result", { success: successCount, error: errorCount }),
          });
        } catch (error) {
          console.error("Batch import error:", error);
          onNotify?.({ type: "error", message: t("import_error") });
        } finally {
          if (e.target) e.target.value = "";
        }
      },
    });
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Top Admin Controls */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 pb-6 border-b border-m3-outline/20">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 bg-m3-primary text-m3-on-primary rounded-2xl flex items-center justify-center shadow-lg">
            <Shield size={32} />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-bold tracking-tight text-m3-on-surface">
              {t("admin_system")}
            </h1>
            <p className="text-[0.625rem] font-bold text-m3-on-surface-variant uppercase tracking-[0.2em] opacity-60">
              {t("admin_console")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <div className="inline-flex p-1 rounded-2xl bg-m3-surface-container border border-m3-outline/15 shadow-sm">
            <button
              onClick={() => setAdminSubTab("console")}
              className={cn(
                "px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all",
                adminSubTab === "console"
                  ? "bg-m3-primary text-m3-on-primary shadow-sm"
                  : "text-m3-on-surface-variant hover:text-m3-on-surface",
              )}
            >
              <Shield size={15} />
              <span>{t("admin_tab_console")}</span>
            </button>
            <button
              onClick={() => setAdminSubTab("debug")}
              className={cn(
                "px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all",
                adminSubTab === "debug"
                  ? "bg-m3-primary text-m3-on-primary shadow-sm"
                  : "text-m3-on-surface-variant hover:text-m3-on-surface",
              )}
            >
              <Bug size={15} />
              <span>{t("admin_tab_debug")}</span>
            </button>
          </div>
          <button
            onClick={logout}
            className="m3-button-tonal bg-red-50 text-red-700 hover:bg-red-100 px-5 py-2.5 flex items-center gap-2.5 shadow-sm border-none text-sm"
          >
            <LogOut size={17} />
            <span>{t("logout_system")}</span>
          </button>
        </div>
      </div>

      {adminSubTab === "debug" ? (
        <React.Suspense
          fallback={
            <div className="p-12 text-center text-sm font-bold text-m3-on-surface-variant animate-pulse">
              正在載入診斷面板 Loading Diagnostics...
            </div>
          }
        >
          <AdminDiagnostics
            user={user}
            userProfile={userProfile}
            usersCount={users.length}
            equipmentCount={equipment.length}
            t={t}
          />
        </React.Suspense>
      ) : (
        <>

      {/* User Management */}
      <div className="bg-m3-surface-container rounded-[32px] shadow-sm border border-m3-outline/10">
        <div className="bg-m3-primary/5 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-m3-outline/10 rounded-t-[32px]">
          <div className="flex items-center gap-3">
            <UserIcon size={24} className="text-m3-primary" />
            <h2 className="text-xl font-bold text-m3-on-surface tracking-tight">
              {t("nav_users")}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowAddUserModal(true)}
              className="m3-button-primary px-3.5 py-2 text-sm shadow-sm flex items-center gap-1.5"
            >
              <Plus size={14} />
              {t("add_user")}
            </button>
            <button
              onClick={handleExportUsersCSV}
              className="m3-button-tonal px-3.5 py-2 text-sm shadow-sm flex items-center gap-1.5 border-none"
            >
              <FileSpreadsheet size={14} />
              {t("export_users")}
            </button>
            <button
              onClick={() => openPushTestModal()}
              className="m3-button-tonal bg-sky-50 text-sky-700 hover:bg-sky-100 px-3.5 py-2 text-sm shadow-sm border-none flex items-center gap-1.5"
            >
              <BellRing size={14} />
              {t("admin_push_test_btn")}
            </button>
            <button
              onClick={() => {
                setSelectedBulkUserIds(users.map((u) => u.uid));
                setShowBulkPasswordModal(true);
              }}
              className="m3-button-tonal bg-orange-50 text-orange-700 hover:bg-orange-100 px-3.5 py-2 text-sm shadow-sm border-none flex items-center gap-1.5"
            >
              <Key size={14} />
              {t("bulk_password")}
            </button>
            <span className="bg-m3-surface text-m3-on-surface-variant text-sm px-3 py-1.5 rounded-full font-bold border border-m3-outline/10">
              {users.length} {t("users_count")}
            </span>
          </div>
        </div>
        <div className="md:hidden space-y-4 p-4 border-b border-m3-outline/10">
          {users.map((u) => (
            <div
              key={u.uid}
              className="bg-m3-surface border border-m3-outline/10 rounded-[24px] p-5 shadow-sm relative overflow-hidden"
            >
              {u.disabled && (
                <div className="absolute top-0 right-0 bg-red-500 text-white text-[0.5rem] font-black uppercase px-3 py-1 rounded-bl-xl shadow-sm z-10">
                  {t("status_disabled")}
                </div>
              )}
              <div className="flex justify-between items-start mb-4">
                <div>
                  <div className="font-black text-lg text-m3-on-surface">
                    {u.displayName}
                  </div>
                  <div className="text-[0.625rem] font-mono font-bold text-m3-on-surface-variant opacity-60 uppercase tracking-widest mt-0.5">
                    {u.email}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <button
                    onClick={() =>
                      setActiveMenuId(
                        activeMenuId === u.uid ? null : u.uid,
                      )
                    }
                    className="p-2 hover:bg-m3-surface-variant/30 rounded-full transition-all text-m3-on-surface-variant"
                  >
                    <MoreVertical size={20} />
                  </button>
                  <span
                    className={cn(
                      "px-3 py-1 text-[0.5625rem] font-black uppercase tracking-widest rounded-lg shadow-sm border",
                      u.role === "admin"
                        ? "bg-m3-primary text-m3-on-primary border-m3-primary/10"
                        : u.role === "duty_admin"
                          ? "bg-indigo-100 text-indigo-800 border-indigo-200"
                          : "bg-m3-secondary-container text-m3-on-secondary-container border-m3-secondary/10",
                    )}
                  >
                    {u.role === "duty_admin" ? t("duty_admin") : u.role}
                  </span>
                  {(pushTokensByUserId.get(u.uid)?.length || 0) > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[0.5625rem] font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <BellRing size={10} />
                      {t("admin_push_status_enabled", {
                        count: pushTokensByUserId.get(u.uid)?.length || 0,
                      })}
                    </span>
                  ) : (
                    <span className="text-[0.5625rem] font-semibold text-m3-on-surface-variant/50">
                      {t("admin_push_status_disabled")}
                    </span>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-4 border-t border-m3-outline/5">
                <div className="bg-m3-surface-container-highest/20 rounded-xl p-3">
                   <p className="text-[0.5625rem] font-bold text-m3-on-surface-variant/40 uppercase tracking-[0.15em] mb-1">
                    {t("member_no")}
                  </p>
                  <p className="font-mono font-bold text-xs">
                    {u.memberNumber || "-"}
                  </p>
                </div>
                <div className="bg-m3-surface-container-highest/20 rounded-xl p-3">
                  <p className="text-[0.5625rem] font-bold text-m3-on-surface-variant/40 uppercase tracking-[0.15em] mb-1">
                    {t("rank")}
                  </p>
                  <p className="font-bold text-xs uppercase">
                    {u.rank || "-"}
                  </p>
                </div>
              </div>

              {activeMenuId === u.uid && (
                <div className="mt-4 p-2 bg-m3-surface-container rounded-2xl border border-m3-outline/10 space-y-1 animate-in slide-in-from-top-2 duration-200">
                  <button
                    onClick={() => {
                      setEditingUser(u);
                      setShowEditUserModal(true);
                      setActiveMenuId(null);
                    }}
                    className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-xl transition-colors"
                  >
                    <Edit size={16} className="text-blue-500" />
                    {t("edit_profile")}
                  </button>
                  <button
                    onClick={() => {
                      openPushTestModal(u);
                      setActiveMenuId(null);
                    }}
                    className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-sky-700 w-full text-left hover:bg-sky-50 rounded-xl transition-colors"
                  >
                    <BellRing size={16} className="text-sky-600" />
                    {t("admin_push_test_user_action")}
                  </button>
                  <button
                    onClick={() => {
                      handleAmendUserPassword(u);
                      setActiveMenuId(null);
                    }}
                    className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-xl transition-colors"
                  >
                    <Key size={16} className="text-orange-500" />
                    {t("reset_password")}
                  </button>
                  <button
                    onClick={() => {
                      handleToggleUserStatus(u);
                      setActiveMenuId(null);
                    }}
                    disabled={u.uid === user?.uid}
                    className={cn(
                      "flex items-center gap-3 px-4 py-3 text-sm font-bold w-full text-left hover:bg-m3-surface-variant/30 rounded-xl transition-colors disabled:opacity-30",
                      u.disabled ? "text-green-600" : "text-red-600",
                    )}
                  >
                    {u.disabled ? (
                      <Check size={16} />
                    ) : (
                      <UserX size={16} />
                    )}
                    {u.disabled ? t("enable_account") : t("disable_account")}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="hidden md:block overflow-x-auto overflow-visible">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-m3-surface-container-highest/30 text-[0.625rem] font-bold uppercase tracking-wider text-m3-on-surface-variant border-b border-m3-outline/10">
                <th className="px-5 py-3.5">{t("display_name")}</th>
                <th className="px-5 py-3.5">{t("member_no")}</th>
                <th className="px-5 py-3.5">{t("rank")}</th>
                <th className="px-5 py-3.5">{t("email")}</th>
                <th className="px-5 py-3.5">{t("role")}</th>
                <th className="px-5 py-3.5 text-right">{t("actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-m3-outline/5">
              {users.map((u) => (
                <tr
                  key={u.uid}
                  className="hover:bg-m3-primary/5 transition-colors group"
                >
                  <td className="px-5 py-3.5 font-bold text-xs md:text-sm text-m3-on-surface">
                    {u.displayName}
                  </td>
                  <td className="px-5 py-3.5 text-[0.625rem] md:text-xs font-mono font-bold text-m3-on-surface-variant">
                    {u.memberNumber || "-"}
                  </td>
                  <td className="px-5 py-3.5 text-[0.625rem] md:text-xs font-bold text-m3-on-surface-variant">
                    {u.rank || "-"}
                  </td>
                  <td className="px-5 py-3.5 text-[0.625rem] md:text-xs font-mono opacity-70 text-m3-on-surface-variant">
                    {u.email}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex flex-col gap-1">
                      <span
                        className={cn(
                          "px-3 py-1 text-xs font-bold uppercase tracking-wider rounded-full w-fit shadow-sm",
                          u.role === "admin"
                            ? "bg-m3-primary text-m3-on-primary"
                            : u.role === "duty_admin"
                              ? "bg-indigo-100 text-indigo-800"
                              : "bg-m3-secondary-container text-m3-on-secondary-container",
                        )}
                      >
                        {u.role === "duty_admin" ? t("duty_admin") : u.role}
                      </span>
                      {u.disabled && (
                        <span className="px-3 py-1 text-[0.625rem] font-bold uppercase tracking-wider rounded-full bg-red-100 text-red-600 w-fit border border-red-200">
                          {t("status_disabled")}
                        </span>
                      )}
                      {(pushTokensByUserId.get(u.uid)?.length || 0) > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[0.625rem] font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 w-fit">
                          <BellRing size={10} />
                          {t("admin_push_status_enabled", {
                            count: pushTokensByUserId.get(u.uid)?.length || 0,
                          })}
                        </span>
                      ) : (
                        <span className="text-[0.625rem] font-semibold text-m3-on-surface-variant/45 pl-1">
                          {t("admin_push_status_disabled")}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="relative inline-block text-left">
                      <button
                        onClick={() =>
                          setActiveMenuId(
                            activeMenuId === u.uid ? null : u.uid,
                          )
                        }
                        className="p-2 hover:bg-m3-surface-variant/30 rounded-full transition-all text-m3-on-surface-variant"
                      >
                        <MoreVertical size={20} />
                      </button>

                      {activeMenuId === u.uid && (
                        <>
                          <div
                            className="fixed inset-0 z-10"
                            onClick={() => setActiveMenuId(null)}
                          />
                          <div className="absolute right-0 mt-2 w-56 rounded-[24px] bg-m3-surface-container shadow-2xl z-20 border border-m3-outline/10 p-2 animate-in fade-in zoom-in-95 duration-200">
                            <div className="py-1">
                              <button
                                onClick={() => {
                                  setEditingUser(u);
                                  setShowEditUserModal(true);
                                  setActiveMenuId(null);
                                }}
                                className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                              >
                                <Edit
                                  size={18}
                                  className="text-blue-500"
                                />
                                {t("edit_profile")}
                              </button>
                              <button
                                onClick={() => {
                                  openPushTestModal(u);
                                  setActiveMenuId(null);
                                }}
                                className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-sky-700 w-full text-left hover:bg-sky-50 rounded-2xl transition-colors"
                              >
                                <BellRing
                                  size={18}
                                  className="text-sky-600"
                                />
                                {t("admin_push_test_user_action")}
                              </button>
                              <button
                                onClick={() => {
                                  handleAmendUserPassword(u);
                                  setActiveMenuId(null);
                                }}
                                className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                              >
                                <Key
                                  size={18}
                                  className="text-orange-500"
                                />
                                {t("reset_password")}
                              </button>
                              <button
                                onClick={() => {
                                  handleToggleUserStatus(u);
                                  setActiveMenuId(null);
                                }}
                                disabled={u.uid === user?.uid}
                                className={cn(
                                  "flex items-center gap-3 px-4 py-3 text-sm font-bold w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors disabled:opacity-30",
                                  u.disabled
                                    ? "text-green-600"
                                    : "text-red-600",
                                )}
                              >
                                {u.disabled ? (
                                  <Check size={18} />
                                ) : (
                                  <UserX size={18} />
                                )}
                                {u.disabled
                                  ? t("enable_account")
                                  : t("disable_account")}
                              </button>
                              <div className="h-px bg-m3-outline/10 my-1 mx-2" />
                              {(["admin", "duty_admin", "user"] as UserRole[])
                                .filter((r) => r !== u.role)
                                .map((targetRole) => (
                                  <button
                                    key={targetRole}
                                    onClick={() => {
                                      updateUserRole(u, targetRole);
                                      setActiveMenuId(null);
                                    }}
                                    disabled={u.uid === user?.uid}
                                    className={cn(
                                      "flex items-center gap-3 px-4 py-3 text-sm font-bold w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors disabled:opacity-30",
                                      targetRole === "admin"
                                        ? "text-m3-primary"
                                        : targetRole === "duty_admin"
                                          ? "text-indigo-700"
                                          : "text-red-700",
                                    )}
                                  >
                                    <Shield size={18} />
                                    {targetRole === "admin"
                                      ? t("set_role_admin")
                                      : targetRole === "duty_admin"
                                        ? t("set_role_duty_admin")
                                        : t("set_role_user")}
                                  </button>
                                ))}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Equipment Management */}
      <div className="bg-m3-surface-container rounded-[32px] shadow-sm border border-m3-outline/10">
        <div className="bg-m3-primary/5 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-m3-outline/10 rounded-t-[32px]">
          <div className="flex items-center gap-3">
            <Package size={24} className="text-m3-primary" />
            <h2 className="text-xl font-bold text-m3-on-surface tracking-tight">
              {t("nav_mgmt")}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleMigrateEquipmentIDs}
              disabled={isLocked}
              className="m3-button-tonal bg-orange-50 text-orange-700 border-none px-3.5 py-2 text-sm shadow-sm flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw size={14} />
              {t("migrate_ids")}
            </button>
            <button
              onClick={handleBatchQrCodes}
              className="m3-button-tonal px-3.5 py-2 text-sm shadow-sm flex items-center gap-1.5 border-none"
            >
              <QrCode size={14} />
              {t("batch_qr")}
            </button>
            <button
              onClick={handleExportCSV}
              className="m3-button-tonal px-3.5 py-2 text-sm shadow-sm flex items-center gap-1.5 border-none"
            >
              <FileDown size={14} />
              {t("export_csv")}
            </button>
            <div className="relative">
              <input
                type="file"
                accept=".csv"
                onChange={handleImportCSV}
                className="hidden"
                id="csv-import-input"
              />
              <button
                onClick={() =>
                  document.getElementById("csv-import-input")?.click()
                }
                disabled={isImporting}
                className="m3-button-tonal px-3.5 py-2 text-sm shadow-sm flex items-center gap-1.5 border-none"
              >
                <Upload size={14} />
                {isImporting ? t("importing") : t("import_csv")}
              </button>
            </div>
            <button
              onClick={() => setShowAddModal(true)}
              className="m3-button-primary px-3.5 py-2 text-sm shadow-sm flex items-center gap-1.5 border-none"
            >
              <Plus size={14} />
              {t("add_equipment")}
            </button>
          </div>
        </div>
        <div className="md:hidden space-y-4 p-4 border-b border-m3-outline/10">
          {equipment.map((item) => (
            <div
              key={item.id}
              className="bg-m3-surface border border-m3-outline/10 rounded-[24px] p-5 shadow-sm relative"
            >
              <div className="flex justify-between items-start mb-4">
                <div>
                  <div className="font-black text-lg text-m3-on-surface">
                    {item.name}
                  </div>
                  <div className="text-[0.625rem] font-mono font-bold text-m3-on-surface-variant opacity-60 uppercase tracking-widest mt-0.5">
                    {item.equipmentCode}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <button
                    onClick={() =>
                      setActiveMenuId(
                        activeMenuId === item.id ? null : item.id,
                      )
                    }
                    className="p-2 hover:bg-m3-surface-variant/30 rounded-full transition-all text-m3-on-surface-variant"
                  >
                    <MoreVertical size={20} />
                  </button>
                  <StatusBadge status={item.status} />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 pt-4 border-t border-m3-outline/5">
                <div className="bg-m3-surface-container-highest/20 rounded-xl p-3 flex justify-between items-center">
                  <p className="text-[0.5625rem] font-bold text-m3-on-surface-variant/40 uppercase tracking-[0.15em]">
                    Category
                  </p>
                  <p className="font-bold text-xs uppercase tracking-wider text-m3-primary">
                    {item.category}
                  </p>
                </div>
              </div>

              {activeMenuId === item.id && (
                <div className="mt-4 p-2 bg-m3-surface-container rounded-2xl border border-m3-outline/10 space-y-1 animate-in slide-in-from-top-2 duration-200">
                  <button
                    onClick={() => {
                      setQrData([{ name: item.name, code: item.id }]);
                      setShowQrModal(true);
                      setActiveMenuId(null);
                    }}
                    className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-xl transition-colors"
                  >
                    <QrCode size={16} className="text-m3-primary" />
                    {t("view_qr_code")}
                  </button>
                  <button
                    onClick={() => {
                      setEditingEquipment(item);
                      setShowEditModal(true);
                      setActiveMenuId(null);
                    }}
                    className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-xl transition-colors"
                  >
                    <Edit size={16} className="text-blue-500" />
                    {t("edit_equipment")}
                  </button>
                  <button
                    onClick={() => {
                      if (confirm(t("delete_confirm"))) {
                        deleteEquipment(item.id);
                      }
                      setActiveMenuId(null);
                    }}
                    className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-red-600 w-full text-left hover:bg-m3-surface-variant/30 rounded-xl transition-colors"
                  >
                    <Trash2 size={16} />
                    {t("delete_equipment")}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="hidden md:block overflow-x-auto overflow-visible">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-m3-surface-container-highest/30 text-[0.625rem] font-bold uppercase tracking-wider text-m3-on-surface-variant border-b border-m3-outline/10">
                <th className="px-5 py-3.5">{t("equipment_code")}</th>
                <th className="px-5 py-3.5">{t("name")}</th>
                <th className="px-5 py-3.5">{t("category")}</th>
                <th className="px-5 py-3.5">{t("status")}</th>
                <th className="px-5 py-3.5 text-right">{t("actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-m3-outline/5">
              {equipment.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-m3-primary/5 transition-colors group"
                >
                  <td className="px-5 py-3.5 font-mono text-[0.625rem] md:text-xs font-bold text-m3-on-surface-variant">
                    {item.equipmentCode}
                  </td>
                  <td className="px-5 py-3.5 font-bold text-xs md:text-sm text-m3-on-surface">
                    {item.name}
                  </td>
                  <td className="px-5 py-3.5 text-[0.625rem] md:text-xs text-m3-on-surface-variant opacity-70 uppercase tracking-wider font-bold">
                    {item.category}
                  </td>
                  <td className="px-5 py-3.5">
                    <StatusBadge status={item.status} t={t} />
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="relative inline-block text-left">
                      <button
                        onClick={() =>
                          setActiveMenuId(
                            activeMenuId === item.id ? null : item.id,
                          )
                        }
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
                            <div className="py-1">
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
                                <QrCode
                                  size={18}
                                  className="text-m3-primary"
                                />
                                {t("view_qr_code")}
                              </button>
                              <button
                                onClick={() => {
                                  setEditingEquipment(item);
                                  setShowEditModal(true);
                                  setActiveMenuId(null);
                                }}
                                className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                              >
                                <Edit
                                  size={18}
                                  className="text-blue-500"
                                />
                                {t("edit_equipment")}
                              </button>
                              <div className="h-px bg-m3-outline/10 my-1 mx-2" />
                              <button
                                onClick={() => {
                                  if (confirm(t("delete_confirm"))) {
                                    deleteEquipment(item.id);
                                  }
                                  setActiveMenuId(null);
                                }}
                                className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-red-600 w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                              >
                                <Trash2 size={18} />
                                {t("delete_equipment")}
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {/* Targeted Mobile Push Notification Test Modal */}
      {showPushTestModal && (
        <div className="fixed inset-0 bg-[#191c18]/45 backdrop-blur-[2px] z-[130] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-200">
          <div className="bg-m3-surface border border-m3-outline/15 rounded-t-[32px] rounded-b-none sm:rounded-[28px] shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-m3-outline/10 bg-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center">
                  <BellRing size={20} />
                </div>
                <h2 className="text-lg font-black text-m3-on-surface">
                  {t("admin_push_test_modal_title")}
                </h2>
              </div>
              <button
                type="button"
                disabled={isSendingPushTest}
                onClick={() => setShowPushTestModal(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-m3-surface-container text-m3-on-surface-variant"
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={handleSendPushTest}
              className="p-6 space-y-4 overflow-y-auto flex-1"
            >
              {/* Target User Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  {t("admin_push_test_target_user")} *
                </label>
                <select
                  value={pushTargetUid}
                  onChange={(e) => {
                    const nextUid = e.target.value;
                    setPushTargetUid(nextUid);
                    setPushTestResult(null);
                    const nextUser = users.find((u) => u.uid === nextUid);
                    if (nextUser) {
                      setPushTestBody(
                        `您好 ${nextUser.displayName}，這是一則由管理員發出的手機推播測試訊息。`,
                      );
                    }
                  }}
                  className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary rounded-2xl px-4 py-3 text-sm font-bold outline-none"
                >
                  {sortedUsersForPushTest.map((u) => {
                    const count = pushTokensByUserId.get(u.uid)?.length || 0;
                    return (
                      <option key={u.uid} value={u.uid}>
                        {u.rank ? `[${u.rank}] ` : ""}
                        {u.displayName}
                        {u.memberNumber ? ` (${u.memberNumber})` : ""} —{" "}
                        {count > 0 ? `已開啟 (${count} 台裝置)` : "未開啟通知"}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Registered Devices */}
              <div className="bg-white border border-m3-outline/15 rounded-2xl p-3.5 space-y-2">
                <p className="text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider">
                  {t("admin_push_test_devices")} ({selectedUserTokens.length})
                </p>
                {selectedUserTokens.length === 0 ? (
                  <div className="flex items-start gap-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    <AlertTriangle
                      size={15}
                      className="text-amber-600 fill-amber-200 shrink-0 mt-0.5"
                    />
                    <span>{t("admin_push_test_no_tokens")}</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedUserTokens.map((tok) => (
                      <span
                        key={tok.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[0.6875rem] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200"
                      >
                        <Smartphone size={12} />
                        <span>{tok.deviceType}</span>
                        {tok.updatedAt && (
                          <span className="opacity-65 font-semibold">
                            · {formatDateTime(tok.updatedAt)}
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Title */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  {t("admin_push_test_title_label")} *
                </label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  value={pushTestTitle}
                  onChange={(e) => setPushTestTitle(e.target.value)}
                  className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary rounded-2xl px-4 py-3 text-sm font-bold outline-none"
                />
              </div>

              {/* Body */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  {t("admin_push_test_body_label")} *
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={500}
                  value={pushTestBody}
                  onChange={(e) => setPushTestBody(e.target.value)}
                  className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary rounded-2xl px-4 py-3 text-sm font-medium outline-none resize-none"
                />
              </div>

              {/* Target Page */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  {t("admin_push_test_target_tab")}
                </label>
                <select
                  value={pushTestTab}
                  onChange={(e) =>
                    setPushTestTab(
                      e.target.value as "duties" | "return" | "duty-manage",
                    )
                  }
                  className="w-full bg-white border border-m3-outline/20 focus:border-m3-primary rounded-2xl px-4 py-3 text-sm font-bold outline-none"
                >
                  <option value="duties">{t("nav_duties")} (/?tab=duties)</option>
                  <option value="return">{t("nav_return")} (/?tab=return)</option>
                  <option value="duty-manage">
                    {t("nav_duty_manage")} (/?tab=duty-manage)
                  </option>
                </select>
              </div>

              {pushTestResult && (
                <div
                  className={cn(
                    "rounded-2xl px-4 py-3 text-xs font-bold border break-words",
                    pushTestResult.ok
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-rose-50 text-rose-800 border-rose-200",
                  )}
                >
                  {pushTestResult.message}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                {pushTargetUid === user?.uid && (
                  <button
                    type="button"
                    disabled={isSendingPushTest}
                    onClick={handleLocalPreviewPush}
                    className="m3-button-tonal text-xs font-bold px-4 inline-flex items-center gap-1.5"
                  >
                    <Smartphone size={14} />
                    <span>{t("admin_push_test_local_btn")}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={isSendingPushTest}
                  onClick={() => setShowPushTestModal(false)}
                  className="m3-button-secondary text-xs font-bold"
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={isSendingPushTest || !pushTargetUid}
                  className="m3-button-primary text-xs font-bold px-5 inline-flex items-center gap-1.5"
                >
                  {isSendingPushTest ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Send size={14} />
                  )}
                  <span>{t("admin_push_test_send_btn")}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminPanel;
