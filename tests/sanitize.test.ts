import { describe, expect, it } from "vitest";
import {
  escapeHtml,
  generateStrongRandomPassword,
  isValidGasWebhookUrl,
  sanitizeSignatureDataUrl,
  sanitizeSpreadsheetCell,
} from "../src/lib/sanitize";

describe("client sanitize helpers", () => {
  it("escapes HTML special characters", () => {
    expect(escapeHtml(`<script>"alert('x')" & y</script>`)).toBe(
      "&lt;script&gt;&quot;alert(&#39;x&#39;)&quot; &amp; y&lt;/script&gt;",
    );
  });

  it("validates signature canvas data URLs strictly", () => {
    expect(sanitizeSignatureDataUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(
      "data:image/png;base64,iVBORw0KGgo=",
    );
    expect(sanitizeSignatureDataUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe("");
    expect(sanitizeSignatureDataUrl("javascript:alert(1)")).toBe("");
  });

  it("neutralizes spreadsheet formula injection", () => {
    expect(sanitizeSpreadsheetCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell(" +1+1")).toBe("' +1+1");
    expect(sanitizeSpreadsheetCell("@cmd")).toBe("'@cmd");
    expect(sanitizeSpreadsheetCell("Normal text")).toBe("Normal text");
  });

  it("restricts GAS webhook URLs to official HTTPS exec endpoints", () => {
    expect(
      isValidGasWebhookUrl("https://script.google.com/macros/s/AKfycb123_abc-9/exec"),
    ).toBe(true);
    expect(isValidGasWebhookUrl("http://script.google.com/macros/s/abc/exec")).toBe(false);
    expect(isValidGasWebhookUrl("https://evil.example.com/macros/s/abc/exec")).toBe(false);
  });

  it("generates strong random passwords of requested length + suffix", () => {
    const p1 = generateStrongRandomPassword(20);
    const p2 = generateStrongRandomPassword(20);
    expect(p1.length).toBe(24);
    expect(p1).not.toBe(p2);
  });
});
