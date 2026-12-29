import { auth, resetPassword } from "../firebase";
import type { UserRole } from "../types";

export interface SendWelcomeEmailInput {
  email: string;
  displayName: string;
  role?: UserRole | string;
  rank?: string;
  memberNumber?: string;
  fallbackToFirebaseReset?: boolean;
}

export interface SendWelcomeEmailResult {
  ok: boolean;
  method?: "resend_welcome" | "firebase_reset_fallback";
  reason?: string;
  error?: string;
}

/**
 * Sends a branded welcome email containing the new user's username and a
 * Firebase password reset link via the admin backend endpoint.
 * Falls back to Firebase's standard password reset email when the backend
 * email service (Resend / Admin SDK) is unavailable.
 */
export async function sendAdminWelcomeEmail(
  input: SendWelcomeEmailInput,
): Promise<SendWelcomeEmailResult> {
  const email = input.email.trim();
  const displayName = input.displayName.trim();
  const allowFallback = input.fallbackToFirebaseReset !== false;

  let backendFailureReason = "";

  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (idToken) {
      const resp = await fetch("/api/admin/users/welcome-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          email,
          displayName,
          role: input.role || "user",
          rank: (input.rank || "").toUpperCase(),
          memberNumber: input.memberNumber || "",
          appUrl: typeof window !== "undefined" ? window.location.origin : "",
        }),
      });

      const data = await resp.json().catch(() => ({} as Record<string, any>));
      if (resp.ok && data?.sent === true) {
        return { ok: true, method: "resend_welcome" };
      }

      backendFailureReason =
        data?.error ||
        (data?.configured === false
          ? "RESEND_API_KEY not configured"
          : `HTTP ${resp.status}`);
    } else {
      backendFailureReason = "Missing admin auth token";
    }
  } catch (err: any) {
    backendFailureReason = err?.message || "Network error";
  }

  if (allowFallback) {
    try {
      await resetPassword(email);
      return {
        ok: true,
        method: "firebase_reset_fallback",
        reason: backendFailureReason,
      };
    } catch (fallbackErr: any) {
      return {
        ok: false,
        error:
          fallbackErr?.message ||
          backendFailureReason ||
          "Failed to send welcome / reset email",
      };
    }
  }

  return {
    ok: false,
    error: backendFailureReason || "Failed to send welcome email",
  };
}
