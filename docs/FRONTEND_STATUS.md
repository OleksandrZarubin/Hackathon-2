# Frontend Status

> Updated by Developer 2 after each work session.

## Stage plan

| Stage | Scope | Status |
|---|---|---|
| F1 | App structure, routing, i18n, API client, mock adapter | ✅ Done (2026-12-11) |
| F2/F3 | Shared components, Resident + Dispatcher, Object Analytics, polling, dynamic mock, i18n audit, Demo/Journal | ✅ Done (2026-12-12, commit `430266a`) |
| F6a | **Live API integration with backend B2**, optimizer-ready panels | ✅ Done (2026-12-12) — this session |
| F4 | Real plan/forecast data (needs B3/B4 contract), alert acknowledgement, journal pagination | ⏳ Next (see `FRONTEND_NEXT.md`) |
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

## F6a: backend B2 integration (this session)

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

### Forecast and optimization: ready for B3/B4, no API invented
`components/OptimizerPanels.tsx` and `domain/optimizer.ts` (UI view models, not API types):

- **Panels:** Resource Autonomy, Limiting Resource, Optimization Plan with Recommended Actions, Strategy Comparison with Baseline vs SEAC, and Plan Confirmation.
- **Until the contract exists:** each panel shows "Waits for … (B3)/(B4)".
- **Safety S-2, defence in depth:** `safePlan()` hides any "shed" action on a critical or non-sheddable consumer and says it did.
- **Plan Confirmation:** uses the existing `POST /simulation/plan/save` (journal only, S-4). It stays disabled while there is no plan.
- **When FRONTEND_API_HANDOFF.md arrives:** map the response into `OptimizerView` (`AnalyticsPage.tsx`, the `OPTIMIZER` constant). The panels stay unchanged.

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
- **Resident:** object name and status, live/snapshot note, energy reserve % plus kWh, autonomy (or "unavailable: B3"), water, heating, connectivity and elevator tiles (each can be N/A or "no data"), indoor temperature (reading, no status), important alerts, recent events, last update.
- **Demo:** object, scenario, speed (sent at start), Start, Pause, Reset, Step × N with progress and cancel, status (state, object, scenario, simulated time, speed, wall time), and a link to analytics. Mock-only demo controls card.
- **Dispatcher, Analytics, Events:** as implemented. Analytics needs a layout for 9 charts and 5 optimizer panels.

## Checks (end of session)

| Check | Result |
|---|---|
| `npm ci` | ✅ 0 vulnerabilities |
| `npm run typecheck` | ✅ |
| `npm run lint` (oxlint) | ✅ 0 warnings |
| `npm test` | ✅ **102 / 102** (was 89), stable over consecutive runs; any `console.error` fails a test |
| `npm run build` | ✅ main 350 kB (113 kB gzip); Analytics chunk 443 kB (125 kB gzip, Recharts, lazy) |
| Backend B2 tests (scratch checkout of `origin/feature/backend`) | ✅ 73 passed |
| **Real backend** (uvicorn :8000 + Vite proxy, `?api=http`, no `VITE_USE_MOCK`) | ✅ See below |

Real-backend browser run (Chrome):
- **Demo:** chose School A1 + Extended Outage → Start (`object_id` + `scenario_id` + `speed_factor`) → Step × 60 twice → status "Running · 02:00".
- **Analytics:** live note; resource cards with real levels; all 9 real charts from the API on a simulated-time axis; the grid → battery handover at outage start and the falling SoC are visible; optimizer panels pending; autonomy "Unavailable", with no errors on `autonomy_hours=null`.
- **Resident:** 37% reserve (37.3 of 100 kWh), indoor 20 °C from telemetry, recent events from the journal.
- **Dispatcher:** live chip; autonomy shown as Unavailable.
- **Events:** real journal entries.
- **Language:** switched UK → EN.
- **Mock mode:** re-checked.
- **Console:** no errors.

**Not checked:** objects other than `school-a1`, because the backend only has `configs/objects/demo_school_a1.json`; full-length scenario runs; and a public-mode run against the real backend.

## Works only on mock today

| Feature | Why |
|---|---|
| Consumers, equipment (elevator), maintenance, resource `kind` | Not in the contract (PROPOSED fields); the UI shows unavailable or inferred (`*`) |
| Scenario list from the API, runtime speed, autoplay | No endpoint / no loop in B2; capabilities are false for HTTP |
| Demo incidents and level edits | Mock-only tooling, by design |
| Objects other than School A1 | Only one object config exists on the backend |

## For Developer 1 (backend)
1. **Timestamp mismatch:** `TimeSeriesPoint.ts` is documented as epoch seconds, but B2 live telemetry sends simulated minutes. The UI handles both. Please either fix the contract wording or send epoch seconds.
2. Events never get `resolved_at`. `*.started` / `*.ended` are separate entries, so outages stay "Active" in the journal. Consider setting `resolved_at` on the started entry when the matching `.ended` fires.
3. Live `ObjectDetail.alerts` is always `[]`, while `ObjectSummary.alerts` counts unserved consumers. Please send the classified alerts.
4. `reset` does not clear the event journal. Is that intended?
5. Still wanted:
   - `kind` and `reserve_level` on `ResourceState`;
   - `consumers` (with `powered`), `equipment` (with status), `maintenance`;
   - `GET /scenarios`;
   - response schemas for start/stop/step/reset in openapi.json.
6. B3/B4: please list the response shapes in FRONTEND_API_HANDOFF.md. The panels need, per resource, hours to reserve; the limiting resource; plan actions `{consumer_id, action, priority_rank}`; recommendations as LocalizedText; strategies with a baseline flag, autonomy and the share of critical demand served.

## Design materials missing
`design/` still doesn't exist. Needed: mockups (Resident and Demo in progress with the designer), tokens, icons, and the typography spec.

## Notes
- The local git config uses the GitHub noreply email.
- Mock state lives in browser memory; a full reload resets it.
- Backend state lives in server memory; restarting uvicorn resets it.
