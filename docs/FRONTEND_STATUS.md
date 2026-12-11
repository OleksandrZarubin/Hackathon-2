# Frontend Status

> Updated by Developer 2 after each work session.

## Stage plan

| Stage | Scope | Status |
|---|---|---|
| F1 | App structure, routing, i18n, API client, mock adapter | ✅ Done (2026-12-11) |
| F2/F3 | Shared components, Resident + Dispatcher, Object Analytics, polling, dynamic mock, i18n audit, Demo/Journal improvements | ✅ Done (2026-12-12) |
| F4 | Plan save / optimizer UI, acknowledge alerts, journal polish | ⏳ Next (see `FRONTEND_NEXT.md`) |
| F5 | Designer mockups | Waiting: `design/` does not exist yet |
| F6 | Real backend integration | Partly ready (adapters + capabilities); needs backend B2+ |
| F7 | Testing, responsiveness, fixes, polish | — |

## F2/F3: what is implemented (2026-12-12)

### Screens
| Screen | What it does |
|---|---|
| **Resident** `/` (`?object=`) | Board for **one selected object**: name and status, large energy reserve (battery storage), autonomy forecast, water / heating / connectivity / elevator status, indoor temperature, important alerts, last-update time with an outdated warning. Missing subsystems show **"not applicable"**; data the API doesn't provide shows **"no data"**. Neither is ever shown as OK. The elevator card is hidden if the object has no elevator. Polls every 2 s. |
| **Dispatcher** `/dispatcher` | KPIs (objects, critical objects, active alarms, warnings, maintenance items). Per-object table with status, autonomy, reserve meters, alarms / warnings and maintenance (with overdue count). Sorts by name, status, autonomy and alarms; filters by status and category (options come from the data), plus search. Attention rows are highlighted. Clicking a row or link opens analytics. Polls every 3 s. |
| **Analytics** `/analytics/:id` | Resource cards. Telemetry charts: consumption and generation, battery charge, water, indoor temperature, fuel, voltage, current, plus any other quantity the API sends. Consumers table (priority; "can be shed": never for critical), equipment status, maintenance and alerts. Placeholder panels for the **saving plan**, **strategy comparison** and **ML anomaly score**. Sections without data say "unavailable", and nothing is fabricated. Polls every 2 s. |
| **Events** `/events` | Polls every 3 s. Filters by object and severity (server side, via contract query params) and by active/resolved and code/text (client side). Shows an empty state and a filtered-empty state. |
| **Demo** `/demo` | Scenario start / pause / step / reset, each with its own busy and **error** state. `SimulationStatus` polled every 1 s, with sim time localised as `D d HH:MM`. Object scope and speed controls are enabled only when the adapter supports them. A mock-only card injects incidents (grid outage, connectivity loss, water supply loss), sets resource levels and adds demo events. **Hidden in public mode.** |

### Shared components (`src/components/`)
`ObjectSelector`, `ResourceCard`, `ResourceLevelBar` (meter + reserve marker; no fake % without capacity), `StatusBadge` (glyph + text), `AlertBadge`, `AutonomyIndicator` (always states its source: demo estimate vs backend), `ServiceStatusCard`, `TelemetryChart` (Recharts; one y-axis per chart, colour per series, legend for ≥ 2 series, tooltip, table view), `LoadingState` / `EmptyState` / `ErrorState` (`states.tsx`), `QueryState`, `DataFreshness`, `LanguageSwitcher`, `MockBanner`, `PlaceholderPanel`, `ConsumersTable`, `ApiModeBadge`.

### Infrastructure
- **Polling.** `useApiQuery` is the one mechanism. Intervals are set in `POLL`.
  - Results are keyed by deps, so stale responses are dropped when the object changes.
  - One request per hook at a time; ticks are skipped while one is in flight.
  - Last good data is kept on failure, with an `isStale` flag and an outdated indicator.
  - `refresh()` forces a new request, and an older response can't overwrite a newer one.
  - Intervals are cleared on unmount, and polling pauses while the tab is hidden.
  - It only reads and never drives the simulation.
- **Client.** Identical concurrent GETs share one request. Object scope is only sent when the adapter declares support.
- **Dynamic mock (`src/mocks/demoEngine.ts`).** A scripted demo, explicitly not physics.
  - Supports start, pause, step, reset, speed, object-scoped runs, incidents, level edits, demo events and journal filtering.
  - Alerts are raised and resolved together with matching journal entries.
  - Time comes from the wall clock, so results don't depend on how often the UI polls.
  - Everything mock is labelled: a banner, a badge, `params.source = "mock-demo"`, and "Demo estimate" on autonomy.
- **Domain layer (`src/domain/`).** Adapts contract data to the UI.
  - Resource kind: uses the proposed `kind` field if present, otherwise the telemetry quantity prefix, otherwise units (marked `*`).
  - Also derives service views, energy reserve and indoor temperature.
  - Telemetry quantity catalogue (`electricity.voltage`, `heat.indoor_temperature`, … as in object configs).
  - Locale-aware formatting of numbers and units (кВт·год, л, м³, год …).
- **i18n.** Full audit done: no hardcoded strings. Statuses, resource kinds, categories, units, chart titles and labels, priorities, equipment types, errors, loading/empty states and buttons are all localised. DemoPage no longer forces `en`. The chosen language persists.
- **Public mode.** `VITE_PUBLIC_MODE=true` or `?public=1` hides operator-only routes. This is **UI only, not authorization**.
- **CSS.** Split into `styles/tokens.css` (all variables, light and dark) → `base`, `layout`, `components`. Components reference tokens only, so applying the design means swapping the tokens.

## Checks (end of F2/F3)

| Check | Result |
|---|---|
| `npm ci` | ✅ 0 vulnerabilities |
| `npm run typecheck` | ✅ |
| `npm run lint` (oxlint) | ✅ 0 warnings |
| `npm test` | ✅ **89 / 89** tests, 10 files, stable over 4 consecutive runs. Every test fails if `console.error` is called. |
| `npm run build` | ✅ (Analytics chunk ≈ 436 kB / 123 kB gzip because of Recharts, lazy-loaded) |
| Browser (Chrome, mock mode) | ✅ All routes render; ran an extended outage at ×600 and checked Resident, Dispatcher and Analytics react; **no console errors** |

Tests cover all routes, language switching, object selection and memory, sorting and filtering, chart rendering, the loading / error / empty / unavailable states, POST error handling, public mode, capability gating, polling (interval, unmount, in-flight skip, stale data, forced refresh), request sharing, the demo engine (poll-frequency independence, outage, sag, auto-stop, scoping, plan-save-journals-only, reset) and fixture ↔ contract consistency.

## Works only on mock today

| Feature | Why | Needs |
|---|---|---|
| Telemetry charts | B1 returns `timeseries: []` | Backend B2 to write timeseries |
| Real autonomy value | B1 returns a 24 h placeholder; the UI shows it as "from backend" | B3 forecast, or mark the placeholder (see API requests) |
| Consumers, equipment / elevator status, maintenance | not in the contract | proposed fields (below) |
| Resource kind | not in the contract | inferred (`*`) until `kind` is added |
| Speed control, object-scoped runs, scenario list from the API | not in the contract | flip `capabilities` in `httpAdapter.ts` once agreed |
| Demo incidents and level edits | mock-only dev tooling | — (by design) |

## API fields requested from Developer 1 (proposals, nothing changed in `contracts/`)

1. `ResourceState.kind` and `ResourceState.reserve_level` (from the object config).
2. `ObjectDetail.consumers[]`: `{id, name, priority, sheddable, demands[], equipment?, powered?}`, with names as in `object.schema.json`.
3. `ObjectDetail.equipment[]`: `{id, type, name, resource?, status}`. This is what the elevator status needs.
4. `ObjectDetail.maintenance[]`: `{id, equipment_id, message, due_at, overdue}`.
5. `ObjectDetail.anomaly_score: number | null` (advisory, ADR-003).
6. `GET /api/v1/scenarios` → `ScenarioInfo[]`.
7. Runtime speed (`speed_factor`) and an `object_id` scope for `simulation/start`, echoed in `SimulationStatus`. Developer 1 mentioned these; the UI is ready and gated by capabilities.
8. Response schemas for `simulation/start|stop|step|reset` in openapi.json.
9. Autonomy placeholder: please send `null` or flag it, so the UI doesn't present 24 h as a forecast.
10. Optional: an aggregated dispatcher endpoint. The Dispatcher currently loads N object details per 3 s poll.

## Design materials missing

- No `design/` folder: no mockups, no `design/tokens/*.json`, no icons or illustrations, no typography spec.
- Needed for F5: screen mockups for all five screens (desktop and mobile), tokens (colour, including status and chart palettes, type scale, spacing, radius), an icon set for resource kinds and services, and logo/branding.

## Notes
- The local git config uses the GitHub noreply email: GitHub email privacy rejects the personal address.
- Mock state lives in browser memory. A full page reload resets the demo; navigating inside the app keeps it.
