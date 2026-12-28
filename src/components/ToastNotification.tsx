import * as React from "react";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { cn } from "../lib/utils";

export interface ToastPayload {
  id: number;
  type: "success" | "error" | "info";
  title?: string;
  message: string;
  durationMs?: number;
}

interface ToastNotificationProps {
  toast: ToastPayload | null;
  onClose: () => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

const DEFAULT_DURATIONS: Record<ToastPayload["type"], number> = {
  success: 4500,
  info: 7000,
  error: 8000,
};

const ToastNotification: React.FC<ToastNotificationProps> = ({
  toast,
  onClose,
  t,
}) => {
  const [isPaused, setIsPaused] = useState(false);
  const timerRef = useRef<number | null>(null);
  const remainingRef = useRef<number>(0);
  const startedAtRef = useRef<number>(0);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!toast) return;
    setIsPaused(false);
    const duration = toast.durationMs ?? DEFAULT_DURATIONS[toast.type];
    remainingRef.current = duration;
    startedAtRef.current = Date.now();

    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      onCloseRef.current();
    }, duration);

    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [toast?.id]);

  useEffect(() => {
    if (!toast) return;
    if (isPaused) {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    } else if (remainingRef.current > 0 && !timerRef.current) {
      startedAtRef.current = Date.now();
      timerRef.current = window.setTimeout(() => {
        onCloseRef.current();
      }, remainingRef.current);
    }
  }, [isPaused, toast?.id]);

  if (!toast) return null;

  const duration = toast.durationMs ?? DEFAULT_DURATIONS[toast.type];
  const defaultTitle =
    toast.type === "success"
      ? t("toast_success_title")
      : toast.type === "error"
        ? t("toast_error_title")
        : t("toast_info_title");

  return (
    <div
      className="fixed top-[calc(1rem+env(safe-area-inset-top,0px))] inset-x-0 z-[150] flex justify-center px-4 pointer-events-none"
      role={toast.type === "error" ? "alert" : "status"}
      aria-live={toast.type === "error" ? "assertive" : "polite"}
    >
      <div
        key={toast.id}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        className="pointer-events-auto relative overflow-hidden w-full max-w-xl bg-white/95 dark:bg-m3-surface-container-high/95 backdrop-blur-xl rounded-[24px] shadow-[0_20px_56px_rgba(25,28,24,0.18)] dark:shadow-[0_20px_56px_rgba(0,0,0,0.5)] border border-m3-outline/15 px-6 py-5 flex items-start gap-4 cwb-toast-enter"
      >
        <div
          className={cn(
            "w-1.5 self-stretch rounded-full shrink-0",
            toast.type === "success"
              ? "bg-m3-primary"
              : toast.type === "error"
                ? "bg-m3-error"
                : "bg-m3-tertiary",
          )}
        />

        <div
          className={cn(
            "w-12 h-12 rounded-2xl flex items-center justify-center shrink-0",
            toast.type === "success"
              ? "bg-m3-primary-container/80 text-m3-primary"
              : toast.type === "error"
                ? "bg-m3-error-container text-m3-error"
                : "bg-m3-tertiary-container text-m3-tertiary",
          )}
        >
          {toast.type === "success" ? (
            <CheckCircle2 size={26} />
          ) : toast.type === "error" ? (
            <AlertCircle size={26} />
          ) : (
            <Info size={26} />
          )}
        </div>

        <div className="flex-1 min-w-0 pt-0.5">
          <div className="text-base md:text-lg font-black text-m3-on-surface leading-snug">
            {toast.title || defaultTitle}
          </div>
          <div className="text-sm md:text-[0.9375rem] font-semibold text-m3-on-surface-variant mt-1 leading-relaxed break-words">
            {toast.message}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="w-9 h-9 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:text-m3-on-surface hover:bg-m3-surface-container transition-colors shrink-0"
        >
          <X size={18} />
        </button>

        <div
          className={cn(
            "absolute bottom-0 left-0 h-1 cwb-toast-progress",
            toast.type === "success"
              ? "bg-m3-primary"
              : toast.type === "error"
                ? "bg-m3-error"
                : "bg-m3-tertiary",
          )}
          style={{
            animationDuration: `${duration}ms`,
            animationPlayState: isPaused ? "paused" : "running",
          }}
        />
      </div>
    </div>
  );
};

export default ToastNotification;
