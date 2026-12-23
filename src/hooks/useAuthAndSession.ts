import { useEffect, useState } from "react";
import type React from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import {
  auth,
  changePassword,
  confirmReset,
  db,
  loginWithEmail,
  logout,
  reauthenticate,
  registerWithEmail,
  resetPassword,
} from "../firebase";
import type { ToastPayload } from "../components/ToastNotification";
import type { UserProfile } from "../types";

export interface UseAuthAndSessionOptions {
  t: (key: string, variables?: Record<string, string | number>) => string;
  setQuickActionResult: (payload: Omit<ToastPayload, "id"> | null) => void;
}

export function useAuthAndSession({
  t,
  setQuickActionResult,
}: UseAuthAndSessionOptions) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [resetPasswordCode, setResetPasswordCode] = useState<string | null>(
    null,
  );
  const [newPassword, setNewPassword] = useState("");
  const [isConfirmingReset, setIsConfirmingReset] = useState(false);

  const [isFirstTimeUse, setIsFirstTimeUse] = useState(false);
  const [firstTimeRank, setFirstTimeRank] = useState("");
  const [firstTimeMemberNumber, setFirstTimeMemberNumber] = useState("");
  const [firstTimeEmail, setFirstTimeEmail] = useState("");
  const [isVerifyingFirstTime, setIsVerifyingFirstTime] = useState(false);
  const [showFirstTimePasswordModal, setShowFirstTimePasswordModal] =
    useState(false);
  const [firstTimePassword, setFirstTimePassword] = useState("");
  const [isRegisteringFirstTime, setIsRegisteringFirstTime] = useState(false);
  const [verifiedUserDocId, setVerifiedUserDocId] = useState<string | null>(
    null,
  );

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [profileNewPassword, setProfileNewPassword] = useState("");
  const [profileConfirmPassword, setProfileConfirmPassword] = useState("");
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);

  // Extract password reset oobCode from URL on load
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const mode = urlParams.get("mode");
    const oobCode = urlParams.get("oobCode");

    if (mode === "resetPassword" && oobCode) {
      setResetPasswordCode(oobCode);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  // Session timeout handler:
  // 1) 30-minute inactivity (idle) timeout — resets on real user interaction
  // 2) 8-hour absolute session cap backed by signed Firebase auth_time
  useEffect(() => {
    localStorage.removeItem("login_timestamp");

    if (!user) return;

    let cancelled = false;
    let idleTimeoutId: ReturnType<typeof setTimeout> | null = null;
    const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
    const ABSOLUTE_MAX_SESSION_MS = 8 * 60 * 60 * 1000;
    const ACTIVITY_THROTTLE_MS = 5 * 1000;

    let lastActivityAt = Date.now();
    let lastThrottleResetAt = lastActivityAt;
    let authTimeMs: number | null = null;

    const triggerLogout = (message: string) => {
      if (cancelled) return;
      cancelled = true;
      if (idleTimeoutId) clearTimeout(idleTimeoutId);
      void logout();
      setQuickActionResult({
        type: "error",
        message,
      });
    };

    const checkSessionLimits = (): boolean => {
      if (cancelled) return true;
      const now = Date.now();

      if (authTimeMs !== null && now - authTimeMs >= ABSOLUTE_MAX_SESSION_MS) {
        triggerLogout("登入階段已達上限（8小時），請重新登入。");
        return true;
      }

      if (now - lastActivityAt >= IDLE_TIMEOUT_MS) {
        triggerLogout("閒置超過 30 分鐘，系統已自動登出，請重新登入。");
        return true;
      }

      return false;
    };

    const scheduleIdleTimer = () => {
      if (idleTimeoutId) clearTimeout(idleTimeoutId);
      const remainingIdleMs = Math.max(
        0,
        IDLE_TIMEOUT_MS - (Date.now() - lastActivityAt),
      );
      idleTimeoutId = setTimeout(() => {
        checkSessionLimits();
      }, remainingIdleMs);
    };

    const recordUserActivity = () => {
      if (cancelled) return;
      const now = Date.now();
      if (now - lastActivityAt >= IDLE_TIMEOUT_MS) {
        checkSessionLimits();
        return;
      }
      if (now - lastThrottleResetAt < ACTIVITY_THROTTLE_MS) return;
      lastActivityAt = now;
      lastThrottleResetAt = now;
      scheduleIdleTimer();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (!checkSessionLimits()) {
          scheduleIdleTimer();
        }
      }
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      "pointerdown",
      "keydown",
      "touchstart",
      "wheel",
      "scroll",
    ];

    activityEvents.forEach((evt) => {
      window.addEventListener(evt, recordUserActivity, { passive: true });
    });
    document.addEventListener("visibilitychange", handleVisibilityChange);
    scheduleIdleTimer();

    void user
      .getIdTokenResult()
      .then((tokenResult: { authTime?: string }) => {
        if (cancelled) return;
        const parsed = tokenResult?.authTime
          ? Date.parse(tokenResult.authTime)
          : NaN;
        if (Number.isFinite(parsed)) {
          authTimeMs = parsed;
          checkSessionLimits();
        }
      })
      .catch((err: unknown) => {
        console.warn("Unable to read token authTime:", err);
      });

    return () => {
      cancelled = true;
      if (idleTimeoutId) clearTimeout(idleTimeoutId);
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, recordUserActivity);
      });
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [user, setQuickActionResult]);

  // Firebase Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        try {
          const userDoc = await getDoc(doc(db, "users", currentUser.uid));
          let profile: UserProfile | null = null;

          if (userDoc.exists()) {
            profile = userDoc.data() as UserProfile;
          } else {
            try {
              const idToken = await currentUser.getIdToken();
              const claimResp = await fetch("/api/auth/claim-profile", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${idToken}`,
                },
              });
              if (claimResp.status === 403) {
                await logout();
                setAuthError("您的帳號已被停用，請聯絡管理員。");
                setUser(null);
                setUserProfile(null);
                setLoading(false);
                return;
              }
              if (claimResp.ok) {
                const claimData = await claimResp.json().catch(() => ({}));
                if (claimData?.profile) {
                  profile = claimData.profile as UserProfile;
                }
              }
            } catch (claimErr) {
              console.warn(
                "Pre-registered profile claim unavailable, creating standard profile:",
                claimErr,
              );
            }

            if (!profile) {
              const newProfile: UserProfile = {
                uid: currentUser.uid,
                displayName: currentUser.displayName || "Anonymous",
                email: currentUser.email || "",
                role: "user",
                rank: "",
                memberNumber: "",
                createdAt: serverTimestamp(),
                disabled: false,
              };
              await setDoc(doc(db, "users", currentUser.uid), newProfile);
              profile = newProfile;
            }
          }

          if (profile?.disabled) {
            await logout();
            setAuthError("您的帳號已被停用，請聯絡管理員。");
            setUser(null);
            setUserProfile(null);
          } else {
            setUser(currentUser);
            setUserProfile(profile);
            setAuthError(null);
          }
        } catch (error) {
          console.error("Auth profile load error:", error);
          await logout();
          setAuthError("無法驗證您的帳號權限，請重新登入或聯絡管理員。");
          setUser(null);
          setUserProfile(null);
        }
      } else {
        setUser(null);
        setUserProfile(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (profileNewPassword !== profileConfirmPassword) {
      setQuickActionResult({ type: "error", message: t("password_mismatch") });
      return;
    }

    setIsUpdatingProfile(true);
    try {
      await reauthenticate(currentPassword);
      await changePassword(profileNewPassword);

      try {
        const safeUserName = `${(userProfile?.rank || "").toUpperCase()} ${userProfile?.displayName || ""}`
          .trim()
          .slice(0, 150);
        await addDoc(collection(db, "audit_logs"), {
          timestamp: serverTimestamp(),
          userId: user.uid,
          userName: safeUserName || user.email || user.uid,
          action: "更新個人密碼 Update Password",
          targetId: user.uid,
          targetName: (userProfile?.displayName || user.email || "-").slice(
            0,
            150,
          ),
          details: "隊員自行更新登入密碼",
        });
      } catch (auditErr) {
        console.error("Failed to log audit action:", auditErr);
      }

      setQuickActionResult({ type: "success", message: t("password_updated") });
      setShowProfileModal(false);
      setCurrentPassword("");
      setProfileNewPassword("");
      setProfileConfirmPassword("");
    } catch (error: any) {
      console.error("Profile update error:", error);
      let message = t("update_failed");
      if (
        error.code === "auth/wrong-password" ||
        error.code === "auth/invalid-credential"
      ) {
        message = t("invalid_credential");
      } else if (error.code === "auth/weak-password") {
        message = t("password_too_weak");
      } else {
        message = `${t("error")}: ${error.message || t("unknown_error")}`;
      }
      setQuickActionResult({ type: "error", message });
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  const handleFirstTimeVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsVerifyingFirstTime(true);
    try {
      const q = query(
        collection(db, "users"),
        where("email", "==", firstTimeEmail),
        where("rank", "==", firstTimeRank),
        where("memberNumber", "==", firstTimeMemberNumber),
        limit(1),
      );
      const querySnapshot = await getDocs(q);

      if (!querySnapshot.empty) {
        const userDoc = querySnapshot.docs[0];
        setVerifiedUserDocId(userDoc.id);
        setShowFirstTimePasswordModal(true);
        setIsFirstTimeUse(false);
      } else {
        setQuickActionResult({
          type: "error",
          title: t("verification_failed"),
          message: t("data_mismatch"),
        });
      }
    } catch (error) {
      console.error("First time verify error:", error);
      setQuickActionResult({
        type: "error",
        message: t("verifying_error"),
      });
    } finally {
      setIsVerifyingFirstTime(false);
    }
  };

  const handleFirstTimeRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifiedUserDocId || !firstTimePassword) return;
    setIsRegisteringFirstTime(true);
    try {
      await registerWithEmail(firstTimeEmail, firstTimePassword);
      setQuickActionResult({
        type: "success",
        message: t("setup_success"),
      });
    } catch (error: any) {
      console.error("First time register error:", error);
      let message = t("registration_failed");
      if (error.code === "auth/email-already-in-use")
        message = t("email_already_in_use");
      if (error.code === "auth/weak-password")
        message = t("password_too_weak");
      setQuickActionResult({ type: "error", message });
    } finally {
      setIsRegisteringFirstTime(false);
      setShowFirstTimePasswordModal(false);
      setFirstTimePassword("");
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordCode || !newPassword) return;
    setIsConfirmingReset(true);
    try {
      await confirmReset(resetPasswordCode, newPassword);
      setQuickActionResult({
        type: "success",
        message: t("reset_password_success_login"),
      });
      setResetPasswordCode(null);
      setNewPassword("");
    } catch (error: any) {
      console.error("Reset error:", error);
      setQuickActionResult({
        type: "error",
        message: t("reset_password_failed"),
      });
    } finally {
      setIsConfirmingReset(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      if (isResettingPassword) {
        await resetPassword(loginEmail);
        setQuickActionResult({
          type: "success",
          title: t("reset_password_request_success"),
          message: t("reset_password_email_sent"),
        });
        setIsResettingPassword(false);
      } else {
        await loginWithEmail(loginEmail, loginPassword);
      }
    } catch (error: any) {
      console.error("Auth error:", error);
      let message = t("auth_failed");
      if (error.code === "auth/user-not-found") message = t("user_not_found");
      if (error.code === "auth/wrong-password") message = t("wrong_password");
      if (error.code === "auth/invalid-credential")
        message = t("invalid_credential");
      if (error.code === "auth/invalid-email") message = t("invalid_email");
      if (error.code === "auth/too-many-requests")
        message = t("too_many_requests");
      if (error.code === "auth/operation-not-allowed")
        message = t("operation_not_allowed");
      setAuthError(message);
    }
  };

  return {
    user,
    userProfile,
    loading,
    loginEmail,
    setLoginEmail,
    loginPassword,
    setLoginPassword,
    authError,
    setAuthError,
    isResettingPassword,
    setIsResettingPassword,
    resetPasswordCode,
    setResetPasswordCode,
    newPassword,
    setNewPassword,
    isConfirmingReset,
    isFirstTimeUse,
    setIsFirstTimeUse,
    firstTimeRank,
    setFirstTimeRank,
    firstTimeMemberNumber,
    setFirstTimeMemberNumber,
    firstTimeEmail,
    setFirstTimeEmail,
    isVerifyingFirstTime,
    showFirstTimePasswordModal,
    setShowFirstTimePasswordModal,
    firstTimePassword,
    setFirstTimePassword,
    isRegisteringFirstTime,
    showProfileModal,
    setShowProfileModal,
    currentPassword,
    setCurrentPassword,
    profileNewPassword,
    setProfileNewPassword,
    profileConfirmPassword,
    setProfileConfirmPassword,
    isUpdatingProfile,
    handleProfileUpdate,
    handleFirstTimeVerify,
    handleFirstTimeRegister,
    handleConfirmReset,
    handleEmailAuth,
  };
}
