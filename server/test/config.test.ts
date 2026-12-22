import assert from "node:assert/strict";
import test from "node:test";
import {
  assertProductionConfig,
  buildPoolConfig,
  isDemoEnabled,
  isStrongTokenSecret,
  tokenSecret,
} from "../config.js";

const strongSecret = "prod-token-secret-0123456789-abcdef-XYZ";

test("a strong token secret is mixed and not a known placeholder", () => {
  assert.equal(isStrongTokenSecret(strongSecret), true);
  assert.equal(isStrongTokenSecret("short"), false);
  assert.equal(isStrongTokenSecret("a".repeat(40)), false);
  assert.equal(isStrongTokenSecret("tradefloor-v2-secret-2026-padding-padding"), false);
  assert.equal(isStrongTokenSecret(`replace-with-${"x".repeat(20)}1`), false);
});

test("production refuses to start without a database and a strong secret", () => {
  assert.throws(() => assertProductionConfig({ NODE_ENV: "production", DATABASE_URL: "postgres://db/app" }));
  assert.throws(() =>
    assertProductionConfig({ NODE_ENV: "production", DATABASE_URL: "postgres://db/app", TRADEFLOOR_TOKEN_SECRET: "tradefloor-v2-secret-2026" })
  );
  assert.throws(() =>
    assertProductionConfig({ NODE_ENV: "production", TRADEFLOOR_TOKEN_SECRET: strongSecret })
  );
  assert.doesNotThrow(() =>
    assertProductionConfig({ NODE_ENV: "production", DATABASE_URL: "postgres://db/app", TRADEFLOOR_TOKEN_SECRET: strongSecret })
  );
});

test("production demo access requires a password that is not in source", () => {
  assert.throws(() =>
    assertProductionConfig({
      NODE_ENV: "production",
      DATABASE_URL: "postgres://db/app",
      TRADEFLOOR_TOKEN_SECRET: strongSecret,
      TRADEFLOOR_DEMO: "1",
    })
  );
  assert.doesNotThrow(() =>
    assertProductionConfig({
      NODE_ENV: "production",
      DATABASE_URL: "postgres://db/app",
      TRADEFLOOR_TOKEN_SECRET: strongSecret,
      TRADEFLOOR_DEMO: "1",
      TRADEFLOOR_DEMO_PASSWORD: "supplied-by-env",
    })
  );
});

test("the development secret fallback cannot sign production tokens", () => {
  assert.equal(tokenSecret({ NODE_ENV: "development" }), "dev-only-token-secret-not-for-production");
  assert.throws(() => tokenSecret({ NODE_ENV: "production" }));
  assert.throws(() => tokenSecret({ NODE_ENV: "development", TRADEFLOOR_TOKEN_SECRET: "tradefloor-v2-secret-2026-extra" }));
  assert.equal(tokenSecret({ NODE_ENV: "production", TRADEFLOOR_TOKEN_SECRET: strongSecret }), strongSecret);
});

test("demo access is off in production unless explicitly enabled", () => {
  assert.equal(isDemoEnabled({ NODE_ENV: "production" }), false);
  assert.equal(isDemoEnabled({ NODE_ENV: "production", TRADEFLOOR_DEMO: "1" }), true);
  assert.equal(isDemoEnabled({ NODE_ENV: "production", TRADEFLOOR_DEMO: "0" }), false);
  assert.equal(isDemoEnabled({ NODE_ENV: "development" }), true);
  assert.equal(isDemoEnabled({ NODE_ENV: "development", TRADEFLOOR_DEMO: "0" }), false);
});

test("Supabase URLs use TLS and the transaction pooler gets a smaller pool", () => {
  const pooled = buildPoolConfig(
    "postgres://user:secret@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require"
  );
  assert.equal(pooled.max, 8);
  assert.equal(typeof pooled.ssl, "object");
  assert.equal((pooled.ssl as { rejectUnauthorized: boolean }).rejectUnauthorized, true);
  assert.equal(String(pooled.connectionString).includes("sslmode"), false);
  assert.equal(String(pooled.connectionString).includes("secret"), true);

  const local = buildPoolConfig("postgres://tradefloor:tradefloor@127.0.0.1:5432/tradefloor");
  assert.equal(local.ssl, undefined);

  const unverified = buildPoolConfig("postgres://user:secret@db.project.supabase.co:5432/postgres?sslmode=require", {
    DATABASE_SSL_REJECT_UNAUTHORIZED: "0",
  });
  assert.equal((unverified.ssl as { rejectUnauthorized: boolean }).rejectUnauthorized, false);
});
