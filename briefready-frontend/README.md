# BriefReady — frontend prototype

React + Vite + Tailwind CSS (v3) + React Router + Lucide. State is saved in `localStorage`.

## Run (Windows PowerShell / macOS / Linux)
```
npm install
npm run dev
```
Open http://localhost:5173

## Backend
`src/services/api.js` is the only file that talks to the backend (see the contract in its header).
Dev requests to `/api/*` are proxied to `http://localhost:5000` (change with `VITE_BACKEND_URL`).
If the backend is down, a rule-based mock (`src/services/mockEngine.js`, NOT AI) is used and every
result is labelled "Mock data". Disable the fallback in Settings.
