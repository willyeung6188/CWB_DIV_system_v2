import { describe, expect, it, vi } from "vitest";
import {
  buildWelcomeEmailContent,
  parseCcList,
  sanitizeAppOriginUrl,
  sendResendEmailWithFallback,
} from "../email";

describe("email service helpers", () => {
  it("sanitizes app origin URLs safely", () => {
    expect(sanitizeAppOriginUrl("https://cwbambequip.app/some/path?x=1")).toBe(
      "https://cwbambequip.app",
    );
    expect(sanitizeAppOriginUrl("http://localhost:3000/?tab=admin")).toBe(
      "http://localhost:3000",
    );
    expect(sanitizeAppOriginUrl("http://127.0.0.1:3000/login")).toBe(
      "http://127.0.0.1:3000",
    );
    expect(sanitizeAppOriginUrl("http://evil.example.com")).toBe("");
    expect(sanitizeAppOriginUrl("javascript:alert(1)")).toBe("");
    expect(sanitizeAppOriginUrl("not-a-url")).toBe("");
  });

  it("builds welcome email HTML and plain text with username and password reset link", () => {
    const resetLink =
      "https://ai-studio-applet-webapp-fe633.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=TEST_CODE_123";
    const result = buildWelcomeEmailContent({
      displayName: "CHAN TAI MAN",
      email: "chantaiman@example.com",
      resetLink,
      role: "duty_admin",
      rank: "cpl",
      memberNumber: "4821",
      appUrl: "https://cwbambequip.app/admin",
    });

    expect(result.subject).toContain("歡迎使用銅鑼灣支隊管理系統");
    expect(result.html).toContain("CHAN TAI MAN");
    expect(result.html).toContain("chantaiman@example.com");
    expect(result.html).toContain("[CPL] 4821");
    expect(result.html).toContain("值勤管理員 (Duty Admin)");
    expect(result.html).toContain("https://cwbambequip.app");
    expect(result.html).toContain(
      "https://ai-studio-applet-webapp-fe633.firebaseapp.com/__/auth/action?mode=resetPassword&amp;oobCode=TEST_CODE_123",
    );
    expect(result.html).toContain("重設密碼 / Reset Password");

    expect(result.text).toContain("使用者名稱 (Username)：CHAN TAI MAN");
    expect(result.text).toContain("登入電郵 (Login Email)：chantaiman@example.com");
    expect(result.text).toContain("階級 / 隊員編號：[CPL] 4821");
    expect(result.text).toContain(resetLink);
  });

  it("escapes HTML in user fields and strips unsafe reset/app URLs", () => {
    const result = buildWelcomeEmailContent({
      displayName: '<script>alert("xss")</script>',
      email: "safe@example.com",
      resetLink: "javascript:alert(1)",
      role: "user",
      appUrl: "javascript:alert(2)",
    });

    expect(result.html).not.toContain("<script>");
    expect(result.html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(result.html).not.toContain("javascript:");
    expect(result.text).not.toContain("javascript:");
  });

  it("omits cc field when sending Resend welcome email with empty cc list", async () => {
    let capturedBody: Record<string, unknown> = {};
    const mockFetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body || "{}"));
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: "email_123" }),
      } as Response;
    });

    const res = await sendResendEmailWithFallback({
      apiKey: "re_test_key",
      to: ["newuser@example.com"],
      cc: [],
      subject: "Welcome",
      html: "<p>Welcome</p>",
      text: "Welcome",
      fromEnv: '"CWB Div" <noreply@cwbambequip.app>',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(res).toEqual({ ok: true, id: "email_123" });
    expect(capturedBody.to).toEqual(["newuser@example.com"]);
    expect("cc" in capturedBody).toBe(false);
  });

  it("parses configured CC list and falls back to default when empty", () => {
    expect(parseCcList("")).toEqual(["yklam121159@gmail.com"]);
    expect(parseCcList("a@example.com, b@example.com; invalid")).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
  });
});
