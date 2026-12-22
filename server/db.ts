import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import path from "node:path";
import fs from "node:fs";

const dataDir = path.resolve(process.cwd(), "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = process.env.TRADEFLOOR_DB_PATH || path.join(dataDir, "tradefloor.db");
export const db = new DatabaseSync(dbPath);

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(":");
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL,
      vendor_name TEXT NOT NULL DEFAULT 'TradeFloor Vendor',
      password_hash TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'CAD',
      usd_to_cad_rate REAL NOT NULL DEFAULT 1.38,
      default_cash_pct REAL NOT NULL DEFAULT 70,
      default_trade_pct REAL NOT NULL DEFAULT 80,
      default_fee_pct REAL NOT NULL DEFAULT 12.5,
      theme TEXT NOT NULL DEFAULT 'light',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      game TEXT NOT NULL DEFAULT 'Pokémon',
      set_name TEXT NOT NULL DEFAULT '',
      card_number TEXT NOT NULL DEFAULT '',
      rarity TEXT NOT NULL DEFAULT 'Secret Rare',
      condition TEXT NOT NULL DEFAULT 'NM',
      is_graded INTEGER NOT NULL DEFAULT 0,
      grading_company TEXT NOT NULL DEFAULT 'Raw',
      grade TEXT NOT NULL DEFAULT '',
      cert_number TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL DEFAULT 1,
      cost_basis REAL NOT NULL DEFAULT 0,
      market_value REAL NOT NULL DEFAULT 0,
      asking_price REAL NOT NULL DEFAULT 0,
      location_tag TEXT NOT NULL DEFAULT 'Display Case A',
      image_url TEXT NOT NULL DEFAULT '',
      external_card_id TEXT NOT NULL DEFAULT '',
      purchase_source TEXT NOT NULL DEFAULT 'Card Show',
      notes TEXT NOT NULL DEFAULT '',
      is_favorite INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      card_id INTEGER,
      card_name TEXT NOT NULL,
      game TEXT NOT NULL DEFAULT 'Pokémon',
      set_name TEXT NOT NULL DEFAULT '',
      card_number TEXT NOT NULL DEFAULT '',
      grading_company TEXT NOT NULL DEFAULT 'Raw',
      grade TEXT NOT NULL DEFAULT '',
      quantity_sold INTEGER NOT NULL DEFAULT 1,
      cost_basis_per_card REAL NOT NULL DEFAULT 0,
      gross_price_per_card REAL NOT NULL DEFAULT 0,
      fees REAL NOT NULL DEFAULT 0,
      channel TEXT NOT NULL DEFAULT 'Card Show',
      show_event TEXT NOT NULL DEFAULT '',
      buyer_name TEXT NOT NULL DEFAULT '',
      deal_type TEXT NOT NULL DEFAULT 'Sale',
      receipt_code TEXT NOT NULL DEFAULT '',
      sale_date TEXT NOT NULL DEFAULT (datetime('now')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      show_session_id INTEGER,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS show_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      start_date TEXT NOT NULL DEFAULT (date('now')),
      end_date TEXT NOT NULL DEFAULT (date('now')),
      table_fee REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      is_active INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS show_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      show_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      category TEXT NOT NULL DEFAULT 'Supplies',
      description TEXT NOT NULL DEFAULT '',
      amount REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (show_id) REFERENCES show_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // Safe column migrations for existing databases
  const saleCols = db.prepare("PRAGMA table_info(sales)").all() as { name: string }[];
  const saleColNames = new Set(saleCols.map((c) => c.name));
  if (!saleColNames.has("payment_method")) {
    db.exec("ALTER TABLE sales ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'Cash';");
  }
  if (!saleColNames.has("show_session_id")) {
    db.exec("ALTER TABLE sales ADD COLUMN show_session_id INTEGER;");
  }

  seedDemoWorkspace();

  // One-time migration: switch existing workspaces to the Collectr-inspired light default.
  db.exec("CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);");
  const migrated = db.prepare("SELECT value FROM app_meta WHERE key = 'theme_light_default_v2'").get();
  if (!migrated) {
    db.prepare("UPDATE users SET theme = 'light'").run();
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('theme_light_default_v2', '1')").run();
  }

  // One-time migration: TradeFloor receipt prefix on existing sales.
  const tfMigrated = db.prepare("SELECT value FROM app_meta WHERE key = 'receipt_prefix_tf'").get();
  if (!tfMigrated) {
    db.prepare("UPDATE sales SET receipt_code = 'TF-' || substr(receipt_code, 4) WHERE receipt_code LIKE 'CS-%' OR receipt_code LIKE 'DD-%'").run();
    db.prepare("UPDATE users SET email = 'rakesh@tradefloor.app' WHERE is_demo = 1 AND email = 'rakesh@cardstock.app'").run();
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('receipt_prefix_tf', '1')").run();
  }

  seedDemoShows();
}

function seedDemoShows(): void {
  const demo = db.prepare("SELECT id FROM users WHERE is_demo = 1 LIMIT 1").get() as { id: number } | undefined;
  if (!demo) return;
  const existingShow = db.prepare("SELECT id FROM show_sessions WHERE user_id = ? LIMIT 1").get(demo.id);
  if (existingShow) return;

  const insertShow = db.prepare(`
    INSERT INTO show_sessions (user_id, name, location, start_date, end_date, table_fee, status, is_active, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const today = new Date().toISOString().slice(0, 10);
  const pastStart = new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10);
  const pastEnd = new Date(Date.now() - 19 * 86400000).toISOString().slice(0, 10);

  const activeInfo = insertShow.run(
    demo.id,
    "Toronto Card Expo — Winter 2026",
    "International Centre, Toronto ON",
    today,
    today,
    350,
    "active",
    1,
    "Corner booth B-14. High-end Pokémon & One Piece slab showcase."
  );
  const activeShowId = Number(activeInfo.lastInsertRowid);

  const pastInfo = insertShow.run(
    demo.id,
    "Ottawa Card Expo — Fall 2026",
    "EY Centre, Ottawa ON",
    pastStart,
    pastEnd,
    250,
    "completed",
    0,
    "Strong weekend velocity on 151 & One Piece Manga slabs."
  );
  const pastShowId = Number(pastInfo.lastInsertRowid);

  const insertExpense = db.prepare(`
    INSERT INTO show_expenses (show_id, user_id, category, description, amount)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertExpense.run(activeShowId, demo.id, "Supplies", "Card Savers, Toploaders & Team Bags", 40);
  insertExpense.run(activeShowId, demo.id, "Travel", "Venue Weekend Parking Pass", 25);

  insertExpense.run(pastShowId, demo.id, "Supplies", "Display Case Risers & Price Stickers", 30);
  insertExpense.run(pastShowId, demo.id, "Food", "Booth Lunch & Coffee", 15);

  // Link seeded Card Show sales to the two shows with realistic payment methods
  const cardShowSales = db
    .prepare("SELECT id, deal_type, show_event FROM sales WHERE user_id = ? AND channel = 'Card Show' ORDER BY sale_date DESC")
    .all(demo.id) as { id: number; deal_type: string; show_event: string }[];

  const methods = ["Cash", "e-Transfer", "Card", "Cash", "Trade"];
  cardShowSales.forEach((s, idx) => {
    const showId = idx < 3 ? activeShowId : pastShowId;
    const showName = idx < 3 ? "Toronto Card Expo — Winter 2026" : "Ottawa Card Expo — Fall 2026";
    const pm = s.deal_type.includes("Trade") ? "Trade" : methods[idx % methods.length];
    db.prepare("UPDATE sales SET show_session_id = ?, show_event = ?, payment_method = ? WHERE id = ?").run(
      showId,
      showName,
      pm,
      s.id
    );
  });

  // Set realistic payment methods on non-show sales too
  db.prepare("UPDATE sales SET payment_method = 'Card' WHERE user_id = ? AND channel IN ('eBay', 'Whatnot')").run(demo.id);
  db.prepare("UPDATE sales SET payment_method = 'e-Transfer' WHERE user_id = ? AND channel IN ('Local', 'Instagram')").run(demo.id);
}

export function getDemoUserId(): number {
  const existing = db.prepare("SELECT id FROM users WHERE is_demo = 1 LIMIT 1").get() as { id: number } | undefined;
  if (existing) return existing.id;
  seedDemoWorkspace();
  const created = db.prepare("SELECT id FROM users WHERE is_demo = 1 LIMIT 1").get() as { id: number };
  return created.id;
}

function daysAgoIso(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString();
}

function seedDemoWorkspace(): void {
  const existing = db.prepare("SELECT id FROM users WHERE is_demo = 1 LIMIT 1").get() as { id: number } | undefined;
  if (existing) return;

  const insertUser = db.prepare(`
    INSERT INTO users (email, username, vendor_name, password_hash, currency, usd_to_cad_rate, default_cash_pct, default_trade_pct, default_fee_pct, theme, is_demo)
    VALUES (?, ?, ?, ?, 'CAD', 1.38, 70, 80, 12.5, 'light', 1)
  `);
  const info = insertUser.run(
    "rakesh@tradefloor.app",
    "rakesh",
    "Northline Cards & Slabs",
    hashPassword("tradefloor-demo-2026")
  );
  const userId = Number(info.lastInsertRowid);

  // All canonical prices stored in CAD
  const seedCards = [
    {
      name: "Umbreon VMAX (Alt Art)",
      game: "Pokémon",
      set_name: "Evolving Skies",
      card_number: "215/203",
      rarity: "Secret Rare",
      condition: "NM",
      is_graded: 1,
      grading_company: "PSA",
      grade: "10",
      cert_number: "91482034",
      quantity: 1,
      cost_basis: 1480,
      market_value: 2050,
      asking_price: 2150,
      location_tag: "Grail Case A",
      image_url: "https://images.pokemontcg.io/swsh7/215_hires.png",
      external_card_id: "swsh7-215",
      purchase_source: "Toronto Card Show",
      notes: "Clean centering, fresh cert, high demand at tables.",
      is_favorite: 1,
    },
    {
      name: "Monkey.D.Luffy (Gear 5 Manga)",
      game: "One Piece",
      set_name: "OP-05 Awakening of the New Era",
      card_number: "OP05-119",
      rarity: "Manga Rare",
      condition: "NM",
      is_graded: 1,
      grading_company: "PSA",
      grade: "10",
      cert_number: "88741209",
      quantity: 1,
      cost_basis: 3450,
      market_value: 4650,
      asking_price: 4800,
      location_tag: "Grail Case A",
      image_url: "https://en.onepiece-cardgame.com/images/cardlist/card/OP05-119_p3.png",
      external_card_id: "OP05-119",
      purchase_source: "Trade-In Deal Desk",
      notes: "Flagship One Piece centerpiece. Hold firm near ask.",
      is_favorite: 1,
    },
    {
      name: "Charizard ex (SIR)",
      game: "Pokémon",
      set_name: "Scarlet & Violet 151",
      card_number: "199/165",
      rarity: "Special Illustration Rare",
      condition: "NM",
      is_graded: 1,
      grading_company: "PSA",
      grade: "10",
      cert_number: "94201881",
      quantity: 2,
      cost_basis: 495,
      market_value: 740,
      asking_price: 780,
      location_tag: "Grail Case A",
      image_url: "https://images.pokemontcg.io/sv3pt5/199_hires.png",
      external_card_id: "sv3pt5-199",
      purchase_source: "Local Collection Buy",
      notes: "Fastest mover in 151. Two sequential slabs.",
      is_favorite: 1,
    },
    {
      name: "Roronoa Zoro (Manga Rare)",
      game: "One Piece",
      set_name: "OP-06 Wings of the Captain",
      card_number: "OP06-118",
      rarity: "Manga Rare",
      condition: "NM",
      is_graded: 1,
      grading_company: "BGS",
      grade: "9.5",
      cert_number: "0016748921",
      quantity: 1,
      cost_basis: 1120,
      market_value: 1580,
      asking_price: 1650,
      location_tag: "Grail Case B",
      image_url: "https://en.onepiece-cardgame.com/images/cardlist/card/OP06-118_p2.png",
      external_card_id: "OP06-118",
      purchase_source: "Ottawa Card Expo",
      notes: "Quad 9.5+ subgrades (10 Surface, 9.5 Centering).",
      is_favorite: 1,
    },
    {
      name: "Pikachu with Grey Felt Hat",
      game: "Pokémon",
      set_name: "SVP Black Star Promos",
      card_number: "085",
      rarity: "Promo",
      condition: "NM",
      is_graded: 1,
      grading_company: "PSA",
      grade: "10",
      cert_number: "90331456",
      quantity: 2,
      cost_basis: 310,
      market_value: 465,
      asking_price: 495,
      location_tag: "Slab Row 1",
      image_url: "https://images.pokemontcg.io/svp/85_hires.png",
      external_card_id: "svp-85",
      purchase_source: "Bulk Grading Sub",
      notes: "Always attracts walk-up traffic at weekend shows.",
      is_favorite: 0,
    },
    {
      name: "Lugia V (Alt Art)",
      game: "Pokémon",
      set_name: "Silver Tempest",
      card_number: "186/195",
      rarity: "Ultra Rare",
      condition: "NM",
      is_graded: 1,
      grading_company: "CGC",
      grade: "10",
      cert_number: "1401089204",
      quantity: 1,
      cost_basis: 420,
      market_value: 615,
      asking_price: 650,
      location_tag: "Slab Row 1",
      image_url: "https://images.pokemontcg.io/swsh12/186_hires.png",
      external_card_id: "swsh12-186",
      purchase_source: "Trade-In Deal Desk",
      notes: "Gem Mint 10 Pristine label.",
      is_favorite: 0,
    },
    {
      name: "Giratina V (Alt Art)",
      game: "Pokémon",
      set_name: "Lost Origin",
      card_number: "186/196",
      rarity: "Ultra Rare",
      condition: "NM",
      is_graded: 0,
      grading_company: "Raw",
      grade: "",
      cert_number: "",
      quantity: 1,
      cost_basis: 440,
      market_value: 610,
      asking_price: 640,
      location_tag: "Raw Showcase",
      image_url: "https://images.pokemontcg.io/swsh11/186_hires.png",
      external_card_id: "swsh11-186",
      purchase_source: "Card Show Buy (72%)",
      notes: "Strong PSA 10 candidate — clean back corners.",
      is_favorite: 1,
    },
    {
      name: "Rayquaza VMAX (Alt Art)",
      game: "Pokémon",
      set_name: "Evolving Skies",
      card_number: "218/203",
      rarity: "Secret Rare",
      condition: "NM",
      is_graded: 1,
      grading_company: "PSA",
      grade: "10",
      cert_number: "87190223",
      quantity: 1,
      cost_basis: 760,
      market_value: 1080,
      asking_price: 1150,
      location_tag: "Grail Case B",
      image_url: "https://images.pokemontcg.io/swsh7/218_hires.png",
      external_card_id: "swsh7-218",
      purchase_source: "Toronto Card Show",
      notes: "Strong upward comp trend last 60 days.",
      is_favorite: 0,
    },
    {
      name: "Shanks (Manga Rare)",
      game: "One Piece",
      set_name: "OP-01 Romance Dawn",
      card_number: "OP01-120",
      rarity: "Manga Rare",
      condition: "NM",
      is_graded: 1,
      grading_company: "PSA",
      grade: "10",
      cert_number: "82940112",
      quantity: 1,
      cost_basis: 1290,
      market_value: 1740,
      asking_price: 1825,
      location_tag: "Grail Case B",
      image_url: "https://en.onepiece-cardgame.com/images/cardlist/card/OP01-120_p2.png",
      external_card_id: "OP01-120",
      purchase_source: "Private Collector Buy",
      notes: "First One Piece Manga Rare — blue-chip slab.",
      is_favorite: 1,
    },
    {
      name: "Gengar VMAX (Alt Art)",
      game: "Pokémon",
      set_name: "Fusion Strike",
      card_number: "271/264",
      rarity: "Secret Rare",
      condition: "NM",
      is_graded: 0,
      grading_company: "Raw",
      grade: "",
      cert_number: "",
      quantity: 2,
      cost_basis: 380,
      market_value: 535,
      asking_price: 560,
      location_tag: "Raw Showcase",
      image_url: "https://images.pokemontcg.io/swsh8/271_hires.png",
      external_card_id: "swsh8-271",
      purchase_source: "Ottawa Card Expo",
      notes: "Both pack fresh NM, stored in magnetic one-touch.",
      is_favorite: 0,
    },
    {
      name: "Trafalgar Law (Manga Rare)",
      game: "One Piece",
      set_name: "OP-05 Awakening of the New Era",
      card_number: "OP05-069",
      rarity: "Manga Rare",
      condition: "NM",
      is_graded: 0,
      grading_company: "Raw",
      grade: "",
      cert_number: "",
      quantity: 1,
      cost_basis: 690,
      market_value: 960,
      asking_price: 1020,
      location_tag: "Raw Showcase",
      image_url: "https://en.onepiece-cardgame.com/images/cardlist/card/OP05-069_p2.png",
      external_card_id: "OP05-069",
      purchase_source: "Trade-In Deal Desk",
      notes: "Taken in at 72% cash comp. Crisp texture.",
      is_favorite: 0,
    },
    {
      name: "Greninja ex (SIR)",
      game: "Pokémon",
      set_name: "Twilight Masquerade",
      card_number: "214/167",
      rarity: "Special Illustration Rare",
      condition: "NM",
      is_graded: 0,
      grading_company: "Raw",
      grade: "",
      cert_number: "",
      quantity: 2,
      cost_basis: 275,
      market_value: 410,
      asking_price: 435,
      location_tag: "Binder 1 — Modern",
      image_url: "https://images.pokemontcg.io/sv6/214_hires.png",
      external_card_id: "sv6-214",
      purchase_source: "Local Buy",
      notes: "Liquid modern chase card.",
      is_favorite: 0,
    },
    {
      name: "Nami (Parallel Alt Art)",
      game: "One Piece",
      set_name: "OP-01 Romance Dawn",
      card_number: "OP01-016",
      rarity: "Parallel Rare",
      condition: "NM",
      is_graded: 1,
      grading_company: "PSA",
      grade: "10",
      cert_number: "86512004",
      quantity: 1,
      cost_basis: 310,
      market_value: 445,
      asking_price: 475,
      location_tag: "Slab Row 2",
      image_url: "https://en.onepiece-cardgame.com/images/cardlist/card/OP01-016_p1.png",
      external_card_id: "OP01-016",
      purchase_source: "eBay Snipe",
      notes: "Pre-errata print.",
      is_favorite: 0,
    },
    {
      name: "Mew ex (Bubble Mew SIR)",
      game: "Pokémon",
      set_name: "Paldean Fates",
      card_number: "232/091",
      rarity: "Special Illustration Rare",
      condition: "NM",
      is_graded: 1,
      grading_company: "PSA",
      grade: "10",
      cert_number: "95114208",
      quantity: 1,
      cost_basis: 415,
      market_value: 620,
      asking_price: 650,
      location_tag: "Slab Row 1",
      image_url: "https://images.pokemontcg.io/sv4pt5/232_hires.png",
      external_card_id: "sv4pt5-232",
      purchase_source: "Ottawa Card Expo",
      notes: "Huge collector momentum.",
      is_favorite: 1,
    },
    {
      name: "Portgas.D.Ace (SP Alt Art)",
      game: "One Piece",
      set_name: "OP-02 Paramount War",
      card_number: "OP02-013",
      rarity: "Super Rare Alt",
      condition: "LP",
      is_graded: 0,
      grading_company: "Raw",
      grade: "",
      cert_number: "",
      quantity: 1,
      cost_basis: 145,
      market_value: 215,
      asking_price: 230,
      location_tag: "Binder 2 — One Piece",
      image_url: "https://en.onepiece-cardgame.com/images/cardlist/card/OP02-013_p1.png",
      external_card_id: "OP02-013",
      purchase_source: "Trade-In Deal Desk",
      notes: "Minor whitening on top back edge; priced at LP.",
      is_favorite: 0,
    },
    {
      name: "Magikarp (Illustration Rare)",
      game: "Pokémon",
      set_name: "Paldea Evolved",
      card_number: "203/193",
      rarity: "Illustration Rare",
      condition: "NM",
      is_graded: 0,
      grading_company: "Raw",
      grade: "",
      cert_number: "",
      quantity: 3,
      cost_basis: 165,
      market_value: 250,
      asking_price: 270,
      location_tag: "Binder 1 — Modern",
      image_url: "https://images.pokemontcg.io/sv2/203_hires.png",
      external_card_id: "sv2-203",
      purchase_source: "Bulk Lot Buy",
      notes: "Shinji Kanda artwork — constant show inquiries.",
      is_favorite: 0,
    },
  ];

  const insertCard = db.prepare(`
    INSERT INTO cards (
      user_id, name, game, set_name, card_number, rarity, condition, is_graded,
      grading_company, grade, cert_number, quantity, cost_basis, market_value,
      asking_price, location_tag, image_url, external_card_id, purchase_source, notes, is_favorite
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const c of seedCards) {
    insertCard.run(
      userId, c.name, c.game, c.set_name, c.card_number, c.rarity, c.condition, c.is_graded,
      c.grading_company, c.grade, c.cert_number, c.quantity, c.cost_basis, c.market_value,
      c.asking_price, c.location_tag, c.image_url, c.external_card_id, c.purchase_source, c.notes, c.is_favorite
    );
  }

  const seedSales = [
    { card_name: "Charizard ex (SIR) 199/165", game: "Pokémon", set_name: "Scarlet & Violet 151", card_number: "199/165", grading_company: "PSA", grade: "10", qty: 1, cost: 495, gross: 760, fees: 0, channel: "Card Show", show_event: "Ottawa Card Expo", buyer: "Walk-up Collector", deal_type: "Sale", code: "TF-8410", daysAgo: 1, notes: "Cash table sale" },
    { card_name: "Monkey.D.Luffy (Sec Alt Art)", game: "One Piece", set_name: "OP-05 Awakening", card_number: "OP05-119", grading_company: "PSA", grade: "10", qty: 1, cost: 280, gross: 430, fees: 0, channel: "Card Show", show_event: "Ottawa Card Expo", buyer: "Marcus T.", deal_type: "Trade + Cash", code: "TF-8408", daysAgo: 2, notes: "Part of Deal Desk trade" },
    { card_name: "Pikachu with Grey Felt Hat", game: "Pokémon", set_name: "SVP Promos", card_number: "085", grading_company: "PSA", grade: "10", qty: 1, cost: 310, gross: 490, fees: 61.25, channel: "eBay", show_event: "", buyer: "pokefan_99", deal_type: "Sale", code: "TF-8395", daysAgo: 4, notes: "Tracked Canada Post Xpresspost" },
    { card_name: "Giratina V (Alt Art)", game: "Pokémon", set_name: "Lost Origin", card_number: "186/196", grading_company: "PSA", grade: "10", qty: 1, cost: 880, gross: 1290, fees: 0, channel: "Local", show_event: "Ottawa Meetup", buyer: "Devon K.", deal_type: "Sale", code: "TF-8382", daysAgo: 6, notes: "E-transfer verified" },
    { card_name: "Sabo (Manga Rare)", game: "One Piece", set_name: "OP-04 Kingdoms of Intrigue", card_number: "OP04-083", grading_company: "Raw", grade: "", qty: 1, cost: 520, gross: 740, fees: 74, channel: "Whatnot", show_event: "Friday Night Slabs", buyer: "op_king", deal_type: "Sale", code: "TF-8371", daysAgo: 8, notes: "Live stream auction" },
    { card_name: "Gengar VMAX (Alt Art)", game: "Pokémon", set_name: "Fusion Strike", card_number: "271/264", grading_company: "PSA", grade: "10", qty: 1, cost: 720, gross: 1060, fees: 0, channel: "Card Show", show_event: "Toronto Card Show", buyer: "Sora Collectibles", deal_type: "Sale", code: "TF-8359", daysAgo: 10, notes: "Vendor-to-vendor cash deal" },
    { card_name: "Magikarp (Illustration Rare)", game: "Pokémon", set_name: "Paldea Evolved", card_number: "203/193", grading_company: "Raw", grade: "", qty: 2, cost: 165, gross: 265, fees: 0, channel: "Instagram", show_event: "", buyer: "@kanto_vault", deal_type: "Sale", code: "TF-8340", daysAgo: 13, notes: "DM claim, shipped bubble mailer" },
    { card_name: "Boa Hancock (Alt Art)", game: "One Piece", set_name: "OP-07 500 Years", card_number: "OP07-051", grading_company: "PSA", grade: "10", qty: 1, cost: 430, gross: 625, fees: 78.10, channel: "eBay", show_event: "", buyer: "grandline_tcg", deal_type: "Sale", code: "TF-8325", daysAgo: 16, notes: "Authenticity Guarantee" },
    { card_name: "Blastoise ex (SIR)", game: "Pokémon", set_name: "Scarlet & Violet 151", card_number: "200/165", grading_company: "PSA", grade: "10", qty: 1, cost: 245, gross: 385, fees: 0, channel: "Card Show", show_event: "Toronto Card Show", buyer: "Walk-up Collector", deal_type: "Sale", code: "TF-8311", daysAgo: 19, notes: "Cash table sale" },
    { card_name: "Lugia V (Alt Art)", game: "Pokémon", set_name: "Silver Tempest", card_number: "186/195", grading_company: "Raw", grade: "", qty: 1, cost: 220, gross: 325, fees: 32.50, channel: "Whatnot", show_event: "Sunday Singles", buyer: "silver_ho_oh", deal_type: "Sale", code: "TF-8298", daysAgo: 22, notes: "Buy-it-now claim" },
    { card_name: "Portgas.D.Ace (Manga Rare)", game: "One Piece", set_name: "OP-02 Paramount War", card_number: "OP02-013", grading_company: "BGS", grade: "9.5", qty: 1, cost: 1180, gross: 1650, fees: 0, channel: "Card Show", show_event: "Montreal TCG Expo", buyer: "Julien R.", deal_type: "Trade + Cash", code: "TF-8274", daysAgo: 25, notes: "High-end slab move" },
    { card_name: "Greninja ex (SIR)", game: "Pokémon", set_name: "Twilight Masquerade", card_number: "214/167", grading_company: "Raw", grade: "", qty: 1, cost: 275, gross: 420, fees: 0, channel: "Local", show_event: "", buyer: "Alex M.", deal_type: "Sale", code: "TF-8259", daysAgo: 28, notes: "Local cash pickup" },
  ];

  const insertSale = db.prepare(`
    INSERT INTO sales (
      user_id, card_name, game, set_name, card_number, grading_company, grade,
      quantity_sold, cost_basis_per_card, gross_price_per_card, fees, channel,
      show_event, buyer_name, deal_type, receipt_code, sale_date, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const s of seedSales) {
    insertSale.run(
      userId, s.card_name, s.game, s.set_name, s.card_number, s.grading_company, s.grade,
      s.qty, s.cost, s.gross, s.fees, s.channel, s.show_event, s.buyer, s.deal_type,
      s.code, daysAgoIso(s.daysAgo), s.notes
    );
  }
}
