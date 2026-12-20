import * as React from "react";
import { 
  Shield, RefreshCw, LogOut, User as UserIcon, Plus, FileSpreadsheet, 
  Key, MoreVertical, Edit, Check, UserX, Trash2, QrCode, FileDown, Upload, Package, Bug 
} from "lucide-react";

const AdminDiagnostics = React.lazy(() => import("./AdminDiagnostics"));
import Papa from "papaparse";
import { format } from "date-fns";
import { collection, doc, writeBatch, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db, auth, adminCreateUser, resetPassword } from "../firebase";
import { UserProfile, Equipment, UserRole } from "../types";
import { cn } from "../lib/utils";
import { sanitizeSpreadsheetCell, generateStrongRandomPassword } from "../lib/sanitize";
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
              let createdViaServer = false;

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
                    role:
                      role === "admin"
                        ? "admin"
                        : role === "duty_admin"
                          ? "duty_admin"
                          : "user",
                    rank: rank.toUpperCase(),
                    memberNumber,
                  }),
                });
                if (resp.ok) {
                  createdViaServer = true;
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
                  role:
                    role === "admin"
                      ? "admin"
                      : role === "duty_admin"
                        ? "duty_admin"
                        : "user",
                  rank: rank.toUpperCase(),
                  memberNumber,
                  createdAt: serverTimestamp(),
                  disabled: false,
                });
              }

              // Prompt newly created user to set their own password securely via email link
              try {
                await resetPassword(email);
              } catch (resetErr) {
                console.warn(`Password setup email skipped for ${email}:`, resetErr);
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
            <p className="text-[10px] font-bold text-m3-on-surface-variant uppercase tracking-[0.2em] opacity-60">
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
            className="m3-button-tonal bg-red-50 text-red-700 hover:bg-red-100 px-5 py-3 flex items-center gap-2.5 shadow-sm border-none text-sm"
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
              className="m3-button-primary py-2 px-3 text-sm shadow-sm flex items-center gap-1.5"
            >
              <Plus size={14} />
              {t("add_user")}
            </button>
            <button
              onClick={handleExportUsersCSV}
              className="m3-button-tonal py-2 px-3 text-sm shadow-sm flex items-center gap-1.5 border-none"
            >
              <FileSpreadsheet size={14} />
              {t("export_users")}
            </button>
            <button
              onClick={() => {
                setSelectedBulkUserIds(users.map((u) => u.uid));
                setShowBulkPasswordModal(true);
              }}
              className="m3-button-tonal bg-orange-50 text-orange-700 hover:bg-orange-100 py-2 px-3 text-sm shadow-sm border-none flex items-center gap-1.5"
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
                <div className="absolute top-0 right-0 bg-red-500 text-white text-[8px] font-black uppercase px-3 py-1 rounded-bl-xl shadow-sm z-10">
                  {t("status_disabled")}
                </div>
              )}
              <div className="flex justify-between items-start mb-4">
                <div>
                  <div className="font-black text-lg text-m3-on-surface">
                    {u.displayName}
                  </div>
                  <div className="text-[10px] font-mono font-bold text-m3-on-surface-variant opacity-60 uppercase tracking-widest mt-0.5">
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
                      "px-3 py-1 text-[9px] font-black uppercase tracking-widest rounded-lg shadow-sm border",
                      u.role === "admin"
                        ? "bg-m3-primary text-m3-on-primary border-m3-primary/10"
                        : u.role === "duty_admin"
                          ? "bg-indigo-100 text-indigo-800 border-indigo-200"
                          : "bg-m3-secondary-container text-m3-on-secondary-container border-m3-secondary/10",
                    )}
                  >
                    {u.role === "duty_admin" ? t("duty_admin") : u.role}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-4 border-t border-m3-outline/5">
                <div className="bg-m3-surface-container-highest/20 rounded-xl p-3">
                   <p className="text-[9px] font-bold text-m3-on-surface-variant/40 uppercase tracking-[0.15em] mb-1">
                    {t("member_no")}
                  </p>
                  <p className="font-mono font-bold text-xs">
                    {u.memberNumber || "-"}
                  </p>
                </div>
                <div className="bg-m3-surface-container-highest/20 rounded-xl p-3">
                  <p className="text-[9px] font-bold text-m3-on-surface-variant/40 uppercase tracking-[0.15em] mb-1">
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
              <tr className="bg-m3-surface-container-highest/30 text-[10px] font-bold uppercase tracking-wider text-m3-on-surface-variant border-b border-m3-outline/10">
                <th className="px-6 py-5">{t("display_name")}</th>
                <th className="px-6 py-5">{t("member_no")}</th>
                <th className="px-6 py-5">{t("rank")}</th>
                <th className="px-6 py-5">{t("email")}</th>
                <th className="px-6 py-5">{t("role")}</th>
                <th className="px-6 py-5 text-right">{t("actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-m3-outline/5">
              {users.map((u) => (
                <tr
                  key={u.uid}
                  className="hover:bg-m3-primary/5 transition-colors group"
                >
                  <td className="px-6 py-5 font-bold text-xs md:text-sm text-m3-on-surface">
                    {u.displayName}
                  </td>
                  <td className="px-6 py-5 text-[10px] md:text-xs font-mono font-bold text-m3-on-surface-variant">
                    {u.memberNumber || "-"}
                  </td>
                  <td className="px-6 py-5 text-[10px] md:text-xs font-bold text-m3-on-surface-variant">
                    {u.rank || "-"}
                  </td>
                  <td className="px-6 py-5 text-[10px] md:text-xs font-mono opacity-70 text-m3-on-surface-variant">
                    {u.email}
                  </td>
                  <td className="px-6 py-5">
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
                        <span className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider rounded-full bg-red-100 text-red-600 w-fit border border-red-200">
                          {t("status_disabled")}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-5 text-right">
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
              className="m3-button-tonal bg-orange-50 text-orange-700 border-none py-2 px-3 text-sm shadow-sm flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw size={14} />
              {t("migrate_ids")}
            </button>
            <button
              onClick={handleBatchQrCodes}
              className="m3-button-tonal py-2 px-3 text-sm shadow-sm flex items-center gap-1.5 border-none"
            >
              <QrCode size={14} />
              {t("batch_qr")}
            </button>
            <button
              onClick={handleExportCSV}
              className="m3-button-tonal py-2 px-3 text-sm shadow-sm flex items-center gap-1.5 border-none"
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
                className="m3-button-tonal py-2 px-3 text-sm shadow-sm flex items-center gap-1.5 border-none"
              >
                <Upload size={14} />
                {isImporting ? t("importing") : t("import_csv")}
              </button>
            </div>
            <button
              onClick={() => setShowAddModal(true)}
              className="m3-button-primary py-2 px-3 text-sm shadow-sm flex items-center gap-1.5 border-none"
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
                  <div className="text-[10px] font-mono font-bold text-m3-on-surface-variant opacity-60 uppercase tracking-widest mt-0.5">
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
                  <p className="text-[9px] font-bold text-m3-on-surface-variant/40 uppercase tracking-[0.15em]">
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
              <tr className="bg-m3-surface-container-highest/30 text-[10px] font-bold uppercase tracking-wider text-m3-on-surface-variant border-b border-m3-outline/10">
                <th className="px-6 py-5">{t("equipment_code")}</th>
                <th className="px-6 py-5">{t("name")}</th>
                <th className="px-6 py-5">{t("category")}</th>
                <th className="px-6 py-5">{t("status")}</th>
                <th className="px-6 py-5 text-right">{t("actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-m3-outline/5">
              {equipment.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-m3-primary/5 transition-colors group"
                >
                  <td className="px-6 py-5 font-mono text-[10px] md:text-xs font-bold text-m3-on-surface-variant">
                    {item.equipmentCode}
                  </td>
                  <td className="px-6 py-5 font-bold text-xs md:text-sm text-m3-on-surface">
                    {item.name}
                  </td>
                  <td className="px-6 py-5 text-[10px] md:text-xs text-m3-on-surface-variant opacity-70 uppercase tracking-wider font-bold">
                    {item.category}
                  </td>
                  <td className="px-6 py-5">
                    <StatusBadge status={item.status} t={t} />
                  </td>
                  <td className="px-6 py-5 text-right">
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
    </div>
  );
};

export default AdminPanel;
