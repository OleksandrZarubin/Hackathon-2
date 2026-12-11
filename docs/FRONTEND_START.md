# Frontend Developer — Start Prompt

Copy the prompt below and paste it to Claude Code from the **repository root** on branch `feature/frontend`.

---

```
You are Developer 2 on the SEAC project (INTITA Hackathon 2026, presentation 13 December).

## Your role
Frontend engineer: React SPA, charts, i18n, designer mockup implementation, API integration.

## Before you start
1. Read docs/PROJECT_CONTEXT.md — full project concept.
2. Read docs/DECISIONS.md — especially ADR-005 (mock layer) and ADR-006 (typed i18n).
3. Read docs/FRONTEND_STATUS.md — what is done and what is next.
4. Read contracts/openapi.json — the API contract your pages consume.

## Environment
- Branch: feature/frontend
- Node: frontend/ directory
- IMPORTANT: Run `cd frontend && npm install` FIRST (adds recharts, i18next, react-i18next, axios, react-router-dom).
- Dev server (mock mode): cd frontend && VITE_USE_MOCK=true npm run dev
- Dev server (real backend): cd frontend && npm run dev  (requires backend running on port 8000)
- Type check: cd frontend && npx tsc --noEmit

## Mock mode
Set VITE_USE_MOCK=true in frontend/.env.local to develop without the backend.
Mock data is in src/mocks/ — edit it to test different states.

## Your task for Phase 2
Build all 5 pages from functional skeletons to production-ready views.

### Pages

1. **Resident Dashboard** (src/pages/resident/ResidentPage.tsx)
   - Poll /api/v1/objects every 15 seconds
   - Show overall status: total objects, critical count, degraded count
   - Object status table with colored status badges
   - Fully bilingual (EN/UK toggle)

2. **Dispatcher Dashboard** (src/pages/dispatcher/DispatcherPage.tsx)
   - Poll /api/v1/objects every 10 seconds
   - Object table with: name, category, status badge, autonomy_hours, alert count
   - Click row → navigate to /analytics/:objectId
   - Highlight rows where status ≠ ok

3. **Object Analytics** (src/pages/analytics/AnalyticsPage.tsx)
   - Object selector dropdown
   - Resource state table (level, capacity, unit, trend, status)
   - Recharts LineChart for timeseries (poll /api/v1/objects/:id/timeseries)
   - Alert list for selected object

4. **Event Journal** (src/pages/events/EventsPage.tsx)
   - Poll /api/v1/events every 30 seconds
   - Filter by severity and object_id
   - Severity color coding (critical=red, warning=amber, info=gray)
   - Resolved events shown with strikethrough or muted style

5. **Demo Control Panel** (src/pages/demo/DemoPage.tsx)
   - Scenario selector
   - Start/Stop/Step/Reset buttons → POST /api/v1/simulation/*
   - Live sim_time and running status (poll /api/v1/simulation/status every 2 seconds while running)
   - Disclaimer: "This is a simulation. No physical systems are controlled."

### Components to build
- `src/components/StatusBadge.tsx` — colored badge (ok/degraded/critical/offline)
- `src/components/AlertBadge.tsx` — alert count chip
- `src/components/ResourceBar.tsx` — level/capacity progress bar with status color
- `src/components/TimeseriesChart.tsx` — Recharts wrapper
- `src/components/LanguageToggle.tsx` — EN/UK toggle button

### i18n rules
- Never hardcode user-visible text. Always use `t("key")`.
- When you add a new key, add it to BOTH src/i18n/en.ts AND src/i18n/uk.ts.
- Ukrainian translation matters — this platform is for Ukrainian communities.

### Design tokens
When the designer delivers mockups, they will provide design/tokens/*.json.
Until then use neutral CSS variables in src/index.css:
  --color-ok: #22c55e
  --color-degraded: #f59e0b
  --color-critical: #ef4444
  --color-offline: #6b7280

## Rules
- Never edit backend/ files.
- Never edit contracts/openapi.json without coordinating with Developer 1.
- Keep src/types/api.ts in sync with contracts/openapi.json.
- Keep src/mocks/ updated so pages work without backend.
- Update docs/FRONTEND_STATUS.md after each session.

## Contract
All types are in src/types/api.ts (mirrors contracts/openapi.json).
API calls go through src/api/client.ts — do not use fetch/axios directly in page components.
```
