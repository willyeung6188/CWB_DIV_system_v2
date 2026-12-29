import * as React from "react";
import {
  Calendar,
  FileText,
  Hash,
  RotateCcw,
  Shield,
  User as UserIcon,
} from "lucide-react";
import { RANKS } from "../data/uniformCatalog";
import { UserProfile } from "../types";

interface DutyInfoFormProps {
  borrowContext: {
    rank: string;
    memberNumber: string;
    dutyDate: string;
    dutyMatter: string;
  };
  setBorrowContext: React.Dispatch<
    React.SetStateAction<{
      rank: string;
      memberNumber: string;
      dutyDate: string;
      dutyMatter: string;
    }>
  >;
  userProfile: UserProfile | null;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

export default function DutyInfoForm({
  borrowContext,
  setBorrowContext,
  userProfile,
  t,
}: DutyInfoFormProps) {
  const fillMyself = () => {
    if (userProfile) {
      setBorrowContext({
        ...borrowContext,
        rank: (userProfile.rank || "").toUpperCase(),
        memberNumber: userProfile.memberNumber || "",
      });
    }
  };

  const resetForm = () => {
    setBorrowContext({
      rank: "",
      memberNumber: "",
      dutyDate: new Date().toISOString().split("T")[0],
      dutyMatter: "",
    });
  };

  return (
    <div className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 overflow-hidden relative">
      <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
      <div className="flex items-center justify-between mb-8 relative z-10">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-md">
            <UserIcon size={24} />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
              {t("borrower_info")}
            </h2>
            <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
              {t("borrower_info_subtitle")}
            </p>
          </div>
        </div>
        <div className="flex gap-3">
          <button
            onClick={resetForm}
            className="m3-button-tonal px-5 py-2.5 text-xs font-bold flex items-center gap-2 group"
          >
            <RotateCcw
              size={14}
              className="group-hover:rotate-180 transition-transform duration-500"
            />
            {t("reset")}
          </button>
          <button
            data-tour-id="tour-borrow-fill-myself"
            onClick={fillMyself}
            className="m3-button-primary px-5 py-2.5 text-xs font-bold flex items-center gap-2"
          >
            <UserIcon size={14} />
            {t("fill_myself")}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 relative z-10">
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
            <Shield size={14} /> {t("rank")}
          </label>
          <select
            value={borrowContext.rank || ""}
            onChange={(e) =>
              setBorrowContext({ ...borrowContext, rank: e.target.value })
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
            inputMode="numeric"
            pattern="[0-9]*"
            value={borrowContext.memberNumber || ""}
            onChange={(e) =>
              setBorrowContext({
                ...borrowContext,
                memberNumber: e.target.value,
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
            value={borrowContext.dutyDate || ""}
            onChange={(e) =>
              setBorrowContext({ ...borrowContext, dutyDate: e.target.value })
            }
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
          />
        </div>
        <div data-tour-id="tour-duty-matter-field" className="space-y-2">
          <label className="flex items-center gap-2 text-[0.6875rem] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
            <FileText size={14} /> {t("duty_matter")}
          </label>
          <input
            type="text"
            value={borrowContext.dutyMatter || ""}
            onChange={(e) =>
              setBorrowContext({ ...borrowContext, dutyMatter: e.target.value })
            }
            placeholder={t("duty_matter_placeholder")}
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
          />
        </div>
      </div>
    </div>
  );
}
