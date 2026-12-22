import crypto from "node:crypto";
import { isDemoEnabled, isProduction } from "./config.js";
import { db, withTransaction, type Sql } from "./db.js";
import { isUniqueViolation } from "./http.js";
import { hashPassword } from "./passwords.js";

export interface DemoSeedResult {
  seeded: boolean;
  email?: string;
  /** Set only when a password was generated for a new local demo user. Never logged in production. */
  password?: string;
}

const DEMO_EMAIL_FALLBACK = "demo@tradefloor.local";

function daysAgoIso(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString();
}

function demoEmail(): string {
  return (process.env.TRADEFLOOR_DEMO_EMAIL || DEMO_EMAIL_FALLBACK).trim().toLowerCase();
}

function demoPassword(): { password: string; generated: boolean } {
  const configured = process.env.TRADEFLOOR_DEMO_PASSWORD ?? "";
  if (configured) {
    if (configured.length < 8) {
      throw new Error("TRADEFLOOR_DEMO_PASSWORD must be at least 8 characters.");
    }
    return { password: configured, generated: false };
  }
  if (isProduction()) {
    throw new Error(
      "TRADEFLOOR_DEMO_PASSWORD is required when demo access is enabled in production. Do not put a demo password in source."
    );
  }
  return { password: crypto.randomBytes(18).toString("base64url"), generated: true };
}

async function seedDemoShows(sql: Sql, userId: number): Promise<void> {
  const existingShow = await sql.one("SELECT id FROM tradefloor.show_sessions WHERE user_id = $1 LIMIT 1", [userId]);
  if (existingShow) return;

  const today = new Date().toISOString().slice(0, 10);
  const pastStart = new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10);
  const pastEnd = new Date(Date.now() - 19 * 86400000).toISOString().slice(0, 10);

  const active = await sql.one<{ id: number }>(
    `INSERT INTO tradefloor.show_sessions
      (user_id, name, location, start_date, end_date, table_fee, status, is_active, notes)
     VALUES ($1, $2, $3, $4, $5, $6, 'active', 1, $7)
     RETURNING id`,
    [
      userId,
      "Toronto Card Expo — Winter 2026",
      "International Centre, Toronto ON",
      today,
      today,
      350,
      "Corner booth B-14. High-end Pokémon & One Piece slab showcase.",
    ]
  );
  const past = await sql.one<{ id: number }>(
    `INSERT INTO tradefloor.show_sessions
      (user_id, name, location, start_date, end_date, table_fee, status, is_active, notes)
     VALUES ($1, $2, $3, $4, $5, $6, 'completed', 0, $7)
     RETURNING id`,
    [
      userId,
      "Ottawa Card Expo — Fall 2026",
      "EY Centre, Ottawa ON",
      pastStart,
      pastEnd,
      250,
      "Strong weekend velocity on 151 & One Piece Manga slabs.",
    ]
  );
  if (!active || !past) throw new Error("Could not seed demo shows.");

  const expenses: [number, string, string, number][] = [
    [active.id, "Supplies", "Card Savers, Toploaders & Team Bags", 40],
    [active.id, "Travel", "Venue Weekend Parking Pass", 25],
    [past.id, "Supplies", "Display Case Risers & Price Stickers", 30],
    [past.id, "Food", "Booth Lunch & Coffee", 15],
  ];
  for (const [showId, category, description, amount] of expenses) {
    await sql.exec(
      `INSERT INTO tradefloor.show_expenses (show_id, user_id, category, description, amount)
       VALUES ($1, $2, $3, $4, $5)`,
      [showId, userId, category, description, amount]
    );
  }

  const cardShowSales = await sql.many<{ id: number; deal_type: string }>(
    `SELECT id, deal_type FROM tradefloor.sales
     WHERE user_id = $1 AND channel = 'Card Show'
     ORDER BY sale_date DESC`,
    [userId]
  );
  const methods = ["Cash", "e-Transfer", "Card", "Cash", "Trade"];
  for (let idx = 0; idx < cardShowSales.length; idx++) {
    const sale = cardShowSales[idx];
    const showId = idx < 3 ? active.id : past.id;
    const showName = idx < 3 ? "Toronto Card Expo — Winter 2026" : "Ottawa Card Expo — Fall 2026";
    const payment = sale.deal_type.includes("Trade") ? "Trade" : methods[idx % methods.length];
    await sql.exec(
      `UPDATE tradefloor.sales
       SET show_session_id = $1, show_event = $2, payment_method = $3
       WHERE id = $4 AND user_id = $5`,
      [showId, showName, payment, sale.id, userId]
    );
  }

  await sql.exec(
    `UPDATE tradefloor.sales SET payment_method = 'Card'
     WHERE user_id = $1 AND channel IN ('eBay', 'Whatnot')`,
    [userId]
  );
  await sql.exec(
    `UPDATE tradefloor.sales SET payment_method = 'e-Transfer'
     WHERE user_id = $1 AND channel IN ('Local', 'Instagram')`,
    [userId]
  );
}

async function insertDemoWorkspace(sql: Sql, email: string, password: string): Promise<number> {
  const user = await sql.one<{ id: number }>(
    `INSERT INTO tradefloor.users
      (email, username, vendor_name, password_hash, currency, usd_to_cad_rate,
       default_cash_pct, default_trade_pct, default_fee_pct, theme, is_demo)
     VALUES ($1, 'demo', 'Northline Cards & Slabs', $2, 'CAD', 1.38, 70, 80, 12.5, 'light', 1)
     RETURNING id`,
    [email, hashPassword(password)]
  );
  if (!user) throw new Error("Could not create the demo user.");
  const userId = user.id;

  const seedCards = [
    ["Umbreon VMAX (Alt Art)", "Pokémon", "Evolving Skies", "215/203", "Secret Rare", "NM", 1, "PSA", "10", "91482034", 1, 1480, 2050, 2150, "Grail Case A", "https://images.pokemontcg.io/swsh7/215_hires.png", "swsh7-215", "Toronto Card Show", "Clean centering, fresh cert, high demand at tables.", 1],
    ["Monkey.D.Luffy (Gear 5 Manga)", "One Piece", "OP-05 Awakening of the New Era", "OP05-119", "Manga Rare", "NM", 1, "PSA", "10", "88741209", 1, 3450, 4650, 4800, "Grail Case A", "https://en.onepiece-cardgame.com/images/cardlist/card/OP05-119_p3.png", "OP05-119", "Trade-In Deal Desk", "Flagship One Piece centerpiece. Hold firm near ask.", 1],
    ["Charizard ex (SIR)", "Pokémon", "Scarlet & Violet 151", "199/165", "Special Illustration Rare", "NM", 1, "PSA", "10", "94201881", 2, 495, 740, 780, "Grail Case A", "https://images.pokemontcg.io/sv3pt5/199_hires.png", "sv3pt5-199", "Local Collection Buy", "Fastest mover in 151. Two sequential slabs.", 1],
    ["Roronoa Zoro (Manga Rare)", "One Piece", "OP-06 Wings of the Captain", "OP06-118", "Manga Rare", "NM", 1, "BGS", "9.5", "0016748921", 1, 1120, 1580, 1650, "Grail Case B", "https://en.onepiece-cardgame.com/images/cardlist/card/OP06-118_p2.png", "OP06-118", "Ottawa Card Expo", "Quad 9.5+ subgrades (10 Surface, 9.5 Centering).", 1],
    ["Pikachu with Grey Felt Hat", "Pokémon", "SVP Black Star Promos", "085", "Promo", "NM", 1, "PSA", "10", "90331456", 2, 310, 465, 495, "Slab Row 1", "https://images.pokemontcg.io/svp/85_hires.png", "svp-85", "Bulk Grading Sub", "Always attracts walk-up traffic at weekend shows.", 0],
    ["Lugia V (Alt Art)", "Pokémon", "Silver Tempest", "186/195", "Ultra Rare", "NM", 1, "CGC", "10", "1401089204", 1, 420, 615, 650, "Slab Row 1", "https://images.pokemontcg.io/swsh12/186_hires.png", "swsh12-186", "Trade-In Deal Desk", "Gem Mint 10 Pristine label.", 0],
    ["Giratina V (Alt Art)", "Pokémon", "Lost Origin", "186/196", "Ultra Rare", "NM", 0, "Raw", "", "", 1, 440, 610, 640, "Raw Showcase", "https://images.pokemontcg.io/swsh11/186_hires.png", "swsh11-186", "Card Show Buy (72%)", "Strong PSA 10 candidate — clean back corners.", 1],
    ["Rayquaza VMAX (Alt Art)", "Pokémon", "Evolving Skies", "218/203", "Secret Rare", "NM", 1, "PSA", "10", "87190223", 1, 760, 1080, 1150, "Grail Case B", "https://images.pokemontcg.io/swsh7/218_hires.png", "swsh7-218", "Toronto Card Show", "Strong upward comp trend last 60 days.", 0],
    ["Shanks (Manga Rare)", "One Piece", "OP-01 Romance Dawn", "OP01-120", "Manga Rare", "NM", 1, "PSA", "10", "82940112", 1, 1290, 1740, 1825, "Grail Case B", "https://en.onepiece-cardgame.com/images/cardlist/card/OP01-120_p2.png", "OP01-120", "Private Collector Buy", "First One Piece Manga Rare — blue-chip slab.", 1],
    ["Gengar VMAX (Alt Art)", "Pokémon", "Fusion Strike", "271/264", "Secret Rare", "NM", 0, "Raw", "", "", 2, 380, 535, 560, "Raw Showcase", "https://images.pokemontcg.io/swsh8/271_hires.png", "swsh8-271", "Ottawa Card Expo", "Both pack fresh NM, stored in magnetic one-touch.", 0],
    ["Trafalgar Law (Manga Rare)", "One Piece", "OP-05 Awakening of the New Era", "OP05-069", "Manga Rare", "NM", 0, "Raw", "", "", 1, 690, 960, 1020, "Raw Showcase", "https://en.onepiece-cardgame.com/images/cardlist/card/OP05-069_p2.png", "OP05-069", "Trade-In Deal Desk", "Taken in at 72% cash comp. Crisp texture.", 0],
    ["Greninja ex (SIR)", "Pokémon", "Twilight Masquerade", "214/167", "Special Illustration Rare", "NM", 0, "Raw", "", "", 2, 275, 410, 435, "Binder 1 — Modern", "https://images.pokemontcg.io/sv6/214_hires.png", "sv6-214", "Local Buy", "Liquid modern chase card.", 0],
    ["Nami (Parallel Alt Art)", "One Piece", "OP-01 Romance Dawn", "OP01-016", "Parallel Rare", "NM", 1, "PSA", "10", "86512004", 1, 310, 445, 475, "Slab Row 2", "https://en.onepiece-cardgame.com/images/cardlist/card/OP01-016_p1.png", "OP01-016", "eBay Snipe", "Pre-errata print.", 0],
    ["Mew ex (Bubble Mew SIR)", "Pokémon", "Paldean Fates", "232/091", "Special Illustration Rare", "NM", 1, "PSA", "10", "95114208", 1, 415, 620, 650, "Slab Row 1", "https://images.pokemontcg.io/sv4pt5/232_hires.png", "sv4pt5-232", "Ottawa Card Expo", "Huge collector momentum.", 1],
    ["Portgas.D.Ace (SP Alt Art)", "One Piece", "OP-02 Paramount War", "OP02-013", "Super Rare Alt", "LP", 0, "Raw", "", "", 1, 145, 215, 230, "Binder 2 — One Piece", "https://en.onepiece-cardgame.com/images/cardlist/card/OP02-013_p1.png", "OP02-013", "Trade-In Deal Desk", "Minor whitening on top back edge; priced at LP.", 0],
    ["Magikarp (Illustration Rare)", "Pokémon", "Paldea Evolved", "203/193", "Illustration Rare", "NM", 0, "Raw", "", "", 3, 165, 250, 270, "Binder 1 — Modern", "https://images.pokemontcg.io/sv2/203_hires.png", "sv2-203", "Bulk Lot Buy", "Shinji Kanda artwork — constant show inquiries.", 0],
  ];

  for (const c of seedCards) {
    await sql.exec(
      `INSERT INTO tradefloor.cards (
        user_id, name, game, set_name, card_number, rarity, condition, is_graded,
        grading_company, grade, cert_number, quantity, cost_basis, market_value,
        asking_price, location_tag, image_url, external_card_id, purchase_source, notes, is_favorite
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9, $10, $11, $12, $13, $14,
        $15, $16, $17, $18, $19, $20, $21
      )`,
      [userId, ...c]
    );
  }

  const seedSales: [string, string, string, string, string, string, number, number, number, number, string, string, string, string, string, number, string][] = [
    ["Charizard ex (SIR) 199/165", "Pokémon", "Scarlet & Violet 151", "199/165", "PSA", "10", 1, 495, 760, 0, "Card Show", "Ottawa Card Expo", "Walk-up Collector", "Sale", "TF-8410", 1, "Cash table sale"],
    ["Monkey.D.Luffy (Sec Alt Art)", "One Piece", "OP-05 Awakening", "OP05-119", "PSA", "10", 1, 280, 430, 0, "Card Show", "Ottawa Card Expo", "Marcus T.", "Trade + Cash", "TF-8408", 2, "Part of Deal Desk trade"],
    ["Pikachu with Grey Felt Hat", "Pokémon", "SVP Promos", "085", "PSA", "10", 1, 310, 490, 61.25, "eBay", "", "pokefan_99", "Sale", "TF-8395", 4, "Tracked Canada Post Xpresspost"],
    ["Giratina V (Alt Art)", "Pokémon", "Lost Origin", "186/196", "PSA", "10", 1, 880, 1290, 0, "Local", "Ottawa Meetup", "Devon K.", "Sale", "TF-8382", 6, "E-transfer verified"],
    ["Sabo (Manga Rare)", "One Piece", "OP-04 Kingdoms of Intrigue", "OP04-083", "Raw", "", 1, 520, 740, 74, "Whatnot", "Friday Night Slabs", "op_king", "Sale", "TF-8371", 8, "Live stream auction"],
    ["Gengar VMAX (Alt Art)", "Pokémon", "Fusion Strike", "271/264", "PSA", "10", 1, 720, 1060, 0, "Card Show", "Toronto Card Show", "Sora Collectibles", "Sale", "TF-8359", 10, "Vendor-to-vendor cash deal"],
    ["Magikarp (Illustration Rare)", "Pokémon", "Paldea Evolved", "203/193", "Raw", "", 2, 165, 265, 0, "Instagram", "", "@kanto_vault", "Sale", "TF-8340", 13, "DM claim, shipped bubble mailer"],
    ["Boa Hancock (Alt Art)", "One Piece", "OP-07 500 Years", "OP07-051", "PSA", "10", 1, 430, 625, 78.1, "eBay", "", "grandline_tcg", "Sale", "TF-8325", 16, "Authenticity Guarantee"],
    ["Blastoise ex (SIR)", "Pokémon", "Scarlet & Violet 151", "200/165", "PSA", "10", 1, 245, 385, 0, "Card Show", "Toronto Card Show", "Walk-up Collector", "Sale", "TF-8311", 19, "Cash table sale"],
    ["Lugia V (Alt Art)", "Pokémon", "Silver Tempest", "186/195", "Raw", "", 1, 220, 325, 32.5, "Whatnot", "Sunday Singles", "silver_ho_oh", "Sale", "TF-8298", 22, "Buy-it-now claim"],
    ["Portgas.D.Ace (Manga Rare)", "One Piece", "OP-02 Paramount War", "OP02-013", "BGS", "9.5", 1, 1180, 1650, 0, "Card Show", "Montreal TCG Expo", "Julien R.", "Trade + Cash", "TF-8274", 25, "High-end slab move"],
    ["Greninja ex (SIR)", "Pokémon", "Twilight Masquerade", "214/167", "Raw", "", 1, 275, 420, 0, "Local", "", "Alex M.", "Sale", "TF-8259", 28, "Local cash pickup"],
  ];

  for (const s of seedSales) {
    await sql.exec(
      `INSERT INTO tradefloor.sales (
        user_id, card_name, game, set_name, card_number, grading_company, grade,
        quantity_sold, cost_basis_per_card, gross_price_per_card, fees, channel,
        show_event, buyer_name, deal_type, receipt_code, sale_date, notes
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12,
        $13, $14, $15, $16, $17, $18
      )`,
      [userId, s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9], s[10], s[11], s[12], s[13], s[14], daysAgoIso(s[15]), s[16]]
    );
  }

  await seedDemoShows(sql, userId);
  return userId;
}

/** Create the shared demo workspace when demo access is enabled. No-op otherwise. */
export async function seedDemoIfEnabled(): Promise<DemoSeedResult> {
  if (!isDemoEnabled()) return { seeded: false };
  const email = demoEmail();
  const existing = await db().one<{ id: number }>("SELECT id FROM tradefloor.users WHERE is_demo = 1 LIMIT 1");
  if (existing) {
    await withTransaction((tx) => seedDemoShows(tx, existing.id));
    return { seeded: false, email };
  }

  const { password, generated } = demoPassword();
  try {
    await withTransaction((tx) => insertDemoWorkspace(tx, email, password));
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    return { seeded: false, email };
  }
  return { seeded: true, email, password: generated ? password : undefined };
}
