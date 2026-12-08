# BREIFLEY

**Make vague ideas. Buildable.**

BREIFLEY is an evidence-backed project scope clarification and brief-generation workspace that transforms unstructured client emails, chat threads, and call notes into quote-verified requirements, strict ScopeGuard boundaries, controlled reply diffs, and buildable project briefs.

**Live Demo:** [https://briefready-frontend-eohw.onrender.com](https://briefready-frontend-eohw.onrender.com)

---

## Problem Statement

Freelancers, agencies, and product studios routinely start software builds from ambiguous messages such as *"Build a modern e-commerce website quickly"* or *"Keep it clean and affordable."*

Without structured clarification:
- Implicit assumptions silently become unapproved deliverables (**scope creep**).
- Subjective adjectives (`modern`, `simple`, `fast`) mask unmade design and engineering decisions.
- Follow-up client emails contradict earlier commitments without a clear audit trail.
- Teams spend hours manually reconciling scattered threads instead of building.

## Solution

BREIFLEY enforces **evidence-first scope engineering**:
- Every client message is preserved verbatim as an immutable source record.
- Extracted requirements must link directly to exact character offsets (`quote`, `start`, `end`) in the client's original text.
- Unconfirmed or inferred claims are automatically isolated by **ScopeGuard** so they never enter confirmed build scope without explicit human review.
- Client follow-ups generate structured before-and-after change proposals (`Resolve`, `Modify`, `Add`, `Defer`, `Exclude`, `Conflict`) with full change history rather than silent overwrites.

---

## Key Features

- **7-Stage Observable Scope Pipeline:** `Request` → `Extract` → `Assumptions` → `Gap Audit` → `Evidence` → `Brief` → `ScopeGuard`.
- **Evidence-Linked Requirement Classification:** Separates requirements into `confirmed`, `unclear`, `missing`, `proposed`, `deferred`, and `conflict`, each anchored to verbatim client quotes and character offsets.
- **ScopeGuard Boundary Control:** Partitions clauses strictly into **Included Scope**, **Pending & Potential Additions**, and **Explicitly Excluded Clauses**, blocking ungrounded items from leaking into agreed deliverables.
- **Client Replies & Controlled Diff Review:** Analyzes follow-up client replies, surfaces conflicts against earlier confirmed items, and applies updates only after explicit approval inside a PostgreSQL transaction.
- **Verified Project Brief & Deliverables Checklist:** Generates build-ready project briefs where unconfirmed sections deterministically render as `To be confirmed`, with one-click Markdown (`.md`) export.
- **Optional PII Redaction & Starter Scenarios:** Optionally redacts emails and phone numbers before analysis, or lets teams explore pre-built scenarios via **Templates**.
- **Authenticated Multi-User Workspace:** Argon2id password hashing, HTTP-only/Partitioned session cookies paired with in-memory Bearer token fallback for cross-origin deployments, `X-CSRF-Token` verification, and per-owner PostgreSQL data isolation.
- **Command Palette & Interactive 3D Workspace:** `Ctrl+K` / `Cmd+K` quick-jump command palette, Obsidian Dark & Light theme toggle, and WebGL-guarded 3D visual stages with graceful 2D/reduced-motion fallbacks.

---

## How It Works

1. **Intake (`New Analysis`):** Paste a raw client message (or select a starter template) and optionally enable client PII redaction.
2. **Structured Extraction (`/api/analyze`):** The backend sends the request to **Groq** (`groq-sdk`, default `openai/gpt-oss-20b`) to extract categorized requirements, clarification questions, and exact verbatim evidence offsets. (In non-production environments without an API key, `MOCK_MODE=auto` provides deterministic local rules.)
3. **ScopeGuard Validation (`/api/validate-scope`):** Any claim lacking verifiable verbatim evidence is downgraded to `proposed` / `pending` instead of entering `included` scope.
4. **Client Reply Processing (`/api/process-reply` & `/api/apply-updates`):** Paste client answers; BREIFLEY proposes typed diffs and flags contradictions. Approved proposals atomically update the requirement and append an entry to `change_history`.
5. **Brief Generation (`/api/generate-brief`):** Compiles confirmed items into a structured brief (`overview`, `deliverables`, `pages`, `features`, `content`, `deadline`, `responsibilities`, `milestones`, `acceptance`, `excluded`, `pending`, `openQuestions`) and exports to Markdown.

---

## Tech Stack

### Frontend (`briefready-frontend/`)
- **Framework & Build:** React 18, Vite 5, React Router DOM 6
- **Styling & UI:** Tailwind CSS v3, Lucide React icons, Framer Motion, Lenis smooth scroll
- **3D Visualization:** Three.js, `@react-three/fiber`, `@react-three/drei`

### Backend (`briefready-backend/`)
- **Runtime & Server:** Node.js (`>=20.0.0`), Express 4
- **AI Integration:** Official Groq JavaScript SDK (`groq-sdk`, default `openai/gpt-oss-20b`)
- **Database:** PostgreSQL (`pg`) with forward-only SQL migrations
- **Security & Auth:** `argon2` (Argon2id), `cookie-parser`, `cors`, `express-rate-limit`, CSRF tokens
- **Testing:** Node built-in test runner (`node --test`) + `pg-mem` in-memory PostgreSQL

---

## Architecture Overview

```text
├── briefready-frontend/          # React + Vite SPA
│   ├── public/assets/            # Visual assets
│   ├── src/
│   │   ├── components/           # UI primitives, 3D stages, 7-stage workflow diagram
│   │   ├── hooks/                # AuthContext, ProjectsContext, ToastContext
│   │   ├── layouts/              # Authenticated workspace shell & navigation
│   │   ├── pages/                # Landing, Auth, Dashboard, NewAnalysis, ScopeGuard, Brief, Replies, History, Settings
│   │   ├── services/             # Centralized API client (api.js) & dev mockEngine
│   │   └── utils/                # Evidence highlighting, brief formatting, readiness scoring
│   └── vite.config.js            # Dev proxy (/api -> http://localhost:5000) & chunk splitting
│
├── briefready-backend/           # Express REST API & LLM Orchestrator
│   ├── migrations/               # Forward-only SQL schema (001_init.sql)
│   ├── src/
│   │   ├── config/               # Environment & SSL/cookie configuration
│   │   ├── db/                   # PostgreSQL pool & safe migration runner
│   │   ├── middleware/           # Session attachment, requireAuth, requireCsrf
│   │   ├── repositories/         # Auth & owner-scoped project PostgreSQL repositories
│   │   ├── routes/               # /api/auth, /api/projects, /api/* scope endpoints
│   │   ├── services/             # Groq SDK client, prompts, ScopeGuard, mock fallback
│   │   └── validation/           # Request & schema validation
│   └── tests/                    # Automated API, auth/DB isolation, and migration tests
│
└── render.yaml                   # Render Blueprint (Web Service + Static Site)
```

- **Authentication Flow:** Login/registration sets an HTTP-only `br_session` cookie (`SameSite=None; Secure; Partitioned` over HTTPS) and returns both a CSRF token (`X-CSRF-Token`) and an in-memory `sessionToken` (`Authorization: Bearer`) so cross-origin frontend/backend deployments remain reliable even when browsers restrict third-party cookies. All secrets stay exclusively on the backend.

---

## Local Setup Instructions

### Prerequisites
- **Node.js** `>= 20.0.0` and `npm`
- **PostgreSQL** database (local PostgreSQL or Supabase/Render Postgres URI)
- **Groq API Key** from GroqCloud Console (optional for non-production development when `MOCK_MODE=auto`)

### 1. Backend Setup (`briefready-backend`)

```bash
cd briefready-backend
npm install
cp .env.example .env
```

Edit `briefready-backend/.env` with your local `DATABASE_URL` and `GROQ_API_KEY` (or leave `GROQ_API_KEY` as placeholder with `MOCK_MODE=auto` in development).

Preview and apply database migrations, then start the backend server:

```bash
npm run migrate:dry-run
npm run migrate
npm run dev
```

The Express API listens on `http://localhost:5000` by default.

### 2. Frontend Setup (`briefready-frontend`)

In a second terminal:

```bash
cd briefready-frontend
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` requests to `http://localhost:5000` (`VITE_BACKEND_URL`).

### 3. Tests & Production Build

```bash
# Backend automated suite (uses pg-mem + mocked Groq responses)
cd briefready-backend
npm test

# Frontend production bundle
cd ../briefready-frontend
npm run build
```

---

## Environment Variables

### Backend (`briefready-backend/.env.example`)

| Variable | Description | Default / Example |
| --- | --- | --- |
| `PORT` | Backend HTTP port | `5000` |
| `NODE_ENV` | Runtime mode (`development` or `production`) | `development` |
| `CORS_ORIGIN` | Comma-separated allowed frontend origin(s) | `http://localhost:5173` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:your_db_password_here@localhost:5432/briefready` |
| `DATABASE_SSL` | PostgreSQL TLS mode (`auto`, `true`, or `false`) | `auto` |
| `SESSION_TTL_HOURS` | Session lifetime in hours | `168` |
| `COOKIE_SAME_SITE` | Cookie policy (`auto`, `lax`, `strict`, or `none`) | `auto` |
| `AUTH_RATE_LIMIT_MAX` | Max `/register` & `/login` requests per 15-min window | `15` |
| `LLM_PROVIDER` | AI provider identifier | `groq` |
| `GROQ_MODEL` | Groq chat-completion model ID (free/developer tier) | `openai/gpt-oss-20b` |
| `GROQ_API_KEY` | Groq API key (backend-only) | `your_groq_api_key_here` |
| `LLM_TIMEOUT_MS` | Timeout in ms for Groq requests | `35000` |
| `MOCK_MODE` | Non-production fallback (`auto`, `true`, or `false`; always disabled in production) | `auto` |

### Frontend (`briefready-frontend/.env.example`)

| Variable | Description | Default / Example |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Backend API base URL (`/api` locally, full `/api` URL in production) | `/api` |
| `VITE_BACKEND_URL` | Vite dev server proxy target | `http://localhost:5000` |

---

## API Endpoint Overview

### Health
- `GET /health` — Basic service, environment, AI configuration, and database health check.
- `GET /api/health` — Detailed health check reporting `provider`, `model`, `aiConfigured`, `mockMode`, and `database` status.

### Authentication (`/api/auth`)
- `GET /api/auth/me` — Returns current authenticated user and active CSRF token (`null` if unauthenticated).
- `POST /api/auth/register` — Creates user account (Argon2id hash), creates session, sets cookies, returns `{ user, csrfToken, sessionToken }`. *(Rate-limited)*
- `POST /api/auth/login` — Authenticates user, creates session, sets cookies, returns `{ user, csrfToken, sessionToken }`. *(Rate-limited)*
- `POST /api/auth/logout` — Revokes session and clears cookies *(requires `X-CSRF-Token`)*.

### Scope & AI Orchestration (`/api`, requires Auth + `X-CSRF-Token`)
- `POST /api/analyze` — Analyzes raw client text into evidence-linked requirements (optionally persists a new project when `persist: true`).
- `POST /api/validate-scope` — Runs ScopeGuard validation on project requirements and returns any scope integrity issues.
- `POST /api/generate-brief` — Generates structured project brief sections strictly from confirmed/included requirements.
- `POST /api/process-reply` — Matches a follow-up client reply against existing requirements into typed update proposals and unmatched clauses.
- `POST /api/apply-updates` — Applies an explicitly approved proposal (`approved: true`) with status transition enforcement and audit history.

### Projects (`/api/projects`, requires Auth + `X-CSRF-Token`, owner-scoped)
- `GET /api/projects` — Lists all projects belonging to the authenticated user.
- `POST /api/projects` — Creates a persisted project.
- `GET /api/projects/:id` — Fetches a single owned project with messages, requirements, proposals, and change history.
- `PATCH /api/projects/:id` — Updates project metadata (`name`, `briefBase`, `briefOverrides`, `scopeCheck`).
- `DELETE /api/projects/:id` — Deletes an owned project.
- `POST /api/projects/:id/requirements` — Adds a manual requirement/exclusion clause.
- `PATCH /api/projects/:id/requirements/:reqId` — Manually updates a requirement's name, value, or status.
- `POST /api/projects/:id/proposals/:proposalId/reject` — Marks a pending reply proposal as rejected.
- `GET /api/projects/:id/history` — Returns the project's full change audit trail.

---

## Database & Migrations

PostgreSQL schema is defined in [`briefready-backend/migrations/001_init.sql`](briefready-backend/migrations/001_init.sql) using forward-only, non-destructive migrations tracked in `public.schema_migrations`.

Core tables:
- `users`, `sessions`
- `projects`, `project_messages`, `requirements`
- `client_replies`, `proposed_updates`, `change_history`

Migration CLI commands (run inside `briefready-backend/`):
- **Read-only dry run:** `npm run migrate:dry-run` (or `node src/db/migrate.js --dry-run`) — inspects `public.schema_migrations` without creating tables or modifying data.
- **Local apply:** `npm run migrate`
- **Production / remote DB (Render or Supabase):** Requires explicit confirmation flag after verifying `--dry-run`:
  ```bash
  node src/db/migrate.js --dry-run
  node src/db/migrate.js --confirm-production
  ```

---

## Team & Hackathon

Built by **Team Git Together** for **CodeAstra India 2026**.
