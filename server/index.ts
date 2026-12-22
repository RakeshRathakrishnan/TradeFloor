import { loadEnvFile } from "./envfile.js";

loadEnvFile();

const { assertProductionConfig } = await import("./config.js");
const { migrate } = await import("./migrate.js");
const { seedDemoIfEnabled } = await import("./demo.js");
const { createApp } = await import("./app.js");
const { closePool } = await import("./db.js");

try {
  assertProductionConfig();
  const applied = await migrate();
  if (applied.length > 0) console.log(`Applied migrations: ${applied.join(", ")}`);
  const demo = await seedDemoIfEnabled();
  if (demo.password && demo.email) {
    console.log(`Demo workspace ready for ${demo.email}`);
    console.log("Demo password (generated for local development, shown once):");
    console.log(demo.password);
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  try {
    await closePool();
  } catch {
    // Ignore pool shutdown errors on the failure path.
  }
  process.exit(1);
}

const port = Number(process.env.PORT || 3001);
const app = createApp();
const server = app.listen(port, "0.0.0.0", () => {
  console.log(`TradeFloor listening on port ${port}`);
});

let shuttingDown = false;

function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}, shutting down`);
  const timer = setTimeout(() => process.exit(1), 10_000);
  timer.unref();
  server.close(() => {
    closePool()
      .catch((err) => console.error(err))
      .finally(() => {
        clearTimeout(timer);
        process.exit(0);
      });
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
