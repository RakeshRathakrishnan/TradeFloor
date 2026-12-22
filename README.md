# TradeFloor — Trading Card Vendor OS

Track inventory, close card-show deals, and keep sales in one workspace. The app is a React/Vite client, an Express/TypeScript API, and a Capacitor iOS shell. Persistence is Postgres, configured with `DATABASE_URL` (including Supabase).

## Local setup

Requirements: Node.js 22 (see `.node-version`) and Postgres 14+.

```bash
# Example local role and databases. Use a different password outside this machine.
sudo -u postgres psql -c "CREATE ROLE tradefloor LOGIN PASSWORD 'tradefloor';"
sudo -u postgres createdb -O tradefloor tradefloor
sudo -u postgres createdb -O tradefloor tradefloor_test

cp .env.example .env
# Put a long random value in TRADEFLOOR_TOKEN_SECRET. Local development accepts a shorter one.

npm install
npm run dev
```

Open http://localhost:5173. The API listens on port 3001 and Vite proxies `/api`.

With `NODE_ENV` unset or `development`, a shared demo workspace is created on startup so the app is usable without an account. If `TRADEFLOOR_DEMO_PASSWORD` is unset, a password is generated and printed once in the API log. Set `TRADEFLOOR_DEMO=0` to require sign-in locally.

`npm start` after a production build also applies migrations, then serves the API and the built client from the same process.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | API with reload, plus the Vite client |
| `npm run migrate` | Apply pending SQL migrations in `server/migrations` |
| `npm run build` | Build the client and compile the server |
| `npm start` | Run the compiled server (`node dist-server/index.js`) |
| `npm run typecheck` | Typecheck the client and server, including tests |
| `npm test` | API tests against a real Postgres database |

Migrations are versioned SQL files. Each file runs once inside a transaction and is recorded in `tradefloor.schema_migrations`. Running `npm run migrate` again is a no-op. The server also migrates on startup. Do not edit a migration after it has been applied; add a new file.

Tests refuse to run unless the database name in `DATABASE_URL` contains `test`. The default test URL is `postgres://tradefloor:tradefloor@127.0.0.1:5432/tradefloor_test`.

## Environment variables

Copy `.env.example`. Placeholders only — do not commit real secrets. A host should inject environment variables; the process reads a local `.env` only when a variable is not already set.

**Required in production**

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. Required when `NODE_ENV=production`. Local development defaults to `postgres://tradefloor:tradefloor@127.0.0.1:5432/tradefloor` when it is unset. |
| `TRADEFLOOR_TOKEN_SECRET` | HMAC secret for session tokens. In production this must be a random string of at least 32 characters with some variety. The server exits if it is missing, short, or a known placeholder. There is no production fallback in the source. |
| `NODE_ENV` | Set to `production` for a public deploy. |

**Usually set in production**

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port. Defaults to `3001`. |
| `TRUST_PROXY` | Set to `1` when TLS is terminated by a reverse proxy in front of this process. Rate limits then use the client IP from `X-Forwarded-For`. Leave unset when the process is exposed directly. |
| `CORS_ORIGINS` | Comma-separated extra browser origins, for example `https://app.example.com`. Same-origin requests and the Capacitor iOS origins (`https://localhost`, `capacitor://localhost`) are always allowed. |
| `VITE_API_BASE_URL` | **Build-time** origin for API and image-proxy calls, with no `/api` suffix. Empty means same-origin, which is what the web app uses when Express serves it. Set this before `npm run build` for an iOS build that must reach the hosted API. |

**Optional**

| Variable | Purpose |
| --- | --- |
| `TRADEFLOOR_TOKEN_TTL_DAYS` | Token lifetime. Default 30. `TRADEFLOOR_TOKEN_TTL_SECONDS` overrides it. |
| `TRADEFLOOR_DEMO` | `1` enables the shared demo workspace. `0` disables it. Default is on outside production and off in production. |
| `TRADEFLOOR_DEMO_PASSWORD` | Required in production when demo access is on. At least 8 characters. Never commit it. Applied only when the demo user is first created. |
| `TRADEFLOOR_DEMO_EMAIL` | Demo sign-in email. Default `demo@tradefloor.local`. |
| `DATABASE_POOL_MAX` | Pool size. Defaults to 10, or 8 for a Supabase transaction pooler (port 6543). |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | TLS certificate verification. Default is verify. Set to `0` only for a private CA. |
| `AUTH_RATE_LIMIT_MAX` | Sign-in and sign-up attempts per client IP per 15 minutes. Default 10. The limiter is in-memory, so each process counts separately. |

## Supabase

Use the Postgres connection string (direct or the pooler), not the Data API. `sslmode=require` is honored: the server turns on TLS and removes `sslmode` from the string so the driver does not apply a second SSL policy. The transaction pooler (port 6543) is supported; queries do not use named prepared statements.

Tables are created in the `tradefloor` schema, not `public`. Row Level Security is enabled with no policies, and `anon`, `authenticated`, and `service_role` are revoked when those roles exist. Do **not** add `tradefloor` to Supabase's exposed schemas. The Express server, using `DATABASE_URL`, is the only intended client.

## Deployment

The host is not chosen here. Any service that can run a container or `node dist-server/index.js`, inject environment variables, and terminate HTTPS in front of the process is enough.

```bash
npm ci
npm run build
NODE_ENV=production npm start
```

Or build and run the included Dockerfile. The image listens on port 3001, migrates on startup, and exposes `GET /api/health` (it returns 503 when Postgres is unreachable). Pass `DATABASE_URL`, `TRADEFLOOR_TOKEN_SECRET`, and `TRUST_PROXY=1` at runtime. Do not bake secrets into the image.

```bash
docker build -t tradefloor .
docker run --rm -p 3001:3001 \
  -e NODE_ENV=production \
  -e DATABASE_URL='postgres://...' \
  -e TRADEFLOOR_TOKEN_SECRET='...' \
  -e TRUST_PROXY=1 \
  tradefloor
```

Put the HTTPS certificate on the proxy or platform load balancer and point it at this port. For a browser app on another origin, set `CORS_ORIGINS`. For a later iOS build, set `VITE_API_BASE_URL` at **build** time and rebuild the client.

The process closes the HTTP server and the Postgres pool on `SIGINT` and `SIGTERM`.

## Behaviour notes

- Money is stored as double precision, matching the previous SQLite `REAL` values, and quantities are integers. Timestamps are ISO-8601 UTC strings. Calendar dates such as a show's start date stay `YYYY-MM-DD`.
- Inventory sales and deal-desk closes run in a transaction and lock the affected cards. A deal that asks for more copies than the vault holds is rejected and leaves no partial rows.
- Session tokens expire. The client clears an expired token and asks the user to sign in.
- In production, requests without a valid token get 401 on private routes. The public routes are health, sign-up, sign-in, and the card-image proxy (image tags cannot send a bearer token).
