import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { isDemoEnabled, tokenSecret, tokenTtlMs } from "./config.js";
import { db } from "./db.js";
import { HttpError } from "./http.js";

const USER_COLUMNS = `id, email, username, vendor_name, currency, usd_to_cad_rate,
  default_cash_pct, default_trade_pct, default_fee_pct, theme, is_demo, created_at`;

export interface AuthUser {
  id: number;
  email: string;
  username: string;
  vendor_name: string;
  currency: "CAD" | "USD";
  usd_to_cad_rate: number;
  default_cash_pct: number;
  default_trade_pct: number;
  default_fee_pct: number;
  theme: "dark" | "light";
  is_demo: number;
  created_at: string;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  authFailure?: "expired" | "invalid";
}

export function signToken(userId: number, ttlMs = tokenTtlMs()): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, iat: Date.now(), exp: Date.now() + ttlMs })
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", tokenSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyToken(token: string): { uid: number } | { error: "expired" | "invalid" } {
  const parts = token.split(".");
  if (parts.length !== 2) return { error: "invalid" };
  const [payload, sig] = parts;
  const expected = crypto.createHmac("sha256", tokenSecret()).update(payload).digest("base64url");
  const actualBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return { error: "invalid" };
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid?: unknown;
      exp?: unknown;
    };
    if (typeof parsed.uid !== "number" || !Number.isInteger(parsed.uid)) return { error: "invalid" };
    if (typeof parsed.exp !== "number") return { error: "invalid" };
    if (Date.now() >= parsed.exp) return { error: "expired" };
    return { uid: parsed.uid };
  } catch {
    return { error: "invalid" };
  }
}

export async function getUserById(id: number): Promise<AuthUser | null> {
  const row = await db().one<AuthUser>(`SELECT ${USER_COLUMNS} FROM tradefloor.users WHERE id = $1`, [id]);
  return row ?? null;
}

export async function getDemoUser(): Promise<AuthUser | null> {
  if (!isDemoEnabled()) return null;
  const row = await db().one<AuthUser>(
    `SELECT ${USER_COLUMNS} FROM tradefloor.users WHERE is_demo = 1 LIMIT 1`
  );
  return row ?? null;
}

export async function attachWorkspaceUser(req: AuthedRequest, _res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (header?.startsWith("Bearer ")) {
      const result = verifyToken(header.slice(7).trim());
      if ("uid" in result) {
        const user = await getUserById(result.uid);
        if (user) {
          req.user = user;
          next();
          return;
        }
      }
      req.authFailure = "error" in result && result.error === "expired" ? "expired" : "invalid";
      next();
      return;
    }
    if (isDemoEnabled()) {
      const demo = await getDemoUser();
      if (demo) req.user = demo;
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function requireUser(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (req.path === "/auth/me") {
    if (req.user) {
      next();
      return;
    }
    if (req.authFailure) {
      res.status(401).json({
        error: "Your session expired. Please sign in.",
        code: "session_expired",
      });
      return;
    }
    res.json({ user: null });
    return;
  }

  if (req.user) {
    next();
    return;
  }

  if (req.authFailure) {
    res.status(401).json({
      error: "Your session expired. Please sign in.",
      code: "session_expired",
    });
    return;
  }

  res.status(401).json({ error: "Sign in required.", code: "unauthenticated" });
}

export function currentUser(req: AuthedRequest): AuthUser {
  if (!req.user) throw new HttpError(401, "Sign in required.");
  return req.user;
}
