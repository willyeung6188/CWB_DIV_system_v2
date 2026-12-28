import * as React from "react";
import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing, Loader2, Share, Smartphone } from "lucide-react";
import { cn } from "../lib/utils";
import {
  disableWebPushForUser,
  enableWebPushForUser,
  getStoredPushTokenDocId,
  isIosDevice,
  isPushApiSupported,
  isStandalonePwa,
} from "../lib/pushNotifications";

interface PushNotificationToggleProps {
  userId: string;
  variant?: "sidebar" | "card";
  onNotify?: (payload: {
    type: "success" | "error" | "info";
    title?: string;
    message: string;
  }) => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

type PushUiState =
  | "ios-install-required"
  | "unsupported"
  | "denied"
  | "enabled"
  | "ready";

const resolveUiState = (userId: string): PushUiState => {
  if (isIosDevice() && !isStandalonePwa()) {
    return "ios-install-required";
  }
  if (!isPushApiSupported()) {
    return "unsupported";
  }
  if (typeof Notification !== "undefined" && Notification.permission === "denied") {
    return "denied";
  }
  if (
    typeof Notification !== "undefined" &&
    Notification.permission === "granted" &&
    Boolean(getStoredPushTokenDocId(userId))
  ) {
    return "enabled";
  }
  return "ready";
};

const PushNotificationToggle: React.FC<PushNotificationToggleProps> = ({
  userId,
  variant = "card",
  onNotify,
  t,
}) => {
  const [uiState, setUiState] = useState<PushUiState>(() =>
    resolveUiState(userId),
  );
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    setUiState(resolveUiState(userId));
  }, [userId]);

  const mapErrorMessage = (err: unknown): string => {
    const code = err instanceof Error ? err.message : String(err);
    if (code === "MISSING_VAPID_KEY") return t("push_missing_vapid");
    if (code === "PERMISSION_DENIED") return t("push_denied_hint");
    if (code === "PERMISSION_DISMISSED") return t("push_dismissed");
    if (code === "UNSUPPORTED_BROWSER") return t("push_unsupported");
    return t("push_enable_failed", { error: code });
  };

  const handleToggle = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      if (uiState === "enabled") {
        await disableWebPushForUser(userId);
        setUiState(resolveUiState(userId));
        onNotify?.({ type: "info", message: t("push_disabled_success") });
      } else {
        await enableWebPushForUser(userId);
        setUiState("enabled");
        onNotify?.({ type: "success", message: t("push_enabled_success") });
      }
    } catch (err) {
      console.warn("Push toggle error:", err);
      const next = resolveUiState(userId);
      setUiState(next);
      onNotify?.({ type: "error", message: mapErrorMessage(err) });
    } finally {
      setIsBusy(false);
    }
  };

  // Sidebar compact style
  if (variant === "sidebar") {
    if (uiState === "ios-install-required") {
      return (
        <div className="mb-3 rounded-2xl bg-sky-50 border border-sky-200 px-3 py-2.5 text-[0.6875rem] font-semibold text-sky-900 flex items-start gap-2">
          <Share size={14} className="shrink-0 mt-0.5 text-sky-600" />
          <span className="leading-snug">{t("push_ios_install_hint")}</span>
        </div>
      );
    }

    if (uiState === "unsupported") {
      return null;
    }

    if (uiState === "denied") {
      return (
        <div className="mb-3 rounded-2xl bg-amber-50 border border-amber-200 px-3 py-2 text-[0.6875rem] font-semibold text-amber-800 flex items-start gap-2">
          <BellOff size={14} className="shrink-0 mt-0.5 text-amber-600" />
          <span className="leading-snug">{t("push_denied_hint")}</span>
        </div>
      );
    }

    const isEnabled = uiState === "enabled";
    return (
      <button
        type="button"
        disabled={isBusy}
        onClick={handleToggle}
        className={cn(
          "w-full mb-3 py-2.5 px-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] border",
          isEnabled
            ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
            : "bg-white text-m3-primary border-m3-primary/25 hover:bg-m3-primary-container/50",
        )}
      >
        {isBusy ? (
          <Loader2 size={15} className="animate-spin" />
        ) : isEnabled ? (
          <BellRing size={15} />
        ) : (
          <Bell size={15} />
        )}
        <span>{isEnabled ? t("push_btn_disable") : t("push_btn_enable")}</span>
      </button>
    );
  }

  // Card style (for DutySchedule header area)
  if (uiState === "ios-install-required") {
    return (
      <div className="rounded-[24px] bg-sky-50 border border-sky-200/80 px-4 py-3.5 flex items-start gap-3 text-sky-900 shadow-xs">
        <div className="w-9 h-9 rounded-2xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
          <Smartphone size={18} />
        </div>
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-black">{t("push_ios_title")}</p>
          <p className="text-xs font-medium text-sky-800 leading-relaxed">
            {t("push_ios_install_hint")}
          </p>
        </div>
      </div>
    );
  }

  if (uiState === "unsupported") {
    return (
      <div className="rounded-[24px] bg-m3-surface-container border border-m3-outline/10 px-4 py-3 flex items-center gap-2.5 text-xs font-semibold text-m3-on-surface-variant">
        <BellOff size={16} className="shrink-0 opacity-60" />
        <span>{t("push_unsupported")}</span>
      </div>
    );
  }

  if (uiState === "denied") {
    return (
      <div className="rounded-[24px] bg-amber-50 border border-amber-200 px-4 py-3 flex items-start gap-3 text-amber-900">
        <BellOff size={18} className="shrink-0 mt-0.5 text-amber-700" />
        <p className="text-xs font-semibold leading-relaxed">
          {t("push_denied_hint")}
        </p>
      </div>
    );
  }

  const isEnabled = uiState === "enabled";
  return (
    <div
      className={cn(
        "rounded-[24px] border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs",
        isEnabled
          ? "bg-emerald-50/70 border-emerald-200"
          : "bg-white border-m3-outline/15",
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className={cn(
            "w-9 h-9 rounded-2xl flex items-center justify-center shrink-0",
            isEnabled
              ? "bg-emerald-100 text-emerald-700"
              : "bg-m3-primary-container text-m3-primary",
          )}
        >
          {isEnabled ? <BellRing size={18} /> : <Bell size={18} />}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-black text-m3-on-surface">
            {isEnabled ? t("push_status_on_title") : t("push_status_off_title")}
          </p>
          <p className="text-[0.6875rem] font-medium text-m3-on-surface-variant">
            {isEnabled ? t("push_status_on_desc") : t("push_status_off_desc")}
          </p>
        </div>
      </div>
      <button
        type="button"
        disabled={isBusy}
        onClick={handleToggle}
        className={cn(
          "px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all shrink-0",
          isEnabled
            ? "bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100"
            : "bg-m3-primary text-m3-on-primary hover:opacity-95 shadow-xs",
        )}
      >
        {isBusy ? (
          <Loader2 size={14} className="animate-spin" />
        ) : isEnabled ? (
          <BellOff size={14} />
        ) : (
          <Bell size={14} />
        )}
        <span>{isEnabled ? t("push_btn_disable") : t("push_btn_enable")}</span>
      </button>
    </div>
  );
};

export default PushNotificationToggle;
