import { sanitizeDiagnosticText, sanitizeSingleLine } from "./security";

export interface ServerDiagnosticEvent {
  id: string;
  timestamp: string;
  level: "info" | "warn" | "error";
  category: string;
  method?: string;
  path?: string;
  status?: number;
  message: string;
}

export const SERVER_DIAGNOSTICS_LIMIT = 50;
const serverDiagnosticsBuffer: ServerDiagnosticEvent[] = [];

export const recordServerDiagnosticEvent = (
  event: Omit<ServerDiagnosticEvent, "id" | "timestamp">,
) => {
  serverDiagnosticsBuffer.push({
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    level: event.level,
    category: sanitizeSingleLine(event.category, 40) || "server",
    ...(event.method ? { method: sanitizeSingleLine(event.method, 10) } : {}),
    ...(event.path ? { path: sanitizeSingleLine(event.path, 120) } : {}),
    ...(typeof event.status === "number" ? { status: event.status } : {}),
    message: sanitizeDiagnosticText(event.message, 240),
  });
  if (serverDiagnosticsBuffer.length > SERVER_DIAGNOSTICS_LIMIT) {
    serverDiagnosticsBuffer.splice(0, serverDiagnosticsBuffer.length - SERVER_DIAGNOSTICS_LIMIT);
  }
};

export const getRecentServerDiagnosticEvents = (): ServerDiagnosticEvent[] => {
  return serverDiagnosticsBuffer.slice().reverse();
};

export const clearServerDiagnosticEvents = (): void => {
  serverDiagnosticsBuffer.length = 0;
};
