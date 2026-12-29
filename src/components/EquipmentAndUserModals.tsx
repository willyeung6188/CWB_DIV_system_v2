import * as React from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Edit,
  FileText,
  Key,
  Loader2,
  Lock,
  Mail,
  Package,
  Plus,
  QrCode,
  Trash2,
  User as UserIcon,
  UserX,
  X,
} from "lucide-react";
import { cn } from "../lib/utils";
import { RANKS } from "../data/uniformCatalog";
import type {
  BorrowRecord,
  Equipment,
  UserProfile,
  UserRole,
} from "../types";

type Translator = (key: string, variables?: Record<string, string | number>) => string;

export const AddEquipmentModal: React.FC<{
  newEquipment: any;
  setNewEquipment: React.Dispatch<React.SetStateAction<any>>;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  t: Translator;
}> = ({ newEquipment, setNewEquipment, onSubmit, onClose, t }) => (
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
          onClick={onClose}
          className="p-2 hover:bg-m3-surface-variant/20 rounded-full transition-all text-m3-on-surface-variant"
        >
          <Plus className="rotate-45" size={24} />
        </button>
      </div>

      <form onSubmit={onSubmit} className="space-y-6">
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
              className="w-full bg-m3-surface-container transition-all border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm"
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
              className="w-full bg-m3-surface-container transition-all border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm text-sm"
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
            className="w-full bg-m3-surface-container transition-all border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm"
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
            className="w-full bg-m3-surface-container transition-all border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm"
            placeholder={t("category_placeholder")}
          />
        </div>

        <div className="pt-4 sticky bottom-0 bg-m3-surface-container md:bg-transparent -mx-5 px-5 pb-5 sm:-mx-6 sm:px-6 sm:pb-6 md:pb-0 md:mx-0 md:px-0 md:relative">
          <button
            type="submit"
            className="w-full m3-button-primary px-6 py-3.5 font-bold uppercase tracking-widest text-sm shadow-lg hover:shadow-xl transition-all"
          >
            {t("confirm_create_equipment")}
          </button>
        </div>
      </form>
    </div>
  </div>
);

export const EditEquipmentModal: React.FC<{
  editingEquipment: Equipment;
  setEditingEquipment: React.Dispatch<React.SetStateAction<Equipment | null>>;
  editAccessoryInput: { name: string; expiryDate: string };
  setEditAccessoryInput: React.Dispatch<
    React.SetStateAction<{ name: string; expiryDate: string }>
  >;
  onAddAccessory: () => void;
  onRemoveAccessory: (index: number) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  t: Translator;
}> = ({
  editingEquipment,
  setEditingEquipment,
  editAccessoryInput,
  setEditAccessoryInput,
  onAddAccessory,
  onRemoveAccessory,
  onSubmit,
  onClose,
  t,
}) => (
  <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
    <div className="m3-modal w-full md:max-w-lg shadow-2xl border border-m3-outline/10 relative overflow-visible rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300 flex flex-col max-h-[90vh]">
      <button
        onClick={onClose}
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

      <form onSubmit={onSubmit} className="space-y-6">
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
              className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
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
              className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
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
              className="flex-[2] bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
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
              className="flex-[1.5] bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
            />
            <button
              type="button"
              onClick={onAddAccessory}
              className="m3-button-tonal bg-m3-primary/10 text-m3-primary px-5 py-2.5 rounded-2xl border-none shadow-sm"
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
                <span className="opacity-60">
                  {acc.expiryDate || t("no_expiry")}
                </span>
                <span>{acc.name}</span>
                <button
                  type="button"
                  onClick={() => onRemoveAccessory(index)}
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
            className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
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
            className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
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
            className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none"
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
            className="w-full m3-button-primary px-6 py-3.5 font-bold uppercase tracking-widest text-sm shadow-lg hover:shadow-xl transition-all"
          >
            {t("confirm_update_equipment")}
          </button>
        </div>
      </form>
    </div>
  </div>
);

export const AddUserModal: React.FC<{
  newUserProfile: any;
  setNewUserProfile: React.Dispatch<React.SetStateAction<any>>;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  isSubmitting?: boolean;
  t: Translator;
}> = ({ newUserProfile, setNewUserProfile, onSubmit, onClose, isSubmitting = false, t }) => {
  const sendWelcomeEmail = newUserProfile.sendWelcomeEmail !== false;
  return (
  <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
    <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 relative overflow-y-auto max-h-[92vh] rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
      <button
        type="button"
        onClick={onClose}
        disabled={isSubmitting}
        className="absolute top-6 right-6 p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface-variant disabled:opacity-40"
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

      <form onSubmit={onSubmit} className="space-y-5">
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
            className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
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
              className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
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
              className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none text-sm"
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
            className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
            placeholder="example@gmail.com"
          />
        </div>
        <div className="space-y-2">
          <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
            初始密碼 Password {sendWelcomeEmail ? "(選填 / Optional)" : ""}
          </label>
          <input
            type="password"
            required={!sendWelcomeEmail}
            minLength={sendWelcomeEmail ? undefined : 6}
            value={newUserProfile.password || ""}
            onChange={(e) =>
              setNewUserProfile({
                ...newUserProfile,
                password: e.target.value,
              })
            }
            className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
            placeholder={
              sendWelcomeEmail
                ? t("initial_password_optional_placeholder")
                : "••••••••"
            }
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
            className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none"
          >
            <option value="user">User (一般使用者)</option>
            <option value="duty_admin">Duty Admin (值勤管理員)</option>
            <option value="admin">Admin (管理員)</option>
          </select>
        </div>

        <label className="flex items-start gap-3 p-4 rounded-2xl bg-m3-primary/5 border border-m3-primary/15 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={sendWelcomeEmail}
            onChange={(e) =>
              setNewUserProfile({
                ...newUserProfile,
                sendWelcomeEmail: e.target.checked,
              })
            }
            className="mt-0.5 w-4 h-4 accent-m3-primary rounded cursor-pointer shrink-0"
          />
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-m3-on-surface">
              <Mail size={14} className="text-m3-primary shrink-0" />
              <span>{t("send_welcome_email_label")}</span>
            </div>
            <p className="text-[0.6875rem] leading-relaxed text-m3-on-surface-variant">
              {t("send_welcome_email_hint")}
            </p>
          </div>
        </label>

        <div className="pt-2 sticky bottom-0 bg-m3-surface-container md:bg-transparent -mx-5 px-5 pb-5 sm:-mx-6 sm:px-6 sm:pb-6 md:pb-0 md:mx-0 md:px-0 md:relative">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full m3-button-primary px-6 py-3.5 font-bold uppercase tracking-widest text-sm shadow-lg hover:shadow-xl transition-all disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>{t("creating_account")}</span>
              </>
            ) : (
              t("confirm_create_account")
            )}
          </button>
        </div>
      </form>
    </div>
  </div>
  );
};

export const EditUserModal: React.FC<{
  editingUser: UserProfile;
  setEditingUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  t: Translator;
}> = ({ editingUser, setEditingUser, onSubmit, onClose, t }) => (
  <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
    <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 relative rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
      <button
        onClick={onClose}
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

      <form onSubmit={onSubmit} className="space-y-5">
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
            className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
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
              className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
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
              className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none text-sm"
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
            className="w-full bg-m3-surface-container/50 border border-m3-outline/10 rounded-2xl px-4 py-3 text-m3-on-surface-variant font-bold opacity-60 cursor-not-allowed"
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
            className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none"
          >
            <option value="user">{t("standard_user")}</option>
            <option value="duty_admin">{t("duty_admin")}</option>
            <option value="admin">{t("admin")}</option>
          </select>
        </div>
        <div className="pt-4 sticky bottom-0 bg-m3-surface-container md:bg-transparent -mx-5 px-5 pb-5 sm:-mx-6 sm:px-6 sm:pb-6 md:pb-0 md:mx-0 md:px-0 md:relative">
          <button
            type="submit"
            className="w-full m3-button-primary px-6 py-3.5 font-bold uppercase tracking-widest text-sm shadow-lg border-none hover:shadow-xl transition-all"
          >
            {t("save_changes")}
          </button>
        </div>
      </form>
    </div>
  </div>
);

export const BulkPasswordModal: React.FC<{
  users: UserProfile[];
  selectedBulkUserIds: string[];
  setSelectedBulkUserIds: (ids: string[]) => void;
  isLocked: boolean;
  onConfirm: () => void;
  onClose: () => void;
  t: Translator;
}> = ({
  users,
  selectedBulkUserIds,
  setSelectedBulkUserIds,
  isLocked,
  onConfirm,
  onClose,
  t,
}) => (
  <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
    <div className="m3-modal w-full md:max-w-4xl shadow-2xl border border-m3-outline/10 relative max-h-[90vh] flex flex-col rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
      <button
        onClick={onClose}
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
        <div className="flex flex-col overflow-hidden border border-m3-outline/20 rounded-2xl bg-m3-surface-container-low min-h-[300px]">
          <div className="p-4 bg-m3-primary text-m3-on-primary flex justify-between items-center shrink-0">
            <span className="text-xs font-bold uppercase tracking-widest text-m3-on-primary">
              {t("select_users")} ({selectedBulkUserIds.length})
            </span>
            <div className="flex gap-4">
              <button
                onClick={() => setSelectedBulkUserIds(users.map((u) => u.uid))}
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
                      setSelectedBulkUserIds([...selectedBulkUserIds, u.uid]);
                    } else {
                      setSelectedBulkUserIds(
                        selectedBulkUserIds.filter((id) => id !== u.uid),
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
        <span>{t("bulk_reset_warning")}</span>
      </div>

      <div className="flex gap-4 mt-8 shrink-0">
        <button
          onClick={onClose}
          className="flex-1 m3-button-tonal px-6 py-3.5 font-bold uppercase tracking-widest text-sm active:scale-95 transition-all outline-none border-none"
        >
          {t("cancel")}
        </button>
        <button
          onClick={onConfirm}
          disabled={isLocked || selectedBulkUserIds.length === 0}
          className="flex-1 m3-button-primary px-6 py-3.5 font-bold uppercase tracking-widest text-sm disabled:opacity-50 active:scale-95 transition-all shadow-lg border-none"
        >
          {t("confirm_bulk_send")} ({selectedBulkUserIds.length})
        </button>
      </div>
    </div>
  </div>
);

export const QrCodeModal: React.FC<{
  qrData: { name: string; code: string }[];
  onPrint: () => void;
  onClose: () => void;
  t: Translator;
}> = ({ qrData, onPrint, onClose, t }) => (
  <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
    <div className="m3-modal w-full md:max-w-2xl shadow-2xl border border-m3-outline/10 relative max-h-[90vh] overflow-y-auto scrollbar-hide rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
      <button
        onClick={onClose}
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
            <div className="keep-light bg-white p-4 rounded-2xl shadow-inner border border-m3-outline/5">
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
          onClick={onPrint}
          className="flex-1 m3-button-primary px-6 py-3.5 font-bold uppercase tracking-widest text-sm shadow-lg hover:shadow-xl active:scale-95 transition-all outline-none border-none"
        >
          {t("print_qr")}
        </button>
        <button
          onClick={onClose}
          className="flex-1 m3-button-tonal px-6 py-3.5 font-bold uppercase tracking-widest text-sm active:scale-95 transition-all outline-none border-none"
        >
          {t("close")}
        </button>
      </div>
    </div>
  </div>
);

export const DeleteEquipmentModal: React.FC<{
  equipmentToDelete: Equipment;
  onConfirm: () => void;
  onClose: () => void;
  t: Translator;
}> = ({ equipmentToDelete, onConfirm, onClose, t }) => (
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
          onClick={onConfirm}
          className="flex-1 bg-m3-error text-m3-on-error py-4 rounded-2xl font-bold uppercase tracking-widest hover:bg-red-700 transition-all shadow-md hover:shadow-lg active:scale-95 border-none"
        >
          {t("confirm_delete")}
        </button>
        <button
          onClick={onClose}
          className="flex-1 m3-button-tonal px-6 py-3.5 font-bold uppercase tracking-widest border-none"
        >
          {t("cancel")}
        </button>
      </div>
    </div>
  </div>
);

export const ImportConfirmModal: React.FC<{
  pendingImport: { toAdd: any[]; toUpdate: any[] };
  onImportAll: () => void;
  onImportNewOnly: () => void;
  onClose: () => void;
  t: Translator;
}> = ({ pendingImport, onImportAll, onImportNewOnly, onClose, t }) => (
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
          onClick={onImportAll}
          className="w-full m3-button-primary bg-m3-primary text-m3-on-primary px-6 py-3.5 font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all border-none"
        >
          {t("import_all")}
        </button>
        <button
          onClick={onImportNewOnly}
          className="w-full m3-button-tonal px-6 py-3.5 font-bold uppercase tracking-widest text-xs active:scale-95 transition-all border-none"
        >
          {t("import_new_only")}
        </button>
        <button
          onClick={onClose}
          className="w-full py-3 text-xs font-bold uppercase tracking-widest text-m3-on-surface-variant hover:text-m3-on-surface transition-colors"
        >
          {t("cancel_import")}
        </button>
      </div>
    </div>
  </div>
);

export const DeleteRecordModal: React.FC<{
  recordToDelete: BorrowRecord;
  formatDateTime: (date: any) => string;
  onConfirm: () => void;
  onClose: () => void;
  t: Translator;
}> = ({ recordToDelete, formatDateTime, onConfirm, onClose, t }) => (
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
          onClick={onConfirm}
          className="flex-1 bg-m3-error text-m3-on-error py-4 rounded-2xl font-bold uppercase tracking-widest hover:bg-red-700 transition-all shadow-md hover:shadow-lg active:scale-95 border-none text-xs"
        >
          {t("confirm_delete")}
        </button>
        <button
          onClick={onClose}
          className="flex-1 m3-button-tonal px-6 py-3.5 font-bold uppercase tracking-widest border-none text-xs"
        >
          {t("cancel")}
        </button>
      </div>
    </div>
  </div>
);

export const ToggleUserStatusModal: React.FC<{
  userToDelete: UserProfile;
  onConfirm: () => void;
  onClose: () => void;
  t: Translator;
}> = ({ userToDelete, onConfirm, onClose, t }) => (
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
          {userToDelete.disabled ? <Check size={28} /> : <UserX size={28} />}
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
        {t("user_status_confirm_msg_short", {
          action: userToDelete.disabled ? t("enable") : t("disable"),
        })}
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
        {userToDelete.disabled ? t("user_enabled_desc") : t("user_disabled_desc")}
      </p>

      <div className="flex gap-4">
        <button
          onClick={onConfirm}
          className={cn(
            "flex-1 py-4 rounded-2xl font-bold uppercase tracking-widest text-xs shadow-md hover:shadow-lg active:scale-95 transition-all border-none",
            userToDelete.disabled
              ? "bg-green-600 text-white hover:bg-green-700"
              : "bg-m3-error text-m3-on-error hover:bg-red-700",
          )}
        >
          {t("confirm_action", {
            action: userToDelete.disabled ? t("enable") : t("disable"),
          })}
        </button>
        <button
          onClick={onClose}
          className="flex-1 m3-button-tonal px-6 py-3.5 font-bold uppercase tracking-widest border-none text-xs"
        >
          {t("cancel")}
        </button>
      </div>
    </div>
  </div>
);

export const AmendPasswordModal: React.FC<{
  amendPasswordUser: UserProfile;
  isAmendingPassword: boolean;
  onConfirm: () => void;
  onClose: () => void;
  t: Translator;
}> = ({ amendPasswordUser, isAmendingPassword, onConfirm, onClose, t }) => (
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
            onClick={onConfirm}
            disabled={isAmendingPassword}
            className="flex-1 m3-button-primary px-6 py-3.5 font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all border-none"
          >
            {isAmendingPassword
              ? `${t("processing")}...`
              : t("agree_and_send")}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 m3-button-tonal px-6 py-3.5 font-bold uppercase tracking-widest text-xs active:scale-95 transition-all border-none"
          >
            {t("cancel")}
          </button>
        </div>
      </div>
    </div>
  </div>
);

export const FirstTimePasswordModal: React.FC<{
  firstTimePassword: string;
  setFirstTimePassword: (val: string) => void;
  isRegisteringFirstTime: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  t: Translator;
}> = ({
  firstTimePassword,
  setFirstTimePassword,
  isRegisteringFirstTime,
  onSubmit,
  onClose,
  t,
}) => (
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

      <form onSubmit={onSubmit} className="space-y-8">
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
              className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all focus:ring-1 focus:ring-m3-primary/30"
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
            className="flex-1 m3-button-primary px-6 py-3.5 font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all border-none"
          >
            {isRegisteringFirstTime
              ? `${t("processing")}...`
              : t("confirm_set")}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 m3-button-tonal px-6 py-3.5 font-bold uppercase tracking-widest text-xs active:scale-95 transition-all border-none"
          >
            {t("cancel")}
          </button>
        </div>
      </form>
    </div>
  </div>
);
