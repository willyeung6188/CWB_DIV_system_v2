import { useState } from "react";
import type React from "react";
import type { User } from "firebase/auth";
import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import Papa from "papaparse";
import { adminCreateUser, db, resetPassword } from "../firebase";
import type { ToastPayload } from "../components/ToastNotification";
import type { UserProfile, UserRole } from "../types";

export interface UseAdminUserActionsOptions {
  user: User | null;
  userProfile: UserProfile | null;
  users: UserProfile[];
  setIsLocked: (locked: boolean) => void;
  setQuickActionResult: (payload: Omit<ToastPayload, "id"> | null) => void;
  logAuditAction: (
    action: string,
    targetId: string,
    targetName: string,
    details?: string,
  ) => void | Promise<void>;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

export function useAdminUserActions({
  user,
  userProfile,
  users,
  setIsLocked,
  setQuickActionResult,
  logAuditAction,
  t,
}: UseAdminUserActionsOptions) {
  const [userSearchTerm, setUserSearchTerm] = useState("");
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [showEditUserModal, setShowEditUserModal] = useState(false);
  const [showBulkPasswordModal, setShowBulkPasswordModal] = useState(false);
  const [selectedBulkUserIds, setSelectedBulkUserIds] = useState<string[]>([]);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [newUserProfile, setNewUserProfile] = useState({
    displayName: "",
    email: "",
    password: "",
    role: "user" as UserRole,
    rank: "",
    memberNumber: "",
  });
  const [isImportingUsers, setIsImportingUsers] = useState(false);
  const [showDeleteUserConfirm, setShowDeleteUserConfirm] = useState(false);
  const [userToDelete, setUserToDelete] = useState<UserProfile | null>(null);
  const [showAmendPasswordModal, setShowAmendPasswordModal] = useState(false);
  const [amendPasswordUser, setAmendPasswordUser] =
    useState<UserProfile | null>(null);
  const [isAmendingPassword, setIsAmendingPassword] = useState(false);

  const getRoleDisplayName = (role: UserRole) =>
    role === "admin"
      ? t("admin")
      : role === "duty_admin"
        ? t("duty_admin")
        : t("standard_user");

  const updateUserRole = async (targetUser: UserProfile, newRole: UserRole) => {
    if (userProfile?.role !== "admin") return;
    if (targetUser.uid === user?.uid) {
      setQuickActionResult({
        type: "error",
        message: t("cannot_change_own_role"),
      });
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
      const q = query(
        collection(db, "users"),
        where("email", "==", targetUser.email),
      );
      const querySnapshot = await getDocs(q);

      let actualUid = targetUser.uid;
      if (!querySnapshot.empty) {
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
        } catch {
          errorMessage = `Server error (${response.status}): ${response.statusText || "Forbidden"}`;
        }

        if (response.status !== 404 && response.status !== 400) {
          throw new Error(errorMessage);
        }
      }

      const updatePromises = querySnapshot.docs.map((d) =>
        updateDoc(doc(db, "users", d.id), {
          disabled: !targetUser.disabled,
        }),
      );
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
        message: t("user_status_updated_success", {
          status: targetUser.disabled ? t("enabled") : t("disabled"),
        }),
      });
    } catch (error: any) {
      console.error(
        `Error ${targetUser.disabled ? "enabling" : "disabling"} user:`,
        error,
      );
      setQuickActionResult({
        type: "error",
        message: t("user_status_update_failed", {
          status: targetUser.disabled ? t("enabled") : t("disabled"),
          error: error.message,
        }),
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
        message: t("send_password_reset_success", {
          email: amendPasswordUser.email,
        }),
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
      setQuickActionResult({
        type: "error",
        message: t("select_at_least_one_user"),
      });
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
        message: t("bulk_send_complete", {
          success: successCount,
          error: failCount,
        }),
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
      const newUser = await adminCreateUser(
        newUserProfile.email,
        newUserProfile.password,
        newUserProfile.displayName,
      );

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
            message: t("import_result_v2", {
              success: successCount,
              error: errorCount,
            }),
          });
        } catch (error) {
          console.error("Import error:", error);
          setQuickActionResult({
            type: "error",
            message: t("import_processing_error"),
          });
        } finally {
          setIsImportingUsers(false);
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

  return {
    userSearchTerm,
    setUserSearchTerm,
    showAddUserModal,
    setShowAddUserModal,
    showEditUserModal,
    setShowEditUserModal,
    showBulkPasswordModal,
    setShowBulkPasswordModal,
    selectedBulkUserIds,
    setSelectedBulkUserIds,
    editingUser,
    setEditingUser,
    newUserProfile,
    setNewUserProfile,
    isImportingUsers,
    showDeleteUserConfirm,
    setShowDeleteUserConfirm,
    userToDelete,
    setUserToDelete,
    showAmendPasswordModal,
    setShowAmendPasswordModal,
    amendPasswordUser,
    setAmendPasswordUser,
    isAmendingPassword,
    updateUserRole,
    handleToggleUserStatus,
    confirmToggleUserStatus,
    handleAmendUserPassword,
    confirmAmendUserPassword,
    confirmBulkPasswordUpdate,
    handleAddUser,
    handleUpdateUser,
    downloadUserTemplate,
    handleBatchImportUsers,
  };
}
