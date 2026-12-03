/**
 * Shared client-side security & sanitization helpers.
 */

export function escapeHtml(input: unknown): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Strictly validates signature canvas data URLs before embedding in HTML <img> tags.
 */
export function sanitizeSignatureDataUrl(input?: string | null): string {
  if (!input || typeof input !== "string") return "";
  const trimmed = input.trim();
  if (/^data:image\/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  return "";
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) on CSV/Excel exports.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  const str = String(value ?? "");
  if (/^[\t\r ]*[=+\-@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Restricts Google Apps Script backup URLs to official HTTPS /macros/s/.../exec endpoints.
 */
export function isValidGasWebhookUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "script.google.com" &&
      /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

/**
 * Generates a cryptographically strong random password using Web Crypto API.
 */
export function generateStrongRandomPassword(length: number = 24): string {
  const charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*_-";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let pwd = "";
  for (let i = 0; i < length; i++) {
    pwd += charset[bytes[i] % charset.length];
  }
  return `${pwd}Aa1!`;
}
