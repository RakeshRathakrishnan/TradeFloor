import type { PoolConfig } from "pg";

const MIN_SECRET_LENGTH = 32;

/** Fragments that must never be accepted as a live token secret. */
const BANNED_SECRET_SNIPPETS = [
  "tradefloor-v2-secret",
  "cardstock",
  "changeme",
  "change-me",
  "replace-with",
  "dev-only-token-secret",
  "your-secret",
  "placeholder",
];

export function isProduction(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === "production";
}

export function isStrongTokenSecret(secret: string): boolean {
  if (secret.length < MIN_SECRET_LENGTH) return false;
  if (new Set(secret).size < 8) return false;
  const lowered = secret.toLowerCase();
  return !BANNED_SECRET_SNIPPETS.some((snippet) => lowered.includes(snippet));
}

export function isDemoEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = (env.TRADEFLOOR_DEMO ?? "").trim().toLowerCase();
  if (flag === "1" || flag === "true" || flag === "yes" || flag === "on") return true;
  if (flag === "0" || flag === "false" || flag === "no" || flag === "off") return false;
  return !isProduction(env);
}

export function assertProductionConfig(env: NodeJS.ProcessEnv = process.env): void {
  if (!isProduction(env)) return;
  if (!isStrongTokenSecret(env.TRADEFLOOR_TOKEN_SECRET ?? "")) {
    throw new Error(
      "TRADEFLOOR_TOKEN_SECRET must be a random string of at least 32 characters in production. Refusing to start with a missing, short, or placeholder secret."
    );
  }
  if (!env.DATABASE_URL?.trim()) {
    throw new Error("DATABASE_URL is required in production.");
  }
  if (isDemoEnabled(env) && (env.TRADEFLOOR_DEMO_PASSWORD ?? "").length < 8) {
    throw new Error(
      "TRADEFLOOR_DEMO_PASSWORD (at least 8 characters) is required when demo access is enabled in production. Do not put a demo password in source."
    );
  }
}

export function tokenSecret(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.TRADEFLOOR_TOKEN_SECRET ?? "";
  if (configured.toLowerCase().includes("tradefloor-v2-secret")) {
    throw new Error("TRADEFLOOR_TOKEN_SECRET uses a retired value. Generate a new secret.");
  }
  if (isProduction(env)) {
    if (!isStrongTokenSecret(configured)) {
      throw new Error("Refusing to sign tokens without a strong TRADEFLOOR_TOKEN_SECRET.");
    }
    return configured;
  }
  if (configured.length >= 16 && !BANNED_SECRET_SNIPPETS.some((snippet) => configured.toLowerCase().includes(snippet))) {
    return configured;
  }
  // Local development only. assertProductionConfig / tokenSecret reject this whenever NODE_ENV=production.
  return "dev-only-token-secret-not-for-production";
}

export function tokenTtlMs(env: NodeJS.ProcessEnv = process.env): number {
  const seconds = Number(env.TRADEFLOOR_TOKEN_TTL_SECONDS);
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
  const days = Number(env.TRADEFLOOR_TOKEN_TTL_DAYS ?? 30);
  if (!Number.isFinite(days) || days <= 0) return 30 * 24 * 60 * 60 * 1000;
  return days * 24 * 60 * 60 * 1000;
}

export function databaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.DATABASE_URL?.trim();
  if (configured) return configured;
  if (isProduction(env)) {
    throw new Error("DATABASE_URL is required in production.");
  }
  return "postgres://tradefloor:tradefloor@127.0.0.1:5432/tradefloor";
}

export function trustProxySetting(env: NodeJS.ProcessEnv = process.env): false | number {
  const raw = (env.TRUST_PROXY ?? "").trim().toLowerCase();
  if (!raw || raw === "0" || raw === "false" || raw === "off") return false;
  if (raw === "1" || raw === "true" || raw === "on") return 1;
  const hops = Number(raw);
  if (Number.isInteger(hops) && hops > 0) return hops;
  return false;
}

export function extraCorsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.CORS_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function authRateLimitMax(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.AUTH_RATE_LIMIT_MAX ?? 10);
  if (!Number.isFinite(n) || n < 1) return 10;
  return Math.floor(n);
}

function isSupabaseHost(host: string): boolean {
  return host.endsWith(".supabase.co") || host.endsWith(".supabase.com") || host.includes("pooler.supabase");
}

/**
 * Build a node-postgres pool config.
 * Supabase (and any URL with sslmode other than disable) uses TLS.
 * sslmode is stripped from the string so the driver does not apply a second, conflicting SSL policy.
 * Transaction-mode poolers (Supabase port 6543) get a smaller default pool. Named prepared
 * statements are never used, which keeps the pooler happy.
 */
export function buildPoolConfig(connectionString: string, env: NodeJS.ProcessEnv = process.env): PoolConfig {
  let sslmode: string | null = null;
  let host = "";
  let port = "";
  let cleaned = connectionString;
  try {
    const url = new URL(connectionString);
    sslmode = url.searchParams.get("sslmode");
    host = url.hostname;
    port = url.port;
    if (sslmode) {
      url.searchParams.delete("sslmode");
      cleaned = url.toString();
    }
  } catch {
    throw new Error("DATABASE_URL is not a valid Postgres connection string.");
  }

  const supabase = isSupabaseHost(host);
  const pooler = supabase && (host.includes("pooler") || port === "6543");
  const enableSsl = sslmode === "disable" ? false : Boolean(sslmode) || supabase;
  const rejectUnauthorized = env.DATABASE_SSL_REJECT_UNAUTHORIZED === "0" ? false : true;
  const maxRaw = Number(env.DATABASE_POOL_MAX || (pooler ? 8 : 10));
  const max = Number.isFinite(maxRaw) && maxRaw > 0 ? Math.floor(maxRaw) : 10;

  return {
    connectionString: cleaned,
    ssl: enableSsl ? { rejectUnauthorized } : undefined,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  };
}
