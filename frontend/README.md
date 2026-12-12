# SEAC Frontend

React 19 + TypeScript + Vite SPA for SEAC (Smart Energy & Autonomy Coordinator).

## Commands

```bash
npm ci                   # install from lockfile
npm run dev              # dev server (data source from .env.local, see below)
npm run typecheck        # tsc -b
npm run lint             # oxlint
npm test                 # vitest (jsdom); fails on any console.error
npm run build            # typecheck + production build
```

## Data source: Mock API ↔ FastAPI

All data goes through `src/api/client.ts` (`api.*`), which delegates to an
`ApiAdapter` (`src/api/adapter.ts`):

| Adapter | File | When |
|---|---|---|
| Mock: stateful **demo** engine in the browser | `src/api/adapters/mockAdapter.ts` + `src/mocks/demoEngine.ts` | `VITE_USE_MOCK=true`, or `?api=mock` |
| HTTP (contracts/openapi.json) | `src/api/adapters/httpAdapter.ts` | default, or `?api=http` |

`?api=…` overrides the env setting and is remembered in localStorage (`seac-api-mode`).
In mock mode a banner and the header badge say the data is demo data.

- **Capabilities.** `adapter.capabilities.optimizer` says whether forecast / optimization plan /
  strategy comparison / virtual execution are available (backend B3/B4: true; mock: false — the
  frontend never fabricates forecasts).
- **Simulation loop (B4).** `startSimulation({ object_id, scenario_id, speed_factor? })` loads a run
  for ONE object; `resumeSimulation()` / `pauseSimulation()` drive the server's auto-advance loop;
  `setSimulationSpeed()` changes speed mid-run; `stepSimulation()` advances one step on an explicit
  operator click. Polling never steps.
- **Optimizer endpoints** act on the active run only (409 → `ApiError` kind `conflict`). Plan and
  comparison are slow (tens of seconds): call them on click only, never poll.
- **Operator token.** If the server sets `SEAC_DEMO_TOKEN`, mutating requests need `X-Demo-Token`.
  The operator enters it on the Demo panel (kept in `sessionStorage`, never in the bundle).
- **Demo controls.** `adapter.demo` exists on the mock only: incidents, resource levels and notices. It drives the mock-only card on the Demo panel.
- **Request sharing.** Identical concurrent GETs share one request.
- **HTTP base URL.** `VITE_API_BASE`, empty in dev, in which case the Vite proxy forwards `/api`
  and `/health` to `VITE_PROXY_TARGET`.

### The demo engine is not physics

`src/mocks/demoEngine.ts` moves levels by fixed per-minute drift values from
`src/mocks/objects.json` and flips flags for scenario events (grid outage, voltage sag).
It mirrors the contract shapes: one object per run, telemetry keyed by backend channel keys
(`voltage_v`, `battery_soc_percent`, …), `autonomy_hours: null`, the B4 start/resume/pause loop
and `runtime-state`.
- **Time.** While auto-running, virtual time advances from the wall clock; `speed_factor` is the
  acceleration (×60 = 1 virtual minute per real second, as agreed with the backend). State is brought up
  to date when it's read, so polling frequency never changes the result.
- **State.** All of it is in memory: a full page reload resets it. Navigating inside the app
  keeps it.

Physical modelling is the backend's job.

## Polling

There is one mechanism, `useApiQuery` (`src/hooks/useApiQuery.ts`), with intervals set in
`POLL`: live object state every 2 s, lists and events every 3 s, simulation status every 1 s.
- Results are keyed by deps, so you never see the previous object's data.
- Stale responses are dropped.
- A tick is skipped while a request is still in flight.
- The last good data is kept on failure and flagged with `isStale`; `DataFreshness` shows it.
- `refresh()` forces a new request.

Polling only reads. It never advances the simulation.

## Contract and proposed fields

`src/types/api.ts` mirrors `contracts/openapi.json` (B3/B4). Fields marked **PROPOSED** are optional
and not in the contract yet: `ResourceState.kind`/`reserve_level`, `ObjectDetail.consumers`/
`equipment`/`maintenance`/`anomaly_score`.

Telemetry: `domain/quantities.ts` maps backend channel keys to charts (one unit per chart). Charts plot
`simulation_minute`; `ts` (real UNIX seconds of the virtual instant) is shown as the virtual clock;
`created_at` is audit-only. Events follow the lifecycle active → acknowledged → resolved
(`domain/events.ts`, `components/EventBits.tsx`). Forecast/optimizer panels (`components/OptimizerPanels.tsx`,
wired in `pages/analytics/OptimizerSection.tsx`) render contract responses via `domain/optimizer.ts`.
Where the API has no data the UI shows "unavailable" (or infers resource kinds, marked with `*`).
All normalisation lives in `src/domain/`.

## UI mode

`VITE_PUBLIC_MODE=true` (or `?public=1`) hides operator screens such as the Demo panel.
**This is not access control.** The backend must authorize simulation endpoints.

## Structure

```
src/
  api/          client, adapter interface + capabilities, adapters, errors
  app/          layout, route table (operatorOnly), app mode, 404
  components/   shared UI (see FRONTEND_STATUS.md for the list)
  domain/       view-model logic: resource kinds, services, quantities, formatting, status
  hooks/        useApiQuery (polling), useSelectedObject, useSeriesColors
  i18n/         en.ts (reference), uk.ts, localized.ts (LocalizedText picker)
  mocks/        fixtures + demo engine
  pages/        five screens
  styles/       tokens.css (design tokens) → base, layout, components
  types/api.ts  mirrors contracts/openapi.json (+ PROPOSED optional fields)
```

## Rules

- No `fetch`/`axios` in pages. Use `api` from `src/api/client.ts` via `useApiQuery`.
- No hardcoded user-visible text. Use `t("…")` and add every key to **both** `en.ts` and
  `uk.ts`; the compiler and `i18n.test.ts` enforce parity. Backend `LocalizedText` goes through
  `useLocalized().loc()`. Units go through `domain/format.ts`.
- Never assume a fixed list of objects, categories or resources: render what the API returns.
  A subsystem the object doesn't have is "not applicable", never "OK".
- Styling: replace `styles/tokens.css` with the designer's tokens. Components reference tokens only.
