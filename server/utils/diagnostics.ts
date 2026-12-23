import crypto from "crypto";
import { sanitizeDiagnosticText } from "./security.ts";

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

const MAX_EVENTS = 120;
const recentEvents: ServerDiagnosticEvent[] = [];

export const recordServerDiagnosticEvent = (input: {
  level: "info" | "warn" | "error";
  category: string;
  method?: string;
  path?: string;
  status?: number;
  message: string;
}): void => {
  const event: ServerDiagnosticEvent = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    level: input.level,
    category: sanitizeDiagnosticText(input.category, 40) || "server",
    method: input.method ? sanitizeDiagnosticText(input.method, 16) : undefined,
    path: input.path ? sanitizeDiagnosticText(input.path, 160) : undefined,
    status: typeof input.status === "number" ? input.status : undefined,
    message: sanitizeDiagnosticText(input.message, 280),
  };

  recentEvents.unshift(event);
  if (recentEvents.length > MAX_EVENTS) {
    recentEvents.length = MAX_EVENTS;
  }
};

export const getServerDiagnosticEvents = (): ServerDiagnosticEvent[] => {
  return [...recentEvents];
};

export const clearServerDiagnosticEvents = (): void => {
  recentEvents.length = 0;
};
