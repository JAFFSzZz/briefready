# BriefReady Backend

Express API, Argon2id + HTTP-only cookie authentication, PostgreSQL persistence, structured LLM orchestration, ScopeGuard validation, and client reply diff engine for BriefReady.

## Local Development

```bash
npm install
cp .env.example .env
# Edit .env with DATABASE_URL and your LLM_API_KEY (or MOCK_MODE=true for offline dev)
npm run migrate:dry-run
npm run migrate
npm run dev
```

Runs on `http://localhost:5000` by default (matching `VITE_BACKEND_URL` in the frontend Vite proxy).

## Safe Database Migrations

Migrations are forward-only SQL files in `migrations/` (`001_init.sql`) tracked in `schema_migrations`. They never drop tables, truncate data, or reset the database.

1. Review `migrations/001_init.sql` before applying.
2. Preview pending migrations without altering the database:
   ```bash
   npm run migrate:dry-run
   ```
3. Apply to a local database:
   ```bash
   npm run migrate
   ```
4. Apply to a newly created Render PostgreSQL database (after reviewing `--dry-run`):
   ```bash
   node src/db/migrate.js --dry-run
   node src/db/migrate.js --confirm-production
   ```
   *(Blocked automatically if `NODE_ENV=production` or the target host is a Render database unless `--confirm-production` is passed.)*

## Automated Tests

```bash
npm test
```

Uses an isolated in-memory PostgreSQL engine (`pg-mem`) with real SQL migrations applied and mocked LLM responses (no external API calls or live DB credentials required).

---

## Render Deployment & Launch Guide

A root [render.yaml](../render.yaml) Blueprint is provided for deploying PostgreSQL, the backend Web Service, and the frontend Static Site together.

### Step 1: Create Render PostgreSQL
1. In Render Dashboard, create a **PostgreSQL** instance (name: `briefready-db`, database: `briefready`, user: `briefready`), or apply via Blueprint (`render.yaml`).
2. Render generates the **Internal Database URL** (for the Render Web Service) and **External Database URL** (for running migrations from your local machine if needed).

### Step 2: Create Render Backend Web Service (`briefready-backend`)
- **Root Directory:** `briefready-backend`
- **Runtime:** Node
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`

### Step 3: Create Render Frontend Static Site (`briefready-frontend`)
- **Root Directory:** `briefready-frontend`
- **Build Command:** `npm install && npm run build`
- **Publish Directory:** `dist`
- **Rewrite Rule:** Source `/*` -> Destination `/index.html` (Action: **Rewrite**)

### Step 4: Configure Required Environment Variables

**Backend (`briefready-backend`):**
- `NODE_ENV=production`
- `PORT` *(injected automatically by Render)*
- `DATABASE_URL` *(auto-linked from `briefready-db` via `render.yaml`, or paste Internal Database URL)*
- `DATABASE_SSL=auto` *(uses plain TCP on Render internal `dpg-*` hostnames and TLS on external `.render.com` hostnames)*
- `COOKIE_SAME_SITE=none` *(required for HTTPS cross-origin cookies between Static Site and Web Service)*
- `CORS_ORIGIN=https://<your-frontend-service>.onrender.com`
- `SESSION_TTL_HOURS=168`
- `AUTH_RATE_LIMIT_MAX=15`
- `LLM_PROVIDER=openai` *(or `gemini`, `anthropic`, `openai-compatible`)*
- `LLM_MODEL=gpt-4o-mini` *(or your chosen provider model)*
- `LLM_API_KEY=<your-provider-api-key>` *(or provider-specific `OPENAI_API_KEY` / `GEMINI_API_KEY` / `ANTHROPIC_API_KEY`)*
- `LLM_TIMEOUT_MS=35000`
- `MOCK_MODE=false`

**Frontend (`briefready-frontend`):**
- `VITE_API_BASE_URL=https://<your-backend-service>.onrender.com/api`

### Step 5: Run Initial Database Migration Safely
From the Render Backend **Shell** tab (or locally with Render's External Database URL):
```bash
node src/db/migrate.js --dry-run
node src/db/migrate.js --confirm-production
```

### Steps 6–12: Post-Deployment Verification Checklist
6. **Verify backend health:** Visit `https://<your-backend>.onrender.com/api/health` and confirm `ok: true`, `aiConfigured: true`, `mockMode: false`, and `database.connected: true`.
7. **Verify frontend loads:** Open `https://<your-frontend>.onrender.com` and confirm landing page and `/login` load without console or CORS errors.
8. **Test registration and login:** Create a new user on `/register`, verify redirect to `/app`, sign out, and sign back in on `/login`.
9. **Test project creation and persistence:** Create a project, refresh the browser, and confirm the project remains in **History** / **Dashboard**.
10. **Test real AI analysis:** Analyze a sample client request in **New Analysis** and confirm the workspace shows **Live backend** (`source: 'ai'`) with highlighted verbatim quotes.
11. **Test client reply processing:** Paste a follow-up reply in **Client Replies**, verify proposed diffs/conflicts, select/accept an update, and confirm the **Brief** and **Audit Trail** update.
12. **Verify cross-user isolation:** Register a second user in an incognito window, attempt to access User 1's `/app/analysis/<projectId>` or `GET /api/projects/<projectId>`, and confirm access is denied (`403` / not listed).
