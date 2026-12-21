export interface CardLookupItem {
  externalId: string;
  name: string;
  game: "Pokémon" | "One Piece";
  setName: string;
  setCode?: string;
  cardNumber: string;
  rarity: string;
  marketPriceUsd: number;
  imageUrl: string;
  source: "live" | "catalog";
}

interface CacheEntry {
  expiresAt: number;
  items: CardLookupItem[];
}

const searchCache = new Map<string, CacheEntry>();
let optcgAllCache: { expiresAt: number; items: CardLookupItem[] } | null = null;
const CACHE_TTL_MS = 10 * 60 * 1000;

const FALLBACK_CATALOG: CardLookupItem[] = [
  // Pokémon flagship singles
  { externalId: "swsh7-215", name: "Umbreon VMAX (Alt Art)", game: "Pokémon", setName: "Evolving Skies", setCode: "swsh7", cardNumber: "215/203", rarity: "Secret Rare", marketPriceUsd: 985, imageUrl: "https://images.pokemontcg.io/swsh7/215_hires.png", source: "catalog" },
  { externalId: "sv3pt5-199", name: "Charizard ex (SIR)", game: "Pokémon", setName: "Scarlet & Violet 151", setCode: "sv3pt5", cardNumber: "199/165", rarity: "Special Illustration Rare", marketPriceUsd: 225, imageUrl: "https://images.pokemontcg.io/sv3pt5/199_hires.png", source: "catalog" },
  { externalId: "svp-85", name: "Pikachu with Grey Felt Hat", game: "Pokémon", setName: "SVP Black Star Promos", setCode: "svp", cardNumber: "085", rarity: "Promo", marketPriceUsd: 145, imageUrl: "https://images.pokemontcg.io/svp/85_hires.png", source: "catalog" },
  { externalId: "swsh11-186", name: "Giratina V (Alt Art)", game: "Pokémon", setName: "Lost Origin", setCode: "swsh11", cardNumber: "186/196", rarity: "Ultra Rare", marketPriceUsd: 440, imageUrl: "https://images.pokemontcg.io/swsh11/186_hires.png", source: "catalog" },
  { externalId: "swsh12-186", name: "Lugia V (Alt Art)", game: "Pokémon", setName: "Silver Tempest", setCode: "swsh12", cardNumber: "186/195", rarity: "Ultra Rare", marketPriceUsd: 235, imageUrl: "https://images.pokemontcg.io/swsh12/186_hires.png", source: "catalog" },
  { externalId: "swsh7-218", name: "Rayquaza VMAX (Alt Art)", game: "Pokémon", setName: "Evolving Skies", setCode: "swsh7", cardNumber: "218/203", rarity: "Secret Rare", marketPriceUsd: 465, imageUrl: "https://images.pokemontcg.io/swsh7/218_hires.png", source: "catalog" },
  { externalId: "swsh8-271", name: "Gengar VMAX (Alt Art)", game: "Pokémon", setName: "Fusion Strike", setCode: "swsh8", cardNumber: "271/264", rarity: "Secret Rare", marketPriceUsd: 388, imageUrl: "https://images.pokemontcg.io/swsh8/271_hires.png", source: "catalog" },
  { externalId: "sv6-214", name: "Greninja ex (SIR)", game: "Pokémon", setName: "Twilight Masquerade", setCode: "sv6", cardNumber: "214/167", rarity: "Special Illustration Rare", marketPriceUsd: 298, imageUrl: "https://images.pokemontcg.io/sv6/214_hires.png", source: "catalog" },
  { externalId: "sv4pt5-232", name: "Mew ex (Bubble Mew SIR)", game: "Pokémon", setName: "Paldean Fates", setCode: "sv4pt5", cardNumber: "232/091", rarity: "Special Illustration Rare", marketPriceUsd: 270, imageUrl: "https://images.pokemontcg.io/sv4pt5/232_hires.png", source: "catalog" },
  { externalId: "sv2-203", name: "Magikarp (Illustration Rare)", game: "Pokémon", setName: "Paldea Evolved", setCode: "sv2", cardNumber: "203/193", rarity: "Illustration Rare", marketPriceUsd: 182, imageUrl: "https://images.pokemontcg.io/sv2/203_hires.png", source: "catalog" },
  { externalId: "sv3pt5-200", name: "Blastoise ex (SIR)", game: "Pokémon", setName: "Scarlet & Violet 151", setCode: "sv3pt5", cardNumber: "200/165", rarity: "Special Illustration Rare", marketPriceUsd: 78, imageUrl: "https://images.pokemontcg.io/sv3pt5/200_hires.png", source: "catalog" },
  { externalId: "sv3pt5-198", name: "Venusaur ex (SIR)", game: "Pokémon", setName: "Scarlet & Violet 151", setCode: "sv3pt5", cardNumber: "198/165", rarity: "Special Illustration Rare", marketPriceUsd: 68, imageUrl: "https://images.pokemontcg.io/sv3pt5/198_hires.png", source: "catalog" },
  { externalId: "sv8-238", name: "Pikachu ex (SIR)", game: "Pokémon", setName: "Surging Sparks", setCode: "sv8", cardNumber: "238/191", rarity: "Special Illustration Rare", marketPriceUsd: 415, imageUrl: "https://images.pokemontcg.io/sv8/238_hires.png", source: "catalog" },
  // One Piece flagship singles (including OP-01 Romance Dawn depth)
  { externalId: "OP05-119", name: "Monkey.D.Luffy (Gear 5 Manga Rare)", game: "One Piece", setName: "OP-05 Awakening of the New Era", setCode: "OP05", cardNumber: "OP05-119", rarity: "Manga Rare", marketPriceUsd: 2650, imageUrl: "https://en.onepiece-cardgame.com/images/cardlist/card/OP05-119_p3.png", source: "catalog" },
  { externalId: "OP01-120", name: "Shanks (Manga Rare)", game: "One Piece", setName: "OP-01 Romance Dawn", setCode: "OP01", cardNumber: "OP01-120", rarity: "Manga Rare", marketPriceUsd: 780, imageUrl: "https://en.onepiece-cardgame.com/images/cardlist/card/OP01-120_p2.png", source: "catalog" },
  { externalId: "OP01-016", name: "Nami (Parallel Alt Art)", game: "One Piece", setName: "OP-01 Romance Dawn", setCode: "OP01", cardNumber: "OP01-016", rarity: "Parallel Rare", marketPriceUsd: 215, imageUrl: "https://en.onepiece-cardgame.com/images/cardlist/card/OP01-016_p1.png", source: "catalog" },
  { externalId: "OP01-001", name: "Roronoa Zoro (Parallel Leader)", game: "One Piece", setName: "OP-01 Romance Dawn", setCode: "OP01", cardNumber: "OP01-001", rarity: "Leader Parallel", marketPriceUsd: 145, imageUrl: "https://en.onepiece-cardgame.com/images/cardlist/card/OP01-001_p1.png", source: "catalog" },
  { externalId: "OP01-025", name: "Roronoa Zoro (Alt Art)", game: "One Piece", setName: "OP-01 Romance Dawn", setCode: "OP01", cardNumber: "OP01-025", rarity: "Super Rare", marketPriceUsd: 52, imageUrl: "https://en.onepiece-cardgame.com/images/cardlist/card/OP01-025_p1.png", source: "catalog" },
  { externalId: "OP01-121", name: "Yamato (Secret Rare Alt Art)", game: "One Piece", setName: "OP-01 Romance Dawn", setCode: "OP01", cardNumber: "OP01-121", rarity: "Secret Rare", marketPriceUsd: 68, imageUrl: "https://en.onepiece-cardgame.com/images/cardlist/card/OP01-121_p1.png", source: "catalog" },
  { externalId: "OP02-013", name: "Portgas.D.Ace (Manga Rare)", game: "One Piece", setName: "OP-02 Paramount War", setCode: "OP02", cardNumber: "OP02-013", rarity: "Manga Rare", marketPriceUsd: 920, imageUrl: "https://en.onepiece-cardgame.com/images/cardlist/card/OP02-013_p2.png", source: "catalog" },
  { externalId: "OP06-118", name: "Roronoa Zoro (Manga Rare)", game: "One Piece", setName: "OP-06 Wings of the Captain", setCode: "OP06", cardNumber: "OP06-118", rarity: "Manga Rare", marketPriceUsd: 690, imageUrl: "https://en.onepiece-cardgame.com/images/cardlist/card/OP06-118_p2.png", source: "catalog" },
  { externalId: "OP07-051", name: "Boa Hancock (Manga Rare)", game: "One Piece", setName: "OP-07 500 Years in the Future", setCode: "OP07", cardNumber: "OP07-051", rarity: "Manga Rare", marketPriceUsd: 620, imageUrl: "https://en.onepiece-cardgame.com/images/cardlist/card/OP07-051_p2.png", source: "catalog" },
  { externalId: "OP05-074", name: "Eustass Captain Kid (Manga Rare)", game: "One Piece", setName: "OP-05 Awakening of the New Era", setCode: "OP05", cardNumber: "OP05-074", rarity: "Manga Rare", marketPriceUsd: 560, imageUrl: "https://en.onepiece-cardgame.com/images/cardlist/card/OP05-074_p2.png", source: "catalog" },
  { externalId: "OP09-093", name: "Marshall.D.Teach (Manga Rare)", game: "One Piece", setName: "OP-09 Emperors in the New World", setCode: "OP09", cardNumber: "OP09-093", rarity: "Manga Rare", marketPriceUsd: 645, imageUrl: "https://en.onepiece-cardgame.com/images/cardlist/card/OP09-093_p2.png", source: "catalog" },
];

function compactNorm(val: string): string {
  return val.toLowerCase().replace(/[\s\-_/.]+/g, "");
}

function tokenizeQuery(raw: string): string[] {
  return raw
    .trim()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/**
 * Matches an item against multi-token queries + optional card number filter.
 * Normalizes hyphens/spaces/slashes so:
 * - "OP01", "OP01-", "OP-01" match OP01-016 / OP-01 Romance Dawn
 * - "OP01016" matches OP01-016
 * - "OP01 Nami" or "OP01- Nami" matches Nami cards from OP01
 * - "199/165" or "sv3pt5-199" matches Charizard ex (SIR)
 */
function scoreItemMatch(item: CardLookupItem, query: string, number?: string): number {
  const tokens = tokenizeQuery(query);
  const numTokens = tokenizeQuery(number || "");
  const allTokens = [...tokens, ...numTokens];
  if (allTokens.length === 0) return 1;

  const rawFields = [
    item.name.toLowerCase(),
    item.cardNumber.toLowerCase(),
    item.setName.toLowerCase(),
    (item.setCode || "").toLowerCase(),
    item.externalId.toLowerCase(),
  ];
  const compactFields = rawFields.map(compactNorm);

  let score = 0;
  for (const tok of allTokens) {
    const rawTok = tok.toLowerCase();
    const strippedRaw = rawTok.replace(/[-_]+$/g, "") || rawTok;
    const compTok = compactNorm(tok);
    if (!compTok) continue;

    let matched = false;
    // Exact or prefix match on cardNumber / externalId / setCode gets highest boost
    if (
      compactFields[1] === compTok ||
      compactFields[4] === compTok
    ) {
      score += 50;
      matched = true;
    } else if (
      rawFields[1].startsWith(rawTok) ||
      compactFields[1].startsWith(compTok) ||
      compactFields[3].startsWith(compTok) ||
      compactFields[4].startsWith(compTok)
    ) {
      score += 30;
      matched = true;
    } else if (rawFields[0].startsWith(strippedRaw) || compactFields[0].startsWith(compTok)) {
      score += 25;
      matched = true;
    } else if (
      rawFields.some((f) => f.includes(rawTok) || (strippedRaw && f.includes(strippedRaw))) ||
      compactFields.some((f) => f.includes(compTok))
    ) {
      score += 10;
      matched = true;
    }

    if (!matched) return 0;
  }

  return score;
}

function filterFallback(game: string, query: string, number?: string): CardLookupItem[] {
  const targetGame = game === "onepiece" ? "One Piece" : game === "pokemon" ? "Pokémon" : null;
  return FALLBACK_CATALOG.filter((item) => !targetGame || item.game === targetGame)
    .map((item) => ({ item, score: scoreItemMatch(item, query, number) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.item.marketPriceUsd - a.item.marketPriceUsd)
    .map((x) => x.item);
}

async function fetchWithTimeout(url: string, headers?: Record<string, string>, timeoutMs = 4500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { headers, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function extractPokemonUsdPrice(card: any): number {
  const prices = card?.tcgplayer?.prices;
  if (prices && typeof prices === "object") {
    const order = ["holofoil", "normal", "reverseHolofoil", "1stEditionHolofoil", "unlimitedHolofoil"];
    for (const key of order) {
      const p = prices[key];
      if (p?.market) return Number(p.market);
      if (p?.mid) return Number(p.mid);
    }
    const first = Object.values(prices)[0] as any;
    if (first?.market) return Number(first.market);
    if (first?.mid) return Number(first.mid);
  }
  const cm = card?.cardmarket?.prices;
  if (cm?.averageSellPrice) return Number(cm.averageSellPrice);
  return 0;
}

async function searchPokemonLive(query: string, number?: string): Promise<CardLookupItem[]> {
  const tokens = tokenizeQuery(query);
  const clauses: string[] = [];

  for (const tok of tokens) {
    const clean = tok.replace(/"/g, "");
    if (!clean) continue;
    // Full card id like sv3pt5-199 or swsh7-215
    if (/^[a-z]{2,}[0-9a-z]*-\d+[a-z]?$/i.test(clean)) {
      clauses.push(`id:${clean.toLowerCase()}`);
    } else if (/^\d+[a-z]?\/\d+$/i.test(clean)) {
      // Printed fraction like 199/165
      const numPart = clean.split("/")[0].replace(/^0+(?=\d)/, "");
      clauses.push(`number:${numPart}`);
    } else if (/^\d{1,4}[a-z]?$/i.test(clean)) {
      // Pure card number like 199 or 085
      const numPart = clean.replace(/^0+(?=\d)/, "");
      clauses.push(`(number:${numPart} OR number:${clean})`);
    } else if (/^(sv|swsh|sm|xy|bw|dp|base|neo|ex|ecard|pl|hgss|pop|mcd)[0-9a-z]*-?$/i.test(clean)) {
      // Set code like sv3pt5, swsh7, sv8
      const code = clean.replace(/-+$/g, "").toLowerCase();
      clauses.push(`set.id:${code}*`);
    } else {
      clauses.push(`(name:"${clean}*" OR set.name:"${clean}*")`);
    }
  }

  if (number?.trim()) {
    const cleanNum = number.trim().replace(/"/g, "").split("/")[0].replace(/^0+(?=\d)/, "");
    if (cleanNum) clauses.push(`number:${cleanNum}`);
  }

  if (clauses.length === 0) return [];
  const q = clauses.join(" ");
  const url = `https://api.pokemontcg.io/v2/cards?q=${encodeURIComponent(q)}&pageSize=24&orderBy=-set.releaseDate`;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (process.env.POKEMON_TCG_API_KEY) {
    headers["X-Api-Key"] = process.env.POKEMON_TCG_API_KEY;
  }

  const res = await fetchWithTimeout(url, headers, 4500);
  if (!res.ok) throw new Error(`PokemonTCG API ${res.status}`);
  const json = (await res.json()) as { data?: any[] };
  if (!Array.isArray(json.data)) return [];

  return json.data.map((c) => ({
    externalId: String(c.id || ""),
    name: String(c.name || "Unknown Card"),
    game: "Pokémon" as const,
    setName: String(c.set?.name || ""),
    setCode: String(c.set?.id || ""),
    cardNumber: c.set?.printedTotal ? `${c.number}/${c.set.printedTotal}` : String(c.number || ""),
    rarity: String(c.rarity || "Rare"),
    marketPriceUsd: Number(extractPokemonUsdPrice(c).toFixed(2)),
    imageUrl: String(c.images?.large || c.images?.small || ""),
    source: "live" as const,
  }));
}

async function searchOnePieceLive(query: string, number?: string): Promise<CardLookupItem[]> {
  const now = Date.now();
  if (!optcgAllCache || optcgAllCache.expiresAt < now) {
    const res = await fetchWithTimeout("https://optcgapi.com/api/allSetCards/", { Accept: "application/json" }, 6500);
    if (!res.ok) throw new Error(`OPTCG API ${res.status}`);
    const raw = (await res.json()) as any[];
    if (!Array.isArray(raw)) return [];
    const mapped: CardLookupItem[] = raw.map((c) => {
      const cardNum = String(c.card_set_id || "");
      const setCode = String(c.set_id || cardNum.split("-")[0] || "");
      return {
        externalId: String(c.card_set_id || c.card_image_id || ""),
        name: String(c.card_name || "Unknown Card"),
        game: "One Piece" as const,
        setName: String(c.set_name || c.set_id || ""),
        setCode,
        cardNumber: cardNum,
        rarity: String(c.rarity || "Rare"),
        marketPriceUsd: Number(c.market_price || c.inventory_price || 0),
        imageUrl: String(c.card_image || ""),
        source: "live" as const,
      };
    });
    optcgAllCache = { expiresAt: now + CACHE_TTL_MS, items: mapped };
  }

  return optcgAllCache.items
    .map((c) => ({ item: c, score: scoreItemMatch(c, query, number) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.item.marketPriceUsd - a.item.marketPriceUsd)
    .slice(0, 30)
    .map((x) => x.item);
}

export async function lookupCards(game: string, query: string, number?: string): Promise<CardLookupItem[]> {
  const normGame = (game || "pokemon").toLowerCase();
  const normQ = (query || "").trim();
  const normNum = (number || "").trim();

  if (!normQ && !normNum) {
    return filterFallback(normGame, "", "");
  }

  const cacheKey = `${normGame}:${normQ.toLowerCase()}:${normNum.toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  const fallback = filterFallback(normGame, normQ, normNum);

  try {
    const live =
      normGame === "onepiece"
        ? await searchOnePieceLive(normQ, normNum)
        : await searchPokemonLive(normQ, normNum);

    const merged = live.length > 0 ? live : fallback;
    searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, items: merged });
    return merged;
  } catch {
    return fallback;
  }
}
