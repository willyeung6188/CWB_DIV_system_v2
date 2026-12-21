import * as React from "react";
import { CheckCircle2, Clock, AlertCircle } from "lucide-react";
import { cn } from "../lib/utils";
import { EquipmentStatus } from "../types";

export function StatusBadge({ status, t }: { status: EquipmentStatus, t?: (key: string) => string }) {
  const configs = {
    available: {
      icon: CheckCircle2,
      label: t ? t("available") : "可借用 Available",
      color: "bg-green-100 text-green-700 border-green-200",
    },
    borrowed: {
      icon: Clock,
      label: t ? t("borrowed") : "借用中 Borrowed",
      color: "bg-orange-500 text-white border-none",
    },
    maintenance: {
      icon: AlertCircle,
      label: t ? t("maintenance") : "維修中 Maintenance",
      color: "bg-red-50 text-red-700 border-red-200",
    },
  };

  const config = configs[status] || configs.available;
  const Icon = config.icon;

  return (
    <span
      className={cn(
        "px-2.5 py-1 text-[0.5625rem] font-black uppercase tracking-widest rounded-lg shadow-sm border flex items-center gap-1.5 w-fit",
        config.color,
      )}
    >
      <Icon size={12} />
      {config.label}
    </span>
  );
}
