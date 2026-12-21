import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { db, getDemoUserId } from "./db.js";

const TOKEN_SECRET = process.env.TRADEFLOOR_TOKEN_SECRET || process.env.CARDSTOCK_TOKEN_SECRET || "tradefloor-v2-secret-2026";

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
}

export function signToken(userId: number): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString("base64url");
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyToken(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof parsed.uid === "number" ? parsed.uid : null;
  } catch {
    return null;
  }
}

export function getUserById(id: number): AuthUser | null {
  const row = db
    .prepare(
      `SELECT id, email, username, vendor_name, currency, usd_to_cad_rate,
              default_cash_pct, default_trade_pct, default_fee_pct, theme, is_demo, created_at
       FROM users WHERE id = ?`
    )
    .get(id) as AuthUser | undefined;
  return row ?? null;
}

export function attachWorkspaceUser(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    const uid = verifyToken(header.slice(7).trim());
    if (uid) {
      const user = getUserById(uid);
      if (user) {
        req.user = user;
        return next();
      }
    }
  }
  const demoId = getDemoUserId();
  const demoUser = getUserById(demoId);
  if (demoUser) {
    req.user = demoUser;
  }
  next();
}
