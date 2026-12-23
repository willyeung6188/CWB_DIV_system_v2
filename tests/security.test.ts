import { describe, expect, it } from "vitest";
import {
  buildContentSecurityPolicy,
  escapeHtml,
  extractCleanEmail,
  isValidDocId,
  isValidEmailAddress,
  isValidGasWebhookUrl,
  isValidUidOrEmailParam,
  normalizeFromAddress,
  resolveSecurityHeaderPolicy,
  sanitizeDiagnosticText,
  sanitizeSingleLine,
  timingSafeEqualString,
} from "../server/utils/security.ts";

describe("server security helpers", () => {
  it("escapes HTML and strips newlines for single-line values", () => {
    expect(escapeHtml(`<b>"test"</b>`)).toBe("&lt;b&gt;&quot;test&quot;&lt;/b&gt;");
    expect(sanitizeSingleLine("line1\r\nline2\n  line3", 20)).toBe("line1 line2   line3");
  });

  it("validates Firestore document IDs and UID/email params", () => {
    expect(isValidDocId("abc_123-XYZ")).toBe(true);
    expect(isValidDocId("../users/admin")).toBe(false);
    expect(isValidDocId("")).toBe(false);

    expect(isValidUidOrEmailParam("user.name@example.com")).toBe(true);
    expect(isValidUidOrEmailParam("../admin")).toBe(false);
    expect(isValidUidOrEmailParam("a/b")).toBe(false);
  });

  it("validates GAS webhook URLs and timing-safe equality", () => {
    expect(
      isValidGasWebhookUrl("https://script.google.com/macros/s/AKfycb_test-123/exec"),
    ).toBe(true);
    expect(isValidGasWebhookUrl("https://script.google.com/macros/s/abc/dev")).toBe(false);

    expect(timingSafeEqualString("secret123", "secret123")).toBe(true);
    expect(timingSafeEqualString("secret123", "secret124")).toBe(false);
    expect(timingSafeEqualString("short", "longer")).toBe(false);
  });

  it("validates and normalizes email addresses", () => {
    expect(isValidEmailAddress("member@example.com")).toBe(true);
    expect(isValidEmailAddress("bad..email@example.com")).toBe(false);
    expect(extractCleanEmail(`"Alice" <alice@example.com>`)).toBe("alice@example.com");
    expect(extractCleanEmail("not-an-email")).toBe("");

    const normalized = normalizeFromAddress(`CWB Div. <noreply@example.com>`);
    expect(normalized.bareEmail).toBe("noreply@example.com");
    expect(normalized.formatted).toBe(`"CWB Div." <noreply@example.com>`);
    expect(normalized.dotFreeFormatted).toBe("CWB Div <noreply@example.com>");
  });

  it("redacts secrets, bearer tokens, GAS URLs, and emails in diagnostic text", () => {
    const raw =
      "Authorization: Bearer abc.def_123 failed for alice@example.com calling https://script.google.com/macros/s/AKfycb_123/exec with key AIzaSy1234567890";
    const redacted = sanitizeDiagnosticText(raw, 240);
    expect(redacted).not.toContain("abc.def_123");
    expect(redacted).not.toContain("alice@example.com");
    expect(redacted).not.toContain("AKfycb_123");
    expect(redacted).not.toContain("AIzaSy1234567890");
    expect(redacted).toContain("[REDACTED]");
  });

  it("allows AI Studio iframe previews by default in CSP header policy", () => {
    const policy = resolveSecurityHeaderPolicy({});
    expect(policy.cspHeaderName).toBe("Content-Security-Policy");
    expect(policy.cspValue).toContain("https://aistudio.google.com");
    expect(policy.cspValue).toContain("https://*.usercontent.goog");
    expect(policy.cspValue).not.toContain("frame-ancestors 'none'");
    expect(policy.cspValue).toContain(" blob:");
    expect(policy.cspValue).not.toContain("'blob:'");
    expect(policy.sendXFrameOptionsDeny).toBe(false);
  });

  it("uses Report-Only CSP and relaxed directives in AI Studio editor mode", () => {
    const policy = resolveSecurityHeaderPolicy({ DISABLE_HMR: "true" });
    expect(policy.isAiStudioPreview).toBe(true);
    expect(policy.cspHeaderName).toBe("Content-Security-Policy-Report-Only");
    expect(policy.cspValue).toContain("'unsafe-eval'");
    expect(policy.cspValue).toContain("https://aistudio.google.com");
    expect(policy.cspValue).not.toContain("frame-ancestors 'none'");
    expect(policy.sendXFrameOptionsDeny).toBe(false);
  });

  it("enforces strict frame denial only when explicitly opted in outside preview", () => {
    const policy = resolveSecurityHeaderPolicy({
      NODE_ENV: "production",
      STRICT_FRAME_DENY: "true",
    });
    expect(policy.cspHeaderName).toBe("Content-Security-Policy");
    expect(policy.cspValue).toContain("frame-ancestors 'none'");
    expect(policy.cspValue).not.toContain("'unsafe-eval'");
    expect(policy.sendXFrameOptionsDeny).toBe(true);

    const directCsp = buildContentSecurityPolicy({
      isProduction: true,
      isAiStudioPreview: true,
      strictFrameDeny: true,
    });
    expect(directCsp).not.toContain("frame-ancestors 'none'");
    expect(directCsp).toContain("'unsafe-eval'");
  });
});
