const fallback = "postgres://tradefloor:tradefloor@127.0.0.1:5432/tradefloor_test";
if (!process.env.DATABASE_URL) process.env.DATABASE_URL = fallback;
process.env.NODE_ENV = "test";
process.env.TRADEFLOOR_DEMO ??= "0";
process.env.TRADEFLOOR_TOKEN_SECRET ??= "test-suite-token-secret-0123456789abcdef";
process.env.AUTH_RATE_LIMIT_MAX ??= "10000";
process.env.TRUST_PROXY ??= "0";
process.env.CORS_ORIGINS ??= "https://app.example.com";

const databaseName = new URL(process.env.DATABASE_URL).pathname.replace(/^\//, "").split("?")[0];
if (!databaseName.toLowerCase().includes("test")) {
  throw new Error(
    `Refusing to run tests against database "${databaseName}". Point DATABASE_URL at a dedicated test database.`
  );
}
