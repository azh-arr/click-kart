# ClickKart SQLite to PostgreSQL Migration Guide

## 1. Environment Configuration
Set `DATABASE_URL` in your server environment (Render Environment Variables or local `.env`, never committed to git or exposed to the frontend):

```bash
DATABASE_URL="postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require"
```

Optional pool and SSL environment variables (see `.env.example`):
- `DATABASE_SSL` (`true` / `false`): Auto-enabled when connecting to remote hosts (such as Neon) or when `sslmode=require` is present.
- `DATABASE_SSL_REJECT_UNAUTHORIZED` (`false` by default for managed cloud hosts without custom CA bundles; set `true` if providing a trusted CA).
- `PG_POOL_MAX` (default `10`).
- `SQLITE_DB_PATH` (default `data/clickkart.db`).

## 2. Running Versioned Schema Migrations
Migrations live in `server/migrations/` and are tracked in the `schema_migrations` table with SHA-256 checksum verification.

```bash
npm run db:migrate
```

Migrations also run automatically and idempotently on server startup (`server.ts` -> `initSchema()`). Demo seeding (`seedDatabaseIfEmpty()`) only runs when `categories`, `products`, and `users` are all empty, so existing production data is never overwritten.

## 3. Importing Existing SQLite Data (Non-Destructive)
To transfer records from `data/clickkart.db` into PostgreSQL without deleting or modifying the SQLite database:

```bash
DATABASE_URL="postgresql://..." npm run db:import-sqlite
```

The importer:
1. Opens `data/clickkart.db` in read-only mode (`DatabaseSync(..., { readOnly: true })`).
2. Applies pending PostgreSQL migrations.
3. Copies all 17 tables in foreign-key dependency order inside a single transaction using `ON CONFLICT DO NOTHING`.
4. Leaves `data/clickkart.db` intact.

## 4. Render + Neon Deployment Settings
- **Build Command**: `npm install && npm run build` (or `npm install` if serving backend-only alongside Netlify frontend)
- **Start Command**: `npm start` (`node server.ts` on Node.js 22.18+)
- **Health Check Path**: `/api/health` (returns HTTP 200 `{ "ok": true, "database": "postgresql" }`)
- **Required Render Env Vars**: `DATABASE_URL`, `SESSION_SECRET` (32+ random chars), plus optional `GEMINI_API_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `GOOGLE_CLIENT_ID`, `ADMIN_BOOTSTRAP_PASSCODE`.

## 5. Verification
Run the automated PostgreSQL & Express API integration tests:

```bash
npm run test:backend
```

When `DATABASE_URL` is unset, `test:backend` executes against an embedded PGlite PostgreSQL engine; when `DATABASE_URL` is set, it runs against the configured PostgreSQL instance.

## 6. Rollback Plan
1. `main` and `data/clickkart.db` remain untouched on the original branch.
2. In Render / hosting, switch the service deployment branch back to `main` (which still uses `node:sqlite` and `data/clickkart.db`), or redeploy the previous commit.
3. No Netlify changes (`netlify.toml`) were made during this migration, so frontend routing remains unaffected.
