# Frontend Status

> Updated by Developer 2 after each work session.

> ▶ **Resumed on 2026-12-12 (evening).** API 0.4.0 sync, Main Page, Demo Page and the motion system are in `4279388`; the "Paused" section below describes the state before that commit.
>
> **Living colour field, version 2 (Main and Demo), done.** Version 1 slid ready-made CSS blobs behind a fixed mask, so the colours never left their places. Now `components/scene/fieldEngine.ts` computes one continuous field per frame (closed violet → blue → cyan → mint → green → yellow → coral → pink loop, space bent by slow waves with unrelated periods) into a canvas of at most 112×112 px that the browser stretches. No WebGL, no blur filter, no library.
>
> - `LivingField variant="building"`: full effect. Colour channels leave the ring at different radii, and three dot lattices show the field's own R, G and B shares.
> - `"card"`: pastel wash on the left hero card. `"scene"`, `"demoHead"`, `"demoCorner"`: quiet versions for Demo, without RGB dots or pointer; nothing moves behind numbers or charts.
> - Pointer: two followers with different lag, mouse only. Pauses off-screen; one still picture under `prefers-reduced-motion`.
> - Measured in Chromium at 1920 px (production build, mock data): 60 fps on both pages; main thread about 14 % on Main, 6 % on Demo, 0 % when scrolled away. Lowest text contrast seen on the hero card 4.5:1. No horizontal scroll at 390 and 820 px. 171/171 tests.
> - Cleanup checked in Chromium: no frame loops, canvas writes or listeners are left after scrolling away or leaving the page; five Main ↔ Demo round trips accumulate nothing.
>
> Recording (35 s, real time): [`media/living-energy-field.webm`](media/living-energy-field.webm).
>
> Phone overflow fixed: no horizontal scroll at 360, 375, 390 and 430 px (EN/UK, all pages, operator and public mode).
>
> Open: `MOTION_DESIGN_REPORT.md` is not written; other pages are not yet reviewed in the new look.

## Not verified yet

As of 2026-12-12, the living colour field and the latest layout fixes were checked **only in desktop Chromium**, with phone widths emulated by resizing the window, and Demo on mock data or without a backend.

| Not checked | What to look at |
|---|---|
| Real phones and tablets | Smoothness and battery use of the field, header and burger at 360–430 px, touch |
| Safari (macOS, iOS) | RGB dot masks, canvas scaling, select dropdown |
| Firefox | Same; the select falls back to the native list |
| Demo with the real backend | All scenarios, plan and comparison after `4279388`; last run on API 0.4.0 was before the living field |

## Stage plan

| Stage | Scope | Status |
|---|---|---|
| F1 | App structure, routing, i18n, API client, mock adapter | ✅ Done (2026-12-11) |
| F2/F3 | Shared components, Resident + Dispatcher, Object Analytics, polling, dynamic mock, i18n audit, Demo/Journal | ✅ Done (2026-12-12, commit `430266a`) |
| F6a | Live API integration with backend B2, optimizer-ready panels | ✅ Done (2026-12-12, `ffb8b3e`) |
| F6b | Backend B3/B4 contract sync: forecast, optimization plan, strategy comparison, virtual execution, runtime state, auto-advance loop, operator token | ✅ Done (2026-12-12, `be76826`) |
| F6c | Contract 0.3.1 sync (backend `2c88639`): virtual/real time split, event lifecycle + acknowledge, real alerts, `simulation_run_id`, agreed `speed_factor`; Isolation Forest panel prepared | ✅ Done (2026-12-12, `879c9e6`) |
| F6d | **Stabilization while backend does B5/B6**: page resilience, EN/UK audit, loading/error/unavailable states, no-ML behaviour, live optimizer check | ✅ Done (2026-12-12, `fe4a130`) |
| F4 | Journal pagination, Isolation Forest data when the backend ships it | ⏳ Next (see `FRONTEND_NEXT.md`) |
| F5 | Designer mockups (Main Page, Demo Page) and motion system | ⏸ Materials received (`1efddf0`) and analysed; **no code yet** |
| F6e | API 0.4.0 sync (backend `32d437c`: rule-based anomalies, Isolation Forest) | ⏸ Analysed; **no code yet** |
| F7 | Testing, responsiveness, fixes, polish | — |

## Paused: design + motion (current state)

**Frontend code is unchanged since `fe4a130`.** This session produced analysis and a plan only.

| Area | State |
|---|---|
| API client, polling, EN/UK, Resident, Dispatcher, Analytics, Events, Demo, charts, optimizer panels | ✅ Implemented, neutral style |
| Design analysis (mockups, colours, assets, motion brief) | ✅ Done, recorded in `FRONTEND_RESUME.md` |
| API 0.4.0 (ML status, anomaly events, new telemetry) | ❌ Not started |
| Design tokens, fonts, optimized image, header, burger, modal | ❌ Not started |
| Main Page; Demo Page in the new design | ❌ Not started |
| Motion system, Living Energy Field, resource flows, notifications, skeletons | ❌ Not started |
| `MOTION_DESIGN_REPORT.md` | ❌ Not started (nothing to report yet) |

Baseline at the pause: typecheck OK, lint clean, tests **152/152**, build OK.

Known issues:
- The frontend is one contract version behind (0.3.1 vs 0.4.0). Nothing is known to break, but anomaly events use a generic icon, and the Isolation Forest panel says "unavailable" although the backend now provides the score. Not tested against `32d437c`.
- No visual browser check yet.
- The mockups lack 3D models, mobile and emergency states; details in `FRONTEND_RESUME.md` §2.

## Audit at session start (2026-12-12)

The external audit said `SEAC_FRONTEND_V2.zip` had the same `frontend/` as the previous archive.

- **Git state:** branch `feature/frontend`, in sync with `origin/feature/frontend`.
  - The F2/F3 work exists, is committed and is pushed: `430266a`, 83 files, +8188/−1037 versus `main`.
  - The archive was most likely built from `main` or from a checkout taken before the push. **Build the next archive from `origin/feature/frontend`.**
- **Uncommitted changes found:**
  1. `contracts/openapi.json`: byte-identical to `origin/feature/backend` (B2) apart from line endings. Committed separately as a contract sync.
  2. An untracked file named `ync backend B2 API contracts"`. It contains `less` help output, probably from a mistyped `git commit -m` in a terminal. Left untouched and not committed; safe to delete by hand.

## Agreed backend decisions (2026-12-12) — implemented in contract 0.3.1

Agreed with Developer 1 after the B2 review; the backend shipped them in `2c88639` (API 0.3.1) and the
frontend is now synced (section F6c). No frontend emulation was ever added.

| # | Decision | Status |
|---|---|---|
| 1 | `TimeSeriesPoint.ts` = real UNIX seconds of the virtual instant; new `simulation_minute`; `created_at` = real recording time | ✅ Charts plot `simulation_minute`; tooltip/table show the virtual clock from `ts`; `created_at` never used as an axis. `timeBaseOf()` heuristic removed. |
| 2 | Event lifecycle `active → acknowledged → resolved`; auto-resolve when the cause clears; one entry per occurrence (`grid.outage` instead of `.started`/`.ended`) | ✅ Status badges, acknowledge button, status filter. |
| 3 | `ObjectDetail.alerts` / `GET /objects/{id}/alerts` = real non-resolved events (`AlertItem`: `type`, `reason_code`, `status`, `timestamp`, `params`) | ✅ Resident, Analytics, Dispatcher read the new shape. |
| 4 | `simulation_run_id` per start, `null` after reset; journal history kept | ✅ Journal defaults to the current run, toggle for all history; Resident recent events per run. |
| 5 | `speed_factor` = virtual-time acceleration, ×60 = 1 virtual minute per real second | ✅ Demo default ×60, options ×1/10/60/120/300, hint explains it; mock follows the same rule. Measured on the real backend: ≈1 virtual min/s at ×60. |

## F6d: stabilization during backend B5/B6 (previous session)

Backend is on B5/B6 (Isolation Forest training, ML fields in API/OpenAPI, handoff update, `speed_factor` wording).
`origin/feature/backend` is still `2c88639` — no new contract to sync. Contract and endpoints untouched.

| Task | Result |
|---|---|
| Page stability | New `resilience` suite: each page (`/`, `/dispatcher`, `/analytics`, `/analytics/school-a1`, `/events`, `/demo`) × offline / HTTP 500 / pending backend → localized error + retry, or loading; heading always renders; retry recovers. |
| EN/UK localization | Audit: 356 = 356 keys, no empty values, placeholders match. Strings equal in both languages are intentional (units, `EN`/`UK`, `×{{n}}`, "X-Demo-Token"). No hard-coded visible text in components. New test: every dynamic key `t(\`group.${value}\`)` exists in both languages for each enum (severity, status, trend, priority, chart groups, telemetry, event status/type, all 14 backend event codes, forecast subsystems, optimizer status/action/method/strategy, reason/safety codes, services, resource kinds, equipment types, demo actions). All present. |
| Loading / error / unavailable | Covered by the resilience suite + component tests (`ErrorState`, `AnomalyPanel`, optimizer panels' reasons). |
| No ML model | `AnomalyPanel`: missing, `null`, `NaN`, `Infinity` → "Unavailable"; HTTP error → localized error; a number only if the backend sends a finite one. Removed the assumed "0–1 scale" note — the scale is defined by the B5/B6 contract, not guessed. Live: Analytics shows "Unavailable" against `2c88639` (no ML field). |
| Optimizer on the real backend | `school-a1` / `prolonged-outage`, target 72 h, through the UI with the real HTTP adapter: plan **feasible** — shed classroom lighting (12 kW) and admin IT (4 kW), critical loads never shed; preview (virtual execute) → overall > 72 h, unserved critical 0 kWh; strategy comparison A 42.2 h / 80.2 kWh critical unserved, B > 72 h / 3 shed, C (SEAC) > 72 h / 2 shed / 0 kWh; Confirm → `plan.confirmed` journaled (status resolved), consumer states unchanged (journaling only). `extended-outage` gives `no_action_needed`, shown correctly. |
| EN on the real backend | All pages render in English against the live backend without `console.error`. |
| Design | Still no designer files (`design/` absent on every branch, locally, Desktop/Downloads). Main page not changed. |
| git hygiene | Only frontend sources, tests and this file committed. `docs/FRONTEND_API_HANDOFF.md` (Developer 1's) and the stray `ync backend B2 API contracts…` file stay untracked. Temporary live test deleted, scratch worktree removed. |

Chrome extension was not connected this session either — the live checks ran the real pages in jsdom against uvicorn :8000. A visual pass in a browser before 13 Dec is still on the list.

## F6c: contract 0.3.1 sync (previous session)

Source: `origin/feature/backend` @ `2c88639`, `docs/FRONTEND_API_HANDOFF.md`. `contracts/openapi.json` synced
byte-identical (it was already copied into the working tree; committed as-is).

| Breaking change | Frontend |
|---|---|
| `TimeSeriesPoint {ts, simulation_minute, value, created_at}` | `types/api.ts`; `TelemetryChart` x-axis = `simulation_minute`, tooltip "Simulated time 01:30 · virtual clock 14:20", table column "Virtual clock". `TimeseriesQuery.since` documented as simulated minutes (backend filters on the minute). |
| `EventJournalEntry.status`, `acknowledged_at`, `simulation_run_id` | Journal: status badge (Active / Acknowledged / Resolved, with time), server-side `status` and `simulation_run_id` filters, "Current run / All runs (history)" toggle (default current, as recommended). |
| `POST /events/{id}/acknowledge` | `api.acknowledgeEvent()`; `AcknowledgeButton` on active entries in the Journal and Analytics alerts (operator mode; sends `X-Demo-Token` if set). Acknowledging never resolves; the button disappears afterwards. 404 → localized error. |
| `AlertItem {type, reason_code, status, timestamp, params, …}` | Resident "Important alerts" (non-resolved, non-info), Analytics alert list (+ acknowledge), Dispatcher counts. Dispatcher "unclassified" now only covers a failed detail load (summary count = len(alerts) by contract). |
| `SimulationStatus.simulation_run_id` | Used for the journal and Resident filters. |
| `grid.outage.started/.ended` → `grid.outage` with lifecycle | No code-specific logic needed; i18n table `eventCode.*` holds all backend codes. |

Also:
- **Event icons** (`domain/events.ts`, `components/EventBits.tsx`): one glyph per category (`grid` ⚡, `battery` 🔋, `water` 💧, `fuel` ⛽, `generator`, `power`, `infrastructure`, `connectivity`, `plan`, `simulation`, `fault`, `dep`, other), always with a text label (visually hidden + tooltip).
- **Localization**: `eventStatus.*`, `eventType.*`, `eventCode.*` (14 backend codes, EN + UK; unknown codes fall back to the backend's bilingual message), journal run/status/acknowledge keys, chart virtual-clock keys, speed hint.
- **Isolation Forest** (`components/AnomalyPanel.tsx`): loading / unavailable ("model is being implemented on the backend") / score. It renders a number only if the backend sends one (today only the PROPOSED `ObjectDetail.anomaly_score`); "advisory only" is always shown. No fake ML values; no endpoint invented.
- **Forecast / optimizer / plan / strategies**: unchanged in 0.3.1 and already wired to the real API (F6b). All values come from the backend; the mock never fabricates them.
- **Mock** mirrors 0.3.1: run ids, lifecycle, acknowledge, new alert shape, `ts`/`simulation_minute`/`created_at`, ×60 = 1 virtual min/s.

### Design
No designer files are available: there is no `design/` folder in the working tree or on any remote branch (`main`, `feature/backend`, `feature/frontend`), nor on the Desktop/Downloads. The prepared main page design was therefore **not** integrated; the existing layout stays. When the files land in `design/`, apply them through `styles/tokens.css` and page markup without changing data flow.

## F6b: backend B3/B4 contract sync (previous session)

Source: `origin/feature/backend` @ `2cddd55` and `docs/FRONTEND_API_HANDOFF.md`. `contracts/openapi.json`
synced byte-identical to that commit (+329/−21).

| Contract (B3/B4) | Frontend |
|---|---|
| `SimulationStatus.auto_running`; `POST /simulation/pause`, `/resume`, `/speed` | Demo panel: **Start** = `start` + `resume`; **Pause / Play / Stop / Reset**; speed changeable mid-run (`POST /speed`). Step × N only while paused. `LiveStateNote` says "paused" when `!auto_running`. |
| `GET /simulation/scenarios` (with `step_seconds`) | Used directly; the built-in scenario list (`api/scenarioCatalog.ts`) is **deleted**. `prolonged-outage` appears automatically. |
| `GET /simulation/runtime-state` | Analytics: consumers table (served / not) and "Equipment powered in the active run" for the active object. Resident: elevator tile from `services` (`elevator-1`). |
| `GET /simulation/forecast` | Analytics: **Limiting resource** + **Resource autonomy** per subsystem (hours / "Beyond N h" / "Not applicable"; water reserve marked as early warning), refreshed every 15 s, only while this object is the active run. |
| `GET /simulation/optimization/plan` | **On click only** ("Compute plan", target 24/48/72 h), loading state (observed 16 s). Status badge incl. honest **partial_solution** warning; recommended sheds; all actions (shed **and** restore) with translated `reason_code`, priority, saving, safety constraints; resulting autonomy; search info. |
| `POST /simulation/plan/virtual-execute` | "Preview effect" on the plan: applies the shed set to a copy, shows resulting autonomy and unserved critical energy. Nothing live changes. |
| `GET /simulation/compare` | **On click only** ("Compare strategies", observed 21 s), never polled: A/B/C table + baseline vs SEAC (unserved critical energy). |
| `plan/save` takes `DynamicPlanAction[]` | Plan Confirmation sends the plan's contract actions (critical sheds filtered out, S-2). Journal only (S-4). |
| `X-Demo-Token` (only if the server sets `SEAC_DEMO_TOKEN`) | "Operator token" on the Demo panel, kept in `sessionStorage` for the tab, sent only on POSTs. Never in the bundle or env. 401 → localized "token missing or invalid". |
| `autonomy_hours` real while running | Shown as-is (Resident showed 41.5 h live). Null reason text updated: "not the active simulation, or no deficit within 48 h". |
| 409 when no active run | New `ApiError` kind `conflict`; the optimizer section shows "available while this object is the active run" instead of calling. |

Other changes:
- `ApiCapabilities` is now just `{ optimizer }` (HTTP true, mock false). The mock **does not fabricate** forecasts/plans: those calls reject with `unsupported`, and the panels say "not available with demo data".
- Mock engine mirrors the B4 loop: `start` loads without advancing, `resume`/`pause` drive time, `speed_factor` in simulated minutes per real second (contract wording at the time; superseded in F6c: ×60 = 1 virtual min/s), `runtimeState()`.
- Slow endpoints use a 120 s timeout (default 10 s).
- `domain/optimizer.ts` now works on contract types (`autonomyView`, `safePlan`, `shedIds`, `baselineVsSeac`); the old UI view models are gone.
- Contract-shaped test fixtures: `src/test/b4Fixtures.ts`. `App.test.tsx` fake backend extended to B3/B4.
- New i18n (EN + UK): `optimizer.*`, `forecast.*`, `reasonCode.optimizer.*`, `safetyConstraint.*`, `errors.unauthorized|conflict|unsupported`, Demo play/stop/token/speed keys.

## F6a: backend B2 integration (previous session)

### Contract changes adopted
| Change (B2) | Frontend |
|---|---|
| `POST /simulation/start` requires `{object_id, scenario_id, speed_factor?}`. The old `{scenario_id}` body now returns **422**. | `api.startSimulation({ object_id, scenario_id, speed_factor })`; the Demo panel requires an object. Tested against the real server: old body 422, new body 200. |
| `autonomy_hours: Quantity \| null` | Types are nullable everywhere. Resident and Analytics show "Unavailable: forecast not provided by the backend yet (B3)". Dispatcher shows "Unavailable" and always sorts those rows last. No substitute number anywhere. |
| `SimulationStatus.object_id` | No longer PROPOSED. Shown on the Demo panel and used to mark the live object. |
| Live `GET /objects/{id}`; other objects return their config snapshot | `LiveStateNote` on Resident/Analytics ("Live simulation · 02:00" vs "showing configured state"). Dispatcher row chip: "Live simulation". |
| Real `GET /objects/{id}/timeseries` | Analytics charts come from the API, not from JSON. Resident's indoor temperature reads `indoor_temperature_c` from it. |
| Real `GET /events` | Event Journal, plus a "Recent events" list on Resident. B2 live detail has `alerts: []`, so journal warnings fill that gap. |
| No autoplay loop: time moves only on `POST /step` | Capability `autoAdvance: false`. The Demo panel explains this. **Step × N** (1/10/30/60) sends N sequential steps on an explicit operator click; it can be cancelled and stops when the run ends. Polling only reads. |

### Telemetry → charts (Recharts, one unit per chart, never two y-scales)
| Chart | B2 keys |
|---|---|
| Load power: requested vs served (kW) | `load_power_kw`, `served_power_kw` |
| Power by source (kW) | `grid_power_kw`, `solar_power_kw`, `battery_power_kw` |
| Battery state of charge (%) | `battery_soc_percent` |
| Battery temperature (°C) | `battery_temperature_c` |
| Water remaining (L) | `water_remaining_l` |
| Fuel remaining (L) | `fuel_remaining_l` |
| Indoor and outdoor temperature (°C) | `indoor_temperature_c`, `outdoor_temperature_c` |
| Voltage (V) / Current (A) | `voltage_v` / `current_a` |

- Unknown keys go into an "Other telemetry" chart per unit, labelled by key.
- A chart with no data says "No telemetry for this object"; nothing is invented.
- B2 timestamps are **simulated minutes**, so the axis shows simulated time and the page says so.
- Series colours follow palette order within each chart. A browser check found two neighbouring warm hues in one chart with the old global slots; that is fixed.

### Forecast and optimization
Superseded by F6b above.

### Other fixes
- Resources: B2 sends no `kind`, so heating (`heat-system`, kW) was inferred as electricity. It is now inferred from the id, still marked `*`.
- Resident indoor temperature: a telemetry reading has no health threshold. It used to get an implied "✓ OK"; now it shows "Measured value · no health threshold".
- Dispatcher: B2 summary `alerts` counts unserved consumers while the detail alert list is empty. The difference is shown as "unclassified: N" instead of being dropped.
- Mock adapter mirrors B2:
  - one object per run, while the others keep their snapshot;
  - B2 telemetry keys and units;
  - `autonomy_hours: null`;
  - Step only while running;
  - `{started, object_id, scenario_id}` start response.
  - It still auto-advances (`autoAdvance: true`) for rehearsals.
- New i18n keys in EN and UK: telemetry labels, chart titles, live state, the optimizer, Demo stepping, unclassified alerts.

## Designer coordination
The designer owns the Resident page and the Demo panel, so no competing final design was made. The layout stays functional, built from reusable components and `styles/tokens.css` variables.

Data each screen needs, to agree with the designer:
- **Resident:** object name and status, live/snapshot note, energy reserve % plus kWh, autonomy (or "unavailable" with reason), water, heating, connectivity and elevator tiles (each can be N/A or "no data"), indoor temperature (reading, no status), important alerts, recent events, last update.
- **Demo:** object, scenario, speed (changeable mid-run), Start, Play/Pause, Stop, Reset, manual Step × N (paused only) with progress and cancel, operator token, status (state, object, scenario, simulated time, speed, wall time), and a link to analytics. Mock-only demo controls card.
- **Dispatcher, Analytics, Events:** as implemented. Analytics needs a layout for 9 charts and the forecast/optimization section (target selector, limiting resource, autonomy table, plan with preview, strategy comparison, confirmation).

## Checks (end of session)

| Check | Result |
|---|---|
| `npm ci` | ✅ 0 vulnerabilities |
| `npm run typecheck` | ✅ |
| `npm run lint` (oxlint) | ✅ 0 warnings |
| `npm test` | ✅ **152 / 152** (was 113) |
| `npm run build` | ✅ main 361 kB (116 kB gzip); Analytics chunk 449 kB (126 kB gzip, lazy) |
| **Real backend 0.3.1** (uvicorn :8000) | ✅ See F6d and below |

Real-backend run:
- curl through the Vite proxy: start → `simulation_run_id` present; timeseries points carry `ts` (virtual UNIX s), `simulation_minute`, `created_at`; `/objects/school-a1/alerts` returns the real `grid.outage` (`type: grid`, `status: active`); `/events` entries carry `status` and run id; `speed ×60` + resume advanced 40 → 46 virtual min in ≈5 s.
- **Chrome was not available this session** (extension not connected), so instead the real pages were rendered in jsdom against the live backend with the real HTTP adapter (temporary test, not committed; any `console.error` fails it):
  - Event Journal: current-run `grid.outage` with ⚡ "Мережа" → Acknowledge → badge "Ознайомлено"; backend confirms `status=acknowledged`, `resolved_at=null`.
  - Analytics: real charts with the virtual-clock column, acknowledged alert, forecast panels filled, Isolation Forest "Недоступно", Compute plan → status shown (`no_action_needed` for extended outage).
  - Resident: real "Important alerts" entry and live-simulation note.
- Afterwards the processes were stopped and the worktree removed. **A visual check in Chrome is still recommended** before the demo.

## Works only on mock today

| Feature | Why |
|---|---|
| Consumer demands, maintenance, resource `kind`, anomaly score | Not in the contract (PROPOSED fields); the UI shows unavailable or inferred (`*`). Served/unserved and equipment power come from `runtime-state` for the active run. |
| Demo incidents and level edits | Mock-only tooling, by design |
| Objects other than School A1 | Only one object config exists on the backend |

Backend-only (never mocked, by design): forecast, optimization plan, strategy comparison, virtual execution.

## For Developer 1 (backend)
1. Isolation Forest: when the model lands, please add its field/endpoint to `contracts/openapi.json` (e.g. per object: score 0..1, model version, computed_at, maybe top features). The UI panel is ready and shows "unavailable" until then.
2. The handoff's auto-advance paragraph still says "`N` simulated minutes advance per real second"; the agreed meaning (and the loop) is ×60 = 1 virtual minute per second. Please fix the wording in the contract/handoff.
3. `estimated_resource_effect` is free English text; a structured code + params would let the UI translate it.
4. Still wanted: `kind` and `reserve_level` on `ResourceState`; consumer demands; maintenance; response schemas for start/stop/step/reset/pause/resume/speed.

## Design materials missing
`design/` arrived in `1efddf0` (Main, Demo, Inter, one building image, gear icon). Still missing: 3D model, mobile and emergency/error states, final texts, other pages. Full list: `FRONTEND_RESUME.md` §2.

## Notes
- The local git config uses the GitHub noreply email.
- Mock state lives in browser memory; a full reload resets it.
- Backend state lives in server memory; restarting uvicorn resets it.
