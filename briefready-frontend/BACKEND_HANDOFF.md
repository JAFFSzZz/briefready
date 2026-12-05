# BriefReady Frontend — Backend Integration & Handoff Guide

## 1. Quick Start

```bash
npm install
cp .env.example .env.local
npm run dev       # http://localhost:5173 (proxies /api/* -> VITE_BACKEND_URL)
npm run build     # Production bundle -> dist/
```

Environment variables (`.env.example`):
- `VITE_API_BASE_URL` — Public API base URL (default: `/api`). Users can also override it at runtime in `/app/settings`.
- `VITE_BACKEND_URL` — Vite dev server proxy target (default: `http://localhost:5000`).

---

## 2. Preserved API Contracts (`src/services/api.js`)

All UI-to-backend traffic is centralized in `src/services/api.js`. Every endpoint uses `POST` with `Content-Type: application/json`.

| Endpoint | Request Body | Expected JSON Response |
| --- | --- | --- |
| `POST /api/analyze` | `{ text, name, category, messageId }` | `{ requirements: Requirement[] }` |
| `POST /api/validate-scope` | `{ project }` | `{ ok: boolean, issues: [{ reqId, message }], checkedAt: ISOString }` |
| `POST /api/generate-brief` | `{ project }` | `{ fields: { overview, deliverables, pages, features, content, deadline, responsibilities, milestones, acceptance, excluded, openQuestions } }` |
| `POST /api/process-reply` | `{ project, text, messageId }` | `{ proposals: Proposal[], unmatched: [{ quote, message }] }` |
| `POST /api/apply-updates` | `{ project, proposal }` | `{ requirements: Requirement[] }` |

### Core Data Shapes

**`Requirement`**
```json
{
  "id": "R1",
  "key": "deliverable",
  "name": "Project deliverable",
  "value": "e-commerce website",
  "status": "confirmed | unclear | missing | deferred | conflict",
  "scope": "included | pending | excluded",
  "category": "Deliverables | Pages | Features | Content | Deadline | Responsibilities | Milestones | Acceptance criteria | Constraints | Design & style | Scope | Scope Exclusions",
  "priority": "high | medium | low",
  "evidence": [
    { "messageId": "msg_1", "quote": "e-commerce website", "start": 16, "end": 34 }
  ],
  "explanation": "Explicitly stated in client message.",
  "question": null,
  "history": [
    { "event": "extracted", "oldValue": null, "newValue": "e-commerce website", "sourceMessageId": "msg_1", "quote": "e-commerce website", "actor": "system", "timestamp": "2026-01-01T00:00:00.000Z" }
  ]
}
```

**`Proposal`** (returned by `/api/process-reply`)
```json
{
  "id": "prop_1",
  "type": "Resolve | Modify | Add | Defer | Exclude | Conflict",
  "reqId": "R3",
  "key": "deadline",
  "reqName": "Launch deadline",
  "category": "Deadline",
  "previousValue": "quickly",
  "previousQuote": "quickly",
  "proposedValue": "June 30, 2026",
  "proposedStatus": "confirmed",
  "proposedScope": "included",
  "quote": "We need to launch by June 30, 2026.",
  "start": 0,
  "end": 35,
  "explanation": "Client confirmed a concrete target date.",
  "action": "Update deadline requirement and clear open question.",
  "question": null,
  "decision": "pending"
}
```

---

## 3. Recommended Backend Wiring Before Public Launch

1. **Increase `TIMEOUT_MS` in `src/services/api.js`**: Currently `6000` ms. Raise to `30000–45000` ms (or add SSE streaming) when calling live LLM pipelines.
2. **Replace Local Auth (`src/hooks/AuthContext.jsx`)**:
   - Currently stores local workspace accounts in `localStorage` (plus demo credentials `demo@briefready.app` / `BriefReady26!`) so `/login` and `/register` work seamlessly offline.
   - Wire `login()`, `register()`, `logout()`, and initial session hydration to real `/api/auth/*` endpoints (HTTP-only session cookies or bearer JWT) and pass `credentials: 'include'` in `src/services/api.js`.
3. **Sync Projects to Database (`src/hooks/ProjectsContext.jsx`)**:
   - Currently persists projects locally in `localStorage` under `briefready:*`.
   - Add `GET / POST / PATCH / DELETE /api/projects` once user accounts are server-backed.
4. **Production Fallback Policy**:
   - In `src/hooks/ProjectsContext.jsx`, set `DEFAULT_SETTINGS.allowMock` to `import.meta.env.DEV` if you want production builds to surface hard errors instead of falling back to local demo rules.

---

## 4. Architecture Highlights

- **Route-level lazy code splitting** (`src/App.jsx`) + vendor/motion/icons/three chunk splitting (`vite.config.js`).
- **Single-canvas WebGL discipline**: At most one active Three.js `<Canvas>` on screen at any time (`Landing3DWorld.jsx` or `Workspace3DStage.jsx`), cached non-leaking `canUseWebGL()`, automatic tab-visibility pausing, context-loss recovery, and mobile/non-WebGL fallbacks.
- **Reusable UI primitives**: `src/components/ui/ToggleSwitch.jsx`, `SegmentedControl.jsx`, `SegmentedBar.jsx`, `DeliverablesChecklist.jsx`, `SpotlightCard`, `TiltCard`, and root `AppErrorBoundary.jsx`.
