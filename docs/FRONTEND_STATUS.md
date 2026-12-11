# Frontend Status

> Updated by Developer 2 after each work session.

## Stage plan

| Stage | Scope | Status |
|---|---|---|
| F1 | App structure, routing, i18n, API client, mock adapter | ✅ Done (2026-12-11) |
| F2/F3 | Shared components, Resident + Dispatcher, Object Analytics, polling, dynamic mock, i18n audit, Demo/Journal | ✅ Done (2026-12-12, commit `430266a`) |
| F6a | Live API integration with backend B2, optimizer-ready panels | ✅ Done (2026-12-12, `ffb8b3e`) |
| F6b | **Backend B3/B4 contract sync**: forecast, optimization plan, strategy comparison, virtual execution, runtime state, auto-advance loop, operator token | ✅ Done (2026-12-12) — this session |
| F4 | Alert acknowledgement, journal pagination, agreed backend changes (below) once they land | ⏳ Next (see `FRONTEND_NEXT.md`) |
| F5 | Designer mockups (designer is working on the Resident page and the Demo panel) | Waiting for `design/` |
| F7 | Testing, responsiveness, fixes, polish | — |

## Audit at session start (2026-12-12)

The external audit said `SEAC_FRONTEND_V2.zip` had the same `frontend/` as the previous archive.

- **Git state:** branch `feature/frontend`, in sync with `origin/feature/frontend`.
  - The F2/F3 work exists, is committed and is pushed: `430266a`, 83 files, +8188/−1037 versus `main`.
  - The archive was most likely built from `main` or from a checkout taken before the push. **Build the next archive from `origin/feature/frontend`.**
- **Uncommitted changes found:**
  1. `contracts/openapi.json`: byte-identical to `origin/feature/backend` (B2) apart from line endings. Committed separately as a contract sync.
  2. An untracked file named `ync backend B2 API contracts"`. It contains `less` help output, probably from a mistyped `git commit -m` in a terminal. Left untouched and not committed; safe to delete by hand.

## Agreed backend decisions (2026-12-12) — not yet implemented

Agreed with Developer 1 after the B2 review. The frontend **keeps compatibility with the current
backend** and does **not** emulate these on its side. When the updated contract arrives: sync
`types/api.ts`, the adapters/client and the affected components.

| # | Decision | Frontend impact when it lands |
|---|---|---|
| 1 | `TimeSeriesPoint.ts` becomes **Unix seconds of virtual (simulated) time**, plus a new `simulation_minute` field | `timeBaseOf()` already classifies large values as `"epoch"`, so charts keep working. Then: add `simulation_minute` to the type, prefer it for the sim-time axis, drop the heuristic. |
| 2 | Events **auto-close**: `resolved_at` is set when the alarm cause clears | Event Journal "Active/Resolved" and Resident "Recent events" already read `resolved_at`; nothing to emulate. |
| 3 | `ObjectDetail.alerts` contains the object's **real active alerts** | Resident/Analytics alert lists already render `detail.alerts`; the Dispatcher "unclassified: N" remainder should then drop to 0. |
| 4 | `reset` creates a **new `simulation_run_id`** and resets the current run's state; the journal of previous runs is kept | Add `simulation_run_id` to the types when it appears; consider filtering the journal by run. No local emulation. |

## F6b: backend B3/B4 contract sync (this session)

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
- Mock engine mirrors the B4 loop: `start` loads without advancing, `resume`/`pause` drive time, `speed_factor` in simulated minutes per real second (contract wording), `runtimeState()`.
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
| `npm run typecheck` | ✅ |
| `npm run lint` (oxlint) | ✅ 0 warnings |
| `npm test` | ✅ **109 / 109** (was 102) |
| `npm ci` | ✅ 0 vulnerabilities |
| `npm run build` | ✅ main 357 kB (115 kB gzip); Analytics chunk 449 kB (126 kB gzip, lazy) |
| **Real backend B3/B4** (scratch worktree of `origin/feature/backend` @ `2cddd55`, uvicorn :8000 + Vite proxy, `?api=http`) | ✅ See below |

Real-backend run:
- curl: `/scenarios` (4 incl. `prolonged-outage`), start + 90 steps, `runtime-state`, `forecast` (1.3 s), `optimization/plan` (extended outage: `no_action_needed`; prolonged outage: `feasible`, sheds classrooms + admin IT, 17 s), `compare` (A 41.7 h / 80 kWh unserved critical → B and C beyond 72 h, 0 kWh; 21 s), virtual-execute with `life-safety` → **422** (critical never shed).
- Chrome, Analytics: Limiting resource "Fuel", per-subsystem autonomy, Compute plan → feasible plan + recommendations, Preview effect, Compare strategies table, Confirm plan → "saved to the journal". Runtime consumers and equipment list shown.
- Chrome, Demo: Play / Pause / speed; Resident: live autonomy 41.5 h and elevator from runtime state.
- Console: no errors (two exceptions seen only during a hot-reload mid-edit; gone after reload).
- Afterwards the processes were stopped and the worktree removed.

## Works only on mock today

| Feature | Why |
|---|---|
| Consumer demands, maintenance, resource `kind`, anomaly score | Not in the contract (PROPOSED fields); the UI shows unavailable or inferred (`*`). Served/unserved and equipment power come from `runtime-state` for the active run. |
| Demo incidents and level edits | Mock-only tooling, by design |
| Objects other than School A1 | Only one object config exists on the backend |

Backend-only (never mocked, by design): forecast, optimization plan, strategy comparison, virtual execution.

## For Developer 1 (backend)
1. **`speed_factor` semantics mismatch.** The contract (and handoff) say "simulated minutes per real second", but `_auto_loop` sleeps `step_seconds / speed_factor` per step, i.e. one simulated **minute** every 60/speed real seconds (×10 → 1 min per 6 s; measured 1 sim min per ~5 s). Please fix either the loop or the contract wording. Until then the Demo panel shows a neutral "×N" (default ×60 = 1 sim min/s on the real backend).
2. The four agreed changes above (virtual-epoch `ts` + `simulation_minute`, auto-resolved events, real `ObjectDetail.alerts`, `simulation_run_id` on reset): please put them into `contracts/openapi.json` when ready; the frontend will sync.
3. `estimated_resource_effect` is free English text; the UI does not show it (not localized). A structured code + params would let us translate it.
4. Still wanted: `kind` and `reserve_level` on `ResourceState`; consumer demands; maintenance; response schemas for start/stop/step/reset/pause/resume/speed in openapi.json.

## Design materials missing
`design/` still doesn't exist. Needed: mockups (Resident and Demo in progress with the designer), tokens, icons, and the typography spec.

## Notes
- The local git config uses the GitHub noreply email.
- Mock state lives in browser memory; a full reload resets it.
- Backend state lives in server memory; restarting uvicorn resets it.
