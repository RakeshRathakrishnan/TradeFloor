import type {
  CardLookupItem,
  DashboardData,
  InventoryCard,
  SaleRecord,
  ShowSession,
  UserProfile,
} from "../types";
import { clearSnapshots, getForcedOffline, loadSnapshot, savePendingQueue, saveSnapshot } from "./offline";

const TOKEN_KEY = "tradefloor_auth_token";
const HAD_SESSION_KEY = "tradefloor_had_session";

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/** True when the request never reached a definitive application response. */
export function isOfflineFailure(err: unknown): boolean {
  if (err instanceof ApiError) return err.status === 0 || err.status >= 502;
  return err instanceof TypeError;
}

export function apiBaseUrl(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL ?? "").trim();
  return raw.replace(/\/+$/, "");
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

let sessionExpiryNotified = false;

export function setStoredToken(token: string | null, reason: "session" | "expired" | "signout" = "session"): void {
  try {
    const previous = getStoredToken();
    if (token) {
      const hadSession = localStorage.getItem(HAD_SESSION_KEY) === "1";
      const switchingAccounts = Boolean(previous && previous !== token);
      const fromAnonymous = !previous && !hadSession;
      if (switchingAccounts || fromAnonymous) {
        clearSnapshots();
        savePendingQueue([]);
      }
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(HAD_SESSION_KEY, "1");
      sessionExpiryNotified = false;
      return;
    }

    localStorage.removeItem(TOKEN_KEY);
    if (reason === "signout") {
      localStorage.removeItem(HAD_SESSION_KEY);
      clearSnapshots();
      savePendingQueue([]);
    } else if (reason === "expired") {
      clearSnapshots();
    }
  } catch {
    // ignore storage restrictions
  }
}

function notifySessionExpired(): void {
  setStoredToken(null, "expired");
  if (sessionExpiryNotified || typeof window === "undefined") return;
  sessionExpiryNotified = true;
  window.dispatchEvent(new Event("tradefloor:session-expired"));
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl()}/api${path}`, { ...init, headers });
  } catch (err) {
    if (err instanceof TypeError) throw err;
    throw new ApiError(0, "Network request failed.");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = typeof data.error === "string" ? data.error : `Request failed (${res.status})`;
    const code = typeof data.code === "string" ? data.code : undefined;
    const authAttempt = path.startsWith("/auth/signin") || path.startsWith("/auth/signup");
    if (res.status === 401 && token && !authAttempt) notifySessionExpired();
    throw new ApiError(res.status, message, code);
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
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) throw err;
    const cached = loadSnapshot<T>(cacheKey);
    if (cached) return cached;
    throw err;
  }
}

export async function downloadCsv(type: "inventory" | "sales"): Promise<void> {
  const token = getStoredToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${apiBaseUrl()}/api/export/csv?type=${type}`, { headers });
  if (res.status === 401 && token) {
    notifySessionExpired();
    throw new ApiError(401, "Your session expired. Please sign in.", "session_expired");
  }
  if (!res.ok) throw new ApiError(res.status, "Could not export CSV.");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = type === "sales" ? "tradefloor-sales.csv" : "tradefloor-inventory.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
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

  downloadCsv,
};
