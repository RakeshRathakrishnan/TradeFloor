import React from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { AppProvider, useApp } from "./context/AppContext";
import { AppShell } from "./components/AppShell";
import { Dashboard } from "./pages/Dashboard";
import { DealDesk } from "./pages/DealDesk";
import { Vault } from "./pages/Vault";
import { Shows } from "./pages/Shows";
import { SalesLedger } from "./pages/SalesLedger";
import { Settings } from "./pages/Settings";
import { AuthModal } from "./components/AuthModal";
import { CardFormSheet } from "./components/CardFormSheet";

const ToastStack: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="fixed top-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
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
  );
};

const SignedOut: React.FC = () => {
  const { openAuth } = useApp();
  return (
    <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#06080A] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0D131B] border border-black/10 dark:border-white/10 shadow-2xl p-8 text-center">
        <img src="/logo.png" alt="TradeFloor" className="w-14 h-14 rounded-2xl mx-auto shadow-sm ring-1 ring-blue-600/20" />
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight">
          TRADE<span className="text-blue-600">FLOOR</span>
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Sign in to track inventory, close table deals, and keep show profit in your own workspace.
        </p>
        <div className="mt-6 grid gap-2">
          <button
            type="button"
            onClick={() => openAuth("signup")}
            className="h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm"
          >
            Create account
          </button>
          <button
            type="button"
            onClick={() => openAuth("signin")}
            className="h-11 rounded-xl bg-slate-100 dark:bg-white/[0.06] font-bold text-sm"
          >
            Sign in
          </button>
        </div>
      </div>
      <AuthModal />
    </div>
  );
};

const AppContent: React.FC = () => {
  const { activeTab, quickAddOpen, setQuickAddOpen, user, loadingUser } = useApp();

  if (loadingUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F7F9] dark:bg-[#06080A] text-sm font-semibold text-slate-500">
        Loading TradeFloor...
        <ToastStack />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <SignedOut />
        <ToastStack />
      </>
    );
  }

  return (
    <>
      <AppShell>
        {activeTab === "dashboard" && <Dashboard />}
        {activeTab === "deal-desk" && <DealDesk />}
        {activeTab === "vault" && <Vault />}
        {activeTab === "shows" && <Shows />}
        {activeTab === "sales" && <SalesLedger />}
        {activeTab === "settings" && <Settings />}
        <AuthModal />
        <CardFormSheet open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
      </AppShell>
      <ToastStack />
    </>
  );
};

export const App: React.FC = () => (
  <AppProvider>
    <AppContent />
  </AppProvider>
);

export default App;
