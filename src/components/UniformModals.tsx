import * as React from "react";
import { Suspense, lazy } from "react";
import type SignatureCanvasType from "react-signature-canvas";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  FileDown,
  FileText,
  History,
  Lock,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  X,
} from "lucide-react";
import { cn } from "../lib/utils";
import {
  BERET_SIZES,
  CLOTHING_SIZES,
  INITIAL_UNIFORM_ITEMS,
  SHOE_SIZES,
} from "../data/uniformCatalog";
import type { UniformCategory, UniformItem, UniformRecord } from "../types";
import SignedIntegerInput from "./SignedIntegerInput";

const SignatureCanvas = lazy(() => import("react-signature-canvas"));

export interface AddUniformModalProps {
  newUniformItem: {
    name: string;
    category: UniformCategory;
    stock: number;
    unit: string;
    hasSize: boolean;
    sizeOptions: string[];
  };
  setNewUniformItem: React.Dispatch<React.SetStateAction<any>>;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

export const AddUniformModal: React.FC<AddUniformModalProps> = ({
  newUniformItem,
  setNewUniformItem,
  onSubmit,
  onClose,
  t,
}) => (
  <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[110] flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
    <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
      <div className="flex justify-between items-center mb-8">
        <h2 className="text-lg md:text-2xl font-black uppercase tracking-tight">
          {t("add_uniform_title")}
        </h2>
        <button onClick={onClose}>
          <X size={24} />
        </button>
      </div>
      <form onSubmit={onSubmit} className="space-y-6">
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
            className="w-full border-2 border-m3-outline/40 px-4 py-3 focus:outline-none focus:bg-gray-50 font-bold"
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
                className="w-full border-2 border-m3-outline/40 px-4 py-3 focus:outline-none focus:bg-gray-50 font-bold"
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
            className="w-full border-2 border-m3-outline/40 px-4 py-3 focus:outline-none focus:bg-gray-50 font-bold bg-white"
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
              value={
                newUniformItem.stock !== undefined && !isNaN(newUniformItem.stock)
                  ? newUniformItem.stock
                  : 0
              }
              onChange={(e) =>
                setNewUniformItem({
                  ...newUniformItem,
                  stock: parseInt(e.target.value) || 0,
                })
              }
              className="w-full border-2 border-m3-outline/40 px-4 py-3 focus:outline-none focus:bg-gray-50 font-bold"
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
              className="w-full border-2 border-m3-outline/40 px-4 py-3 focus:outline-none focus:bg-gray-50 font-bold"
              placeholder="pc / pair / pcs"
            />
          </div>
        </div>
        <button
          type="submit"
          className="w-full bg-m3-primary text-m3-on-primary p-4 font-black uppercase tracking-widest hover:opacity-90"
        >
          {t("confirm_create")}
        </button>
      </form>
    </div>
  </div>
);

export interface EditUniformModalProps {
  editingUniformItem: UniformItem;
  setEditingUniformItem: React.Dispatch<React.SetStateAction<UniformItem | null>>;
  onSubmit: (e: React.FormEvent) => void;
  onDelete: (id: string) => void;
  onNotifyError: (message: string) => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

export const EditUniformModal: React.FC<EditUniformModalProps> = ({
  editingUniformItem,
  setEditingUniformItem,
  onSubmit,
  onDelete,
  onNotifyError,
  t,
}) => (
  <div className="fixed inset-0 bg-[#141414]/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
    <div className="bg-white border-4 border-m3-outline/40 p-8 max-w-md w-full shadow-[16px_16px_0px_0px_rgba(20,20,20,1)]">
      <div className="flex justify-between items-center mb-8">
        <h2 className="text-lg md:text-2xl font-black uppercase tracking-tight">
          {t("edit_uniform_title")}
        </h2>
        <button onClick={() => setEditingUniformItem(null)}>
          <X size={24} />
        </button>
      </div>
      <form onSubmit={onSubmit} className="space-y-6">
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
            className="w-full border-2 border-m3-outline/40 px-4 py-3 focus:outline-none focus:bg-gray-50 font-bold"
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
            className="w-full border-2 border-m3-outline/40 px-4 py-3 focus:outline-none focus:bg-gray-50 font-bold bg-white"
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
              value={
                editingUniformItem.stock !== undefined
                  ? editingUniformItem.stock
                  : 0
              }
              onChange={(e) =>
                setEditingUniformItem({
                  ...editingUniformItem,
                  stock: parseInt(e.target.value) || 0,
                })
              }
              className="w-full border-2 border-m3-outline/40 px-4 py-3 focus:outline-none focus:bg-gray-50 font-bold"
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
              className="w-full border-2 border-m3-outline/40 px-4 py-3 focus:outline-none focus:bg-gray-50 font-bold"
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
          <label htmlFor="editHasSize" className="text-xs font-bold font-mono">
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
                className="w-full border-2 border-m3-outline/40 px-4 py-3 focus:outline-none focus:bg-gray-50 font-bold"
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
            className="w-full border-2 border-m3-outline/40 px-4 py-3 focus:outline-none focus:bg-gray-50 font-bold"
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
            className="w-full border-2 border-m3-outline/40 px-4 py-3 focus:outline-none focus:bg-gray-50 font-bold"
            placeholder={t("exchange_warning_placeholder")}
          />
        </div>

        <div className="flex gap-4">
          <button
            type="submit"
            className="flex-1 bg-m3-primary text-m3-on-primary p-4 font-black uppercase tracking-widest hover:opacity-90"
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
                onNotifyError(t("default_definition_not_found"));
              }
            }}
            className="flex-1 border-2 border-m3-outline/40 p-4 font-black uppercase tracking-widest hover:bg-gray-50 transition-all flex items-center justify-center gap-2"
          >
            <RefreshCw size={14} />
            {t("restore_default")}
          </button>
          <button
            type="button"
            onClick={() => onDelete(editingUniformItem.id)}
            className="flex-1 border-2 border-red-600 text-red-600 p-4 font-black uppercase tracking-widest hover:bg-red-50"
          >
            {t("delete")}
          </button>
        </div>
      </form>
    </div>
  </div>
);

export interface UniformReversalVoucherModalProps {
  uniformVoucherState: any;
  setUniformVoucherState: React.Dispatch<React.SetStateAction<any>>;
  uniformItems: UniformItem[];
  onClose: () => void;
  onConfirmSubmit: () => Promise<void>;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

export const UniformReversalVoucherModal: React.FC<
  UniformReversalVoucherModalProps
> = ({
  uniformVoucherState,
  setUniformVoucherState,
  uniformItems,
  onClose,
  onConfirmSubmit,
  t,
}) => (
  <div className="fixed inset-0 bg-[#141414]/90 backdrop-blur-md z-[150] flex items-center justify-center p-4">
    <div className="bg-white rounded-[40px] w-full max-w-6xl max-h-[90vh] overflow-hidden shadow-[0px_40px_100px_rgba(0,0,0,0.4)] border border-white/20 flex flex-col animate-in zoom-in-95 duration-300">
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
          onClick={onClose}
          className="w-12 h-12 rounded-2xl bg-white border border-gray-100 flex items-center justify-center hover:bg-red-50 hover:text-red-500 transition-all shadow-sm"
        >
          <X size={24} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-8 custom-scrollbar">
        <div className="space-y-8">
          <div className="bg-gray-50 rounded-[32px] p-5 sm:p-6 border border-gray-100">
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
                      (Math.abs(uniformVoucherState.items[item.id].quantity) > 0 ||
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
                    const updateItemState = (updates: Partial<typeof state>) => {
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
                            onChange={(val) => updateItemState({ loaned: val })}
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
              className="w-full bg-gray-50 border border-gray-100 rounded-[24px] px-4 py-3 font-bold focus:bg-white focus:border-amber-500 transition-all outline-none"
              rows={3}
            />
          </div>
        </div>
      </div>

      <div className="p-4 md:p-8 border-t border-gray-100 bg-white md:bg-gray-50/50 flex flex-col sm:flex-row justify-end gap-3 md:gap-4 shadow-[0px_-10px_30px_rgba(0,0,0,0.02)] fixed bottom-0 left-0 w-full z-40 md:relative md:z-auto">
        <button
          onClick={onClose}
          className="px-8 py-4 rounded-2xl font-black uppercase tracking-widest text-gray-400 hover:text-gray-600 transition-all"
        >
          {t("cancel")}
        </button>
        <button
          onClick={() => void onConfirmSubmit()}
          className="px-12 py-4 rounded-2xl font-black uppercase tracking-widest text-white bg-amber-500 shadow-lg shadow-amber-500/20 hover:scale-[1.02] transition-all active:scale-[0.98]"
        >
          {t("confirm_submit_reversal")}
        </button>
      </div>
    </div>
  </div>
);

export interface UniformSignatureModalProps {
  selectedUniformRecord: UniformRecord;
  signatureModalFeedback: {
    type: "success" | "error" | "info";
    message: string;
  } | null;
  picSignatureData: string | null;
  setPicSignatureData: (val: string | null) => void;
  memberSignatureData: string | null;
  setMemberSignatureData: (val: string | null) => void;
  picSigPad: React.RefObject<SignatureCanvasType | null>;
  memberSigPad: React.RefObject<SignatureCanvasType | null>;
  backendGasConfigured: boolean;
  fixedVoucherRecipientEmail: string;
  recipientEmailInput: string;
  setRecipientEmailInput: (val: string) => void;
  buildVoucherRecipientEmails: (extra: string) => string;
  showVoucherPreview: boolean;
  setShowVoucherPreview: React.Dispatch<React.SetStateAction<boolean>>;
  voucherPreviewMode: "single" | "history";
  setVoucherPreviewMode: (mode: "single" | "history") => void;
  voucherPreviewHtml: string;
  isPrintingVoucher: boolean;
  isDownloadingHistoryPdf: boolean;
  isSubmittingPdf: boolean;
  onExportSingleRecordPDF: (
    rec: UniformRecord,
    pic?: string,
    mem?: string,
  ) => Promise<void>;
  onExportMemberHistoryPDF: (
    rec: UniformRecord,
    pic?: string,
    mem?: string,
  ) => Promise<void>;
  onDownloadMemberHistoryPDF: (
    rec: UniformRecord,
    pic?: string,
    mem?: string,
  ) => Promise<void>;
  onSubmitSignaturesToGAS: () => Promise<void>;
  onClose: () => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

export const UniformSignatureModal: React.FC<UniformSignatureModalProps> = ({
  selectedUniformRecord,
  signatureModalFeedback,
  picSignatureData,
  setPicSignatureData,
  memberSignatureData,
  setMemberSignatureData,
  picSigPad,
  memberSigPad,
  backendGasConfigured,
  fixedVoucherRecipientEmail,
  recipientEmailInput,
  setRecipientEmailInput,
  buildVoucherRecipientEmails,
  showVoucherPreview,
  setShowVoucherPreview,
  voucherPreviewMode,
  setVoucherPreviewMode,
  voucherPreviewHtml,
  isPrintingVoucher,
  isDownloadingHistoryPdf,
  isSubmittingPdf,
  onExportSingleRecordPDF,
  onExportMemberHistoryPDF,
  onDownloadMemberHistoryPDF,
  onSubmitSignaturesToGAS,
  onClose,
  t,
}) => (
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
          onClick={onClose}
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
          <div className="space-y-4">
            <label className="block text-[0.625rem] font-black text-m3-on-surface-variant uppercase tracking-widest text-center">
              {t("pic_signature_label")}
            </label>
            <div className="border-2 border-dashed border-m3-outline/20 rounded-3xl p-4 bg-m3-surface-container flex flex-col items-center">
                  {picSignatureData ? (
                    <div className="keep-light bg-white rounded-2xl border border-m3-outline/20 w-full flex items-center justify-center overflow-hidden">
                      <img
                        src={picSignatureData}
                        className="max-h-[150px] object-contain"
                        alt="PIC Signature"
                      />
                    </div>
                  ) : (
                    <Suspense
                      fallback={
                        <div className="h-[150px] flex items-center justify-center text-xs opacity-60">
                          Loading signature pad...
                        </div>
                      }
                    >
                      <div className="keep-light bg-white rounded-2xl border border-m3-outline/20 w-full flex items-center justify-center overflow-hidden">
                        <SignatureCanvas
                          ref={picSigPad}
                          penColor="#141414"
                          canvasProps={{
                            width: 350,
                            height: 150,
                            className: "sigCanvas w-full cursor-crosshair touch-none",
                          }}
                        />
                      </div>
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

          <div className="space-y-4">
            <label className="block text-[0.625rem] font-black text-m3-on-surface-variant uppercase tracking-widest text-center">
              {t("member_signature_label")}
            </label>
            <div className="border-2 border-dashed border-m3-outline/20 rounded-3xl p-4 bg-m3-surface-container flex flex-col items-center">
                  {memberSignatureData ? (
                    <div className="keep-light bg-white rounded-2xl border border-m3-outline/20 w-full flex items-center justify-center overflow-hidden">
                      <img
                        src={memberSignatureData}
                        className="max-h-[150px] object-contain"
                        alt="Member Signature"
                      />
                    </div>
                  ) : (
                    <Suspense
                      fallback={
                        <div className="h-[150px] flex items-center justify-center text-xs opacity-60">
                          Loading signature pad...
                        </div>
                      }
                    >
                      <div className="keep-light bg-white rounded-2xl border border-m3-outline/20 w-full flex items-center justify-center overflow-hidden">
                        <SignatureCanvas
                          ref={memberSigPad}
                          penColor="#141414"
                          canvasProps={{
                            width: 350,
                            height: 150,
                            className: "sigCanvas w-full cursor-crosshair touch-none",
                          }}
                        />
                      </div>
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
                🔒 {fixedVoucherRecipientEmail}
              </span>
              <span className="text-xs font-mono text-m3-on-surface-variant/60">
                ,
              </span>
              <input
                type="text"
                value={recipientEmailInput}
                onChange={(e) => setRecipientEmailInput(e.target.value)}
                placeholder="隊員或長官電子郵件 (例如: member@example.com)"
                className="min-w-[200px] flex-1 bg-transparent py-1 text-xs font-mono text-m3-on-surface outline-none"
              />
            </div>
            <p className="mt-1.5 text-[0.6875rem] font-mono text-m3-on-surface-variant/75 break-all">
              將發送至：{buildVoucherRecipientEmails(recipientEmailInput)}
            </p>
          </div>
        </div>

        <div className="bg-m3-surface-container/60 rounded-[24px] border border-m3-outline/10 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
            <button
              type="button"
              onClick={() => setShowVoucherPreview((prev) => !prev)}
              className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-m3-primary hover:opacity-80 transition-all"
            >
              <FileText size={16} />
              <span>
                {showVoucherPreview
                  ? t("hide_preview")
                  : t("preview_voucher_layout")}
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
                      ? "bg-m3-primary text-m3-on-primary shadow-xs"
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
                      ? "bg-m3-primary text-m3-on-primary shadow-xs"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-container",
                  )}
                >
                  {t("preview_history_tab")}
                </button>
              </div>
            )}
          </div>

          {showVoucherPreview && (
            <div className="px-4 pb-5 pt-1 border-t border-m3-outline/10 bg-m3-surface-container-high">
              <iframe
                title="Voucher Layout Preview"
                sandbox=""
                srcDoc={voucherPreviewHtml}
                className="keep-light w-full h-[460px] rounded-2xl border border-m3-outline/20 bg-white shadow-sm"
              />
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap justify-end items-center gap-2.5 border-t border-m3-outline/10 pt-6">
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-3.5 rounded-2xl font-black uppercase tracking-widest text-xs text-m3-on-surface-variant hover:text-m3-on-surface transition-all"
        >
          {t("cancel")}
        </button>
        <button
          type="button"
          disabled={isPrintingVoucher}
          onClick={() => {
            void onExportSingleRecordPDF(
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
            void onExportMemberHistoryPDF(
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
            void onDownloadMemberHistoryPDF(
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
          onClick={() => void onSubmitSignaturesToGAS()}
          disabled={isSubmittingPdf || (!picSignatureData && !memberSignatureData)}
          className={cn(
            "px-6 py-3.5 rounded-2xl font-black uppercase tracking-wider text-xs text-white transition-all shadow-lg flex items-center justify-center gap-2",
            isSubmittingPdf || (!picSignatureData && !memberSignatureData)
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
);
