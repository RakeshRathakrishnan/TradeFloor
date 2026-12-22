import type {
  CardLookupItem,
  DashboardData,
  InventoryCard,
  SaleRecord,
  ShowSession,
  UserProfile,
} from "../types";
import { getForcedOffline, loadSnapshot, saveSnapshot } from "./offline";

const TOKEN_KEY = "tradefloor_auth_token";

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage restrictions
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`/api${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

async function cachedGet<T>(cacheKey: string, path: string): Promise<T> {
  const offline = (typeof navigator !== "undefined" && !navigator.onLine) || getForcedOffline();
  if (offline) {
    const cached = loadSnapshot<T>(cacheKey);
    if (cached) return cached;
  }
  try {
    const fresh = await request<T>(path);
    saveSnapshot(cacheKey, fresh);
    return fresh;
  } catch (err) {
    const cached = loadSnapshot<T>(cacheKey);
    if (cached) return cached;
    throw err;
  }
}

export const api = {
  getMe: () => cachedGet<{ user: UserProfile | null }>("me", "/auth/me"),
  signIn: (payload: { email: string; password: string }) =>
    request<{ token: string; user: UserProfile }>("/auth/signin", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  signUp: (payload: { email: string; password: string; username: string; vendorName: string }) =>
    request<{ token: string; user: UserProfile }>("/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteAccount: () => request<{ deleted: boolean; resetDemo?: boolean; message: string }>("/auth/account", { method: "DELETE" }),

  getDashboard: () => cachedGet<DashboardData>("dashboard", "/dashboard"),

  getInventory: () => cachedGet<{ cards: InventoryCard[] }>("inventory", "/inventory"),
  createCard: (payload: Partial<InventoryCard>) =>
    request<{ card: InventoryCard }>("/inventory", { method: "POST", body: JSON.stringify(payload) }),
  updateCard: (id: number, payload: Partial<InventoryCard>) =>
    request<{ card: InventoryCard }>(`/inventory/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteCard: (id: number) => request<{ deleted: boolean }>(`/inventory/${id}`, { method: "DELETE" }),
  sellCard: (
    id: number,
    payload: {
      quantity_sold: number;
      gross_price_per_card: number;
      fees: number;
      channel: string;
      show_event: string;
      show_session_id?: number | null;
      payment_method?: string;
      buyer_name: string;
      notes: string;
    }
  ) => request<{ sale: SaleRecord; remainingQuantity: number }>(`/inventory/${id}/sell`, { method: "POST", body: JSON.stringify(payload) }),

  getSales: () => cachedGet<{ sales: SaleRecord[] }>("sales", "/sales"),
  createSale: (payload: Partial<SaleRecord>) =>
    request<{ sale: SaleRecord }>("/sales", { method: "POST", body: JSON.stringify(payload) }),
  deleteSale: (id: number) => request<{ deleted: boolean }>(`/sales/${id}`, { method: "DELETE" }),

  getShows: () => cachedGet<{ shows: ShowSession[]; activeShow: ShowSession | null }>("shows", "/shows"),
  createShow: (payload: {
    name: string;
    location: string;
    start_date: string;
    end_date: string;
    table_fee: number;
    notes?: string;
    is_active?: boolean;
  }) => request<{ show: ShowSession }>("/shows", { method: "POST", body: JSON.stringify(payload) }),
  updateShow: (id: number, payload: Partial<ShowSession>) =>
    request<{ show: ShowSession }>(`/shows/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  activateShow: (id: number) => request<{ show: ShowSession }>(`/shows/${id}/activate`, { method: "POST" }),
  addShowExpense: (showId: number, payload: { category: string; description: string; amount: number }) =>
    request<{ expense: any; show: ShowSession }>(`/shows/${showId}/expenses`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteShowExpense: (showId: number, expenseId: number) =>
    request<{ deleted: boolean; show: ShowSession | null }>(`/shows/${showId}/expenses/${expenseId}`, {
      method: "DELETE",
    }),

  closeDeal: (payload: {
    tradeIns: any[];
    outgoing: any[];
    cashBuyPct: number;
    tradeInPct: number;
    channel: string;
    showEvent: string;
    showSessionId?: number | null;
    paymentMethod?: string;
    customerName: string;
    notes: string;
  }) =>
    request<{ receiptCode: string; addedCards: InventoryCard[]; loggedSales: SaleRecord[]; closedAt: string }>("/deal-desk/close", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  lookupCards: (game: string, q: string, number?: string) => {
    const params = new URLSearchParams({ game, q });
    if (number) params.set("number", number);
    return request<{ results: CardLookupItem[] }>(`/lookup?${params.toString()}`);
  },

  updateSettings: (payload: Partial<UserProfile>) =>
    request<{ settings: UserProfile }>("/settings", { method: "PUT", body: JSON.stringify(payload) }),
};
