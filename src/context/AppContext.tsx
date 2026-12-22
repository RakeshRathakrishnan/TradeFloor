import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import type { NavTab, QueuedMutation, ShowSession, UserProfile } from "../types";
import { ApiError, api, setStoredToken } from "../lib/api";
import {
  getForcedOffline,
  getPendingQueue,
  loadSnapshot,
  savePendingQueue,
  saveSnapshot,
  setForcedOffline,
} from "../lib/offline";

interface Toast {
  id: string;
  message: string;
  tone: "success" | "error" | "info";
}

interface AppContextValue {
  user: UserProfile | null;
  loadingUser: boolean;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  theme: "dark" | "light";
  toggleTheme: () => void;
  currency: "CAD" | "USD";
  usdToCadRate: number;
  setCurrency: (c: "CAD" | "USD") => Promise<void>;
  updateSettings: (patch: Partial<UserProfile>) => Promise<void>;
  refreshUser: () => Promise<UserProfile | null>;
  signOut: () => Promise<void>;
  authMode: "signin" | "signup";
  openAuth: (mode: "signin" | "signup") => void;
  dataVersion: number;
  bumpData: () => void;
  toast: (message: string, tone?: "success" | "error" | "info") => void;
  toasts: Toast[];
  dismissToast: (id: string) => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  quickAddOpen: boolean;
  setQuickAddOpen: (open: boolean) => void;
  // Show Session state
  activeShow: ShowSession | null;
  refreshActiveShow: () => Promise<void>;
  // Offline Show Mode state
  isOffline: boolean;
  offlineModeForced: boolean;
  toggleOfflineMode: () => void;
  pendingQueue: QueuedMutation[];
  enqueueOfflineMutation: (item: Omit<QueuedMutation, "id" | "createdAt">) => QueuedMutation;
  syncQueue: () => Promise<void>;
  syncing: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const [dataVersion, setDataVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signup");
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const [activeShow, setActiveShow] = useState<ShowSession | null>(null);
  const [browserOffline, setBrowserOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [offlineModeForced, setOfflineModeForced] = useState<boolean>(() => getForcedOffline());
  const [pendingQueue, setPendingQueue] = useState<QueuedMutation[]>(() => getPendingQueue());
  const [syncing, setSyncing] = useState(false);

  const isOffline = browserOffline || offlineModeForced;

  const toast = useCallback((message: string, tone: "success" | "error" | "info" = "success") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const bumpData = useCallback(() => setDataVersion((v) => v + 1), []);

  const refreshActiveShow = useCallback(async () => {
    try {
      const res = await api.getShows();
      setActiveShow(res.activeShow ?? null);
    } catch {
      // keep cached if available
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const { user: u } = await api.getMe();
      setUser(u);
      if (u?.theme === "dark" || u?.theme === "light") setTheme(u.theme);
      else {
        try {
          const saved = localStorage.getItem("tradefloor_theme");
          if (saved === "dark" || saved === "light") setTheme(saved);
        } catch {
          // ignore storage restrictions
        }
      }
      return u;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoadingUser(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
    refreshActiveShow();
  }, [refreshUser, refreshActiveShow]);

  useEffect(() => {
    const onExpired = () => {
      toast("Your session expired. Please sign in.", "info");
      setAuthMode("signin");
      setAuthModalOpen(true);
      void refreshUser();
    };
    window.addEventListener("tradefloor:session-expired", onExpired);
    return () => window.removeEventListener("tradefloor:session-expired", onExpired);
  }, [refreshUser, toast]);

  useEffect(() => {
    refreshActiveShow();
  }, [dataVersion, refreshActiveShow]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#06080A" : "#F6F7F9");
    try {
      localStorage.setItem("tradefloor_theme", theme);
    } catch {}
  }, [theme]);

  // Listen for real browser online/offline transitions
  useEffect(() => {
    const onOnline = () => setBrowserOffline(false);
    const onOffline = () => setBrowserOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const syncQueue = useCallback(async () => {
    const current = getPendingQueue();
    if (current.length === 0 || syncing) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      toast("Still offline — will sync automatically when Wi-Fi returns.", "info");
      return;
    }

    setSyncing(true);
    const remaining: QueuedMutation[] = [];
    let syncedCount = 0;
    let rejectedCount = 0;

    for (const item of current) {
      try {
        if (item.type === "deal-desk-close") {
          await api.closeDeal(item.payload);
        } else if (item.type === "sell-card" && item.cardId) {
          await api.sellCard(item.cardId, item.payload);
        }
        syncedCount++;
      } catch (err) {
        const permanent =
          err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 429;
        if (permanent) rejectedCount++;
        else remaining.push(item);
      }
    }

    savePendingQueue(remaining);
    setPendingQueue(remaining);
    setSyncing(false);

    if (syncedCount > 0) {
      bumpData();
      toast(`Synced ${syncedCount} queued deal${syncedCount > 1 ? "s" : ""} to TradeFloor`, "success");
    }
    if (rejectedCount > 0) {
      toast(`${rejectedCount} queued deal${rejectedCount > 1 ? "s were" : " was"} rejected and removed`, "error");
    }
    if (remaining.length > 0) {
      toast(`${remaining.length} item(s) still waiting to sync`, "info");
    }
  }, [syncing, bumpData, toast]);

  // Auto-flush queue when transitioning back online
  useEffect(() => {
    if (!isOffline && pendingQueue.length > 0 && !syncing) {
      syncQueue();
    }
  }, [isOffline, pendingQueue.length, syncing, syncQueue]);

  const toggleOfflineMode = useCallback(() => {
    const next = !offlineModeForced;
    setForcedOffline(next);
    setOfflineModeForced(next);
    if (next) {
      toast("Offline Show Mode enabled — deals will queue locally until synced", "info");
    } else {
      toast("Online mode restored", "success");
    }
  }, [offlineModeForced, toast]);

  const enqueueOfflineMutation = useCallback(
    (item: Omit<QueuedMutation, "id" | "createdAt">) => {
      const entry: QueuedMutation = {
        ...item,
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      const next = [...getPendingQueue(), entry];
      savePendingQueue(next);
      setPendingQueue(next);

      // Optimistically update local cached inventory for sell-card so Vault feels instant offline
      if (item.type === "sell-card" && item.cardId) {
        const inv = loadSnapshot<{ cards: any[] }>("inventory");
        if (inv?.cards) {
          const qtySold = Number(item.payload?.quantity_sold || 1);
          const updatedCards = inv.cards
            .map((c) => (c.id === item.cardId ? { ...c, quantity: Number(c.quantity) - qtySold } : c))
            .filter((c) => Number(c.quantity) > 0);
          saveSnapshot("inventory", { cards: updatedCards });
        }
      }

      bumpData();
      return entry;
    },
    [bumpData]
  );

  const updateSettings = useCallback(
    async (patch: Partial<UserProfile>) => {
      const { settings } = await api.updateSettings(patch);
      setUser(settings);
      if (settings.theme) setTheme(settings.theme);
      bumpData();
    },
    [bumpData]
  );

  const toggleTheme = useCallback(() => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    api.updateSettings({ theme: next }).then(({ settings }) => setUser(settings)).catch(() => {});
  }, [theme]);

  const setCurrency = useCallback(
    async (c: "CAD" | "USD") => {
      await updateSettings({ currency: c });
      toast(`Switched display currency to ${c}`, "info");
    },
    [updateSettings, toast]
  );

  const openAuth = useCallback((mode: "signin" | "signup") => {
    setAuthMode(mode);
    setAuthModalOpen(true);
  }, []);

  const signOut = useCallback(async () => {
    setStoredToken(null, "signout");
    const next = await refreshUser();
    bumpData();
    toast(next?.is_demo ? "Switched back to the demo workspace" : "Signed out", "info");
  }, [refreshUser, bumpData, toast]);

  return (
    <AppContext.Provider
      value={{
        user,
        loadingUser,
        activeTab,
        setActiveTab,
        theme,
        toggleTheme,
        currency: user?.currency ?? "CAD",
        usdToCadRate: user?.usd_to_cad_rate ?? 1.38,
        setCurrency,
        updateSettings,
        refreshUser,
        signOut,
        authMode,
        openAuth,
        dataVersion,
        bumpData,
        toast,
        toasts,
        dismissToast,
        authModalOpen,
        setAuthModalOpen,
        quickAddOpen,
        setQuickAddOpen,
        activeShow,
        refreshActiveShow,
        isOffline,
        offlineModeForced,
        toggleOfflineMode,
        pendingQueue,
        enqueueOfflineMutation,
        syncQueue,
        syncing,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
