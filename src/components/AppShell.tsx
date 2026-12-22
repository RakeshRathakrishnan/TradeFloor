import React, { useState } from "react";
import {
  LayoutDashboard,
  Handshake,
  Layers,
  CalendarRange,
  Receipt,
  Settings,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  CheckCircle2,
  AlertCircle,
  Info,
  X,
  WifiOff,
  Wifi,
  RefreshCw,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import type { NavTab } from "../types";

const DESKTOP_NAV: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "deal-desk", label: "Deal Desk", icon: Handshake },
  { id: "vault", label: "Inventory Vault", icon: Layers },
  { id: "shows", label: "Show Sessions", icon: CalendarRange },
  { id: "sales", label: "Sales Ledger", icon: Receipt },
  { id: "settings", label: "Settings", icon: Settings },
];

const MOBILE_NAV: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "dashboard", label: "Home", icon: LayoutDashboard },
  { id: "deal-desk", label: "Deal Desk", icon: Handshake },
  { id: "vault", label: "Vault", icon: Layers },
  { id: "shows", label: "Shows", icon: CalendarRange },
  { id: "sales", label: "Sales", icon: Receipt },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    activeTab,
    setActiveTab,
    theme,
    toggleTheme,
    currency,
    setCurrency,
    toasts,
    dismissToast,
    setQuickAddOpen,
    setAuthModalOpen,
    isOffline,
    toggleOfflineMode,
    pendingQueue,
    syncQueue,
    syncing,
  } = useApp();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="min-h-screen flex bg-[#F6F7F9] dark:bg-[#06080A] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col flex-shrink-0 border-r border-slate-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0A0E14] transition-all duration-200 sticky top-0 h-screen ${
          collapsed ? "w-[76px]" : "w-[252px]"
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.06]">
          <button
            onClick={() => setActiveTab("dashboard")}
            className="flex items-center gap-2.5 min-w-0"
          >
            <img
              src="/logo.png"
              alt="TradeFloor"
              className="w-8 h-8 rounded-lg flex-shrink-0 shadow-sm ring-1 ring-blue-600/20"
            />
            {!collapsed && (
              <div className="text-left min-w-0">
                <div className="text-[15px] font-extrabold tracking-tight leading-none">
                  TRADE<span className="text-blue-600">FLOOR</span>
                </div>
                <div className="text-[10px] font-medium tracking-widest uppercase text-slate-500 mt-0.5">
                  Vendor OS
                </div>
              </div>
            )}
          </button>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <div className="p-3">
          <button
            onClick={() => setQuickAddOpen(true)}
            className={`w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition shadow-glow ${
              collapsed ? "h-10 px-0" : "h-10 px-3"
            }`}
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            {!collapsed && <span>Add Card to Vault</span>}
          </button>
        </div>

        <nav className="flex-1 px-3 py-1 space-y-1">
          {DESKTOP_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 ring-1 ring-blue-600/15"
                    : "text-slate-600 dark:text-slate-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-slate-900 dark:hover:text-slate-100"
                } ${collapsed ? "justify-center px-0" : ""}`}
                title={collapsed ? item.label : undefined}
              >
                <Icon className="w-[18px] h-[18px] flex-shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Bottom Workspace Controls */}
        <div className="p-3 border-t border-black/[0.06] dark:border-white/[0.06] space-y-2.5">
          {!collapsed && (
            <div className="flex items-center justify-between gap-1.5 px-1">
              <div className="inline-flex rounded-lg p-0.5 bg-slate-100 dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.06]">
                {(["CAD", "USD"] as const).map((c) => (
                  <button
                    key={c}
                    onClick={() => setCurrency(c)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition ${
                      currency === c
                        ? "bg-white dark:bg-[#161F2C] text-slate-900 dark:text-white shadow-sm"
                        : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={toggleOfflineMode}
                  className={`p-2 rounded-lg border transition ${
                    isOffline
                      ? "bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/30 text-amber-600 dark:text-amber-300"
                      : "text-slate-500 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-white/[0.05] border-black/[0.06] dark:border-white/[0.06]"
                  }`}
                  title={isOffline ? "Offline Show Mode ON (click to go online)" : "Toggle Offline Show Mode"}
                >
                  {isOffline ? <WifiOff className="w-4 h-4" /> : <Wifi className="w-4 h-4" />}
                </button>
                <button
                  onClick={toggleTheme}
                  className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.06] transition"
                  title="Toggle theme"
                >
                  {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <button
            onClick={() => setAuthModalOpen(true)}
            className={`w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.04] transition text-left ${
              collapsed ? "justify-center" : ""
            }`}
          >
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-blue-700 text-white font-bold text-xs flex items-center justify-center flex-shrink-0">
              {(user?.vendor_name || "N").slice(0, 2).toUpperCase()}
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold truncate text-slate-900 dark:text-white">
                  {user?.vendor_name || "Northline Cards"}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {user?.is_demo ? "Demo Workspace · Sign In" : user?.email}
                </div>
              </div>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Top Header */}
        <header className="lg:hidden sticky top-0 z-30 pt-safe bg-white/90 dark:bg-[#06080A]/85 backdrop-blur-xl border-b border-black/[0.07] dark:border-white/[0.07]">
          <div className="h-14 px-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <img src="/logo.png" alt="TradeFloor" className="w-7 h-7 rounded-lg ring-1 ring-blue-600/20 flex-shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-extrabold tracking-tight leading-none">
                  TRADE<span className="text-blue-600">FLOOR</span>
                </div>
                <div className="text-[10px] text-slate-500 font-medium leading-none mt-0.5 truncate max-w-[125px]">
                  {user?.vendor_name || "Northline Cards & Slabs"}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={toggleOfflineMode}
                className={`p-2 rounded-lg border transition ${
                  isOffline
                    ? "bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/30 text-amber-600 dark:text-amber-300"
                    : "bg-slate-100 dark:bg-white/[0.06] border-black/[0.06] dark:border-white/[0.08] text-slate-600 dark:text-slate-300"
                }`}
                aria-label="Toggle Offline Show Mode"
              >
                {isOffline ? <WifiOff className="w-4 h-4" /> : <Wifi className="w-4 h-4" />}
              </button>
              <button
                onClick={() => setCurrency(currency === "CAD" ? "USD" : "CAD")}
                className="px-2 py-1.5 rounded-lg text-xs font-bold tabular-nums bg-slate-100 dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08]"
              >
                {currency}
              </button>
              <button
                onClick={() => setActiveTab("settings")}
                className={`p-2 rounded-lg border ${
                  activeTab === "settings"
                    ? "bg-blue-50 dark:bg-blue-500/15 border-blue-200 text-blue-600"
                    : "bg-slate-100 dark:bg-white/[0.06] border-black/[0.06] dark:border-white/[0.08] text-slate-600 dark:text-slate-300"
                }`}
                aria-label="Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                onClick={() => setQuickAddOpen(true)}
                className="p-2 rounded-lg bg-blue-600 text-white font-bold shadow-sm"
                aria-label="Add card"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>
          </div>
        </header>

        {/* Offline Show Mode Status Banner */}
        {(isOffline || pendingQueue.length > 0) && (
          <div className="bg-amber-50 dark:bg-amber-500/15 border-b border-amber-200/90 dark:border-amber-500/25 px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-200 min-w-0">
              <WifiOff className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="truncate">
                {isOffline ? "Offline Show Mode" : "Pending Offline Deals"} · {pendingQueue.length} pending sync
              </span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {pendingQueue.length > 0 && !isOffline && (
                <button
                  onClick={syncQueue}
                  disabled={syncing}
                  className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${syncing ? "animate-spin" : ""}`} />
                  {syncing ? "Syncing..." : "Sync Now"}
                </button>
              )}
              {isOffline && (
                <button
                  onClick={toggleOfflineMode}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold"
                >
                  Go Online &amp; Sync
                </button>
              )}
            </div>
          </div>
        )}

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-24 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile iOS Bottom Tab Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#0A0E14]/95 backdrop-blur-xl border-t border-slate-200/80 dark:border-white/[0.08] pb-safe">
        <div className="grid grid-cols-5 h-15 px-1.5 pt-1.5">
          {MOBILE_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl transition ${
                  active
                    ? "text-blue-600 dark:text-blue-400"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <div className={`p-1 rounded-lg ${active ? "bg-blue-50 dark:bg-blue-500/15" : ""}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-[10px] font-semibold leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Stack */}
      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-[#141C27] text-white border border-white/10 shadow-xl text-sm"
          >
            {t.tone === "success" && <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />}
            {t.tone === "error" && <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />}
            {t.tone === "info" && <Info className="w-4 h-4 text-sky-400 flex-shrink-0" />}
            <span className="flex-1 text-xs font-medium">{t.message}</span>
            <button onClick={() => dismissToast(t.id)} className="text-slate-400 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
