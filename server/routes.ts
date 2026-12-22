import { Router, type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { authRateLimitMax } from "./config.js";
import { checkDatabase, db, withTransaction, type Sql } from "./db.js";
import { attachWorkspaceUser, currentUser, getUserById, requireUser, signToken, type AuthedRequest } from "./auth.js";
import { HttpError, isUniqueViolation } from "./http.js";
import { lookupCards } from "./lookup.js";
import { hashPassword, verifyPassword } from "./passwords.js";

const IMAGE_PROXY_HOSTS = new Set([
  "en.onepiece-cardgame.com",
  "optcgapi.com",
  "www.optcgapi.com",
  "images.pokemontcg.io",
]);
const imageCache = new Map<string, { type: string; buf: Buffer }>();
const MAX_IMAGE_BYTES = 5_000_000;

function ah(fn: (req: AuthedRequest, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthedRequest, res)).catch(next);
  };
}

function num(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function int(value: unknown, fallback: number, min = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.round(n));
}

function routeId(value: unknown): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function text(value: unknown, fallback = ""): string {
  if (value === undefined || value === null) return fallback;
  return String(value);
}

function receiptCode(digits: number): string {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits - min;
  return `TF-${min + Math.floor(Math.random() * max)}`;
}

async function getActiveShowForUser(sql: Sql, userId: number): Promise<{ id: number; name: string } | undefined> {
  return sql.one<{ id: number; name: string }>(
    "SELECT id, name FROM tradefloor.show_sessions WHERE user_id = $1 AND is_active = 1 LIMIT 1",
    [userId]
  );
}

async function resolveShow(
  sql: Sql,
  userId: number,
  channel: string,
  requestedId: unknown,
  requestedEvent: string,
  fallbackEvent: string
): Promise<{ id: number | null; event: string }> {
  const explicit = routeId(requestedId);
  if (explicit) {
    const show = await sql.one<{ id: number; name: string }>(
      "SELECT id, name FROM tradefloor.show_sessions WHERE id = $1 AND user_id = $2",
      [explicit, userId]
    );
    if (!show) throw new HttpError(400, "Show session not found.");
    return { id: show.id, event: requestedEvent || show.name };
  }
  if (channel === "Card Show") {
    const active = await getActiveShowForUser(sql, userId);
    if (active) return { id: active.id, event: requestedEvent || active.name };
  }
  return { id: null, event: requestedEvent || fallbackEvent };
}

async function lockUserShows(sql: Sql, userId: number): Promise<void> {
  await sql.exec("SELECT id FROM tradefloor.show_sessions WHERE user_id = $1 ORDER BY id FOR UPDATE", [userId]);
}

async function enrichShowSession(show: any, userId: number) {
  if (!show || Number(show.user_id) !== userId) {
    throw new HttpError(404, "Show session not found.");
  }
  const sql = db();
  const expenses = await sql.many(
    "SELECT * FROM tradefloor.show_expenses WHERE show_id = $1 AND user_id = $2 ORDER BY id DESC",
    [show.id, userId]
  );
  const sales = await sql.many(
    "SELECT * FROM tradefloor.sales WHERE user_id = $1 AND show_session_id = $2 ORDER BY sale_date DESC",
    [userId, show.id]
  );

  const extraExpenses = expenses.reduce((sum: number, expense: any) => sum + Number(expense.amount || 0), 0);
  const totalExpenses = Number(show.table_fee || 0) + extraExpenses;

  let grossSales = 0;
  let totalCost = 0;
  let totalFees = 0;
  const paymentSplits: Record<string, number> = {
    Cash: 0,
    "e-Transfer": 0,
    Card: 0,
    PayPal: 0,
    Trade: 0,
  };

  for (const sale of sales) {
    const qty = Number(sale.quantity_sold || 1);
    const gross = Number(sale.gross_price_per_card || 0) * qty;
    const cost = Number(sale.cost_basis_per_card || 0) * qty;
    const fees = Number(sale.fees || 0);
    grossSales += gross;
    totalCost += cost;
    totalFees += fees;
    const method = String(sale.payment_method || "Cash");
    paymentSplits[method] = Number(((paymentSplits[method] || 0) + gross).toFixed(2));
  }

  const grossProfit = grossSales - totalCost - totalFees;
  const trueNetProfit = grossProfit - totalExpenses;
  const breakEvenPct = totalExpenses > 0 ? Math.min(100, Math.max(0, (grossProfit / totalExpenses) * 100)) : 100;

  return {
    ...show,
    expenses,
    extraExpenses: Number(extraExpenses.toFixed(2)),
    totalExpenses: Number(totalExpenses.toFixed(2)),
    grossSales: Number(grossSales.toFixed(2)),
    grossProfit: Number(grossProfit.toFixed(2)),
    trueNetProfit: Number(trueNetProfit.toFixed(2)),
    breakEvenPct: Number(breakEvenPct.toFixed(1)),
    dealsCount: sales.length,
    paymentSplits,
  };
}

async function loadOwnedShow(id: number, userId: number) {
  return db().one("SELECT * FROM tradefloor.show_sessions WHERE id = $1 AND user_id = $2", [id, userId]);
}

export function createApiRouter(): Router {
  const router = Router();
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: authRateLimitMax(),
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many attempts. Please try again later." },
    // Clients may send X-Forwarded-For even when this process is not behind a proxy.
    // req.ip ignores that header unless TRUST_PROXY is enabled, so the check would only add noise.
    validate: { xForwardedForHeader: false },
  });

  router.get("/health", ah(async (_req, res) => {
    const up = await checkDatabase();
    res.setHeader("Cache-Control", "no-store");
    if (!up) {
      res.status(503).json({ ok: false, service: "TradeFloor Vendor OS", version: "2.0.0", db: "down" });
      return;
    }
    res.json({ ok: true, service: "TradeFloor Vendor OS", version: "2.0.0", db: "up" });
  }));

  router.get("/img", ah(async (req, res) => {
    const raw = String(req.query.u || "");
    let target: URL;
    try {
      target = new URL(raw);
    } catch {
      res.status(400).json({ error: "Invalid image URL." });
      return;
    }
    if (target.protocol !== "https:" || !IMAGE_PROXY_HOSTS.has(target.hostname)) {
      res.status(403).json({ error: "Image host not allowed." });
      return;
    }
    const key = target.toString();
    const cached = imageCache.get(key);
    if (cached) {
      res.setHeader("Content-Type", cached.type);
      res.setHeader("Cache-Control", "public, max-age=604800");
      res.send(cached.buf);
      return;
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const upstream = await fetch(key, {
        signal: controller.signal,
        redirect: "manual",
        headers: { "User-Agent": "Mozilla/5.0 TradeFloor" },
      });
      clearTimeout(timer);
      if (upstream.status >= 300 && upstream.status < 400) {
        res.status(502).end();
        return;
      }
      const type = upstream.headers.get("content-type") || "";
      if (!upstream.ok || !type.startsWith("image/")) {
        res.status(404).end();
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > MAX_IMAGE_BYTES) {
        res.status(502).end();
        return;
      }
      if (imageCache.size > 300) imageCache.clear();
      imageCache.set(key, { type, buf });
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", "public, max-age=604800");
      res.send(buf);
    } catch {
      res.status(502).end();
    }
  }));

  router.post("/auth/signup", authLimiter, ah(async (req, res) => {
    const { email, password, username, vendorName } = req.body ?? {};
    const normEmail = text(email).trim().toLowerCase();
    const normPass = text(password);
    if (!normEmail || !normEmail.includes("@")) {
      throw new HttpError(400, "Please enter a valid email address.");
    }
    if (normPass.length < 6) {
      throw new HttpError(400, "Password must be at least 6 characters.");
    }

    const existing = await db().one("SELECT id FROM tradefloor.users WHERE email = $1", [normEmail]);
    if (existing) throw new HttpError(409, "An account with that email already exists.");

    const cleanUser = text(username, normEmail.split("@")[0]).trim() || normEmail.split("@")[0];
    const cleanVendor = text(vendorName, `${cleanUser}'s Card Desk`).trim() || `${cleanUser}'s Card Desk`;

    let userId: number;
    try {
      const inserted = await db().one<{ id: number }>(
        `INSERT INTO tradefloor.users (email, username, vendor_name, password_hash, is_demo, theme)
         VALUES ($1, $2, $3, $4, 0, 'light')
         RETURNING id`,
        [normEmail, cleanUser, cleanVendor, hashPassword(normPass)]
      );
      if (!inserted) throw new HttpError(500, "Could not create the account.");
      userId = inserted.id;
    } catch (err) {
      if (isUniqueViolation(err)) throw new HttpError(409, "An account with that email already exists.");
      throw err;
    }

    const user = await getUserById(userId);
    res.status(201).json({ token: signToken(userId), user });
  }));

  router.post("/auth/signin", authLimiter, ah(async (req, res) => {
    const normEmail = text(req.body?.email).trim().toLowerCase();
    const normPass = text(req.body?.password);
    const row = await db().one<{ id: number; password_hash: string }>(
      "SELECT id, password_hash FROM tradefloor.users WHERE email = $1",
      [normEmail]
    );
    if (!row || !verifyPassword(normPass, row.password_hash)) {
      throw new HttpError(401, "Invalid email or password.");
    }
    const user = await getUserById(row.id);
    res.json({ token: signToken(row.id), user });
  }));

  router.use(attachWorkspaceUser);
  router.use(requireUser);

  router.get("/auth/me", ah(async (req, res) => {
    res.json({ user: currentUser(req) });
  }));

  router.delete("/auth/account", ah(async (req, res) => {
    const user = currentUser(req);
    if (user.is_demo === 1) {
      await withTransaction(async (tx) => {
        await tx.exec("DELETE FROM tradefloor.show_sessions WHERE user_id = $1", [user.id]);
        await tx.exec("DELETE FROM tradefloor.sales WHERE user_id = $1", [user.id]);
        await tx.exec("DELETE FROM tradefloor.cards WHERE user_id = $1", [user.id]);
      });
      res.json({
        deleted: true,
        resetDemo: true,
        message: "Demo workspace inventory, sales, and shows cleared.",
      });
      return;
    }

    await db().exec("DELETE FROM tradefloor.users WHERE id = $1", [user.id]);
    res.json({ deleted: true, message: "Account and all associated vendor data permanently deleted." });
  }));

  router.get("/settings", ah(async (req, res) => {
    res.json({ settings: currentUser(req) });
  }));

  router.put("/settings", ah(async (req, res) => {
    const user = currentUser(req);
    const body = req.body ?? {};
    const nextCurrency = body.currency === "USD" ? "USD" : body.currency === "CAD" ? "CAD" : user.currency;
    const nextTheme = body.theme === "light" ? "light" : body.theme === "dark" ? "dark" : user.theme;
    const vendorName = body.vendor_name ? text(body.vendor_name).trim() : user.vendor_name;
    const rate = num(body.usd_to_cad_rate, 0) > 0 ? num(body.usd_to_cad_rate, user.usd_to_cad_rate) : user.usd_to_cad_rate;
    const cashPct = num(body.default_cash_pct, 0) > 0 ? num(body.default_cash_pct, user.default_cash_pct) : user.default_cash_pct;
    const tradePct = num(body.default_trade_pct, 0) > 0 ? num(body.default_trade_pct, user.default_trade_pct) : user.default_trade_pct;
    const feePct = num(body.default_fee_pct, -1) >= 0 ? num(body.default_fee_pct, user.default_fee_pct) : user.default_fee_pct;

    await db().exec(
      `UPDATE tradefloor.users SET
        vendor_name = $1, currency = $2, usd_to_cad_rate = $3,
        default_cash_pct = $4, default_trade_pct = $5, default_fee_pct = $6, theme = $7
       WHERE id = $8`,
      [vendorName, nextCurrency, rate, cashPct, tradePct, feePct, nextTheme, user.id]
    );
    res.json({ settings: await getUserById(user.id) });
  }));

  router.get("/dashboard", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const cards = await db().many("SELECT * FROM tradefloor.cards WHERE user_id = $1", [userId]);
    const sales = await db().many(
      "SELECT * FROM tradefloor.sales WHERE user_id = $1 ORDER BY sale_date DESC",
      [userId]
    );

    let totalUnits = 0;
    let totalCostBasis = 0;
    let portfolioMarketValue = 0;
    let totalAskingValue = 0;
    let gradedUnits = 0;
    let rawUnits = 0;
    let gradedValue = 0;
    let rawValue = 0;
    const gameMap = new Map<string, { game: string; units: number; marketValue: number }>();

    for (const card of cards) {
      const qty = Number(card.quantity || 0);
      if (qty <= 0) continue;
      const cost = Number(card.cost_basis || 0) * qty;
      const market = Number(card.market_value || 0) * qty;
      const ask = Number(card.asking_price || card.market_value || 0) * qty;
      totalUnits += qty;
      totalCostBasis += cost;
      portfolioMarketValue += market;
      totalAskingValue += ask;
      if (card.is_graded) {
        gradedUnits += qty;
        gradedValue += market;
      } else {
        rawUnits += qty;
        rawValue += market;
      }
      const game = String(card.game || "Other");
      const prev = gameMap.get(game) || { game, units: 0, marketValue: 0 };
      prev.units += qty;
      prev.marketValue += market;
      gameMap.set(game, prev);
    }

    let totalGrossRevenue = 0;
    let totalSalesCost = 0;
    let totalFees = 0;
    let unitsSold = 0;
    for (const sale of sales) {
      const qty = Number(sale.quantity_sold || 1);
      const gross = Number(sale.gross_price_per_card || 0) * qty;
      const cost = Number(sale.cost_basis_per_card || 0) * qty;
      const fees = Number(sale.fees || 0);
      totalGrossRevenue += gross;
      totalSalesCost += cost;
      totalFees += fees;
      unitsSold += qty;
    }

    const unrealizedPnl = portfolioMarketValue - totalCostBasis;
    const realizedPnl = totalGrossRevenue - totalSalesCost - totalFees;
    const avgMarginPct = totalGrossRevenue > 0 ? (realizedPnl / totalGrossRevenue) * 100 : 0;
    const portfolioRoiPct = totalCostBasis > 0 ? (unrealizedPnl / totalCostBasis) * 100 : 0;

    const today = new Date();
    const seriesMap = new Map<string, { date: string; label: string; revenue: number; profit: number }>();
    for (let i = 29; i >= 0; i--) {
      const day = new Date(today);
      day.setDate(today.getDate() - i);
      const key = day.toISOString().slice(0, 10);
      const label = day.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      seriesMap.set(key, { date: key, label, revenue: 0, profit: 0 });
    }

    for (const sale of sales) {
      const key = String(sale.sale_date || "").slice(0, 10);
      const bucket = seriesMap.get(key);
      if (!bucket) continue;
      const qty = Number(sale.quantity_sold || 1);
      const revenue = Number(sale.gross_price_per_card || 0) * qty;
      const cost = Number(sale.cost_basis_per_card || 0) * qty;
      const fees = Number(sale.fees || 0);
      bucket.revenue = Number((bucket.revenue + revenue).toFixed(2));
      bucket.profit = Number((bucket.profit + (revenue - cost - fees)).toFixed(2));
    }

    let cumRev = 0;
    let cumProfit = 0;
    const chartSeries = Array.from(seriesMap.values()).map((point) => {
      cumRev = Number((cumRev + point.revenue).toFixed(2));
      cumProfit = Number((cumProfit + point.profit).toFixed(2));
      return { ...point, cumulativeRevenue: cumRev, cumulativeProfit: cumProfit };
    });

    const recentActivity = sales.slice(0, 6).map((sale) => {
      const qty = Number(sale.quantity_sold || 1);
      const gross = Number(sale.gross_price_per_card || 0) * qty;
      const netProfit = gross - Number(sale.cost_basis_per_card || 0) * qty - Number(sale.fees || 0);
      return {
        id: sale.id,
        cardName: sale.card_name,
        game: sale.game,
        gradingCompany: sale.grading_company,
        grade: sale.grade,
        channel: sale.channel,
        showEvent: sale.show_event,
        gross,
        netProfit,
        saleDate: sale.sale_date,
        receiptCode: sale.receipt_code,
      };
    });

    res.json({
      kpis: {
        totalUnits,
        uniqueListings: cards.length,
        portfolioMarketValue: Number(portfolioMarketValue.toFixed(2)),
        totalCostBasis: Number(totalCostBasis.toFixed(2)),
        totalAskingValue: Number(totalAskingValue.toFixed(2)),
        unrealizedPnl: Number(unrealizedPnl.toFixed(2)),
        portfolioRoiPct: Number(portfolioRoiPct.toFixed(1)),
        totalGrossRevenue: Number(totalGrossRevenue.toFixed(2)),
        realizedPnl: Number(realizedPnl.toFixed(2)),
        avgMarginPct: Number(avgMarginPct.toFixed(1)),
        unitsSold,
      },
      breakdown: {
        byGame: Array.from(gameMap.values()).sort((a, b) => b.marketValue - a.marketValue),
        gradedVsRaw: {
          gradedUnits,
          rawUnits,
          gradedValue: Number(gradedValue.toFixed(2)),
          rawValue: Number(rawValue.toFixed(2)),
        },
      },
      chartSeries,
      recentActivity,
    });
  }));

  router.get("/inventory", ah(async (req, res) => {
    const cards = await db().many(
      "SELECT * FROM tradefloor.cards WHERE user_id = $1 ORDER BY is_favorite DESC, market_value DESC, id DESC",
      [currentUser(req).id]
    );
    res.json({ cards });
  }));

  router.post("/inventory", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const body = req.body ?? {};
    if (!text(body.name).trim()) throw new HttpError(400, "Card name is required.");
    const isGraded = body.is_graded || (body.grading_company && body.grading_company !== "Raw") ? 1 : 0;
    const created = await db().one(
      `INSERT INTO tradefloor.cards (
        user_id, name, game, set_name, card_number, rarity, condition, is_graded,
        grading_company, grade, cert_number, quantity, cost_basis, market_value,
        asking_price, location_tag, image_url, external_card_id, purchase_source, notes, is_favorite
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9, $10, $11, $12, $13, $14,
        $15, $16, $17, $18, $19, $20, $21
      ) RETURNING *`,
      [
        userId,
        text(body.name).trim(),
        text(body.game, "Pokémon"),
        text(body.set_name),
        text(body.card_number),
        text(body.rarity, "Rare"),
        text(body.condition, "NM"),
        isGraded,
        isGraded ? text(body.grading_company, "PSA") : "Raw",
        isGraded ? text(body.grade, "10") : "",
        text(body.cert_number),
        int(body.quantity, 1, 1),
        num(body.cost_basis, 0),
        num(body.market_value, 0),
        num(body.asking_price, num(body.market_value, 0)),
        text(body.location_tag, "Display Case A"),
        text(body.image_url),
        text(body.external_card_id),
        text(body.purchase_source, "Card Show"),
        text(body.notes),
        body.is_favorite ? 1 : 0,
      ]
    );
    res.status(201).json({ card: created });
  }));

  router.put("/inventory/:id", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const id = routeId(req.params.id);
    if (!id) throw new HttpError(404, "Card not found.");
    const existing = await db().one("SELECT * FROM tradefloor.cards WHERE id = $1 AND user_id = $2", [id, userId]);
    if (!existing) throw new HttpError(404, "Card not found.");

    const body = req.body ?? {};
    const isGraded =
      body.is_graded !== undefined
        ? body.is_graded ? 1 : 0
        : body.grading_company !== undefined
          ? body.grading_company !== "Raw" ? 1 : 0
          : existing.is_graded;

    const updated = await db().one(
      `UPDATE tradefloor.cards SET
        name = $1, game = $2, set_name = $3, card_number = $4, rarity = $5, condition = $6,
        is_graded = $7, grading_company = $8, grade = $9, cert_number = $10, quantity = $11,
        cost_basis = $12, market_value = $13, asking_price = $14, location_tag = $15,
        image_url = $16, purchase_source = $17, notes = $18, is_favorite = $19, updated_at = now()
       WHERE id = $20 AND user_id = $21
       RETURNING *`,
      [
        body.name !== undefined ? text(body.name).trim() : existing.name,
        body.game !== undefined ? text(body.game) : existing.game,
        body.set_name !== undefined ? text(body.set_name) : existing.set_name,
        body.card_number !== undefined ? text(body.card_number) : existing.card_number,
        body.rarity !== undefined ? text(body.rarity) : existing.rarity,
        body.condition !== undefined ? text(body.condition) : existing.condition,
        isGraded,
        isGraded ? text(body.grading_company ?? existing.grading_company ?? "PSA") : "Raw",
        isGraded ? text(body.grade ?? existing.grade ?? "10") : "",
        body.cert_number !== undefined ? text(body.cert_number) : existing.cert_number,
        body.quantity !== undefined ? int(body.quantity, existing.quantity, 0) : existing.quantity,
        body.cost_basis !== undefined ? num(body.cost_basis, existing.cost_basis) : existing.cost_basis,
        body.market_value !== undefined ? num(body.market_value, existing.market_value) : existing.market_value,
        body.asking_price !== undefined ? num(body.asking_price, existing.asking_price) : existing.asking_price,
        body.location_tag !== undefined ? text(body.location_tag) : existing.location_tag,
        body.image_url !== undefined ? text(body.image_url) : existing.image_url,
        body.purchase_source !== undefined ? text(body.purchase_source) : existing.purchase_source,
        body.notes !== undefined ? text(body.notes) : existing.notes,
        body.is_favorite !== undefined ? (body.is_favorite ? 1 : 0) : existing.is_favorite,
        id,
        userId,
      ]
    );
    res.json({ card: updated });
  }));

  router.delete("/inventory/:id", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const id = routeId(req.params.id);
    if (!id) throw new HttpError(404, "Card not found.");
    const removed = await db().exec("DELETE FROM tradefloor.cards WHERE id = $1 AND user_id = $2", [id, userId]);
    if (removed === 0) throw new HttpError(404, "Card not found.");
    res.json({ deleted: true });
  }));

  router.post("/inventory/:id/sell", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const id = routeId(req.params.id);
    if (!id) throw new HttpError(404, "Card not found.");
    const body = req.body ?? {};

    const result = await withTransaction(async (tx) => {
      const card = await tx.one("SELECT * FROM tradefloor.cards WHERE id = $1 AND user_id = $2 FOR UPDATE", [id, userId]);
      if (!card) throw new HttpError(404, "Card not found.");
      if (Number(card.quantity) <= 0) throw new HttpError(409, "This card is no longer in stock.");

      const qty = Math.min(Number(card.quantity || 1), int(body.quantity_sold, 1, 1));
      const grossPerCard = num(body.gross_price_per_card, num(card.asking_price, num(card.market_value, 0)));
      const fees = num(body.fees, 0);
      const channel = text(body.channel, "Card Show");
      const show = await resolveShow(tx, userId, channel, body.show_session_id, text(body.show_event), "");
      const paymentMethod = text(body.payment_method, "Cash");
      const buyerName = text(body.buyer_name, "Walk-up Buyer");
      const notes = text(body.notes);
      const code = receiptCode(4);
      const remaining = Number(card.quantity) - qty;

      if (remaining <= 0) {
        await tx.exec("DELETE FROM tradefloor.cards WHERE id = $1 AND user_id = $2", [id, userId]);
      } else {
        await tx.exec(
          "UPDATE tradefloor.cards SET quantity = $1, updated_at = now() WHERE id = $2 AND user_id = $3",
          [remaining, id, userId]
        );
      }

      const sale = await tx.one(
        `INSERT INTO tradefloor.sales (
          user_id, card_id, card_name, game, set_name, card_number, grading_company, grade,
          quantity_sold, cost_basis_per_card, gross_price_per_card, fees, channel,
          show_event, buyer_name, deal_type, receipt_code, notes, payment_method, show_session_id
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8,
          $9, $10, $11, $12, $13,
          $14, $15, 'Sale', $16, $17, $18, $19
        ) RETURNING *`,
        [
          userId,
          remaining > 0 ? id : null,
          card.name,
          card.game,
          card.set_name,
          card.card_number,
          card.grading_company,
          card.grade,
          qty,
          Number(card.cost_basis || 0),
          grossPerCard,
          fees,
          channel,
          show.event,
          buyerName,
          code,
          notes,
          paymentMethod,
          show.id,
        ]
      );
      return { sale, remainingQuantity: Math.max(0, remaining) };
    });

    res.status(201).json(result);
  }));

  router.get("/sales", ah(async (req, res) => {
    const sales = await db().many(
      "SELECT * FROM tradefloor.sales WHERE user_id = $1 ORDER BY sale_date DESC, id DESC",
      [currentUser(req).id]
    );
    res.json({ sales });
  }));

  router.post("/sales", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const body = req.body ?? {};
    if (!text(body.card_name).trim()) throw new HttpError(400, "Card name is required.");
    const sale = await db().one(
      `INSERT INTO tradefloor.sales (
        user_id, card_name, game, set_name, card_number, grading_company, grade,
        quantity_sold, cost_basis_per_card, gross_price_per_card, fees, channel,
        show_event, buyer_name, deal_type, receipt_code, notes
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12,
        $13, $14, 'Sale', $15, $16
      ) RETURNING *`,
      [
        userId,
        text(body.card_name).trim(),
        text(body.game, "Pokémon"),
        text(body.set_name),
        text(body.card_number),
        text(body.grading_company, "Raw"),
        text(body.grade),
        int(body.quantity_sold, 1, 1),
        num(body.cost_basis_per_card, 0),
        num(body.gross_price_per_card, 0),
        num(body.fees, 0),
        text(body.channel, "Card Show"),
        text(body.show_event),
        text(body.buyer_name),
        receiptCode(4),
        text(body.notes),
      ]
    );
    res.status(201).json({ sale });
  }));

  router.delete("/sales/:id", ah(async (req, res) => {
    const id = routeId(req.params.id);
    if (!id) throw new HttpError(404, "Sale not found.");
    const removed = await db().exec("DELETE FROM tradefloor.sales WHERE id = $1 AND user_id = $2", [
      id,
      currentUser(req).id,
    ]);
    if (removed === 0) throw new HttpError(404, "Sale not found.");
    res.json({ deleted: true });
  }));

  router.post("/deal-desk/close", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const body = req.body ?? {};
    const tradeIns = Array.isArray(body.tradeIns) ? body.tradeIns : [];
    const outgoing = Array.isArray(body.outgoing) ? body.outgoing : [];
    if (tradeIns.length === 0 && outgoing.length === 0) {
      throw new HttpError(400, "Add at least one incoming or outgoing card to close a deal.");
    }

    const channel = text(body.channel, "Card Show");
    const customerName = text(body.customerName, "Walk-up Collector");
    const notes = text(body.notes);
    const cashBuyPct = num(body.cashBuyPct, 70);
    const tradeInPct = num(body.tradeInPct, 80);
    const code = receiptCode(5);
    const effectivePct = outgoing.length > 0 ? tradeInPct : cashBuyPct;
    const resolvedPayment = text(
      body.paymentMethod,
      tradeIns.length > 0 && outgoing.length > 0 ? "Trade" : "Cash"
    );

    const result = await withTransaction(async (tx) => {
      const show = await resolveShow(tx, userId, channel, body.showSessionId, text(body.showEvent), "Card Show Table");
      const lockIds: number[] = [];
      for (const item of outgoing) {
        const id = routeId(item?.inventoryCardId);
        if (id !== null && !lockIds.includes(id)) lockIds.push(id);
      }
      lockIds.sort((a, b) => a - b);
      for (const lockId of lockIds) {
        const locked = await tx.one(
          "SELECT id FROM tradefloor.cards WHERE id = $1 AND user_id = $2 FOR UPDATE",
          [lockId, userId]
        );
        if (!locked) throw new HttpError(409, "An outgoing card is no longer in your vault.");
      }

      const addedCards: any[] = [];
      for (const item of tradeIns) {
        const market = num(item.marketValue, 0);
        const qty = int(item.quantity, 1, 1);
        const costBasis = Number(((market * effectivePct) / 100).toFixed(2));
        const isGraded = item.gradingCompany && item.gradingCompany !== "Raw" ? 1 : 0;
        const card = await tx.one(
          `INSERT INTO tradefloor.cards (
            user_id, name, game, set_name, card_number, rarity, condition, is_graded,
            grading_company, grade, cert_number, quantity, cost_basis, market_value,
            asking_price, location_tag, image_url, purchase_source, notes
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8,
            $9, $10, $11, $12, $13, $14,
            $15, 'Deal Desk Intake', $16, $17, $18
          ) RETURNING *`,
          [
            userId,
            text(item.name, "Trade-In Card"),
            text(item.game, "Pokémon"),
            text(item.setName),
            text(item.cardNumber),
            text(item.rarity, "Rare"),
            text(item.condition, "NM"),
            isGraded,
            isGraded ? text(item.gradingCompany) : "Raw",
            isGraded ? text(item.grade, "10") : "",
            text(item.certNumber),
            qty,
            costBasis,
            market,
            Number((market * 1.05).toFixed(2)),
            text(item.imageUrl),
            `Deal Desk (${code})`,
            notes || `Acquired at ${effectivePct}% of market from ${customerName}`,
          ]
        );
        addedCards.push(card);
      }

      const loggedSales: any[] = [];
      for (const out of outgoing) {
        const qty = int(out.quantity, 1, 1);
        let costBasis = num(out.costBasis, 0);
        let invCard: any = null;
        const inventoryCardId = routeId(out.inventoryCardId);
        if (inventoryCardId) {
          invCard = await tx.one(
            "SELECT * FROM tradefloor.cards WHERE id = $1 AND user_id = $2",
            [inventoryCardId, userId]
          );
          if (!invCard) throw new HttpError(409, "An outgoing card is no longer in your vault.");
          if (qty > Number(invCard.quantity || 0)) {
            throw new HttpError(409, `Not enough copies of "${invCard.name}" to close this deal.`);
          }
          costBasis = Number(invCard.cost_basis || 0);
          const remaining = Number(invCard.quantity || 1) - qty;
          if (remaining <= 0) {
            await tx.exec("DELETE FROM tradefloor.cards WHERE id = $1 AND user_id = $2", [invCard.id, userId]);
          } else {
            await tx.exec(
              "UPDATE tradefloor.cards SET quantity = $1, updated_at = now() WHERE id = $2 AND user_id = $3",
              [remaining, invCard.id, userId]
            );
          }
        }

        const salePrice = num(out.askingPrice, num(out.marketValue, 0));
        const sale = await tx.one(
          `INSERT INTO tradefloor.sales (
            user_id, card_id, card_name, game, set_name, card_number, grading_company, grade,
            quantity_sold, cost_basis_per_card, gross_price_per_card, fees, channel,
            show_event, buyer_name, deal_type, receipt_code, notes, payment_method, show_session_id
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8,
            $9, $10, $11, 0, $12,
            $13, $14, $15, $16, $17, $18, $19
          ) RETURNING *`,
          [
            userId,
            invCard && Number(invCard.quantity) > qty ? invCard.id : null,
            text(out.name, invCard?.name || "Outgoing Card"),
            text(out.game, invCard?.game || "Pokémon"),
            text(out.setName, invCard?.set_name || ""),
            text(out.cardNumber, invCard?.card_number || ""),
            text(out.gradingCompany, invCard?.grading_company || "Raw"),
            text(out.grade, invCard?.grade || ""),
            qty,
            costBasis,
            salePrice,
            channel,
            show.event,
            customerName,
            tradeIns.length > 0 ? "Trade + Cash" : "Sale",
            code,
            notes || `Closed via Deal Desk (${code})`,
            resolvedPayment,
            show.id,
          ]
        );
        loggedSales.push(sale);
      }

      return { receiptCode: code, addedCards, loggedSales, closedAt: new Date().toISOString() };
    });

    res.status(201).json(result);
  }));

  router.get("/shows", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const rows = await db().many(
      "SELECT * FROM tradefloor.show_sessions WHERE user_id = $1 ORDER BY is_active DESC, start_date DESC, id DESC",
      [userId]
    );
    const shows = [];
    for (const row of rows) shows.push(await enrichShowSession(row, userId));
    const activeShow = shows.find((show) => show.is_active === 1) ?? null;
    res.json({ shows, activeShow });
  }));

  router.post("/shows", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const body = req.body ?? {};
    if (!text(body.name).trim()) throw new HttpError(400, "Show name is required.");
    const makeActive = body.is_active !== false;
    const today = new Date().toISOString().slice(0, 10);
    const created = await withTransaction(async (tx) => {
      if (makeActive) {
        await lockUserShows(tx, userId);
        await tx.exec("UPDATE tradefloor.show_sessions SET is_active = 0 WHERE user_id = $1", [userId]);
      }
      return tx.one(
        `INSERT INTO tradefloor.show_sessions
          (user_id, name, location, start_date, end_date, table_fee, status, is_active, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          userId,
          text(body.name).trim(),
          text(body.location).trim(),
          text(body.start_date, today),
          text(body.end_date, text(body.start_date, today)),
          num(body.table_fee, 0),
          makeActive ? "active" : text(body.status, "upcoming"),
          makeActive ? 1 : 0,
          text(body.notes).trim(),
        ]
      );
    });
    res.status(201).json({ show: await enrichShowSession(created, userId) });
  }));

  router.patch("/shows/:id", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const id = routeId(req.params.id);
    if (!id) throw new HttpError(404, "Show session not found.");
    const existing = await loadOwnedShow(id, userId);
    if (!existing) throw new HttpError(404, "Show session not found.");
    const body = req.body ?? {};

    await withTransaction(async (tx) => {
      await tx.exec(
        `UPDATE tradefloor.show_sessions SET
          name = $1, location = $2, start_date = $3, end_date = $4, table_fee = $5, status = $6, notes = $7
         WHERE id = $8 AND user_id = $9`,
        [
          body.name !== undefined ? text(body.name).trim() : existing.name,
          body.location !== undefined ? text(body.location).trim() : existing.location,
          body.start_date !== undefined ? text(body.start_date) : existing.start_date,
          body.end_date !== undefined ? text(body.end_date) : existing.end_date,
          body.table_fee !== undefined ? num(body.table_fee, existing.table_fee) : existing.table_fee,
          body.status !== undefined ? text(body.status) : existing.status,
          body.notes !== undefined ? text(body.notes).trim() : existing.notes,
          id,
          userId,
        ]
      );
      if (body.status === "completed") {
        await tx.exec("UPDATE tradefloor.show_sessions SET is_active = 0 WHERE id = $1 AND user_id = $2", [id, userId]);
      }
    });

    const updated = await loadOwnedShow(id, userId);
    res.json({ show: await enrichShowSession(updated, userId) });
  }));

  router.post("/shows/:id/activate", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const id = routeId(req.params.id);
    if (!id) throw new HttpError(404, "Show session not found.");
    const existing = await loadOwnedShow(id, userId);
    if (!existing) throw new HttpError(404, "Show session not found.");

    await withTransaction(async (tx) => {
      await lockUserShows(tx, userId);
      await tx.exec("UPDATE tradefloor.show_sessions SET is_active = 0 WHERE user_id = $1", [userId]);
      const updated = await tx.exec(
        "UPDATE tradefloor.show_sessions SET is_active = 1, status = 'active' WHERE id = $1 AND user_id = $2",
        [id, userId]
      );
      if (updated === 0) throw new HttpError(404, "Show session not found.");
    });

    const show = await loadOwnedShow(id, userId);
    res.json({ show: await enrichShowSession(show, userId) });
  }));

  router.post("/shows/:id/expenses", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const showId = routeId(req.params.id);
    if (!showId) throw new HttpError(404, "Show session not found.");
    const show = await loadOwnedShow(showId, userId);
    if (!show) throw new HttpError(404, "Show session not found.");
    const body = req.body ?? {};
    const amount = num(body.amount, 0);
    if (amount <= 0) throw new HttpError(400, "Expense amount must be greater than 0.");

    const expense = await db().one(
      `INSERT INTO tradefloor.show_expenses (show_id, user_id, category, description, amount)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [showId, userId, text(body.category, "Supplies"), text(body.description).trim(), amount]
    );
    const refreshed = await loadOwnedShow(showId, userId);
    res.status(201).json({ expense, show: await enrichShowSession(refreshed, userId) });
  }));

  router.delete("/shows/:id/expenses/:expenseId", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const showId = routeId(req.params.id);
    const expenseId = routeId(req.params.expenseId);
    if (!showId || !expenseId) throw new HttpError(404, "Expense not found.");
    const removed = await db().exec(
      "DELETE FROM tradefloor.show_expenses WHERE id = $1 AND show_id = $2 AND user_id = $3",
      [expenseId, showId, userId]
    );
    if (removed === 0) throw new HttpError(404, "Expense not found.");
    const refreshed = await loadOwnedShow(showId, userId);
    res.json({ deleted: true, show: refreshed ? await enrichShowSession(refreshed, userId) : null });
  }));

  router.get("/lookup", ah(async (req, res) => {
    const game = String(req.query.game || "pokemon");
    const q = String(req.query.q || "");
    const number = req.query.number ? String(req.query.number) : undefined;
    const results = await lookupCards(game, q, number);
    res.json({ results });
  }));

  router.get("/export/csv", ah(async (req, res) => {
    const userId = currentUser(req).id;
    const type = req.query.type === "sales" ? "sales" : "inventory";
    const escapeCsv = (value: unknown) => {
      const cell = String(value ?? "");
      return cell.includes(",") || cell.includes('"') || cell.includes("\n") ? `"${cell.replace(/"/g, '""')}"` : cell;
    };

    if (type === "sales") {
      const rows = await db().many("SELECT * FROM tradefloor.sales WHERE user_id = $1 ORDER BY sale_date DESC", [userId]);
      const headers = ["Receipt", "Date", "Card Name", "Game", "Grader", "Grade", "Qty", "Cost Basis", "Gross Price", "Fees", "Net Profit", "Channel", "Show/Event", "Buyer"];
      const lines = [headers.join(",")];
      for (const row of rows) {
        const gross = Number(row.gross_price_per_card) * Number(row.quantity_sold);
        const cost = Number(row.cost_basis_per_card) * Number(row.quantity_sold);
        const net = gross - cost - Number(row.fees);
        lines.push(
          [row.receipt_code, row.sale_date, row.card_name, row.game, row.grading_company, row.grade, row.quantity_sold, cost.toFixed(2), gross.toFixed(2), Number(row.fees).toFixed(2), net.toFixed(2), row.channel, row.show_event, row.buyer_name]
            .map(escapeCsv)
            .join(",")
        );
      }
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="tradefloor-sales.csv"');
      res.send(lines.join("\n"));
      return;
    }

    const rows = await db().many("SELECT * FROM tradefloor.cards WHERE user_id = $1 ORDER BY market_value DESC", [userId]);
    const headers = ["Name", "Game", "Set", "Number", "Grader", "Grade", "Cert #", "Condition", "Qty", "Cost Basis", "Market Value", "Asking Price", "Location", "Source", "Notes"];
    const lines = [headers.join(",")];
    for (const row of rows) {
      lines.push(
        [row.name, row.game, row.set_name, row.card_number, row.grading_company, row.grade, row.cert_number, row.condition, row.quantity, Number(row.cost_basis).toFixed(2), Number(row.market_value).toFixed(2), Number(row.asking_price).toFixed(2), row.location_tag, row.purchase_source, row.notes]
          .map(escapeCsv)
          .join(",")
      );
    }
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="tradefloor-inventory.csv"');
    res.send(lines.join("\n"));
  }));

  router.use((_req, res) => {
    res.status(404).json({ error: "Not found." });
  });

  return router;
}
