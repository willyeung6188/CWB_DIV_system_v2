import * as React from "react";
import { CheckCircle, Key, Lock } from "lucide-react";

interface ProfileModalProps {
  currentPassword: string;
  setCurrentPassword: (val: string) => void;
  profileNewPassword: string;
  setProfileNewPassword: (val: string) => void;
  profileConfirmPassword: string;
  setProfileConfirmPassword: (val: string) => void;
  isUpdatingProfile: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

const ProfileModal: React.FC<ProfileModalProps> = ({
  currentPassword,
  setCurrentPassword,
  profileNewPassword,
  setProfileNewPassword,
  profileConfirmPassword,
  setProfileConfirmPassword,
  isUpdatingProfile,
  onSubmit,
  onClose,
  t,
}) => {
  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[110] flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
      <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
        <div className="flex items-center gap-4 mb-8 text-m3-primary">
          <div className="bg-m3-primary text-m3-on-primary p-3 rounded-2xl shadow-md">
            <Lock size={30} />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight">
              {t("change_password")}
            </h2>
            <p className="text-[0.625rem] font-bold uppercase tracking-widest mt-1 opacity-60">
              Change Password
            </p>
          </div>
        </div>

        <form onSubmit={onSubmit} className="space-y-6">
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="block text-[0.625rem] font-bold text-m3-on-surface-variant uppercase tracking-widest ml-1">
                {t("current_password")}
              </label>
              <div className="relative group">
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all focus:ring-1 focus:ring-m3-primary/30"
                  placeholder="••••••••"
                />
                <div className="absolute right-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/30 group-focus-within:text-m3-primary transition-colors">
                  <Lock size={18} />
                </div>
              </div>
            </div>

            <div className="h-px bg-m3-outline/5 my-2" />

            <div className="space-y-2">
              <label className="block text-[0.625rem] font-bold text-m3-on-surface-variant uppercase tracking-widest ml-1">
                {t("new_password")} {t("password_min_length")}
              </label>
              <div className="relative group">
                <input
                  type="password"
                  required
                  value={profileNewPassword}
                  onChange={(e) => setProfileNewPassword(e.target.value)}
                  className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all focus:ring-1 focus:ring-m3-primary/30"
                  placeholder="••••••••"
                />
                <div className="absolute right-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/30 group-focus-within:text-m3-primary transition-colors">
                  <Key size={18} />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-[0.625rem] font-bold text-m3-on-surface-variant uppercase tracking-widest ml-1">
                {t("confirm_new_password")}
              </label>
              <div className="relative group">
                <input
                  type="password"
                  required
                  value={profileConfirmPassword}
                  onChange={(e) => setProfileConfirmPassword(e.target.value)}
                  className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all focus:ring-1 focus:ring-m3-primary/30"
                  placeholder="••••••••"
                />
                <div className="absolute right-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/30 group-focus-within:text-m3-primary transition-colors">
                  <CheckCircle size={18} />
                </div>
              </div>
            </div>
          </div>

          <div className="flex gap-4 pt-4 sticky bottom-0 bg-m3-surface-container md:bg-transparent -mx-5 px-5 pb-5 sm:-mx-6 sm:px-6 sm:pb-6 md:pb-0 md:mx-0 md:px-0 md:relative">
            <button
              type="submit"
              disabled={isUpdatingProfile}
              className="flex-1 m3-button-primary px-6 py-3.5 font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all border-none"
            >
              {isUpdatingProfile ? t("processing") : `${t("update")} Update`}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 m3-button-tonal px-6 py-3.5 font-bold uppercase tracking-widest text-xs active:scale-95 transition-all border-none"
            >
              {t("cancel")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ProfileModal;
