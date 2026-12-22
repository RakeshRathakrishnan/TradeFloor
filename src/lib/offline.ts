import type { QueuedMutation } from "../types";

const CACHE_PREFIX = "tradefloor_cache_";
const QUEUE_KEY = "tradefloor_offline_queue";
const OFFLINE_MODE_KEY = "tradefloor_offline_mode";

export function saveSnapshot<T>(key: string, data: T): void {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // ignore quota errors
  }
}

export function clearSnapshots(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(CACHE_PREFIX)) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    // ignore storage restrictions
  }
}

export function loadSnapshot<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.data ?? null;
  } catch {
    return null;
  }
}

export function getPendingQueue(): QueuedMutation[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePendingQueue(queue: QueuedMutation[]): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore
  }
}

export function getForcedOffline(): boolean {
  try {
    return localStorage.getItem(OFFLINE_MODE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setForcedOffline(enabled: boolean): void {
  try {
    localStorage.setItem(OFFLINE_MODE_KEY, enabled ? "1" : "0");
  } catch {
    // ignore
  }
}
