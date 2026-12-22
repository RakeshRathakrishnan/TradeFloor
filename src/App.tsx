import React from "react";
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

const AppContent: React.FC = () => {
  const { activeTab, quickAddOpen, setQuickAddOpen } = useApp();

  return (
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
  );
};

export const App: React.FC = () => (
  <AppProvider>
    <AppContent />
  </AppProvider>
);

export default App;
