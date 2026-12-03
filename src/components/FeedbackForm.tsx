import * as React from "react";
import { MessageSquare, AlertCircle, CheckCircle2, Send, Info, Bug, Lightbulb, HelpCircle } from "lucide-react";
import { UserProfile } from "../types";
import { cn } from "../lib/utils";
import { db, auth } from "../firebase";
import { doc, setDoc, serverTimestamp, collection } from "firebase/firestore";
import { sendTelegramNotification } from "../lib/telegram";

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

interface FeedbackFormProps {
  user: any;
  userProfile: UserProfile | null;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

export default function FeedbackForm({ user, userProfile, t }: FeedbackFormProps) {
  const [category, setCategory] = React.useState<"bug" | "suggest" | "other">("bug");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [success, setSuccess] = React.useState<boolean | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      setError(t("feedback_fill_fields") || "Please fill in all fields.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccess(null);

    let issueId = "";
    try {
      // 1. Generate unique Issue Document ID on client-side
      const issueCollection = collection(db, "issues");
      const issueDocRef = doc(issueCollection);
      issueId = issueDocRef.id;

      // 2. Persist feedback directly to Firestore from the client using user authenticated credentials
      const issueData = {
        id: issueId,
        userId: user?.uid || "",
        category: category || "other",
        title: title.trim(),
        description: description.trim(),
        displayName: userProfile?.displayName || "Anonymous",
        email: userProfile?.email || user?.email || "",
        memberNumber: userProfile?.memberNumber || "",
        rank: userProfile?.rank || "",
        status: "pending",
        createdAt: serverTimestamp(),
      };

      try {
        await setDoc(issueDocRef, issueData);
      } catch (firestoreErr: any) {
        handleFirestoreError(firestoreErr, OperationType.WRITE, `issues/${issueId}`);
      }

      // 3. Send Telegram Notification directly from Client-Side (Prevents 404/API error)
      const timeStr = new Date().toLocaleString("zh-HK", { timeZone: "Asia/Hong_Kong" });
      const categoryNames = {
        bug: "🐞 系統故障 (Bug)",
        suggest: "💡 改善建議 (Suggestion)",
        other: "❓ 其他問題 (Other)"
      };

      const telegramMsg =
        `<b>📢 新增問題回報 (Issue Report)</b>\n\n` +
        `<b>📝 類別:</b> ${categoryNames[category] || category}\n` +
        `<b>📌 主題:</b> ${title.trim()}\n` +
        `<b>💬 內容:</b>\n${description.trim()}\n\n` +
        `<b>👤 回報人資訊:</b>\n` +
        `• 姓名: <code>${userProfile?.displayName || "Anonymous"}</code>\n` +
        `• 階級: <code>${userProfile?.rank || "N/A"}</code>\n` +
        `• 編號: <code>${userProfile?.memberNumber || "N/A"}</code>\n` +
        `• 電郵: <code>${userProfile?.email || user?.email || "N/A"}</code>\n\n` +
        `<b>⏰ 提交時間:</b> ${timeStr}\n` +
        `<b>🆔 Document ID:</b> <code>${issueId}</code>`;

      try {
        await sendTelegramNotification(telegramMsg);
      } catch (tgErr) {
        console.warn("Issue submitted but Telegram notification failed to send:", tgErr);
      }

      setSuccess(true);
      setTitle("");
      setDescription("");
      setCategory("bug");
    } catch (err: any) {
      console.error("Feedback submission error:", err);
      let displayMessage = err.message || "";
      if (typeof displayMessage === "string" && displayMessage.startsWith("{")) {
        try {
          const parsed = JSON.parse(displayMessage);
          displayMessage = `[Firestore ${parsed.operationType.toUpperCase()} Error] ${parsed.error}`;
        } catch (_) {}
      }
      setError(displayMessage || "An unexpected error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div id="feedback-container" className="max-w-3xl mx-auto space-y-6 p-1 animate-in fade-in duration-300">
      <div id="feedback-header" className="flex items-center gap-4 mb-6">
        <div className="w-12 h-12 bg-m3-primary/10 text-m3-primary flex items-center justify-center rounded-2xl shadow-sm">
          <MessageSquare size={24} />
        </div>
        <div>
          <h1 className="text-2xl font-black tracking-tight text-m3-on-surface">
            {t("feedback_title") || "問題回報"}
          </h1>
          <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest mt-0.5 opacity-85">
            {t("feedback_subtitle") || "Report an Issue / Submit Feedback"}
          </p>
        </div>
      </div>

      <div id="feedback-card" className="bg-m3-surface-container rounded-[28px] p-6 md:p-8 border border-m3-outline/10 shadow-sm">
        {success && (
          <div
            id="feedback-success-banner"
            className="mb-8 p-5 bg-emerald-50 text-emerald-800 rounded-2xl border border-emerald-100 flex items-start gap-4 animate-in slide-in-from-top-4 duration-300"
          >
            <CheckCircle2 className="w-6 h-6 text-emerald-500 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-sm text-emerald-900">
                {t("feedback_success_title") || "提交成功"}
              </h3>
              <p className="text-xs text-emerald-700 mt-1 leading-relaxed">
                {t("feedback_success_msg") || "感謝您的回報！我們已收到您的寶貴意見，並會盡快處理。"}
              </p>
            </div>
          </div>
        )}

        {error && (
          <div
            id="feedback-error-banner"
            className="mb-8 p-5 bg-red-50 text-red-800 rounded-2xl border border-red-100 flex items-start gap-4 animate-in slide-in-from-top-4 duration-300"
          >
            <AlertCircle className="w-6 h-6 text-red-500 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-sm text-red-900">
                {t("feedback_error_title") || "提交失敗"}
              </h3>
              <p className="text-xs text-red-700 mt-1 leading-relaxed">
                {(t("feedback_error_msg") || "提交失敗，請稍後再試。原因: ") + error}
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Category Selector */}
          <div className="space-y-3">
            <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider">
              {t("feedback_category") || "問題類型 Category"}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                id="feedback-category-bug-btn"
                onClick={() => setCategory("bug")}
                className={cn(
                  "flex items-center gap-3 p-4 rounded-2xl border transition-all text-left",
                  category === "bug"
                    ? "bg-m3-primary/10 border-m3-primary text-m3-primary font-bold shadow-sm"
                    : "border-m3-outline/10 hover:bg-m3-surface-variant/20 text-m3-on-surface-variant"
                )}
              >
                <Bug className={cn("w-5 h-5", category === "bug" ? "text-m3-primary" : "opacity-60")} />
                <div>
                  <div className="text-sm font-bold">{t("feedback_category_bug") || "系統故障"}</div>
                  <div className="text-[10px] opacity-60">Bug / Error</div>
                </div>
              </button>

              <button
                type="button"
                id="feedback-category-suggest-btn"
                onClick={() => setCategory("suggest")}
                className={cn(
                  "flex items-center gap-3 p-4 rounded-2xl border transition-all text-left",
                  category === "suggest"
                    ? "bg-m3-primary/10 border-m3-primary text-m3-primary font-bold shadow-sm"
                    : "border-m3-outline/10 hover:bg-m3-surface-variant/20 text-m3-on-surface-variant"
                )}
              >
                <Lightbulb className={cn("w-5 h-5", category === "suggest" ? "text-m3-primary" : "opacity-60")} />
                <div>
                  <div className="text-sm font-bold">{t("feedback_category_suggest") || "改善建議"}</div>
                  <div className="text-[10px] opacity-60">Suggestion</div>
                </div>
              </button>

              <button
                type="button"
                id="feedback-category-other-btn"
                onClick={() => setCategory("other")}
                className={cn(
                  "flex items-center gap-3 p-4 rounded-2xl border transition-all text-left",
                  category === "other"
                    ? "bg-m3-primary/10 border-m3-primary text-m3-primary font-bold shadow-sm"
                    : "border-m3-outline/10 hover:bg-m3-surface-variant/20 text-m3-on-surface-variant"
                )}
              >
                <HelpCircle className={cn("w-5 h-5", category === "other" ? "text-m3-primary" : "opacity-60")} />
                <div>
                  <div className="text-sm font-bold">{t("feedback_category_other") || "其他問題"}</div>
                  <div className="text-[10px] opacity-60">Other / Question</div>
                </div>
              </button>
            </div>
          </div>

          {/* Title Input */}
          <div className="space-y-2">
            <label htmlFor="feedback-title-input" className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider">
              {t("equipment_name") || "主題"} / Title
            </label>
            <input
              type="text"
              id="feedback-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
              placeholder={t("feedback_title_placeholder") || "請輸入簡短主題..."}
              disabled={isSubmitting}
              required
            />
          </div>

          {/* Description Textarea */}
          <div className="space-y-2">
            <label htmlFor="feedback-description-textarea" className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider">
              {t("feedback_desc_label") || "問題詳情 Description"}
            </label>
            <textarea
              id="feedback-description-textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={5}
              className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm resize-none"
              placeholder={t("feedback_desc_placeholder") || "請詳細描述您遇到的問題、操作步驟或改善建議..."}
              disabled={isSubmitting}
              required
            />
          </div>

          {/* Reporter Info Context (Informed Only) */}
          <div className="p-4 bg-m3-surface-container-high rounded-2xl border border-m3-outline/5 space-y-2 flex items-start gap-3">
            <Info className="w-5 h-5 text-m3-primary mt-0.5 shrink-0" />
            <div className="text-xs leading-relaxed text-m3-on-surface-variant">
              <span className="font-bold text-m3-on-surface">
                {t("verify_identity") || "回報人資訊"}:
              </span>{" "}
              {userProfile?.rank ? `[${userProfile.rank}] ` : ""}{userProfile?.displayName || "Anonymous"}{" "}
              {userProfile?.memberNumber ? `(${userProfile.memberNumber})` : ""}{" — "}
              <b className="font-mono text-[11px] font-bold text-m3-primary">{userProfile?.email || user?.email || ""}</b>
              <p className="mt-1 opacity-70">
                {t("feedback_info_collect_notice") || "系統將自動附帶您的使用者編號、帳號權限及操作紀錄以便技術排查。"}
              </p>
            </div>
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              id="feedback-submit-btn"
              disabled={isSubmitting || !title.trim() || !description.trim()}
              className="w-full m3-button-primary h-14 flex items-center justify-center gap-3 transition-transform text-sm font-black uppercase tracking-widest border-none cursor-pointer"
            >
              <Send size={18} />
              {isSubmitting ? (t("feedback_submitting") || "正在提交...") : (t("feedback_submit_btn") || "提交回報 Submit")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
