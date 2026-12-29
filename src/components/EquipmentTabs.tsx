import * as React from "react";
import { differenceInDays, parseISO } from "date-fns";
import {
  ArrowLeftRight,
  ArrowRight,
  ArrowRightLeft,
  Calendar,
  Camera,
  Check,
  Clock,
  Edit,
  FileText,
  Filter,
  Hash,
  MoreVertical,
  Package,
  QrCode,
  RotateCcw,
  Search,
  Settings,
  Shield,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import { cn } from "../lib/utils";
import { RANKS } from "../data/uniformCatalog";
import type { BorrowRecord, Equipment, UserProfile } from "../types";
import { StatusBadge } from "./StatusBadge";
import DutyInfoForm from "./DutyInfoForm";

type Translator = (key: string, variables?: Record<string, string | number>) => string;

export interface EquipmentInventoryTabProps {
  searchTerm: string;
  setSearchTerm: (val: string) => void;
  filterCategory: string;
  setFilterCategory: (val: string) => void;
  filterStatus: string;
  setFilterStatus: (val: any) => void;
  categories: string[];
  filteredEquipment: Equipment[];
  userProfile: UserProfile | null;
  activeMenuId: string | null;
  setActiveMenuId: (id: string | null) => void;
  onEditEquipment: (item: Equipment) => void;
  onViewQrCode: (item: Equipment) => void;
  onRequestDeleteEquipment: (item: Equipment) => void;
  t: Translator;
}

export const EquipmentInventoryTab: React.FC<EquipmentInventoryTabProps> = ({
  searchTerm,
  setSearchTerm,
  filterCategory,
  setFilterCategory,
  filterStatus,
  setFilterStatus,
  categories,
  filteredEquipment,
  userProfile,
  activeMenuId,
  setActiveMenuId,
  onEditEquipment,
  onViewQrCode,
  onRequestDeleteEquipment,
  t,
}) => (
  <div className="space-y-8">
    {/* Controls */}
    <div className="flex flex-col lg:flex-row gap-6 justify-between items-start lg:items-center bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10">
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
                <p className="text-m3-on-surface">{item.equipmentCode}</p>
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
                  <p className="text-m3-on-surface">{item.purchaseDate}</p>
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
                        {(item.currentBorrowerRank || "").toUpperCase() || "-"}{" "}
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
                    setActiveMenuId(activeMenuId === item.id ? null : item.id);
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
                          onEditEquipment(item);
                          setActiveMenuId(null);
                        }}
                        className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                      >
                        <Edit size={18} className="text-blue-500" />
                        {t("edit_equipment")}
                      </button>
                      <button
                        onClick={() => {
                          onViewQrCode(item);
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
                          onRequestDeleteEquipment(item);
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
);

export interface EquipmentBorrowTabProps {
  borrowContext: {
    rank: string;
    memberNumber: string;
    dutyDate: string;
    dutyMatter: string;
  };
  setBorrowContext: React.Dispatch<React.SetStateAction<any>>;
  userProfile: UserProfile | null;
  equipment: Equipment[];
  selectedItemForAction: Equipment | null;
  setSelectedItemForAction: (item: Equipment | null) => void;
  isLocked: boolean;
  onBorrow: (item: Equipment) => Promise<boolean>;
  t: Translator;
}

export const EquipmentBorrowTab: React.FC<EquipmentBorrowTabProps> = ({
  borrowContext,
  setBorrowContext,
  userProfile,
  equipment,
  selectedItemForAction,
  setSelectedItemForAction,
  isLocked,
  onBorrow,
  t,
}) => (
  <div className="space-y-8">
    <DutyInfoForm
      borrowContext={borrowContext}
      setBorrowContext={setBorrowContext}
      userProfile={userProfile}
      t={t}
    />

    {selectedItemForAction && selectedItemForAction.status === "available" && (
      <div
        id="selected-item-area"
        className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 animate-in zoom-in-95 duration-300 mb-6 relative overflow-hidden"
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
            <span className="sr-only">Close</span>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-6 bg-m3-primary-container/20 rounded-2xl border border-m3-primary/20 text-m3-on-surface mb-8 relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <p className="text-[0.625rem] text-m3-primary font-bold uppercase tracking-widest mb-2 opacity-70">
              {t("borrower_approval")}
            </p>
            <div className="text-lg font-bold flex items-center gap-2">
              <span className="text-m3-primary">{borrowContext.rank}</span>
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
              const success = await onBorrow(selectedItemForAction);
              if (success) setSelectedItemForAction(null);
            }}
            disabled={isLocked}
            className="m3-button-primary px-6 py-3.5 font-bold text-base md:text-lg flex items-center gap-2 md:gap-3 disabled:opacity-30 disabled:cursor-not-allowed group shadow-lg w-full md:w-auto justify-center"
          >
            {t("confirm_borrow")}
            <ArrowRight className="group-hover:translate-x-1 transition-transform" />
          </button>
        </div>
      </div>
    )}

    <div data-tour-id="tour-borrow-list" className="space-y-6">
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
                  className="m3-button-primary px-3.5 py-2 text-sm font-bold uppercase tracking-widest shadow-sm shrink-0"
                >
                  {t("select")}
                </button>
              </div>
            ))}
          {equipment.filter((e) => e.status === "available").length === 0 && (
            <div className="col-span-full py-16 text-center border border-dashed border-m3-outline/30 rounded-[32px] text-m3-on-surface-variant font-medium text-sm">
              <Package className="mx-auto mb-3 opacity-20" size={48} />
              {t("no_items_available")}
            </div>
          )}
        </div>
      </div>
    </div>
  </div>
);

export interface EquipmentReturnTabProps {
  returnContext: {
    rank: string;
    memberNumber: string;
    returnDate: string;
  };
  setReturnContext: React.Dispatch<React.SetStateAction<any>>;
  userProfile: UserProfile | null;
  equipment: Equipment[];
  selectedItemForAction: Equipment | null;
  setSelectedItemForAction: (item: Equipment | null) => void;
  isLocked: boolean;
  onReturn: (item: Equipment) => Promise<boolean>;
  t: Translator;
}

export const EquipmentReturnTab: React.FC<EquipmentReturnTabProps> = ({
  returnContext,
  setReturnContext,
  userProfile,
  equipment,
  selectedItemForAction,
  setSelectedItemForAction,
  isLocked,
  onReturn,
  t,
}) => (
  <div className="space-y-8">
    <div
      data-tour-id="tour-return-identity-card"
      className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 relative overflow-hidden"
    >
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
            className="m3-button-tonal px-5 py-2.5 text-xs font-bold flex items-center gap-2 group"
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
            className="m3-button-primary px-5 py-2.5 text-xs font-bold flex items-center gap-2"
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
              setReturnContext({ ...returnContext, rank: e.target.value })
            }
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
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
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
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
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
          />
        </div>
      </div>
    </div>

    {selectedItemForAction && selectedItemForAction.status === "borrowed" && (
      <div
        id="selected-item-area"
        className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 animate-in zoom-in-95 duration-300 mb-6 relative overflow-hidden"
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
            <span className="sr-only">Close</span>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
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
                ({(selectedItemForAction.currentBorrowerRank || "").toUpperCase()}{" "}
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
                  <span>{selectedItemForAction.currentBorrowerDutyDate}</span>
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
            onClick={() => onReturn(selectedItemForAction)}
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
                  e.currentBorrowerMemberNumber === returnContext.memberNumber),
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
              e.currentBorrowerMemberNumber === returnContext.memberNumber,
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
                onClick={() => onReturn(item)}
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
              e.currentBorrowerMemberNumber === returnContext.memberNumber,
          ).length === 0 && (
            <div className="col-span-full py-12 text-center border-2 border-dashed border-gray-300 text-gray-400 font-mono text-sm uppercase">
              該隊員目前沒有借用中的裝備
            </div>
          )}
      </div>
    </div>
  </div>
);

export interface EquipmentQrScanTabProps {
  borrowContext: {
    rank: string;
    memberNumber: string;
    dutyDate: string;
    dutyMatter: string;
  };
  setBorrowContext: React.Dispatch<React.SetStateAction<any>>;
  userUid?: string;
  userProfile: UserProfile | null;
  scannedItem: Equipment | null;
  onBorrow: (item: Equipment) => Promise<boolean>;
  onGoToReturn: (item: Equipment) => void;
  t: Translator;
}

export const EquipmentQrScanTab: React.FC<EquipmentQrScanTabProps> = ({
  borrowContext,
  setBorrowContext,
  userUid,
  userProfile,
  scannedItem,
  onBorrow,
  onGoToReturn,
  t,
}) => (
  <div className="space-y-8">
    <DutyInfoForm
      borrowContext={borrowContext}
      setBorrowContext={setBorrowContext}
      userProfile={userProfile}
      t={t}
    />

    <div className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 relative overflow-hidden">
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
            <div className="bg-m3-surface-container-low rounded-[32px] p-5 sm:p-6 space-y-6 animate-in zoom-in-95 duration-500 relative overflow-hidden flex flex-col h-full shadow-sm border border-m3-outline/10">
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

              {scannedItem.accessories && scannedItem.accessories.length > 0 && (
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
                        <span className="text-m3-on-surface">{acc.name}</span>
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
                    onClick={() => onBorrow(scannedItem)}
                    className="m3-button-primary w-full px-6 py-3.5 font-bold uppercase tracking-widest shadow-lg flex items-center justify-center gap-3 group"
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
                          {t("borrowed_by", {
                            name: scannedItem.currentBorrowerName || "",
                          })}{" "}
                          ({(scannedItem.currentBorrowerRank || "").toUpperCase()}{" "}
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
                    {(scannedItem.currentBorrowerId === userUid ||
                      userProfile?.role === "admin") && (
                      <button
                        onClick={() => onGoToReturn(scannedItem)}
                        className="m3-button-tonal w-full px-6 py-3.5 font-bold uppercase tracking-widest shadow-md flex items-center justify-center gap-3 group border-none"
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
            <div className="h-full flex flex-col items-center justify-center border-2 border-dashed border-m3-outline/20 rounded-[32px] p-5 sm:p-6 text-center bg-m3-surface/30">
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
);

export interface EquipmentExtendTabProps {
  extendContext: {
    rank: string;
    memberNumber: string;
    newDutyDate: string;
    newDutyMatter: string;
  };
  setExtendContext: React.Dispatch<React.SetStateAction<any>>;
  userProfile: UserProfile | null;
  equipment: Equipment[];
  records: BorrowRecord[];
  isLocked: boolean;
  onExtend: (record: BorrowRecord) => void;
  t: Translator;
}

export const EquipmentExtendTab: React.FC<EquipmentExtendTabProps> = ({
  extendContext,
  setExtendContext,
  userProfile,
  equipment,
  records,
  isLocked,
  onExtend,
  t,
}) => (
  <div className="space-y-8">
    {/* Identity Verification */}
    <div
      data-tour-id="tour-extend-identity-card"
      className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 relative overflow-hidden"
    >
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
            className="m3-button-tonal px-5 py-2.5 text-xs font-bold flex items-center gap-2 group"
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
            className="m3-button-primary px-5 py-2.5 text-xs font-bold flex items-center gap-2"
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
              setExtendContext({ ...extendContext, rank: e.target.value })
            }
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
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
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
          />
        </div>
      </div>
    </div>

    {/* Extension Details */}
    <div
      data-tour-id="tour-extend-details-card"
      className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 relative overflow-hidden"
    >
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
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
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
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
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
              className="bg-m3-surface-container-low rounded-[32px] p-5 sm:p-6 group transition-all flex flex-col justify-between shadow-sm hover:shadow-md border border-m3-outline/5 relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-16 h-16 bg-m3-primary/5 rounded-full -mr-8 -mt-8 blur-xl opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="relative z-10">
                <div className="flex justify-between items-start mb-4">
                  <span className="text-[0.625rem] font-bold text-m3-on-surface-variant bg-m3-surface-variant/30 px-2.5 py-1 rounded-lg border border-m3-outline/10 uppercase tracking-widest">
                    {equipment.find((e) => e.id === record.equipmentId)
                      ?.equipmentCode || t("unknown")}
                  </span>
                  <Package size={18} className="text-m3-primary opacity-20" />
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
                onClick={() => onExtend(record)}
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
);

export interface EquipmentExchangeTabProps {
  exchangeContext: {
    originalRank: string;
    originalMemberNumber: string;
    receiverRank: string;
    receiverMemberNumber: string;
    dutyDate: string;
    dutyMatter: string;
  };
  setExchangeContext: React.Dispatch<React.SetStateAction<any>>;
  userProfile: UserProfile | null;
  exchangeOriginalBorrowerItems: Equipment[];
  selectedExchangeItems: string[];
  setSelectedExchangeItems: (ids: string[]) => void;
  isLocked: boolean;
  onSearchExchangeItems: () => void;
  onExchange: () => void;
  t: Translator;
}

export const EquipmentExchangeTab: React.FC<EquipmentExchangeTabProps> = ({
  exchangeContext,
  setExchangeContext,
  userProfile,
  exchangeOriginalBorrowerItems,
  selectedExchangeItems,
  setSelectedExchangeItems,
  isLocked,
  onSearchExchangeItems,
  onExchange,
  t,
}) => (
  <div className="space-y-8">
    {/* Step 1: Original Borrower */}
    <div
      data-tour-id="tour-exchange-card"
      className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 relative overflow-hidden"
    >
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
            className="m3-button-tonal px-5 py-2.5 text-xs font-bold flex items-center gap-2 group"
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
            className="m3-button-primary px-5 py-2.5 text-xs font-bold flex items-center gap-2"
          >
            <UserIcon size={14} />
            {t("fill_myself_borrower")}
          </button>
        </div>
      </div>

      <div
        data-tour-id="tour-exchange-holder-inputs"
        className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-end relative z-10"
      >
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
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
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
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
          />
        </div>
        <button
          onClick={onSearchExchangeItems}
          className="m3-button-primary px-6 py-3.5 font-bold uppercase tracking-widest text-xs flex items-center justify-center gap-2"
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
                      selectedExchangeItems.filter((id) => id !== item.id),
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
                  <p className="font-bold uppercase truncate">{item.name}</p>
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
                          <Calendar size={8} /> {item.currentBorrowerDutyDate}
                        </span>
                      )}
                      {item.currentBorrowerDutyMatter && (
                        <span className="flex items-center gap-1 mt-0.5">
                          <FileText size={8} /> {item.currentBorrowerDutyMatter}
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
      <div className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 relative overflow-hidden">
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
              className="m3-button-tonal px-5 py-2.5 text-xs font-bold flex items-center gap-2 group"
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
                    receiverRank: (userProfile.rank || "").toUpperCase(),
                    receiverMemberNumber: userProfile.memberNumber || "",
                  });
                }
              }}
              className="m3-button-primary px-5 py-2.5 text-xs font-bold flex items-center gap-2"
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
              className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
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
              className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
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
              className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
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
              className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
            />
          </div>
        </div>

        <div className="flex justify-end relative z-10">
          <button
            onClick={onExchange}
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
);
