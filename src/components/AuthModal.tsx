import React, { useEffect, useState } from "react";
import { X, ShieldCheck } from "lucide-react";
import { api, setStoredToken } from "../lib/api";
import { useApp } from "../context/AppContext";

export const AuthModal: React.FC = () => {
  const { authModalOpen, setAuthModalOpen, authMode, user, refreshUser, bumpData, signOut, toast } = useApp();
  const [mode, setMode] = useState<"signin" | "signup">(authMode);

  useEffect(() => {
    if (authModalOpen) setMode(authMode);
  }, [authModalOpen, authMode]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [vendorName, setVendorName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!authModalOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res =
        mode === "signup"
          ? await api.signUp({
              email,
              password,
              username: email.split("@")[0],
              vendorName: vendorName || "My Card Desk",
            })
          : await api.signIn({ email, password });

      setStoredToken(res.token);
      await refreshUser();
      bumpData();
      toast(mode === "signup" ? "Vendor account created!" : "Signed in to TradeFloor");
      setAuthModalOpen(false);
    } catch (err: any) {
      const message = err.message || "Authentication failed";
      setError(message);
      toast(message, "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0D131B] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="p-5 border-b border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/logo.png" alt="TradeFloor" className="w-8 h-8 rounded-lg" />
            <div>
              <h3 className="text-base font-bold">Vendor Account</h3>
              <p className="text-xs text-slate-500">Sync your vault across devices</p>
            </div>
          </div>
          <button
            onClick={() => setAuthModalOpen(false)}
            className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {user && !user.is_demo && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold">{user.vendor_name}</div>
                <div className="text-[11px] text-slate-500">{user.email}</div>
              </div>
              <button
                onClick={async () => {
                  await signOut();
                  setAuthModalOpen(false);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-black/10 dark:bg-white/10"
              >
                Sign Out
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-white/[0.05]">
            <button
              type="button"
              onClick={() => setMode("signup")}
              className={`py-2 rounded-lg text-xs font-semibold transition ${
                mode === "signup" ? "bg-white dark:bg-[#182230] shadow-sm" : "text-slate-500"
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => setMode("signin")}
              className={`py-2 rounded-lg text-xs font-semibold transition ${
                mode === "signin" ? "bg-white dark:bg-[#182230] shadow-sm" : "text-slate-500"
              }`}
            >
              Sign In
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === "signup" && (
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Vendor / Booth Name</label>
                <input
                  required
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="Northline Cards & Slabs"
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@cardshop.com"
                className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
              />
            </div>
            {error && (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm transition disabled:opacity-50"
            >
              {loading ? "Please wait..." : mode === "signup" ? "Create Vendor Account" : "Sign In"}
            </button>
          </form>

          <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-600 flex-shrink-0" />
            You can export your data or permanently delete your account anytime in Settings.
          </p>
        </div>
      </div>
    </div>
  );
};
