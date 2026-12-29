import React, { Component } from "react";
import { AlertCircle } from "lucide-react";
import { recordClientDiagnostic } from "../lib/clientDiagnostics";

export class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; error: any }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, info: React.ErrorInfo) {
    recordClientDiagnostic({
      level: "error",
      category: "react",
      message: error?.message || "React ErrorBoundary caught an error",
      detail: info?.componentStack?.slice(0, 220),
    });
  }

  render() {
    if (this.state.hasError) {
      let message = "發生了一些錯誤 An unexpected error occurred.";
      if (this.state.error && this.state.error.message) {
        if (String(this.state.error.message).includes("insufficient permissions")) {
          message = "權限不足，無法執行此操作 Insufficient permissions to perform this action.";
        }
      }
      return (
        <div className="min-h-screen bg-m3-surface flex items-center justify-center p-6 font-sans">
          <div className="max-w-md w-full bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-2xl border border-m3-outline/10 text-center">
            <div className="flex flex-col items-center gap-4 mb-6">
              <div className="w-16 h-16 bg-m3-error-container text-m3-on-error-container rounded-full flex items-center justify-center shadow-inner">
                <AlertCircle size={32} />
              </div>
              <h2 className="text-2xl font-bold text-m3-on-surface">
                系統錯誤 System Error
              </h2>
            </div>
            <p className="text-m3-on-surface-variant mb-8 font-medium">
              {message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="m3-button-primary w-full px-6 py-3.5 text-sm font-bold uppercase tracking-widest shadow-lg"
            >
              重新整理 Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const LoadingFallback = () => (
  <div className="flex flex-col items-center justify-center p-20 space-y-4 animate-in fade-in duration-500">
    <div className="w-12 h-12 border-4 border-m3-primary border-t-transparent rounded-full animate-spin shadow-sm" />
    <p className="text-m3-on-surface-variant font-bold tracking-tight animate-pulse">
      正在載入模組 Loading Module...
    </p>
  </div>
);
