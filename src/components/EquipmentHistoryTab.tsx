import * as React from "react";
import { History, Loader2, RotateCcw } from "lucide-react";
import { cn } from "../lib/utils";
import { BorrowRecord } from "../types";

interface EquipmentHistoryTabProps {
  records: BorrowRecord[];
  hasMore: boolean;
  isLoading: boolean;
  onLoadMore: () => void;
  formatDateTime: (date: any) => string;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

const EquipmentHistoryTab: React.FC<EquipmentHistoryTabProps> = ({
  records,
  hasMore,
  isLoading,
  onLoadMore,
  formatDateTime,
  t,
}) => {
  return (
    <div className="bg-m3-surface-container rounded-[32px] shadow-sm border border-m3-outline/10">
      <div className="md:hidden space-y-4 p-4">
        {records.map((record) => (
          <div
            key={record.id}
            className="bg-m3-surface border border-m3-outline/10 rounded-[24px] p-5 shadow-sm"
          >
            <div className="flex justify-between items-start mb-4">
              <div className="font-bold text-lg text-m3-on-surface">
                {record.equipmentName}
              </div>
              <span
                className={cn(
                  "px-3 py-1 rounded-full text-[0.625rem] font-bold uppercase tracking-wider",
                  record.status === "borrowed"
                    ? "bg-amber-100 text-amber-700"
                    : "bg-green-100 text-green-700",
                )}
              >
                {record.status === "borrowed"
                  ? t("borrowing_status_label")
                  : t("returned_status_label")}
              </span>
            </div>
            <div className="space-y-3">
              <div className="flex justify-between items-center text-xs">
                <span className="text-m3-on-surface-variant opacity-60 font-bold uppercase tracking-widest">
                  Borrower
                </span>
                <span className="font-bold text-m3-on-surface">
                  {record.borrowerName} ({record.memberNumber})
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-m3-on-surface-variant opacity-60 font-bold uppercase tracking-widest">
                  Rank
                </span>
                <span className="bg-m3-secondary-container text-m3-on-secondary-container px-2 py-0.5 rounded text-[0.5625rem] font-black uppercase">
                  {record.rank}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-m3-on-surface-variant opacity-60 font-bold uppercase tracking-widest">
                  Duty
                </span>
                <span className="font-bold text-m3-on-surface">
                  {record.dutyMatter || "-"}
                </span>
              </div>
              <div className="pt-3 border-t border-m3-outline/5 flex justify-between items-center text-[0.625rem]">
                <span className="text-m3-on-surface-variant/40 font-bold uppercase tracking-widest">
                  Date / Time
                </span>
                <span className="font-mono font-bold text-m3-on-surface-variant">
                  {formatDateTime(record.borrowDate)}
                </span>
              </div>
            </div>
          </div>
        ))}
        {records.length === 0 && !isLoading && (
          <div className="py-20 text-center">
            <History
              size={48}
              className="mx-auto text-m3-on-surface-variant/10 mb-4"
            />
            <p className="text-m3-on-surface-variant/40 font-bold tracking-tight">
              {t("no_records_found")}
            </p>
          </div>
        )}
      </div>

      <div className="hidden md:block overflow-x-auto relative rounded-t-[32px]">
        <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl pointer-events-none" />
        <table className="w-full text-left border-collapse relative z-10">
          <thead>
            <tr className="bg-m3-surface-container-highest/50 text-m3-on-surface-variant font-bold text-xs uppercase tracking-[0.15em]">
              <th className="px-5 py-3.5">{t("item_header")}</th>
              <th className="px-5 py-3.5">{t("borrower_header")}</th>
              <th className="px-5 py-3.5">{t("rank_header")}</th>
              <th className="px-5 py-3.5">{t("duty_header")}</th>
              <th className="px-5 py-3.5">{t("date_header")}</th>
              <th className="px-5 py-3.5 text-right w-32">{t("status_header")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-m3-outline/10 text-m3-on-surface">
            {records.map((record) => (
              <tr
                key={record.id}
                className="hover:bg-m3-surface-variant/5 transition-colors group"
              >
                <td className="px-5 py-3.5">
                  <div className="font-bold text-m3-on-surface">
                    {record.equipmentName}
                  </div>
                </td>
                <td className="px-5 py-3.5 font-medium">
                  {record.borrowerName} ({record.memberNumber})
                </td>
                <td className="px-5 py-3.5">
                  <span className="bg-m3-secondary-container text-m3-on-secondary-container px-2 py-1 rounded-md text-[0.625rem] font-bold uppercase tracking-wider">
                    {record.rank}
                  </span>
                </td>
                <td className="px-5 py-3.5 text-sm">
                  {record.dutyMatter || "-"}
                </td>
                <td className="px-5 py-3.5 text-sm">
                  {formatDateTime(record.borrowDate)}
                </td>
                <td className="px-5 py-3.5 text-right">
                  <span
                    className={cn(
                      "px-3 py-1 rounded-full text-[0.625rem] font-bold uppercase tracking-wider",
                      record.status === "borrowed"
                        ? "bg-amber-100 text-amber-700"
                        : "bg-green-100 text-green-700",
                    )}
                  >
                    {record.status === "borrowed"
                      ? t("borrowing_status_label")
                      : t("returned_status_label")}
                  </span>
                </td>
              </tr>
            ))}
            {records.length === 0 && !isLoading && (
              <tr>
                <td colSpan={6} className="px-6 py-20 text-center">
                  <History
                    size={48}
                    className="mx-auto text-m3-on-surface-variant/10 mb-4"
                  />
                  <p className="text-m3-on-surface-variant/40 font-bold tracking-tight">
                    {t("no_records_found")}
                  </p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {(hasMore || isLoading) && (
        <div className="p-4 flex justify-center border-t border-m3-outline/10">
          <button
            type="button"
            disabled={isLoading}
            onClick={onLoadMore}
            className="m3-button-tonal inline-flex items-center gap-2 text-xs font-bold disabled:opacity-60"
          >
            {isLoading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <RotateCcw size={14} />
            )}
            <span>{isLoading ? "載入中…" : "載入更多紀錄"}</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default EquipmentHistoryTab;
