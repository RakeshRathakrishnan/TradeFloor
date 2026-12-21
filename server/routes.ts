import { Router } from "express";
import { db, hashPassword, verifyPassword } from "./db.js";
import { attachWorkspaceUser, signToken, getUserById, type AuthedRequest } from "./auth.js";
import { lookupCards } from "./lookup.js";

export const apiRouter = Router();

apiRouter.use(attachWorkspaceUser);


// Image proxy for card hosts that block cross-site embedding (e.g. en.onepiece-cardgame.com sends CORP same-site)
const IMAGE_PROXY_HOSTS = new Set(["en.onepiece-cardgame.com", "optcgapi.com", "www.optcgapi.com", "images.pokemontcg.io"]);
const imageCache = new Map<string, { type: string; buf: Buffer }>();

apiRouter.get("/img", async (req, res) => {
  const raw = String(req.query.u || "");
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return res.status(400).json({ error: "Invalid image URL." });
  }
  if (target.protocol !== "https:" || !IMAGE_PROXY_HOSTS.has(target.hostname)) {
    return res.status(403).json({ error: "Image host not allowed." });
  }
  const key = target.toString();
  const cached = imageCache.get(key);
  if (cached) {
    res.setHeader("Content-Type", cached.type);
    res.setHeader("Cache-Control", "public, max-age=604800");
    return res.send(cached.buf);
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const upstream = await fetch(key, { signal: controller.signal, headers: { "User-Agent": "Mozilla/5.0 TradeFloor" } });
    clearTimeout(timer);
    const type = upstream.headers.get("content-type") || "";
    if (!upstream.ok || !type.startsWith("image/")) return res.status(404).end();
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (imageCache.size > 300) imageCache.clear();
    imageCache.set(key, { type, buf });
    res.setHeader("Content-Type", type);
    res.setHeader("Cache-Control", "public, max-age=604800");
    return res.send(buf);
  } catch {
    return res.status(502).end();
  }
});

apiRouter.get("/health", (_req, res) => {
  res.json({ ok: true, service: "TradeFloor Vendor OS", version: "2.0.0" });
});

// ================= AUTH =================
apiRouter.get("/auth/me", (req: AuthedRequest, res) => {
  res.json({ user: req.user ?? null });
});

apiRouter.post("/auth/signup", (req, res) => {
  const { email, password, username, vendorName } = req.body ?? {};
  const normEmail = String(email || "").trim().toLowerCase();
  const normPass = String(password || "");
  if (!normEmail || !normEmail.includes("@")) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  if (normPass.length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters." });
  }

  const exists = db.prepare("SELECT id FROM users WHERE email = ?").get(normEmail);
  if (exists) {
    return res.status(409).json({ error: "An account with that email already exists." });
  }

  const cleanUser = String(username || normEmail.split("@")[0]).trim();
  const cleanVendor = String(vendorName || `${cleanUser}'s Card Desk`).trim();

  const info = db
    .prepare(
      `INSERT INTO users (email, username, vendor_name, password_hash, is_demo, theme)
       VALUES (?, ?, ?, ?, 0, 'light')`
    )
    .run(normEmail, cleanUser, cleanVendor, hashPassword(normPass));

  const userId = Number(info.lastInsertRowid);
  const user = getUserById(userId);
  const token = signToken(userId);
  res.status(201).json({ token, user });
});

apiRouter.post("/auth/signin", (req, res) => {
  const { email, password } = req.body ?? {};
  const normEmail = String(email || "").trim().toLowerCase();
  const normPass = String(password || "");
  const row = db
    .prepare("SELECT id, password_hash FROM users WHERE email = ?")
    .get(normEmail) as { id: number; password_hash: string } | undefined;

  if (!row || !verifyPassword(normPass, row.password_hash)) {
    return res.status(401).json({ error: "Invalid email or password." });
  }
  const user = getUserById(row.id);
  const token = signToken(row.id);
  res.json({ token, user });
});

apiRouter.delete("/auth/account", (req: AuthedRequest, res) => {
  const user = req.user;
  if (!user) return res.status(401).json({ error: "Not authenticated." });

  if (user.is_demo === 1) {
    // Allow resetting/clearing demo workspace data cleanly while keeping demo accessible
    db.prepare("DELETE FROM cards WHERE user_id = ?").run(user.id);
    db.prepare("DELETE FROM sales WHERE user_id = ?").run(user.id);
    return res.json({ deleted: true, resetDemo: true, message: "Demo workspace inventory and sales cleared." });
  }

  db.prepare("DELETE FROM users WHERE id = ?").run(user.id);
  res.json({ deleted: true, message: "Account and all associated vendor data permanently deleted." });
});

// ================= SETTINGS =================
apiRouter.get("/settings", (req: AuthedRequest, res) => {
  res.json({ settings: req.user });
});

apiRouter.put("/settings", (req: AuthedRequest, res) => {
  const user = req.user!;
  const {
    vendor_name,
    currency,
    usd_to_cad_rate,
    default_cash_pct,
    default_trade_pct,
    default_fee_pct,
    theme,
  } = req.body ?? {};

  const nextCurrency = currency === "USD" ? "USD" : currency === "CAD" ? "CAD" : user.currency;
  const nextTheme = theme === "light" ? "light" : theme === "dark" ? "dark" : user.theme;

  db.prepare(
    `UPDATE users SET
      vendor_name = ?,
      currency = ?,
      usd_to_cad_rate = ?,
      default_cash_pct = ?,
      default_trade_pct = ?,
      default_fee_pct = ?,
      theme = ?
     WHERE id = ?`
  ).run(
    vendor_name ? String(vendor_name).trim() : user.vendor_name,
    nextCurrency,
    Number(usd_to_cad_rate) > 0 ? Number(usd_to_cad_rate) : user.usd_to_cad_rate,
    Number(default_cash_pct) > 0 ? Number(default_cash_pct) : user.default_cash_pct,
    Number(default_trade_pct) > 0 ? Number(default_trade_pct) : user.default_trade_pct,
    Number(default_fee_pct) >= 0 ? Number(default_fee_pct) : user.default_fee_pct,
    nextTheme,
    user.id
  );

  res.json({ settings: getUserById(user.id) });
});

// ================= DASHBOARD =================
apiRouter.get("/dashboard", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const cards = db.prepare("SELECT * FROM cards WHERE user_id = ?").all(userId) as any[];
  const sales = db.prepare("SELECT * FROM sales WHERE user_id = ? ORDER BY sale_date DESC").all(userId) as any[];

  let totalUnits = 0;
  let totalCostBasis = 0;
  let portfolioMarketValue = 0;
  let totalAskingValue = 0;
  let gradedUnits = 0;
  let rawUnits = 0;
  let gradedValue = 0;
  let rawValue = 0;

  const gameMap = new Map<string, { game: string; units: number; marketValue: number }>();

  for (const c of cards) {
    const qty = Number(c.quantity || 0);
    if (qty <= 0) continue;
    const cost = Number(c.cost_basis || 0) * qty;
    const mkt = Number(c.market_value || 0) * qty;
    const ask = Number(c.asking_price || c.market_value || 0) * qty;

    totalUnits += qty;
    totalCostBasis += cost;
    portfolioMarketValue += mkt;
    totalAskingValue += ask;

    if (c.is_graded) {
      gradedUnits += qty;
      gradedValue += mkt;
    } else {
      rawUnits += qty;
      rawValue += mkt;
    }

    const gKey = String(c.game || "Other");
    const prev = gameMap.get(gKey) || { game: gKey, units: 0, marketValue: 0 };
    prev.units += qty;
    prev.marketValue += mkt;
    gameMap.set(gKey, prev);
  }

  let totalGrossRevenue = 0;
  let totalSalesCost = 0;
  let totalFees = 0;
  let unitsSold = 0;

  for (const s of sales) {
    const qty = Number(s.quantity_sold || 1);
    const gross = Number(s.gross_price_per_card || 0) * qty;
    const cost = Number(s.cost_basis_per_card || 0) * qty;
    const fees = Number(s.fees || 0);
    totalGrossRevenue += gross;
    totalSalesCost += cost;
    totalFees += fees;
    unitsSold += qty;
  }

  const unrealizedPnl = portfolioMarketValue - totalCostBasis;
  const realizedPnl = totalGrossRevenue - totalSalesCost - totalFees;
  const avgMarginPct = totalGrossRevenue > 0 ? (realizedPnl / totalGrossRevenue) * 100 : 0;
  const portfolioRoiPct = totalCostBasis > 0 ? (unrealizedPnl / totalCostBasis) * 100 : 0;

  // 30-day revenue & profit series
  const today = new Date();
  const seriesMap = new Map<string, { date: string; label: string; revenue: number; profit: number }>();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    seriesMap.set(key, { date: key, label, revenue: 0, profit: 0 });
  }

  for (const s of sales) {
    const key = String(s.sale_date || "").slice(0, 10);
    const bucket = seriesMap.get(key);
    if (bucket) {
      const qty = Number(s.quantity_sold || 1);
      const rev = Number(s.gross_price_per_card || 0) * qty;
      const cost = Number(s.cost_basis_per_card || 0) * qty;
      const fees = Number(s.fees || 0);
      bucket.revenue = Number((bucket.revenue + rev).toFixed(2));
      bucket.profit = Number((bucket.profit + (rev - cost - fees)).toFixed(2));
    }
  }

  // Cumulative smooth series + daily series
  let cumRev = 0;
  let cumProfit = 0;
  const chartSeries = Array.from(seriesMap.values()).map((pt) => {
    cumRev = Number((cumRev + pt.revenue).toFixed(2));
    cumProfit = Number((cumProfit + pt.profit).toFixed(2));
    return { ...pt, cumulativeRevenue: cumRev, cumulativeProfit: cumProfit };
  });

  const recentActivity = sales.slice(0, 6).map((s) => {
    const qty = Number(s.quantity_sold || 1);
    const gross = Number(s.gross_price_per_card || 0) * qty;
    const netProfit = gross - Number(s.cost_basis_per_card || 0) * qty - Number(s.fees || 0);
    return {
      id: s.id,
      cardName: s.card_name,
      game: s.game,
      gradingCompany: s.grading_company,
      grade: s.grade,
      channel: s.channel,
      showEvent: s.show_event,
      gross,
      netProfit,
      saleDate: s.sale_date,
      receiptCode: s.receipt_code,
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
});

// ================= INVENTORY =================
apiRouter.get("/inventory", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const rows = db
    .prepare("SELECT * FROM cards WHERE user_id = ? ORDER BY is_favorite DESC, market_value DESC, id DESC")
    .all(userId);
  res.json({ cards: rows });
});

apiRouter.post("/inventory", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const b = req.body ?? {};
  if (!b.name || !String(b.name).trim()) {
    return res.status(400).json({ error: "Card name is required." });
  }
  const isGraded = b.is_graded || (b.grading_company && b.grading_company !== "Raw") ? 1 : 0;
  const info = db
    .prepare(
      `INSERT INTO cards (
        user_id, name, game, set_name, card_number, rarity, condition, is_graded,
        grading_company, grade, cert_number, quantity, cost_basis, market_value,
        asking_price, location_tag, image_url, external_card_id, purchase_source, notes, is_favorite
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      String(b.name).trim(),
      String(b.game || "Pokémon"),
      String(b.set_name || ""),
      String(b.card_number || ""),
      String(b.rarity || "Rare"),
      String(b.condition || "NM"),
      isGraded,
      isGraded ? String(b.grading_company || "PSA") : "Raw",
      isGraded ? String(b.grade || "10") : "",
      String(b.cert_number || ""),
      Math.max(1, Number(b.quantity || 1)),
      Number(b.cost_basis || 0),
      Number(b.market_value || 0),
      Number(b.asking_price || b.market_value || 0),
      String(b.location_tag || "Display Case A"),
      String(b.image_url || ""),
      String(b.external_card_id || ""),
      String(b.purchase_source || "Card Show"),
      String(b.notes || ""),
      b.is_favorite ? 1 : 0
    );

  const created = db.prepare("SELECT * FROM cards WHERE id = ?").get(Number(info.lastInsertRowid));
  res.status(201).json({ card: created });
});

apiRouter.put("/inventory/:id", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM cards WHERE id = ? AND user_id = ?").get(id, userId) as any;
  if (!existing) return res.status(404).json({ error: "Card not found." });

  const b = req.body ?? {};
  const isGraded =
    b.is_graded !== undefined
      ? b.is_graded ? 1 : 0
      : b.grading_company !== undefined
      ? b.grading_company !== "Raw" ? 1 : 0
      : existing.is_graded;

  db.prepare(
    `UPDATE cards SET
      name = ?, game = ?, set_name = ?, card_number = ?, rarity = ?, condition = ?,
      is_graded = ?, grading_company = ?, grade = ?, cert_number = ?, quantity = ?,
      cost_basis = ?, market_value = ?, asking_price = ?, location_tag = ?,
      image_url = ?, purchase_source = ?, notes = ?, is_favorite = ?,
      updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(
    b.name !== undefined ? String(b.name).trim() : existing.name,
    b.game !== undefined ? String(b.game) : existing.game,
    b.set_name !== undefined ? String(b.set_name) : existing.set_name,
    b.card_number !== undefined ? String(b.card_number) : existing.card_number,
    b.rarity !== undefined ? String(b.rarity) : existing.rarity,
    b.condition !== undefined ? String(b.condition) : existing.condition,
    isGraded,
    isGraded ? String(b.grading_company ?? existing.grading_company ?? "PSA") : "Raw",
    isGraded ? String(b.grade ?? existing.grade ?? "10") : "",
    b.cert_number !== undefined ? String(b.cert_number) : existing.cert_number,
    b.quantity !== undefined ? Math.max(0, Number(b.quantity)) : existing.quantity,
    b.cost_basis !== undefined ? Number(b.cost_basis) : existing.cost_basis,
    b.market_value !== undefined ? Number(b.market_value) : existing.market_value,
    b.asking_price !== undefined ? Number(b.asking_price) : existing.asking_price,
    b.location_tag !== undefined ? String(b.location_tag) : existing.location_tag,
    b.image_url !== undefined ? String(b.image_url) : existing.image_url,
    b.purchase_source !== undefined ? String(b.purchase_source) : existing.purchase_source,
    b.notes !== undefined ? String(b.notes) : existing.notes,
    b.is_favorite !== undefined ? (b.is_favorite ? 1 : 0) : existing.is_favorite,
    id,
    userId
  );

  const updated = db.prepare("SELECT * FROM cards WHERE id = ?").get(id);
  res.json({ card: updated });
});

apiRouter.delete("/inventory/:id", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const id = Number(req.params.id);
  const info = db.prepare("DELETE FROM cards WHERE id = ? AND user_id = ?").run(id, userId);
  if (info.changes === 0) return res.status(404).json({ error: "Card not found." });
  res.json({ deleted: true });
});

apiRouter.post("/inventory/:id/sell", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const id = Number(req.params.id);
  const card = db.prepare("SELECT * FROM cards WHERE id = ? AND user_id = ?").get(id, userId) as any;
  if (!card) return res.status(404).json({ error: "Card not found." });

  const b = req.body ?? {};
  const qty = Math.min(Number(card.quantity || 1), Math.max(1, Number(b.quantity_sold || 1)));
  const grossPerCard = Number(b.gross_price_per_card ?? card.asking_price ?? card.market_value ?? 0);
  const fees = Number(b.fees || 0);
  const channel = String(b.channel || "Card Show");
  const activeShow = channel === "Card Show" ? getActiveShowForUser(userId) : undefined;
  const showSessionId = b.show_session_id ? Number(b.show_session_id) : activeShow?.id ?? null;
  const showEvent = String(b.show_event || activeShow?.name || "");
  const paymentMethod = String(b.payment_method || "Cash");
  const buyerName = String(b.buyer_name || "Walk-up Buyer");
  const notes = String(b.notes || "");
  const receiptCode = `TF-${Math.floor(1000 + Math.random() * 9000)}`;

  const remaining = Number(card.quantity) - qty;
  if (remaining <= 0) {
    db.prepare("DELETE FROM cards WHERE id = ? AND user_id = ?").run(id, userId);
  } else {
    db.prepare("UPDATE cards SET quantity = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?").run(remaining, id, userId);
  }

  const info = db
    .prepare(
      `INSERT INTO sales (
        user_id, card_id, card_name, game, set_name, card_number, grading_company, grade,
        quantity_sold, cost_basis_per_card, gross_price_per_card, fees, channel,
        show_event, buyer_name, deal_type, receipt_code, notes, payment_method, show_session_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Sale', ?, ?, ?, ?)`
    )
    .run(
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
      showEvent,
      buyerName,
      receiptCode,
      notes,
      paymentMethod,
      showSessionId
    );

  const sale = db.prepare("SELECT * FROM sales WHERE id = ?").get(Number(info.lastInsertRowid));
  res.status(201).json({ sale, remainingQuantity: Math.max(0, remaining) });
});

// ================= SALES =================
apiRouter.get("/sales", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const rows = db.prepare("SELECT * FROM sales WHERE user_id = ? ORDER BY sale_date DESC, id DESC").all(userId);
  res.json({ sales: rows });
});

apiRouter.post("/sales", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const b = req.body ?? {};
  if (!b.card_name) return res.status(400).json({ error: "Card name is required." });
  const receiptCode = `TF-${Math.floor(1000 + Math.random() * 9000)}`;

  const info = db
    .prepare(
      `INSERT INTO sales (
        user_id, card_name, game, set_name, card_number, grading_company, grade,
        quantity_sold, cost_basis_per_card, gross_price_per_card, fees, channel,
        show_event, buyer_name, deal_type, receipt_code, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Sale', ?, ?)`
    )
    .run(
      userId,
      String(b.card_name).trim(),
      String(b.game || "Pokémon"),
      String(b.set_name || ""),
      String(b.card_number || ""),
      String(b.grading_company || "Raw"),
      String(b.grade || ""),
      Math.max(1, Number(b.quantity_sold || 1)),
      Number(b.cost_basis_per_card || 0),
      Number(b.gross_price_per_card || 0),
      Number(b.fees || 0),
      String(b.channel || "Card Show"),
      String(b.show_event || ""),
      String(b.buyer_name || ""),
      receiptCode,
      String(b.notes || "")
    );

  const sale = db.prepare("SELECT * FROM sales WHERE id = ?").get(Number(info.lastInsertRowid));
  res.status(201).json({ sale });
});

apiRouter.delete("/sales/:id", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const id = Number(req.params.id);
  const info = db.prepare("DELETE FROM sales WHERE id = ? AND user_id = ?").run(id, userId);
  if (info.changes === 0) return res.status(404).json({ error: "Sale not found." });
  res.json({ deleted: true });
});

// ================= DEAL DESK (ATOMIC CLOSE DEAL) =================
apiRouter.post("/deal-desk/close", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const {
    tradeIns = [],
    outgoing = [],
    cashBuyPct = 70,
    tradeInPct = 80,
    channel = "Card Show",
    showEvent = "",
    showSessionId = null,
    paymentMethod = "Cash",
    customerName = "Walk-up Collector",
    notes = "",
  } = req.body ?? {};
  const activeShow = channel === "Card Show" ? getActiveShowForUser(userId) : undefined;
  const resolvedShowId = showSessionId ? Number(showSessionId) : activeShow?.id ?? null;
  const resolvedShowEvent = String(showEvent || activeShow?.name || "Card Show Table");
  const resolvedPaymentMethod = String(paymentMethod || (tradeIns.length > 0 && outgoing.length > 0 ? "Trade" : "Cash"));

  if (!Array.isArray(tradeIns) || !Array.isArray(outgoing) || (tradeIns.length === 0 && outgoing.length === 0)) {
    return res.status(400).json({ error: "Add at least one incoming or outgoing card to close a deal." });
  }

  const receiptCode = `TF-${Math.floor(10000 + Math.random() * 90000)}`;
  const effectivePct = outgoing.length > 0 ? Number(tradeInPct) : Number(cashBuyPct);
  const addedCards: any[] = [];
  const loggedSales: any[] = [];

  db.exec("BEGIN");
  try {
    for (const item of tradeIns) {
      const mkt = Number(item.marketValue || 0);
      const qty = Math.max(1, Number(item.quantity || 1));
      const costBasis = Number(((mkt * effectivePct) / 100).toFixed(2));
      const isGraded = item.gradingCompany && item.gradingCompany !== "Raw" ? 1 : 0;

      const info = db
        .prepare(
          `INSERT INTO cards (
            user_id, name, game, set_name, card_number, rarity, condition, is_graded,
            grading_company, grade, cert_number, quantity, cost_basis, market_value,
            asking_price, location_tag, image_url, purchase_source, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          userId,
          String(item.name || "Trade-In Card"),
          String(item.game || "Pokémon"),
          String(item.setName || ""),
          String(item.cardNumber || ""),
          String(item.rarity || "Rare"),
          String(item.condition || "NM"),
          isGraded,
          isGraded ? String(item.gradingCompany) : "Raw",
          isGraded ? String(item.grade || "10") : "",
          String(item.certNumber || ""),
          qty,
          costBasis,
          mkt,
          Number((mkt * 1.05).toFixed(2)),
          "Deal Desk Intake",
          String(item.imageUrl || ""),
          `Deal Desk (${receiptCode})`,
          notes || `Acquired at ${effectivePct}% of market from ${customerName}`
        );
      addedCards.push(db.prepare("SELECT * FROM cards WHERE id = ?").get(Number(info.lastInsertRowid)));
    }

    for (const out of outgoing) {
      const qty = Math.max(1, Number(out.quantity || 1));
      let costBasis = Number(out.costBasis || 0);
      let invCard: any = null;

      if (out.inventoryCardId) {
        invCard = db
          .prepare("SELECT * FROM cards WHERE id = ? AND user_id = ?")
          .get(Number(out.inventoryCardId), userId) as any;
        if (invCard) {
          costBasis = Number(invCard.cost_basis || 0);
          const remaining = Number(invCard.quantity || 1) - qty;
          if (remaining <= 0) {
            db.prepare("DELETE FROM cards WHERE id = ? AND user_id = ?").run(invCard.id, userId);
          } else {
            db.prepare("UPDATE cards SET quantity = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?").run(
              remaining,
              invCard.id,
              userId
            );
          }
        }
      }

      const salePrice = Number(out.askingPrice || out.marketValue || 0);
      const info = db
        .prepare(
          `INSERT INTO sales (
            user_id, card_id, card_name, game, set_name, card_number, grading_company, grade,
            quantity_sold, cost_basis_per_card, gross_price_per_card, fees, channel,
            show_event, buyer_name, deal_type, receipt_code, notes, payment_method, show_session_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          userId,
          invCard && Number(invCard.quantity) > qty ? invCard.id : null,
          String(out.name || invCard?.name || "Outgoing Card"),
          String(out.game || invCard?.game || "Pokémon"),
          String(out.setName || invCard?.set_name || ""),
          String(out.cardNumber || invCard?.card_number || ""),
          String(out.gradingCompany || invCard?.grading_company || "Raw"),
          String(out.grade || invCard?.grade || ""),
          qty,
          costBasis,
          salePrice,
          String(channel),
          resolvedShowEvent,
          String(customerName),
          tradeIns.length > 0 ? "Trade + Cash" : "Sale",
          receiptCode,
          notes || `Closed via Deal Desk (${receiptCode})`,
          resolvedPaymentMethod,
          resolvedShowId
        );
      loggedSales.push(db.prepare("SELECT * FROM sales WHERE id = ?").get(Number(info.lastInsertRowid)));
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    return res.status(500).json({ error: "Failed to close deal atomically.", detail: String(err) });
  }

  res.status(201).json({
    receiptCode,
    addedCards,
    loggedSales,
    closedAt: new Date().toISOString(),
  });
});


// ================= SHOW SESSIONS & P&L =================
function getActiveShowForUser(userId: number): { id: number; name: string } | undefined {
  return db
    .prepare("SELECT id, name FROM show_sessions WHERE user_id = ? AND is_active = 1 LIMIT 1")
    .get(userId) as { id: number; name: string } | undefined;
}

function enrichShowSession(show: any) {
  const expenses = db
    .prepare("SELECT * FROM show_expenses WHERE show_id = ? ORDER BY id DESC")
    .all(show.id) as any[];
  const sales = db
    .prepare("SELECT * FROM sales WHERE user_id = ? AND show_session_id = ? ORDER BY sale_date DESC")
    .all(show.user_id, show.id) as any[];

  const extraExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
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

  for (const s of sales) {
    const qty = Number(s.quantity_sold || 1);
    const gross = Number(s.gross_price_per_card || 0) * qty;
    const cost = Number(s.cost_basis_per_card || 0) * qty;
    const fees = Number(s.fees || 0);
    grossSales += gross;
    totalCost += cost;
    totalFees += fees;
    const pm = String(s.payment_method || "Cash");
    paymentSplits[pm] = Number(((paymentSplits[pm] || 0) + gross).toFixed(2));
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

apiRouter.get("/shows", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const rows = db
    .prepare("SELECT * FROM show_sessions WHERE user_id = ? ORDER BY is_active DESC, start_date DESC, id DESC")
    .all(userId) as any[];
  const shows = rows.map(enrichShowSession);
  const activeShow = shows.find((s) => s.is_active === 1) ?? null;
  res.json({ shows, activeShow });
});

apiRouter.post("/shows", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const b = req.body ?? {};
  if (!b.name || !String(b.name).trim()) {
    return res.status(400).json({ error: "Show name is required." });
  }
  const makeActive = b.is_active !== false;
  if (makeActive) {
    db.prepare("UPDATE show_sessions SET is_active = 0 WHERE user_id = ?").run(userId);
  }
  const today = new Date().toISOString().slice(0, 10);
  const info = db
    .prepare(
      `INSERT INTO show_sessions (user_id, name, location, start_date, end_date, table_fee, status, is_active, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      String(b.name).trim(),
      String(b.location || "").trim(),
      String(b.start_date || today),
      String(b.end_date || b.start_date || today),
      Number(b.table_fee || 0),
      makeActive ? "active" : String(b.status || "upcoming"),
      makeActive ? 1 : 0,
      String(b.notes || "").trim()
    );

  const created = db.prepare("SELECT * FROM show_sessions WHERE id = ?").get(Number(info.lastInsertRowid));
  res.status(201).json({ show: enrichShowSession(created) });
});

apiRouter.patch("/shows/:id", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM show_sessions WHERE id = ? AND user_id = ?").get(id, userId) as any;
  if (!existing) return res.status(404).json({ error: "Show session not found." });

  const b = req.body ?? {};
  db.prepare(
    `UPDATE show_sessions SET
      name = ?, location = ?, start_date = ?, end_date = ?, table_fee = ?, status = ?, notes = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    b.name !== undefined ? String(b.name).trim() : existing.name,
    b.location !== undefined ? String(b.location).trim() : existing.location,
    b.start_date !== undefined ? String(b.start_date) : existing.start_date,
    b.end_date !== undefined ? String(b.end_date) : existing.end_date,
    b.table_fee !== undefined ? Number(b.table_fee) : existing.table_fee,
    b.status !== undefined ? String(b.status) : existing.status,
    b.notes !== undefined ? String(b.notes).trim() : existing.notes,
    id,
    userId
  );

  if (b.status === "completed") {
    db.prepare("UPDATE show_sessions SET is_active = 0 WHERE id = ? AND user_id = ?").run(id, userId);
  }

  const updated = db.prepare("SELECT * FROM show_sessions WHERE id = ?").get(id);
  res.json({ show: enrichShowSession(updated) });
});

apiRouter.post("/shows/:id/activate", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM show_sessions WHERE id = ? AND user_id = ?").get(id, userId) as any;
  if (!existing) return res.status(404).json({ error: "Show session not found." });

  db.prepare("UPDATE show_sessions SET is_active = 0 WHERE user_id = ?").run(userId);
  db.prepare("UPDATE show_sessions SET is_active = 1, status = 'active' WHERE id = ? AND user_id = ?").run(id, userId);
  const updated = db.prepare("SELECT * FROM show_sessions WHERE id = ?").get(id);
  res.json({ show: enrichShowSession(updated) });
});

apiRouter.post("/shows/:id/expenses", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const showId = Number(req.params.id);
  const show = db.prepare("SELECT * FROM show_sessions WHERE id = ? AND user_id = ?").get(showId, userId);
  if (!show) return res.status(404).json({ error: "Show session not found." });

  const b = req.body ?? {};
  const amount = Number(b.amount || 0);
  if (amount <= 0) return res.status(400).json({ error: "Expense amount must be greater than 0." });

  const info = db
    .prepare("INSERT INTO show_expenses (show_id, user_id, category, description, amount) VALUES (?, ?, ?, ?, ?)")
    .run(showId, userId, String(b.category || "Supplies"), String(b.description || "").trim(), amount);

  const expense = db.prepare("SELECT * FROM show_expenses WHERE id = ?").get(Number(info.lastInsertRowid));
  const refreshed = db.prepare("SELECT * FROM show_sessions WHERE id = ?").get(showId);
  res.status(201).json({ expense, show: enrichShowSession(refreshed) });
});

apiRouter.delete("/shows/:id/expenses/:expenseId", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const showId = Number(req.params.id);
  const expenseId = Number(req.params.expenseId);
  const info = db
    .prepare("DELETE FROM show_expenses WHERE id = ? AND show_id = ? AND user_id = ?")
    .run(expenseId, showId, userId);
  if (info.changes === 0) return res.status(404).json({ error: "Expense not found." });
  const refreshed = db.prepare("SELECT * FROM show_sessions WHERE id = ?").get(showId);
  res.json({ deleted: true, show: refreshed ? enrichShowSession(refreshed) : null });
});

// ================= LIVE CARD LOOKUP =================
apiRouter.get("/lookup", async (req, res) => {
  const game = String(req.query.game || "pokemon");
  const q = String(req.query.q || "");
  const number = req.query.number ? String(req.query.number) : undefined;
  const results = await lookupCards(game, q, number);
  res.json({ results });
});

// ================= CSV EXPORT =================
apiRouter.get("/export/csv", (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const type = req.query.type === "sales" ? "sales" : "inventory";

  const escapeCsv = (v: unknown) => {
    const s = String(v ?? "");
    return s.includes(",") || s.includes('"') || s.includes("\n") ? `"${s.replace(/"/g, '""')}"` : s;
  };

  if (type === "sales") {
    const rows = db.prepare("SELECT * FROM sales WHERE user_id = ? ORDER BY sale_date DESC").all(userId) as any[];
    const headers = ["Receipt", "Date", "Card Name", "Game", "Grader", "Grade", "Qty", "Cost Basis", "Gross Price", "Fees", "Net Profit", "Channel", "Show/Event", "Buyer"];
    const lines = [headers.join(",")];
    for (const r of rows) {
      const gross = Number(r.gross_price_per_card) * Number(r.quantity_sold);
      const cost = Number(r.cost_basis_per_card) * Number(r.quantity_sold);
      const net = gross - cost - Number(r.fees);
      lines.push(
        [r.receipt_code, r.sale_date, r.card_name, r.game, r.grading_company, r.grade, r.quantity_sold, cost.toFixed(2), gross.toFixed(2), Number(r.fees).toFixed(2), net.toFixed(2), r.channel, r.show_event, r.buyer_name]
          .map(escapeCsv)
          .join(",")
      );
    }
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="tradefloor-sales.csv"');
    return res.send(lines.join("\n"));
  }

  const rows = db.prepare("SELECT * FROM cards WHERE user_id = ? ORDER BY market_value DESC").all(userId) as any[];
  const headers = ["Name", "Game", "Set", "Number", "Grader", "Grade", "Cert #", "Condition", "Qty", "Cost Basis", "Market Value", "Asking Price", "Location", "Source", "Notes"];
  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(
      [r.name, r.game, r.set_name, r.card_number, r.grading_company, r.grade, r.cert_number, r.condition, r.quantity, Number(r.cost_basis).toFixed(2), Number(r.market_value).toFixed(2), Number(r.asking_price).toFixed(2), r.location_tag, r.purchase_source, r.notes]
        .map(escapeCsv)
        .join(",")
    );
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="tradefloor-inventory.csv"');
  return res.send(lines.join("\n"));
});
