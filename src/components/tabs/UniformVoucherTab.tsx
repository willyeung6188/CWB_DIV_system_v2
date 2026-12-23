import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  Hash,
  History,
  List,
  Minus,
  Package,
  Plus,
  Search,
  Shield,
  Shirt,
  User as UserIcon,
  Users,
  X,
} from "lucide-react";
import { cn } from "../../lib/utils";
import {
  getCategoryByRank,
  getUniformRankGroup,
  RANKS,
} from "../../data/uniformCatalog";
import type { UniformItem, UserProfile } from "../../types";
import SignedIntegerInput from "../SignedIntegerInput";

type UniformTransactionType =
  | "issue"
  | "exchange"
  | "return"
  | "backorder"
  | "restock"
  | "reversal";

interface UniformVoucherTabProps {
  uniformItems: UniformItem[];
  uniformTransactionType: UniformTransactionType;
  setUniformTransactionType: React.Dispatch<
    React.SetStateAction<UniformTransactionType>
  >;
  uniformVoucherState: {
    rank: string;
    name: string;
    memberNo: string;
    division: string;
    gender: string;
    items: Record<string, any>;
    generalRemarks: string;
  };
  setUniformVoucherState: React.Dispatch<React.SetStateAction<any>>;
  uniformItemSearches: Record<string, string>;
  setUniformItemSearches: React.Dispatch<
    React.SetStateAction<Record<string, string>>
  >;
  users: UserProfile[];
  userSearchTerm: string;
  setUserSearchTerm: (val: string) => void;
  showMemberSelectModal: boolean;
  setShowMemberSelectModal: (show: boolean) => void;
  applyUniformDefaults: (
    rank: string,
    gender: string,
    items: Record<string, any>,
  ) => Record<string, any>;
  onRankChange: (rank: string) => void;
  onGenderChange: (gender: string) => void;
  onSeedInventory: () => void;
  onOpenUniformHistory: () => void;
  onSubmitVoucher: () => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

const UniformVoucherTab: React.FC<UniformVoucherTabProps> = ({
  uniformItems,
  uniformTransactionType,
  setUniformTransactionType,
  uniformVoucherState,
  setUniformVoucherState,
  uniformItemSearches,
  setUniformItemSearches,
  users,
  userSearchTerm,
  setUserSearchTerm,
  showMemberSelectModal,
  setShowMemberSelectModal,
  applyUniformDefaults,
  onRankChange,
  onGenderChange,
  onSeedInventory,
  onOpenUniformHistory,
  onSubmitVoucher,
  t,
}) => {
  return (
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
              onClick={onSeedInventory}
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
            onClick={onOpenUniformHistory}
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
                      setUniformVoucherState((prev: any) => {
                        const resetItems: Record<string, any> = {};
                        Object.entries(prev.items).forEach(([k, v]: [string, any]) => {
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
              onChange={(e) => onRankChange(e.target.value)}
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
              onChange={(e) => onGenderChange(e.target.value)}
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
        const currentItemSearch = uniformItemSearches[tableSearchKey] || "";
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
                (uniformVoucherState.items[`${item.id}_return`]?.quantity ??
                  0) < 0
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
              {!(
                isExchangeReissue &&
                baseTableItems.length === 0 &&
                !currentItemSearch
              ) && (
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
                        setUniformVoucherState((prev: any) => {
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
                                onChange={(e) =>
                                  updateItemState({ size: e.target.value })
                                }
                                className="bg-m3-surface-container-highest px-3 py-1.5 rounded-xl text-xs font-bold border-none outline-none"
                              >
                                {item.sizeOptions.map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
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
                                    if (uniformTransactionType === "restock")
                                      return;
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
                                  {uniformTransactionType === "restock" &&
                                    " (+/-)"}
                                </p>
                                <SignedIntegerInput
                                  value={state.pending ?? 0}
                                  allowNegative={
                                    uniformTransactionType === "restock" ||
                                    uniformTransactionType === "reversal"
                                  }
                                  compact
                                  ariaLabel={t("pending")}
                                  onChange={(val) =>
                                    updateItemState({ pending: val })
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <p className="text-[0.5625rem] font-bold text-m3-on-surface-variant/60 uppercase tracking-widest ml-1">
                                  {t("loaned")}
                                  {uniformTransactionType === "restock" &&
                                    " (+/-)"}
                                </p>
                                <SignedIntegerInput
                                  value={state.loaned ?? 0}
                                  allowNegative={
                                    uniformTransactionType === "restock" ||
                                    uniformTransactionType === "reversal"
                                  }
                                  compact
                                  ariaLabel={t("loaned")}
                                  onChange={(val) =>
                                    updateItemState({ loaned: val })
                                  }
                                />
                              </div>
                            </div>
                          )}

                          <input
                            type="text"
                            placeholder="Remarks..."
                            value={state.remarks || ""}
                            onChange={(e) =>
                              updateItemState({ remarks: e.target.value })
                            }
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
                        <th className="w-8 px-2 lg:px-3 py-3.5 text-center whitespace-nowrap">
                          #
                        </th>
                        <th className="min-w-[140px] px-2 lg:px-3 py-3.5 whitespace-nowrap">
                          {t("description")}
                        </th>
                        <th className="w-12 px-2 lg:px-3 py-3.5 text-center whitespace-nowrap">
                          {t("unit")}
                        </th>
                        <th className="w-[98px] lg:w-[112px] px-2 lg:px-3 py-3.5 text-center whitespace-nowrap">
                          {t("quantity")}
                        </th>
                        {(uniformTransactionType === "issue" ||
                          (uniformTransactionType === "exchange" &&
                            tableConfig.prefix === "issue_")) && (
                          <th className="w-12 px-2 lg:px-3 py-3.5 text-center whitespace-nowrap">
                            {t("out_of_stock")}
                          </th>
                        )}
                        {!(
                          (uniformTransactionType === "exchange" &&
                            tableConfig.prefix === "return_") ||
                          uniformTransactionType === "return"
                        ) && (
                          <th className="w-[98px] lg:w-[112px] px-2 lg:px-3 py-3.5 text-center whitespace-nowrap">
                            {t("pending")}
                            {uniformTransactionType === "restock" && (
                              <span className="ml-1 text-[0.5625rem] opacity-70">
                                (+/-)
                              </span>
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
                              <span className="ml-1 text-[0.5625rem] opacity-70">
                                (+/-)
                              </span>
                            )}
                          </th>
                        )}
                        <th className="w-[124px] lg:w-[160px] xl:w-[200px] px-2 lg:px-3 py-3.5 whitespace-nowrap">
                          {t("item_remarks")}
                        </th>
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
                            setUniformVoucherState((prev: any) => {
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
                                      if (uniformTransactionType === "restock")
                                        return;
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
                                      uniformTransactionType === "restock"
                                        ? "opacity-50"
                                        : ""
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
                    onClick={onSubmitVoucher}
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
                          (r) => r.toUpperCase() === rankStr.toUpperCase(),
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
  );
};

export default UniformVoucherTab;
