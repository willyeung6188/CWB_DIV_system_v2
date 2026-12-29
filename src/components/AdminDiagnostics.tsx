import * as React from "react";
import {
  Activity,
  AlertTriangle,
  Bug,
  CheckCircle2,
  Clock,
  Database,
  Download,
  FileText,
  HardDrive,
  KeyRound,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  Trash2,
  Wifi,
  XCircle,
} from "lucide-react";
import { auth } from "../firebase";
import { UniformRecord, UserProfile } from "../types";
import { cn } from "../lib/utils";
import {
  ClientDiagnosticEvent,
  clearClientDiagnostics,
  getClientDiagnostics,
  recordClientDiagnostic,
  subscribeClientDiagnostics,
} from "../lib/clientDiagnostics";

interface ServerDiagnosticEvent {
  id: string;
  timestamp: string;
  level: "info" | "warn" | "error";
  category: string;
  method?: string;
  path?: string;
  status?: number;
  message: string;
}

interface DiagnosticsPayload {
  server: {
    nodeVersion: string;
    nodeEnv: string;
    uptimeSeconds: number;
    serverTime: string;
    sessionMaxAgeSeconds: number;
    firebaseProjectId: string;
    firebaseDatabaseId: string;
  };
  integrations: {
    firebaseAdmin: { ok: boolean; latencyMs: number; error?: string };
    gasWebhook: { configured: boolean; secretConfigured: boolean };
    telegram: { configured: boolean };
    resendEmail: { configured: boolean };
    googleSheets: { configured: boolean };
    geminiAi: { configured: boolean };
    cronSecret: { configured: boolean };
  };
  recentEvents: ServerDiagnosticEvent[];
}

interface ProbeResult {
  target: string;
  ok: boolean;
  latencyMs: number;
  detail: string;
  checkedAt: string;
}

interface CacheSummary {
  swSupported: boolean;
  swState: string;
  swScript: string;
  cacheNames: string[];
  totalEntries: number;
}

interface AuthSessionSummary {
  uid: string;
  role: string;
  provider: string;
  authTime: string;
  expirationTime: string;
}

interface AdminDiagnosticsProps {
  user: any;
  userProfile: UserProfile | null;
  usersCount: number;
  equipmentCount: number;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

const formatUptime = (seconds: number): string => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h}h ${m}m ${s}s`;
};

const createDryRunRecord = (): UniformRecord => ({
  id: "DRYRUN_DEBUG_9999",
  userId: "debug-dry-run",
  userName: "Testing (Debug)",
  userRank: "M",
  userMemberNo: "9999",
  userGender: "Male(男)",
  userDivision: "Causeway Bay Division",
  transactionType: "exchange",
  timestamp: new Date(),
  remarks: "Admin Debug Dry-Run Test",
  items: [
    {
      itemId: "debug-return-1",
      itemName: "軍裝短靴(黑) 511 Boots",
      size: "US 9.5",
      quantity: 1,
      exchangeType: "return",
    },
    {
      itemId: "debug-issue-1",
      itemName: "軍裝短靴(黑) 511 Boots",
      size: "US 9",
      quantity: 1,
      secondaryQuantity: 1,
      remarks: "步陞 42",
      exchangeType: "issue",
    },
  ],
});

const AdminDiagnostics: React.FC<AdminDiagnosticsProps> = ({
  user,
  userProfile,
  usersCount,
  equipmentCount,
  t,
}) => {
  const [diag, setDiag] = React.useState<DiagnosticsPayload | null>(null);
  const [loadingDiag, setLoadingDiag] = React.useState(false);
  const [diagError, setDiagError] = React.useState("");
  const [probes, setProbes] = React.useState<Record<string, ProbeResult>>({});
  const [probingTarget, setProbingTarget] = React.useState<string | null>(null);

  const [clientEvents, setClientEvents] = React.useState<ClientDiagnosticEvent[]>(() =>
    getClientDiagnostics(),
  );
  const [logTab, setLogTab] = React.useState<"client" | "server">("client");

  const [cacheInfo, setCacheInfo] = React.useState<CacheSummary>({
    swSupported: typeof navigator !== "undefined" && "serviceWorker" in navigator,
    swState: "checking",
    swScript: "-",
    cacheNames: [],
    totalEntries: 0,
  });
  const [cacheBusy, setCacheBusy] = React.useState(false);

  const [sessionInfo, setSessionInfo] = React.useState<AuthSessionSummary>({
    uid: user?.uid || "-",
    role: userProfile?.role || "-",
    provider: "-",
    authTime: "-",
    expirationTime: "-",
  });

  const [pdfDryRunStatus, setPdfDryRunStatus] = React.useState<string>("");
  const [pdfDryRunBusy, setPdfDryRunBusy] = React.useState(false);

  React.useEffect(() => {
    setClientEvents(getClientDiagnostics());
    return subscribeClientDiagnostics(() => {
      setClientEvents(getClientDiagnostics());
    });
  }, []);

  const fetchBackendDiagnostics = React.useCallback(async () => {
    setLoadingDiag(true);
    setDiagError("");
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setDiagError("Missing Firebase ID token");
        return;
      }
      const res = await fetch("/api/admin/diagnostics", {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setDiag(data);
    } catch (err: any) {
      const msg = err?.message || "Failed to load diagnostics";
      setDiagError(msg);
      recordClientDiagnostic({
        level: "error",
        category: "diagnostics",
        message: `Backend diagnostics fetch failed: ${msg}`,
      });
    } finally {
      setLoadingDiag(false);
    }
  }, []);

  const refreshBrowserAndSession = React.useCallback(async () => {
    try {
      if (auth.currentUser) {
        const tokenRes = await auth.currentUser.getIdTokenResult();
        setSessionInfo({
          uid: auth.currentUser.uid,
          role: userProfile?.role || "-",
          provider: tokenRes.signInProvider || "-",
          authTime: tokenRes.authTime || "-",
          expirationTime: tokenRes.expirationTime || "-",
        });
      }
    } catch {
      // Ignore token detail read errors
    }

    const swSupported = typeof navigator !== "undefined" && "serviceWorker" in navigator;
    let swState = swSupported ? "unregistered" : "unsupported";
    let swScript = "-";

    if (swSupported) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          const worker = reg.active || reg.waiting || reg.installing;
          swState = reg.waiting
            ? "update-waiting"
            : worker?.state || "registered";
          swScript = worker?.scriptURL
            ? new URL(worker.scriptURL).pathname
            : "/sw.js";
        }
      } catch {
        swState = "error";
      }
    }

    let cacheNames: string[] = [];
    let totalEntries = 0;
    if (typeof caches !== "undefined") {
      try {
        cacheNames = await caches.keys();
        for (const name of cacheNames) {
          const c = await caches.open(name);
          const keys = await c.keys();
          totalEntries += keys.length;
        }
      } catch {
        // Ignore cache enumeration errors
      }
    }

    setCacheInfo({
      swSupported,
      swState,
      swScript,
      cacheNames,
      totalEntries,
    });
  }, [userProfile?.role]);

  React.useEffect(() => {
    fetchBackendDiagnostics();
    refreshBrowserAndSession();
  }, [fetchBackendDiagnostics, refreshBrowserAndSession]);

  const runProbe = async (target: "firestore" | "gas" | "telegram") => {
    setProbingTarget(target);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/admin/diagnostics/probe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ target }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setProbes((prev) => ({
        ...prev,
        [target]: {
          ...data,
          checkedAt: new Date().toLocaleTimeString(),
        },
      }));
    } catch (err: any) {
      setProbes((prev) => ({
        ...prev,
        [target]: {
          target,
          ok: false,
          latencyMs: 0,
          detail: err?.message || "Probe failed",
          checkedAt: new Date().toLocaleTimeString(),
        },
      }));
    } finally {
      setProbingTarget(null);
      fetchBackendDiagnostics();
    }
  };

  const handleCheckSwUpdate = async () => {
    if (!("serviceWorker" in navigator)) return;
    setCacheBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update();
      }
      await refreshBrowserAndSession();
    } finally {
      setCacheBusy(false);
    }
  };

  const handleClearCachesAndReload = async () => {
    setCacheBusy(true);
    try {
      if ("caches" in window) {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
      }
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      window.location.reload();
    } catch (err: any) {
      recordClientDiagnostic({
        level: "error",
        category: "pwa",
        message: `Cache clear failed: ${err?.message || "unknown"}`,
      });
      setCacheBusy(false);
    }
  };

  const handleClearServerLogs = async () => {
    try {
      const idToken = await auth.currentUser?.getIdToken();
      await fetch("/api/admin/diagnostics/clear", {
        method: "POST",
        headers: { ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}) },
      });
      fetchBackendDiagnostics();
    } catch {
      // Ignore clear failure
    }
  };

  const handlePdfDryRun = async (mode: "single" | "history") => {
    setPdfDryRunBusy(true);
    setPdfDryRunStatus("");
    const startMs = Date.now();
    try {
      const { createSingleRecordPDF, createMemberHistoryPDF } = await import(
        "../utils/uniformPdfTemplates"
      );
      const mockRecord = createDryRunRecord();
      const result =
        mode === "single"
          ? await createSingleRecordPDF(mockRecord, undefined, undefined, t)
          : await createMemberHistoryPDF(mockRecord, [mockRecord], undefined, undefined, t);

      const elapsed = Date.now() - startMs;
      const kb = Math.round(result.blob.size / 1024);
      setPdfDryRunStatus(
        `${t("debug_pdf_dryrun_ok")} (${result.fileName}, ${kb} KB, ${elapsed}ms)`,
      );
      result.pdf.save(result.fileName);
    } catch (err: any) {
      const msg = err?.message || "PDF dry-run failed";
      setPdfDryRunStatus(`Error: ${msg}`);
      recordClientDiagnostic({
        level: "error",
        category: "pdf",
        message: `PDF dry-run (${mode}) failed: ${msg}`,
      });
    } finally {
      setPdfDryRunBusy(false);
    }
  };

  const handleExportReport = () => {
    const report = {
      exportedAt: new Date().toISOString(),
      clientEnvironment: {
        userAgent: navigator.userAgent,
        online: navigator.onLine,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        language: navigator.language,
      },
      authSession: {
        role: sessionInfo.role,
        provider: sessionInfo.provider,
        authTime: sessionInfo.authTime,
        expirationTime: sessionInfo.expirationTime,
      },
      dataSnapshotCounts: {
        usersCount,
        equipmentCount,
      },
      pwaCache: cacheInfo,
      backendDiagnostics: diag,
      liveProbes: probes,
      clientEvents,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cwb-diagnostics-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderStatusPill = (ok: boolean, okLabel?: string, failLabel?: string) => (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold",
        ok
          ? "bg-emerald-100 text-emerald-800"
          : "bg-amber-100 text-amber-800",
      )}
    >
      {ok ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
      {ok ? okLabel || t("debug_configured") : failLabel || t("debug_not_configured")}
    </span>
  );

  const integrations = diag?.integrations;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header Bar */}
      <div className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-m3-primary/15 text-m3-primary flex items-center justify-center">
            <Bug size={24} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-m3-on-surface">
              {t("debug_title")}
            </h2>
            <p className="text-xs text-m3-on-surface-variant opacity-75">
              {t("debug_subtitle")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => {
              fetchBackendDiagnostics();
              refreshBrowserAndSession();
            }}
            disabled={loadingDiag}
            className="m3-button-primary px-5 py-2.5 text-xs flex items-center gap-2"
          >
            <RefreshCw size={14} className={cn(loadingDiag && "animate-spin")} />
            {t("debug_run_check")}
          </button>
          <button
            onClick={handleExportReport}
            className="m3-button-tonal px-5 py-2.5 text-xs flex items-center gap-2"
          >
            <Download size={14} />
            {t("debug_export_json")}
          </button>
        </div>
      </div>

      {diagError && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 text-sm font-medium flex items-center gap-2">
          <XCircle size={18} />
          <span>{diagError}</span>
        </div>
      )}

      {/* Server & Integrations Health */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Server size={20} className="text-m3-primary" />
              <h3 className="font-bold text-base text-m3-on-surface">
                {t("debug_backend_health")}
              </h3>
            </div>
            {diag?.server && (
              <span className="text-[0.6875rem] font-mono px-2.5 py-1 rounded-full bg-m3-surface-variant/40 text-m3-on-surface-variant">
                {diag.server.nodeEnv} • {diag.server.nodeVersion}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-2xl bg-m3-surface border border-m3-outline/10">
              <div className="text-m3-on-surface-variant opacity-70">{t("debug_uptime")}</div>
              <div className="font-bold text-sm mt-0.5 font-mono">
                {diag ? formatUptime(diag.server.uptimeSeconds) : "-"}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-m3-surface border border-m3-outline/10">
              <div className="text-m3-on-surface-variant opacity-70">{t("debug_session_cap")}</div>
              <div className="font-bold text-sm mt-0.5 font-mono">
                {diag ? `${Math.round(diag.server.sessionMaxAgeSeconds / 3600)}h (${diag.server.sessionMaxAgeSeconds}s)` : "-"}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-m3-surface border border-m3-outline/10 col-span-2">
              <div className="text-m3-on-surface-variant opacity-70">Firebase Project / DB</div>
              <div className="font-bold text-xs mt-0.5 font-mono truncate">
                {diag ? `${diag.server.firebaseProjectId} / ${diag.server.firebaseDatabaseId}` : "-"}
              </div>
            </div>
          </div>

          {/* Integration status rows */}
          <div className="space-y-2 pt-2 border-t border-m3-outline/10 text-xs">
            <div className="flex items-center justify-between py-1">
              <span className="font-semibold">Firebase Admin / Firestore</span>
              {integrations
                ? renderStatusPill(
                    integrations.firebaseAdmin.ok,
                    `OK (${integrations.firebaseAdmin.latencyMs}ms)`,
                    integrations.firebaseAdmin.error || "Error",
                  )
                : "-"}
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="font-semibold">GAS Webhook / Secret</span>
              {integrations ? (
                <div className="flex items-center gap-1.5">
                  {renderStatusPill(integrations.gasWebhook.configured)}
                  {renderStatusPill(
                    integrations.gasWebhook.secretConfigured,
                    "Secret OK",
                    "No Secret",
                  )}
                </div>
              ) : (
                "-"
              )}
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="font-semibold">Telegram Bot</span>
              {integrations ? renderStatusPill(integrations.telegram.configured) : "-"}
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="font-semibold">Resend Email</span>
              {integrations ? renderStatusPill(integrations.resendEmail.configured) : "-"}
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="font-semibold">Google Sheets Backup</span>
              {integrations ? renderStatusPill(integrations.googleSheets.configured) : "-"}
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="font-semibold">Gemini AI / Cron Secret</span>
              {integrations ? (
                <div className="flex items-center gap-1.5">
                  {renderStatusPill(integrations.geminiAi.configured, "Gemini OK", "No Gemini")}
                  {renderStatusPill(integrations.cronSecret.configured, "Cron OK", "No Cron")}
                </div>
              ) : (
                "-"
              )}
            </div>
          </div>

          {/* Live Probes */}
          <div className="pt-3 border-t border-m3-outline/10 space-y-2">
            <div className="text-xs font-bold text-m3-on-surface-variant">
              {t("debug_live_probes")}
            </div>
            <div className="flex flex-wrap gap-2">
              {(["firestore", "gas", "telegram"] as const).map((target) => (
                <button
                  key={target}
                  onClick={() => runProbe(target)}
                  disabled={probingTarget !== null}
                  className="m3-button-tonal py-1.5 px-3 text-xs flex items-center gap-1.5"
                >
                  <Wifi size={13} className={cn(probingTarget === target && "animate-pulse")} />
                  {target === "firestore"
                    ? t("debug_probe_firestore")
                    : target === "gas"
                      ? t("debug_probe_gas")
                      : t("debug_probe_telegram")}
                </button>
              ))}
            </div>
            {Object.values(probes).length > 0 && (
              <div className="space-y-1.5 mt-2">
                {Object.values(probes).map((p) => (
                  <div
                    key={p.target}
                    className={cn(
                      "px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2",
                      p.ok
                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                        : "bg-red-50 text-red-800 border border-red-200",
                    )}
                  >
                    <span className="font-medium truncate">
                      <strong>[{p.target.toUpperCase()}]</strong> {p.detail}
                    </span>
                    <span className="font-mono shrink-0">
                      {p.latencyMs}ms · {p.checkedAt}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Auth Session + PWA Cache + Dry Run */}
        <div className="space-y-6">
          {/* Auth & Local Data Card */}
          <div className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 space-y-3">
            <div className="flex items-center gap-2.5">
              <KeyRound size={20} className="text-m3-primary" />
              <h3 className="font-bold text-base text-m3-on-surface">
                {t("debug_auth_session")}
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-2xl bg-m3-surface border border-m3-outline/10">
                <div className="text-m3-on-surface-variant opacity-70">UID / Role</div>
                <div className="font-mono font-bold truncate mt-0.5">
                  {sessionInfo.uid.slice(0, 12)}... ({sessionInfo.role})
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-m3-surface border border-m3-outline/10">
                <div className="text-m3-on-surface-variant opacity-70">Provider</div>
                <div className="font-mono font-bold mt-0.5">{sessionInfo.provider}</div>
              </div>
              <div className="p-3 rounded-2xl bg-m3-surface border border-m3-outline/10">
                <div className="text-m3-on-surface-variant opacity-70">Token Expiry</div>
                <div className="font-mono text-[0.6875rem] font-semibold mt-0.5 truncate">
                  {sessionInfo.expirationTime}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-m3-surface border border-m3-outline/10">
                <div className="text-m3-on-surface-variant opacity-70">{t("debug_loaded_counts")}</div>
                <div className="font-mono font-bold mt-0.5">
                  Users: {usersCount} / Eq: {equipmentCount}
                </div>
              </div>
            </div>
          </div>

          {/* PWA Service Worker & Cache */}
          <div className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <HardDrive size={20} className="text-m3-primary" />
                <h3 className="font-bold text-base text-m3-on-surface">
                  {t("debug_pwa_cache")}
                </h3>
              </div>
              <span className="text-[0.6875rem] font-mono px-2.5 py-1 rounded-full bg-m3-surface-variant/40">
                SW: {cacheInfo.swState}
              </span>
            </div>
            <div className="text-xs text-m3-on-surface-variant space-y-1">
              <div>
                Cache Storage:{" "}
                <span className="font-mono font-bold">
                  {cacheInfo.cacheNames.length > 0 ? cacheInfo.cacheNames.join(", ") : "None"}
                </span>{" "}
                ({cacheInfo.totalEntries} files)
              </div>
              <div>
                Network:{" "}
                <span className="font-mono font-bold">
                  {typeof navigator !== "undefined" && navigator.onLine ? "Online" : "Offline"}
                </span>{" "}
                · Viewport:{" "}
                <span className="font-mono font-bold">
                  {typeof window !== "undefined" ? `${window.innerWidth}×${window.innerHeight}` : "-"}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                onClick={handleCheckSwUpdate}
                disabled={cacheBusy || !cacheInfo.swSupported}
                className="m3-button-tonal px-3.5 py-2 text-xs flex items-center gap-1.5"
              >
                <ShieldCheck size={14} />
                {t("debug_check_sw")}
              </button>
              <button
                onClick={handleClearCachesAndReload}
                disabled={cacheBusy}
                className="m3-button-tonal bg-red-50 text-red-700 hover:bg-red-100 px-3.5 py-2 text-xs flex items-center gap-1.5 border-none"
              >
                <Trash2 size={14} />
                {t("debug_clear_cache")}
              </button>
            </div>
          </div>

          {/* Voucher & PDF Dry-Run */}
          <div className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 space-y-3">
            <div className="flex items-center gap-2.5">
              <FileText size={20} className="text-m3-primary" />
              <h3 className="font-bold text-base text-m3-on-surface">
                {t("debug_pdf_dryrun_title")}
              </h3>
            </div>
            <p className="text-xs text-m3-on-surface-variant opacity-75">
              {t("debug_pdf_dryrun_desc")}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handlePdfDryRun("single")}
                disabled={pdfDryRunBusy}
                className="m3-button-tonal px-3.5 py-2 text-xs flex items-center gap-1.5"
              >
                <Activity size={14} />
                {t("debug_test_single_pdf")}
              </button>
              <button
                onClick={() => handlePdfDryRun("history")}
                disabled={pdfDryRunBusy}
                className="m3-button-tonal px-3.5 py-2 text-xs flex items-center gap-1.5"
              >
                <Database size={14} />
                {t("debug_test_history_pdf")}
              </button>
            </div>
            {pdfDryRunStatus && (
              <div className="text-xs font-mono px-3 py-2 rounded-xl bg-m3-surface border border-m3-outline/15 text-m3-on-surface">
                {pdfDryRunStatus}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Diagnostic Event Buffers */}
      <div className="bg-m3-surface-container rounded-[32px] p-5 sm:p-6 shadow-sm border border-m3-outline/10 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Terminal size={20} className="text-m3-primary" />
            <h3 className="font-bold text-base text-m3-on-surface">
              {t("debug_logs_title")}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setLogTab("client")}
              className={cn(
                "px-3 py-1.5 rounded-xl text-xs font-bold transition-colors",
                logTab === "client"
                  ? "bg-m3-primary text-m3-on-primary"
                  : "bg-m3-surface text-m3-on-surface-variant",
              )}
            >
              {t("debug_client_logs")} ({clientEvents.length})
            </button>
            <button
              onClick={() => setLogTab("server")}
              className={cn(
                "px-3 py-1.5 rounded-xl text-xs font-bold transition-colors",
                logTab === "server"
                  ? "bg-m3-primary text-m3-on-primary"
                  : "bg-m3-surface text-m3-on-surface-variant",
              )}
            >
              {t("debug_server_logs")} ({diag?.recentEvents?.length || 0})
            </button>
            <button
              onClick={logTab === "client" ? clearClientDiagnostics : handleClearServerLogs}
              className="m3-button-tonal py-1.5 px-3 text-xs flex items-center gap-1"
            >
              <Trash2 size={13} />
              {t("debug_clear_logs")}
            </button>
          </div>
        </div>

        <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
          {logTab === "client" ? (
            clientEvents.length === 0 ? (
              <div className="text-xs text-m3-on-surface-variant opacity-70 py-8 text-center">
                {t("debug_no_logs")}
              </div>
            ) : (
              clientEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="p-3 rounded-2xl bg-m3-surface border border-m3-outline/10 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-md font-bold uppercase text-[0.625rem]",
                          ev.level === "error"
                            ? "bg-red-100 text-red-700"
                            : ev.level === "warn"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-blue-100 text-blue-700",
                        )}
                      >
                        {ev.level}
                      </span>
                      <span className="font-mono font-bold text-m3-primary">
                        [{ev.category}]
                      </span>
                    </div>
                    <span className="font-mono text-[0.6875rem] text-m3-on-surface-variant opacity-70 flex items-center gap-1">
                      <Clock size={11} />
                      {ev.timestamp}
                    </span>
                  </div>
                  <div className="font-medium text-m3-on-surface break-all">
                    {ev.message}
                  </div>
                  {ev.detail && (
                    <div className="font-mono text-[0.6875rem] text-m3-on-surface-variant opacity-75 break-all">
                      {ev.detail}
                    </div>
                  )}
                </div>
              ))
            )
          ) : !diag?.recentEvents || diag.recentEvents.length === 0 ? (
            <div className="text-xs text-m3-on-surface-variant opacity-70 py-8 text-center">
              {t("debug_no_logs")}
            </div>
          ) : (
            diag.recentEvents.map((ev) => (
              <div
                key={ev.id}
                className="p-3 rounded-2xl bg-m3-surface border border-m3-outline/10 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "px-2 py-0.5 rounded-md font-bold uppercase text-[0.625rem]",
                        ev.level === "error"
                          ? "bg-red-100 text-red-700"
                          : ev.level === "warn"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-blue-100 text-blue-700",
                      )}
                    >
                      {ev.level}
                    </span>
                    <span className="font-mono font-bold text-m3-primary">
                      [{ev.category}]
                    </span>
                    {ev.status && (
                      <span className="font-mono text-[0.6875rem] text-m3-on-surface-variant">
                        HTTP {ev.status}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[0.6875rem] text-m3-on-surface-variant opacity-70 flex items-center gap-1">
                    <Clock size={11} />
                    {ev.timestamp}
                  </span>
                </div>
                <div className="font-medium text-m3-on-surface break-all">
                  {ev.message}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminDiagnostics;
