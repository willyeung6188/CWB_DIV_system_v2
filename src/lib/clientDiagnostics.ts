export interface ClientDiagnosticEvent {
  id: string;
  timestamp: string;
  level: "info" | "warn" | "error";
  category: string;
  message: string;
  detail?: string;
}

const CLIENT_DIAGNOSTICS_LIMIT = 50;
const clientDiagnosticsBuffer: ClientDiagnosticEvent[] = [];
const listeners = new Set<() => void>();
let initialized = false;

const sanitizeClientText = (input: unknown, maxLen: number = 240): string => {
  const str = String(input ?? "").replace(/[\r\n]+/g, " ").trim();
  return str
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]")
    .replace(/https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/gi, "[GAS_URL_REDACTED]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[EMAIL_REDACTED]")
    .slice(0, maxLen);
};

export function recordClientDiagnostic(
  event: Omit<ClientDiagnosticEvent, "id" | "timestamp">,
): void {
  clientDiagnosticsBuffer.push({
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    level: event.level,
    category: sanitizeClientText(event.category, 32) || "client",
    message: sanitizeClientText(event.message, 240),
    ...(event.detail ? { detail: sanitizeClientText(event.detail, 260) } : {}),
  });
  if (clientDiagnosticsBuffer.length > CLIENT_DIAGNOSTICS_LIMIT) {
    clientDiagnosticsBuffer.splice(
      0,
      clientDiagnosticsBuffer.length - CLIENT_DIAGNOSTICS_LIMIT,
    );
  }
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function getClientDiagnostics(): ClientDiagnosticEvent[] {
  return clientDiagnosticsBuffer.slice().reverse();
}

export function clearClientDiagnostics(): void {
  clientDiagnosticsBuffer.length = 0;
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function subscribeClientDiagnostics(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function initClientDiagnostics(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  window.addEventListener("error", (event) => {
    recordClientDiagnostic({
      level: "error",
      category: "runtime",
      message: event.message || "Uncaught window error",
      detail: event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : undefined,
    });
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason =
      event.reason instanceof Error
        ? event.reason.message
        : typeof event.reason === "string"
          ? event.reason
          : "Unhandled promise rejection";
    recordClientDiagnostic({
      level: "error",
      category: "promise",
      message: reason,
    });
  });

  // Record failed same-origin /api/* calls for admin troubleshooting without altering fetch behavior
  if (typeof window.fetch !== "function") return;

  const nativeFetch = window.fetch.bind(window);
  const wrappedFetch: typeof window.fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const urlStr =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input?.url || "";
    const isSameOriginApi =
      urlStr.startsWith("/api/") ||
      urlStr.startsWith(`${window.location.origin}/api/`);

    if (!isSameOriginApi) {
      return nativeFetch(input, init);
    }

    const safePath = (() => {
      try {
        return new URL(urlStr, window.location.origin).pathname;
      } catch {
        return urlStr.split("?")[0];
      }
    })();

    const startedAt = Date.now();
    try {
      const response = await nativeFetch(input, init);
      if (!response.ok && !safePath.startsWith("/api/admin/diagnostics")) {
        recordClientDiagnostic({
          level: response.status >= 500 ? "error" : "warn",
          category: "api",
          message: `${init?.method || "GET"} ${safePath} failed with HTTP ${response.status}`,
          detail: `Elapsed: ${Date.now() - startedAt}ms`,
        });
      }
      return response;
    } catch (err: any) {
      recordClientDiagnostic({
        level: "error",
        category: "network",
        message: `${init?.method || "GET"} ${safePath} network error: ${err?.message || "Failed to fetch"}`,
        detail: `Elapsed: ${Date.now() - startedAt}ms`,
      });
      throw err;
    }
  };

  try {
    const desc =
      Object.getOwnPropertyDescriptor(window, "fetch") ||
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window), "fetch");

    if (!desc || desc.writable) {
      window.fetch = wrappedFetch;
    } else if (desc.configurable) {
      Object.defineProperty(window, "fetch", {
        configurable: true,
        enumerable: desc.enumerable ?? true,
        writable: true,
        value: wrappedFetch,
      });
    } else {
      recordClientDiagnostic({
        level: "info",
        category: "diagnostics",
        message: "window.fetch is read-only in this browser environment; API fetch logging skipped.",
      });
    }
  } catch (err: any) {
    recordClientDiagnostic({
      level: "info",
      category: "diagnostics",
      message: `Skipped fetch wrapper (${err?.message || "non-configurable fetch"})`,
    });
  }
}
