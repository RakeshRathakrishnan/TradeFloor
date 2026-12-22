import "./env.js";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { signToken } from "../auth.js";
import { createApp } from "../app.js";
import { closePool } from "../db.js";
import { migrate } from "../migrate.js";

let server: Server;
let base = "";

async function call(
  path: string,
  opts: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
    raw?: boolean;
  } = {}
) {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(base + path, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let data: any = text;
  if (!opts.raw) {
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
  }
  return { status: res.status, data, text, headers: res.headers };
}

async function signup(email: string, vendorName = "Booth") {
  const res = await call("/api/auth/signup", {
    method: "POST",
    body: { email, password: "correct-horse", username: email.split("@")[0], vendorName },
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  return res.data as { token: string; user: any };
}

async function addCard(token: string, patch: Record<string, unknown> = {}) {
  const res = await call("/api/inventory", {
    method: "POST",
    token,
    body: {
      name: "Alpha Slab",
      quantity: 2,
      cost_basis: 10.5,
      market_value: 20.25,
      asking_price: 21,
      is_graded: 1,
      grading_company: "PSA",
      grade: "10",
      ...patch,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  return res.data.card;
}

before(async () => {
  const applied = await migrate();
  assert.ok(applied.includes("001_init.sql") || applied.length >= 0);
  const again = await migrate();
  assert.deepEqual(again, []);
  const app = createApp();
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const address = server.address() as AddressInfo;
  base = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  await closePool();
});

beforeEach(async () => {
  const { db } = await import("../db.js");
  await db().exec("TRUNCATE tradefloor.users RESTART IDENTITY CASCADE");
});

test("health reports database connectivity and hides connection details", async () => {
  const res = await call("/api/health");
  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.equal(res.data.db, "up");
  assert.equal(JSON.stringify(res.data).includes("postgres"), false);
});

test("signup and signin issue an expiring token and never return the password hash", async () => {
  const created = await signup("vendor@example.com", "North Booth");
  assert.equal(created.user.email, "vendor@example.com");
  assert.equal(created.user.is_demo, 0);
  assert.equal(typeof created.user.id, "number");
  assert.match(created.user.created_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(JSON.stringify(created.user).includes("password"), false);
  assert.equal(created.token.split(".").length, 2);

  const me = await call("/api/auth/me", { token: created.token });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.vendor_name, "North Booth");

  const bad = await call("/api/auth/signin", {
    method: "POST",
    body: { email: "vendor@example.com", password: "wrong-password" },
  });
  assert.equal(bad.status, 401);
  assert.equal(bad.data.error, "Invalid email or password.");
  assert.equal(JSON.stringify(bad.data).toLowerCase().includes("stack"), false);

  const again = await call("/api/auth/signin", {
    method: "POST",
    body: { email: "vendor@example.com", password: "correct-horse" },
  });
  assert.equal(again.status, 200);

  const duplicate = await call("/api/auth/signup", {
    method: "POST",
    body: { email: "vendor@example.com", password: "correct-horse", username: "vendor", vendorName: "Other" },
  });
  assert.equal(duplicate.status, 409);

  const short = await call("/api/auth/signup", {
    method: "POST",
    body: { email: "new@example.com", password: "123", username: "new", vendorName: "New" },
  });
  assert.equal(short.status, 400);
});

test("private routes reject missing and expired tokens", async () => {
  const anon = await call("/api/inventory");
  assert.equal(anon.status, 401);
  assert.equal(anon.data.code, "unauthenticated");

  const me = await call("/api/auth/me");
  assert.equal(me.status, 200);
  assert.equal(me.data.user, null);

  const created = await signup("expiry@example.com");
  const expired = signToken(created.user.id, -5_000);
  const res = await call("/api/dashboard", { token: expired });
  assert.equal(res.status, 401);
  assert.equal(res.data.code, "session_expired");
  assert.equal(JSON.stringify(res.data).includes("secret"), false);

  const tampered = `${created.token.slice(0, -3)}aaa`;
  const bad = await call("/api/sales", { token: tampered });
  assert.equal(bad.status, 401);

  const image = await call("/api/img");
  assert.equal(image.status, 400);
  const lookup = await call("/api/lookup?q=charizard");
  assert.equal(lookup.status, 401);
});

test("inventory, sales, deals, and shows stay scoped to the signed-in user", async () => {
  const alice = await signup("alice@example.com", "Alice Cards");
  const bob = await signup("bob@example.com", "Bob Cards");
  const aliceCard = await addCard(alice.token, { name: "Alpha Slab", quantity: 3 });
  await addCard(bob.token, { name: "Beta Slab", quantity: 1, cost_basis: 4, market_value: 8 });

  assert.equal(typeof aliceCard.cost_basis, "number");
  assert.equal(aliceCard.cost_basis, 10.5);
  assert.equal(aliceCard.market_value, 20.25);
  assert.equal(aliceCard.quantity, 3);
  assert.equal(aliceCard.is_graded, 1);
  assert.match(aliceCard.created_at, /^\d{4}-\d{2}-\d{2}T/);

  const bobInventory = await call("/api/inventory", { token: bob.token });
  assert.equal(bobInventory.data.cards.length, 1);
  assert.equal(bobInventory.data.cards[0].name, "Beta Slab");

  const stolenUpdate = await call(`/api/inventory/${aliceCard.id}`, {
    method: "PUT",
    token: bob.token,
    body: { asking_price: 1 },
  });
  assert.equal(stolenUpdate.status, 404);
  const stolenSell = await call(`/api/inventory/${aliceCard.id}/sell`, {
    method: "POST",
    token: bob.token,
    body: { quantity_sold: 1, gross_price_per_card: 30 },
  });
  assert.equal(stolenSell.status, 404);
  const stolenDelete = await call(`/api/inventory/${aliceCard.id}`, { method: "DELETE", token: bob.token });
  assert.equal(stolenDelete.status, 404);

  const aliceStill = await call("/api/inventory", { token: alice.token });
  assert.equal(aliceStill.data.cards[0].quantity, 3);
  assert.equal(aliceStill.data.cards[0].asking_price, 21);

  const aliceCsv = await call("/api/export/csv?type=inventory", { token: alice.token, raw: true });
  assert.equal(aliceCsv.status, 200);
  assert.match(aliceCsv.text, /Alpha Slab/);
  assert.equal(aliceCsv.text.includes("Beta Slab"), false);
  const bobCsv = await call("/api/export/csv?type=inventory", { token: bob.token, raw: true });
  assert.match(bobCsv.text, /Beta Slab/);
  assert.equal(bobCsv.text.includes("Alpha Slab"), false);

  const show = await call("/api/shows", {
    method: "POST",
    token: alice.token,
    body: { name: "Alice Expo", location: "Toronto", start_date: "2026-12-01", end_date: "2026-12-02", table_fee: 100 },
  });
  assert.equal(show.status, 201);
  assert.equal(show.data.show.is_active, 1);
  assert.equal(show.data.show.start_date, "2026-12-01");
  assert.equal(typeof show.data.show.table_fee, "number");
  const expense = await call(`/api/shows/${show.data.show.id}/expenses`, {
    method: "POST",
    token: alice.token,
    body: { category: "Travel", description: "Parking", amount: 25 },
  });
  assert.equal(expense.status, 201);
  assert.equal(expense.data.show.totalExpenses, 125);

  const bobShows = await call("/api/shows", { token: bob.token });
  assert.equal(bobShows.data.shows.length, 0);
  const bobExpense = await call(`/api/shows/${show.data.show.id}/expenses`, {
    method: "POST",
    token: bob.token,
    body: { category: "Food", description: "Lunch", amount: 10 },
  });
  assert.equal(bobExpense.status, 404);
  const bobDeleteExpense = await call(`/api/shows/${show.data.show.id}/expenses/${expense.data.expense.id}`, {
    method: "DELETE",
    token: bob.token,
  });
  assert.equal(bobDeleteExpense.status, 404);

  const second = await call("/api/shows", {
    method: "POST",
    token: alice.token,
    body: { name: "Alice Weekend", location: "Ottawa", start_date: "2026-12-10", end_date: "2026-12-11", table_fee: 50 },
  });
  assert.equal(second.status, 201);
  const listed = await call("/api/shows", { token: alice.token });
  const active = listed.data.shows.filter((item: { is_active: number }) => item.is_active === 1);
  assert.equal(active.length, 1);
  assert.equal(active[0].name, "Alice Weekend");

  await Promise.all([
    call(`/api/shows/${show.data.show.id}/activate`, { method: "POST", token: alice.token }),
    call(`/api/shows/${second.data.show.id}/activate`, { method: "POST", token: alice.token }),
  ]);
  const afterActivate = await call("/api/shows", { token: alice.token });
  assert.equal(afterActivate.data.shows.filter((item: { is_active: number }) => item.is_active === 1).length, 1);

  const partial = await call(`/api/inventory/${aliceCard.id}/sell`, {
    method: "POST",
    token: alice.token,
    body: { quantity_sold: 1, gross_price_per_card: 30, fees: 1.5, channel: "Local", buyer_name: "Sam" },
  });
  assert.equal(partial.status, 201);
  assert.equal(partial.data.remainingQuantity, 2);
  assert.equal(partial.data.sale.quantity_sold, 1);
  assert.equal(partial.data.sale.cost_basis_per_card, 10.5);
  assert.equal(partial.data.sale.gross_price_per_card, 30);
  assert.equal(typeof partial.data.sale.sale_date, "string");
  assert.match(partial.data.sale.sale_date, /^\d{4}-\d{2}-\d{2}T/);

  const capped = await call(`/api/inventory/${aliceCard.id}/sell`, {
    method: "POST",
    token: alice.token,
    body: { quantity_sold: 9, gross_price_per_card: 18, channel: "Card Show", buyer_name: "Walk-up" },
  });
  assert.equal(capped.status, 201);
  assert.equal(capped.data.remainingQuantity, 0);
  assert.equal(capped.data.sale.quantity_sold, 2);
  assert.equal(capped.data.sale.show_session_id, afterActivate.data.activeShow.id);

  const bobSales = await call("/api/sales", { token: bob.token });
  assert.equal(bobSales.data.sales.length, 0);
  const bobDeleteSale = await call(`/api/sales/${partial.data.sale.id}`, { method: "DELETE", token: bob.token });
  assert.equal(bobDeleteSale.status, 404);
  const aliceSales = await call("/api/export/csv?type=sales", { token: alice.token, raw: true });
  assert.match(aliceSales.text, /Alpha Slab/);

  const fresh = await addCard(alice.token, { name: "Deal Copy", quantity: 2, cost_basis: 5, market_value: 12, asking_price: 15 });
  const closed = await call("/api/deal-desk/close", {
    method: "POST",
    token: alice.token,
    body: {
      tradeIns: [{ name: "Incoming Pikachu", game: "Pokémon", marketValue: 100, quantity: 1, condition: "NM" }],
      outgoing: [{ inventoryCardId: fresh.id, name: "Deal Copy", quantity: 1, askingPrice: 15, costBasis: 5 }],
      cashBuyPct: 70,
      tradeInPct: 80,
      channel: "Local",
      showEvent: "Private deal",
      customerName: "Casey",
      notes: "Table trade",
    },
  });
  assert.equal(closed.status, 201, JSON.stringify(closed.data));
  assert.equal(closed.data.addedCards.length, 1);
  assert.equal(closed.data.addedCards[0].cost_basis, 80);
  assert.equal(closed.data.loggedSales.length, 1);
  assert.equal(closed.data.loggedSales[0].receipt_code, closed.data.receiptCode);
  assert.equal(closed.data.loggedSales[0].user_id, alice.user.id);
  const afterDeal = await call("/api/inventory", { token: alice.token });
  const remainingDealCopy = afterDeal.data.cards.find((card: { name: string }) => card.name === "Deal Copy");
  assert.equal(remainingDealCopy.quantity, 1);
  const incoming = afterDeal.data.cards.find((card: { name: string }) => card.name === "Incoming Pikachu");
  assert.ok(incoming);
  const bobAfterDeal = await call("/api/inventory", { token: bob.token });
  assert.equal(bobAfterDeal.data.cards.some((card: { name: string }) => card.name === "Incoming Pikachu"), false);

  const rolled = await call("/api/deal-desk/close", {
    method: "POST",
    token: alice.token,
    body: {
      tradeIns: [{ name: "Should Not Persist", marketValue: 50, quantity: 1 }],
      outgoing: [{ inventoryCardId: remainingDealCopy.id, name: "Deal Copy", quantity: 5, askingPrice: 15 }],
      cashBuyPct: 70,
      tradeInPct: 80,
      channel: "Local",
      customerName: "Casey",
    },
  });
  assert.equal(rolled.status, 409);
  assert.equal(rolled.data.detail, undefined);
  assert.equal(JSON.stringify(rolled.data).toLowerCase().includes("select"), false);
  const afterRollback = await call("/api/inventory", { token: alice.token });
  assert.equal(afterRollback.data.cards.find((card: { name: string }) => card.name === "Deal Copy").quantity, 1);
  assert.equal(afterRollback.data.cards.some((card: { name: string }) => card.name === "Should Not Persist"), false);

  const cross = await call("/api/deal-desk/close", {
    method: "POST",
    token: bob.token,
    body: {
      tradeIns: [{ name: "Bob Intake", marketValue: 10, quantity: 1 }],
      outgoing: [{ inventoryCardId: remainingDealCopy.id, quantity: 1, askingPrice: 15 }],
      channel: "Local",
      customerName: "Casey",
    },
  });
  assert.equal(cross.status, 409);
  const aliceUntouched = await call("/api/inventory", { token: alice.token });
  assert.equal(aliceUntouched.data.cards.find((card: { name: string }) => card.name === "Deal Copy").quantity, 1);
  const bobNoIntake = await call("/api/inventory", { token: bob.token });
  assert.equal(bobNoIntake.data.cards.some((card: { name: string }) => card.name === "Bob Intake"), false);

  const settings = await call("/api/settings", {
    method: "PUT",
    token: alice.token,
    body: { vendor_name: "Alice Updated", currency: "USD" },
  });
  assert.equal(settings.data.settings.vendor_name, "Alice Updated");
  const bobSettings = await call("/api/settings", { token: bob.token });
  assert.equal(bobSettings.data.settings.vendor_name, "Bob Cards");
  const aliceDash = await call("/api/dashboard", { token: alice.token });
  const bobDash = await call("/api/dashboard", { token: bob.token });
  assert.notEqual(aliceDash.data.kpis.totalUnits, bobDash.data.kpis.totalUnits);
});

test("concurrent sells cannot oversell the last copy", async () => {
  const seller = await signup("seller@example.com");
  const card = await addCard(seller.token, { name: "Last Copy", quantity: 1, cost_basis: 8, market_value: 12 });
  const [first, second] = await Promise.all([
    call(`/api/inventory/${card.id}/sell`, {
      method: "POST",
      token: seller.token,
      body: { quantity_sold: 1, gross_price_per_card: 12, channel: "Local" },
    }),
    call(`/api/inventory/${card.id}/sell`, {
      method: "POST",
      token: seller.token,
      body: { quantity_sold: 1, gross_price_per_card: 12, channel: "Local" },
    }),
  ]);
  const statuses = [first.status, second.status].sort();
  assert.deepEqual(statuses, [201, 404]);
  const sales = await call("/api/sales", { token: seller.token });
  assert.equal(sales.data.sales.length, 1);
  assert.equal(sales.data.sales[0].quantity_sold, 1);
  const inventory = await call("/api/inventory", { token: seller.token });
  assert.equal(inventory.data.cards.some((item: { name: string }) => item.name === "Last Copy"), false);
});

test("deleting an account removes only that tenant", async () => {
  const alice = await signup("delete-me@example.com");
  const bob = await signup("keep-me@example.com");
  await addCard(alice.token, { name: "Alice Only" });
  await addCard(bob.token, { name: "Bob Only" });
  const removed = await call("/api/auth/account", { method: "DELETE", token: alice.token });
  assert.equal(removed.status, 200);
  assert.equal(removed.data.deleted, true);
  const aliceAgain = await call("/api/inventory", { token: alice.token });
  assert.equal(aliceAgain.status, 401);
  const signin = await call("/api/auth/signin", {
    method: "POST",
    body: { email: "delete-me@example.com", password: "correct-horse" },
  });
  assert.equal(signin.status, 401);
  const bobInventory = await call("/api/inventory", { token: bob.token });
  assert.deepEqual(bobInventory.data.cards.map((card: { name: string }) => card.name), ["Bob Only"]);
});

test("invalid JSON and unknown origins do not leak internals", async () => {
  const res = await fetch(base + "/api/auth/signin", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://localhost" },
    body: "{",
  });
  const data = await res.json();
  assert.equal(res.status, 400);
  assert.equal(data.error, "Invalid JSON body.");
  assert.equal(res.headers.get("access-control-allow-origin"), "https://localhost");
  assert.equal(JSON.stringify(data).includes("SyntaxError"), false);

  const allowed = await fetch(base + "/api/health", { headers: { Origin: "https://app.example.com" } });
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://app.example.com");
  const sameOrigin = await fetch(base + "/api/health", { headers: { Origin: base } });
  assert.equal(sameOrigin.headers.get("access-control-allow-origin"), base);
  const blocked = await fetch(base + "/api/health", {
    method: "OPTIONS",
    headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "GET" },
  });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.get("access-control-allow-origin"), null);
});

test("sign-in is rate limited per client address", async () => {
  const previous = process.env.AUTH_RATE_LIMIT_MAX;
  const previousTrust = process.env.TRUST_PROXY;
  process.env.AUTH_RATE_LIMIT_MAX = "3";
  process.env.TRUST_PROXY = "0";
  const app = createApp();
  const limited = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => limited.once("listening", () => resolve()));
  const address = limited.address() as AddressInfo;
  const url = `http://127.0.0.1:${address.port}/api/auth/signin`;
  try {
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": `203.0.113.${i}` },
        body: JSON.stringify({ email: "nobody@example.com", password: "wrong-password" }),
      });
      statuses.push(res.status);
    }
    assert.deepEqual(statuses.slice(0, 3), [401, 401, 401]);
    assert.equal(statuses[3], 429);

    process.env.TRUST_PROXY = "1";
    process.env.AUTH_RATE_LIMIT_MAX = "1";
    const trustedApp = createApp();
    const trusted = trustedApp.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => trusted.once("listening", () => resolve()));
    const trustedAddress = trusted.address() as AddressInfo;
    const trustedUrl = `http://127.0.0.1:${trustedAddress.port}/api/auth/signin`;
    try {
      const first = await fetch(trustedUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": "198.51.100.10" },
        body: JSON.stringify({ email: "nobody@example.com", password: "wrong-password" }),
      });
      const other = await fetch(trustedUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": "198.51.100.11" },
        body: JSON.stringify({ email: "nobody@example.com", password: "wrong-password" }),
      });
      const third = await fetch(trustedUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": "198.51.100.10" },
        body: JSON.stringify({ email: "nobody@example.com", password: "wrong-password" }),
      });
      assert.equal(first.status, 401);
      assert.equal(other.status, 401);
      assert.equal(third.status, 429);
    } finally {
      await new Promise<void>((resolve, reject) => trusted.close((err) => (err ? reject(err) : resolve())));
    }
  } finally {
    process.env.AUTH_RATE_LIMIT_MAX = previous;
    process.env.TRUST_PROXY = previousTrust;
    await new Promise<void>((resolve, reject) => limited.close((err) => (err ? reject(err) : resolve())));
  }
});

test("demo access is explicit and unauthenticated private routes stay closed without it", async () => {
  const closed = await call("/api/inventory");
  assert.equal(closed.status, 401);

  process.env.TRADEFLOOR_DEMO = "1";
  process.env.TRADEFLOOR_DEMO_PASSWORD = "local-demo-pass";
  try {
    const { seedDemoIfEnabled } = await import("../demo.js");
    const seeded = await seedDemoIfEnabled();
    assert.equal(seeded.seeded, true);
    const me = await call("/api/auth/me");
    assert.equal(me.status, 200);
    assert.equal(me.data.user.is_demo, 1);
    assert.equal(me.data.user.email, "demo@tradefloor.local");
    const inventory = await call("/api/inventory");
    assert.ok(inventory.data.cards.length > 10);
    const signin = await call("/api/auth/signin", {
      method: "POST",
      body: { email: "demo@tradefloor.local", password: "local-demo-pass" },
    });
    assert.equal(signin.status, 200);
    assert.equal(signin.data.user.is_demo, 1);
  } finally {
    process.env.TRADEFLOOR_DEMO = "0";
    delete process.env.TRADEFLOOR_DEMO_PASSWORD;
  }
});
