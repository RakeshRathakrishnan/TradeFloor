import React, { useState } from "react";
import {
  User,
  Sun,
  Moon,
  Download,
  FileText,
  ShieldAlert,
  Save,
  Trash2,
  WifiOff,
  Wifi,
  RefreshCw,
} from "lucide-react";
import { api, setStoredToken } from "../lib/api";
import { useApp } from "../context/AppContext";
import { LegalModal } from "../components/LegalModal";

export const Settings: React.FC = () => {
  const {
    user,
    theme,
    toggleTheme,
    currency,
    setCurrency,
    updateSettings,
    setAuthModalOpen,
    refreshUser,
    bumpData,
    toast,
    isOffline,
    offlineModeForced,
    toggleOfflineMode,
    pendingQueue,
    syncQueue,
    syncing,
  } = useApp();

  const [vendorName, setVendorName] = useState(user?.vendor_name || "Northline Cards & Slabs");
  const [fxRate, setFxRate] = useState(String(user?.usd_to_cad_rate ?? 1.38));
  const [cashPct, setCashPct] = useState(String(user?.default_cash_pct ?? 70));
  const [tradePct, setTradePct] = useState(String(user?.default_trade_pct ?? 80));
  const [feePct, setFeePct] = useState(String(user?.default_fee_pct ?? 12.5));
  const [saving, setSaving] = useState(false);
  const [legalDoc, setLegalDoc] = useState<"privacy" | "terms" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function handleSavePresets(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateSettings({
        vendor_name: vendorName,
        usd_to_cad_rate: Number(fxRate) || 1.38,
        default_cash_pct: Number(cashPct) || 70,
        default_trade_pct: Number(tradePct) || 80,
        default_fee_pct: Number(feePct) || 12.5,
      });
      toast("Vendor settings saved");
    } catch {
      toast("Could not save settings", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAccount() {
    try {
      const res = await api.deleteAccount();
      setStoredToken(null, "signout");
      await refreshUser();
      bumpData();
      setConfirmDelete(false);
      toast(res.message, "info");
    } catch (err: any) {
      toast(err.message || "Could not delete account", "error");
    }
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Vendor Settings</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Configure currency, Deal Desk defaults, appearance, exports, and account privacy.
        </p>
      </div>

      {/* Account Card */}
      <div className="surface-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500 to-blue-700 text-white font-extrabold text-sm flex items-center justify-center">
            {(user?.vendor_name || "NC").slice(0, 2).toUpperCase()}
          </div>
          <div>
            <div className="text-base font-bold">{user?.vendor_name || "Northline Cards & Slabs"}</div>
            <div className="text-xs text-slate-500">
              {user?.is_demo ? "Instant Demo Workspace — Sign up to create a private synced account" : user?.email}
            </div>
          </div>
        </div>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5"
        >
          <User className="w-4 h-4" />
          {user?.is_demo ? "Sign In / Sign Up" : "Manage Account"}
        </button>
      </div>

      {/* Display & Currency */}
      <div className="surface-card rounded-2xl p-5 space-y-4">
        <h2 className="text-sm font-bold">Display &amp; Currency</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-black/[0.05] dark:border-white/[0.05]">
            <div>
              <div className="text-xs font-bold">Currency</div>
              <div className="text-[11px] text-slate-500">Instant CAD / USD conversion</div>
            </div>
            <div className="inline-flex rounded-lg p-0.5 bg-slate-200 dark:bg-white/[0.08]">
              {(["CAD", "USD"] as const).map((c) => (
                <button
                  key={c}
                  onClick={() => setCurrency(c)}
                  className={`px-3 py-1 rounded-md text-xs font-bold ${
                    currency === c ? "bg-blue-600 text-white" : "text-slate-500"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-black/[0.05] dark:border-white/[0.05]">
            <div>
              <div className="text-xs font-bold">Appearance</div>
              <div className="text-[11px] text-slate-500">Obsidian Dark or Crisp Light</div>
            </div>
            <button
              onClick={toggleTheme}
              className="h-8 px-3 rounded-lg bg-slate-200 dark:bg-white/[0.08] text-xs font-bold flex items-center gap-1.5"
            >
              {theme === "dark" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              {theme === "dark" ? "Dark" : "Light"}
            </button>
          </div>
        </div>
      </div>

      {/* Deal Desk & Fee Presets */}
      <form onSubmit={handleSavePresets} className="surface-card rounded-2xl p-5 space-y-4">
        <h2 className="text-sm font-bold">Deal Desk &amp; Fee Presets</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-500 mb-1">Vendor / Table Name</label>
            <input
              value={vendorName}
              onChange={(e) => setVendorName(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">Default Cash Buy %</label>
            <input
              type="number"
              value={cashPct}
              onChange={(e) => setCashPct(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">Default Trade-In %</label>
            <input
              type="number"
              value={tradePct}
              onChange={(e) => setTradePct(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">Marketplace Fee Preset (%)</label>
            <input
              type="number"
              step="0.1"
              value={feePct}
              onChange={(e) => setFeePct(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">USD &rarr; CAD FX Rate</label>
            <input
              type="number"
              step="0.01"
              value={fxRate}
              onChange={(e) => setFxRate(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-sm tabular-nums"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center gap-1.5"
        >
          <Save className="w-3.5 h-3.5" /> {saving ? "Saving..." : "Save Presets"}
        </button>
      </form>

      {/* Offline Show Mode & Sync */}
      <div className="surface-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold">Offline Show Mode</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cache your Vault locally and queue Deal Desk closes when convention hall Wi-Fi drops.
            </p>
          </div>
          <button
            onClick={toggleOfflineMode}
            className={`h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              offlineModeForced
                ? "bg-amber-500 text-white"
                : "bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200"
            }`}
          >
            {isOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
            {offlineModeForced ? "Offline Mode ON" : "Online"}
          </button>
        </div>
        <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06] text-xs">
          <span className="text-slate-600 dark:text-slate-300 font-medium">
            Pending queued deals: <strong className="tabular-nums">{pendingQueue.length}</strong>
          </span>
          <button
            onClick={syncQueue}
            disabled={syncing || pendingQueue.length === 0 || isOffline}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-40"
          >
            <RefreshCw className={`w-3 h-3 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing..." : "Sync Now"}
          </button>
        </div>
      </div>

      {/* Data Export & Legal */}
      <div className="surface-card rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-bold">Data Export &amp; Legal</h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              api.downloadCsv("inventory").catch((err: any) => toast(err?.message || "Could not export CSV", "error"));
            }}
            className="h-9 px-3.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export Inventory CSV
          </button>
          <button
            type="button"
            onClick={() => {
              api.downloadCsv("sales").catch((err: any) => toast(err?.message || "Could not export CSV", "error"));
            }}
            className="h-9 px-3.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export Sales CSV
          </button>
          <button
            onClick={() => setLegalDoc("privacy")}
            className="h-9 px-3.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5" /> Privacy Policy
          </button>
          <button
            onClick={() => setLegalDoc("terms")}
            className="h-9 px-3.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5" /> Terms of Service
          </button>
        </div>
      </div>

      {/* App Store Guideline 5.1.1(v) Account Deletion */}
      <div className="rounded-2xl p-5 bg-rose-500/[0.06] border border-rose-500/25 space-y-3">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="w-5 h-5 text-rose-500 flex-shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-bold text-rose-600 dark:text-rose-400">Danger Zone — Account Deletion</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Permanently delete your TradeFloor account and all associated inventory and sales records (compliant with
              Apple App Store Guideline 5.1.1(v)).
            </p>
          </div>
        </div>
        {!confirmDelete ? (
          <button
            onClick={() => setConfirmDelete(true)}
            className="h-9 px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Account &amp; Data
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              onClick={handleDeleteAccount}
              className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
            >
              Confirm Permanent Deletion
            </button>
            <button
              onClick={() => setConfirmDelete(false)}
              className="h-9 px-4 rounded-xl bg-slate-200 dark:bg-white/10 text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </div>
  );
};
