import fs from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import { extraCorsOrigins, isProduction, trustProxySetting } from "./config.js";
import { HttpError, isJsonParseError, pgCode } from "./http.js";
import { createApiRouter } from "./routes.js";

/** Capacitor iOS with `iosScheme: "https"` (see capacitor.config.ts) uses this origin. */
const CAPACITOR_ORIGINS = new Set(["https://localhost", "capacitor://localhost"]);

function isAllowedOrigin(origin: string, host: string | undefined): boolean {
  if (CAPACITOR_ORIGINS.has(origin)) return true;
  if (extraCorsOrigins().includes(origin)) return true;
  try {
    const url = new URL(origin);
    if (host && url.host === host) return true;
    if (!isProduction() && (url.hostname === "localhost" || url.hostname === "127.0.0.1")) return true;
  } catch {
    return false;
  }
  return false;
}

export function createApp(): express.Express {
  const app = express();
  app.disable("x-powered-by");
  const trust = trustProxySetting();
  if (trust !== false) app.set("trust proxy", trust);

  app.use((req, res, next) => {
    const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
    const allowed = origin ? isAllowedOrigin(origin, req.headers.host) : false;
    if (origin && allowed) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader("Access-Control-Max-Age", "600");
    }
    if (req.method === "OPTIONS") {
      if (!origin || allowed) {
        res.sendStatus(204);
        return;
      }
      res.status(403).json({ error: "Origin not allowed." });
      return;
    }
    next();
  });

  app.use(express.json({ limit: "2mb" }));
  app.use("/api", createApiRouter());

  const distDir = path.resolve(process.cwd(), "dist");
  if (fs.existsSync(path.join(distDir, "index.html"))) {
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    const code = pgCode(err);
    const parseError = isJsonParseError(err);
    let status = 500;
    let message = "Something went wrong.";

    if (err instanceof HttpError) {
      status = err.status;
      message = err.status >= 500 ? "Something went wrong." : err.message;
    } else if (parseError) {
      status = 400;
      message = "Invalid JSON body.";
    } else if (code === "23505") {
      status = 409;
      message = "That record already exists.";
    } else if (code === "23503") {
      status = 400;
      message = "Related record not found.";
    } else if (code === "23514" || code === "22P02") {
      status = 400;
      message = "Invalid value.";
    } else if (typeof err === "object" && err !== null && "status" in err) {
      const candidate = Number((err as { status?: unknown }).status);
      if (candidate >= 400 && candidate < 500) {
        status = candidate;
        message = "Request failed.";
      }
    }

    if (status >= 500) console.error(err);
    res.status(status).json({ error: message });
  });

  return app;
}
