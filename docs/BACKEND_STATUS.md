# Backend Status

> Updated by Developer 1 after each work session.

## Foundation (Phase 0) — DONE

| Item | Status |
|---|---|
| FastAPI app + CORS | ✅ |
| Pydantic models: ObjectConfig, Scenario, API | ✅ |
| Registry (loads configs/objects/*.json) | ✅ Stub |
| Event Journal | ✅ In-memory stub |
| Simulation Engine | ✅ Stub (counter only) |
| Health endpoint | ✅ |
| Objects endpoints | ✅ Stub |
| Events endpoints | ✅ Stub |
| Simulation endpoints | ✅ Stub |
| Backend test suite | ✅ 19 tests pass |
| Demo fixture: school-a1 | ✅ |
| GitHub Actions CI | ✅ |

## B1 — Object loading/validation, basic API, simulation state — DONE

| Item | Status |
|---|---|
| `ObjectRegistry.load()`: logging instead of `print()`, skips duplicate object ids | ✅ |
| `app/status.py`: honest `ok`/`degraded` status from each resource's own `reserve_level` (no fake physics) | ✅ |
| `ObjectSummary`/`ObjectDetail.status` now use real status, not hardcoded `ok` | ✅ |
| `app/scenarios.py`: `ScenarioRegistry` loads/validates `configs/scenarios/*.json` | ✅ |
| `configs/scenarios/{normal-day,voltage-sag,extended-outage}.json` fixtures | ✅ |
| `SimulationEngine.start()` validates `scenario_id` against the real registry | ✅ |
| `POST /api/v1/simulation/start` → `404` for an unknown scenario (documented in `contracts/openapi.json`) | ✅ |
| `SimulationEngine.step()` advances `sim_time` by the scenario's own `step_seconds`, auto-stops at `duration_minutes` | ✅ |
| Backend test suite | ✅ 40 tests pass (was 19) |

**Known limitation carried forward on purpose**: `autonomy_hours` on `ObjectSummary`/`ObjectDetail` was the Phase 0 placeholder (`24.0h` for every object). **Resolved in B2** — see below: it is now `null` until the Autonomy Forecast Engine (B3) exists.

## B2 — Physics Engine & Digital Twin Simulator — DONE

Nine new modules under `backend/app/modules/`, each a pure function/class with no I/O, documented limitations inline:

| Module | What it does |
|---|---|
| `state.py` | `ObjectRuntimeState` and its subsystem dataclasses — the mutable per-run state, kept fully separate from the immutable `ObjectConfig`. Resetting a simulation only discards this; the JSON on disk is never touched. |
| `roles.py` | Data-driven resolution of which resource/equipment plays which physical role (battery, bus, solar, water, heat, fuel, generator) from `kind` + `equipment.resource` — no hardcoded ids, works for any object config, not just `school-a1`. |
| `electricity.py` | Single-bus merit-order dispatch: solar → grid → battery (down to `reserve_level`, S-5) → generator. Tracks `served_load_kw`/`unserved_load_kw` honestly; never fabricates energy. |
| `battery.py` | Implements the exact SoC/SoH formulas from `docs/BATTERY_DEGRADATION_MODEL.md`. Simplified, explicitly-uncalibrated thermal drift. |
| `water.py` | `V_next = V + inflow − consumption`; separates tank volume from actual delivery (pump must be powered). |
| `thermal.py` | `C_thermal·dT/dt = Q_heating − UA·(T_in − T_out)` — gradual change, thermal mass prevents instant jumps to outdoor temperature. |
| `generator.py` | Startup delay, `fuel_used = output_kw·dt_h·consumption_l_per_kwh`, stalls at the fuel reserve (S-5), never negative fuel. |
| `dependencies.py` | `requires` subset of the Dependency Engine (the `supplies` kind is realized by `electricity.py`'s dispatch itself; `degrades` is accepted but not evaluated — documented limitation). |
| `digital_twin.py` | Orchestrates the above each step: scenario-event application (`grid.outage`, `grid.voltage_sag`, `water.supply_loss`, `generator.failure`; other types are accepted but logged as `fault.unimplemented_type`), fixed priority-order consumer allocation (critical → deferrable — **not** the Resource Optimization Engine, which is B4), edge-triggered event emission, telemetry recording with small seeded/reproducible sensor noise. |
| `solar.py`, `climate.py` | Explicitly-labeled synthetic solar/outdoor-temperature profiles (no real irradiance or weather data exists yet — out of scope for B2). |

**Architectural fix (grid-ac split)**: the JSON schema is unchanged (no migration needed — see `docs/DECISIONS.md` ADR-009), but at the *runtime-model* level, `grid-ac` is now treated purely as the internal electrical bus. External grid availability is a separate runtime flag (`ElectricityBusState.external_grid_available`), driven by scenario events, independent of whether the bus itself stays energized by battery/solar/generator.

**API/contract changes** (see the message to the frontend developer):
- `POST /api/v1/simulation/start` now requires `object_id` **and** `scenario_id` (was `scenario_id` only), plus optional `speed_factor`. 404 for either an unknown object or scenario.
- `SimulationStatus` gained `object_id`.
- `ObjectSummary.autonomy_hours` / `ObjectDetail.autonomy_hours` are now `Quantity | null` (were a fake constant `24.0h`) — `null` until B3.
- `GET /api/v1/objects/{id}` and `.../timeseries` now return **live** simulated values while a simulation is running for that object (resource levels, status, trend — all real), falling back to the static config snapshot otherwise.
- `GET /api/v1/events` now receives real journal entries as a simulation steps (grid outage start/end, battery/water/fuel reserve warnings, dependency-driven `water.pump_offline` / `infrastructure.elevator_offline`, critical-consumer-unserved).

Tests: 40 → 73 (`tests/test_physics.py` for the pure physics functions, `tests/test_digital_twin.py` for scenario/determinism/independence/no-negative-stock integration checks, plus new API-level checks for live state, reset, and real telemetry history).

## B3/B4 — Autonomy Forecast, Resource Optimization, Strategy Comparison, Auto-Advance — DONE

| Module | What it does |
|---|---|
| `app/modules/forecast.py` | Autonomy Forecast Engine. `run_trace()` forks the active twin (`DigitalTwin.fork()` — fresh deep-copied state, fresh RNG) and steps it forward, tracking first-crossing times for power/water-reserve/water-availability/thermal/fuel; `connectivity` is always `applicable: false` (no model exists). `overall`/`limiting_factor` = min across the *service-loss* metrics (power, water-availability, thermal, fuel) — a low *reserve* is reported separately as an early warning, not counted (documented judgment call, see the module docstring). Hard-capped at `MAX_FORECAST_STEPS` regardless of horizon. Cached per `(sim_time, horizon_minutes)` on the twin itself. |
| `app/modules/optimizer.py` | Resource Optimization Engine. `find_plan()` searches shed-subsets of sheddable, non-critical consumers (brute force up to 12 consumers — the demo fixture has 5, so this is exhaustive for it; beam search heuristic beyond that, explicitly never reported as a proven optimum), each scored by `forecast.run_trace()` on the same fork mechanism. Returns `feasible` / `partial_solution` / `infeasible` / `no_action_needed`, honestly — never claims success it didn't actually compute. |
| `app/modules/strategies.py` | Strategy Comparison. A (no action) / B (fixed priority-order greedy shed) / C (`optimizer.find_plan()`) — all three run against independent forks of the *same* starting state/scenario/seed. See `docs/EXPERIMENT_RESULTS.md` for a real worked example (C sheds less than B's fixed rule while meeting the same target — a measured result, not asserted). |
| `app/modules/digital_twin.py` (extended) | `ObjectRuntimeState.externally_shed` (+ `service_availability`) lets a fork be evaluated "as if" a shed plan were already applied, without touching the production step logic — S-2 (never shed a critical consumer) is enforced a second time here regardless of what a caller passes in. `DigitalTwin.fork()` is the one place a forecast/optimizer/strategy run is isolated from the live twin. |
| `app/simulator.py` (rewritten) | Added `pause()`/`resume()`/`set_speed()` and a single persistent background auto-advance task (`ensure_auto_loop_started()`, created once at startup from `app.main`'s lifespan, cancelled cleanly on shutdown) — real-time stepping at `speed_factor` simulated-minutes-per-real-second. Manual `POST /simulation/step` and the auto-loop both call the same `step_and_journal()`, wrapped in an `asyncio.Lock`. |
| `app/security.py` | `require_demo_token` — a no-op unless `SEAC_DEMO_TOKEN` is set server-side; a real 401 gate on every mutating `/simulation/*` endpoint once it is. Simple-on-purpose per the brief ("approach suitable for a local MVP"). |
| `configs/scenarios/prolonged-outage.json` | A 72h outage against the **unmodified** `demo_school_a1` reserves — long enough to actually exhaust them (unlike `extended-outage`'s 8h, which the object already survives trivially). Built for, and used by, the Strategy Comparison experiment. |

**API/contract changes** (full detail in `docs/FRONTEND_API_HANDOFF.md`):
- `POST /simulation/start` unchanged in shape; `speed_factor` is now actually used once `/simulation/resume` is called.
- New: `GET /simulation/scenarios`, `GET /simulation/runtime-state`, `GET /simulation/forecast`, `GET /simulation/optimization/plan`, `GET /simulation/compare`, `POST /simulation/plan/virtual-execute`, `POST /simulation/pause`, `POST /simulation/resume`, `POST /simulation/speed`.
- `SimulationStatus` gained `auto_running`.
- `ObjectSummary`/`ObjectDetail.autonomy_hours`: real value (48h live-view horizon) while a simulation is running and a deficit exists within that window; `null` otherwise — no longer unconditionally `null`.
- `POST /simulation/plan/save`'s `actions` body is now `list[DynamicPlanAction]` (structured Pydantic), not `list[dict]` — **this is a breaking shape change**, flagged for the frontend.
- `plan/save` now also appends a `plan.confirmed` entry to the Event Journal (fixes a latent gap vs. `docs/SAFETY_REQUIREMENTS.md` S-4, which always said this should happen).

Tests: 73 → 106 (`tests/test_forecast.py` — analytical correctness on a hand-computable fixture, limiting-resource identification, thermal/water-specific forecasts, no-infinite-computation, reserve-respected, independence-from-live-sim, caching; `tests/test_optimizer.py` — feasible/infeasible/no-action-needed, never-shed-critical; `tests/test_strategies.py` — reproducibility, C-no-worse-than-B; `tests/test_api.py` additions — auto-loop pause/resume, runtime-state, plan-confirmed journaling, virtual-execute's critical-consumer refusal, the demo-token gate).

## B3/B4 follow-up — frontend integration feedback fixes — DONE

Four fixes requested after the frontend's first integration pass against the above. Full detail (exact model diffs, nullable fields, example JSON) in `docs/FRONTEND_API_HANDOFF.md`'s new "Follow-up fixes" section — summary here:

| Fix | What changed |
|---|---|
| **F1 — Telemetry timestamps** | `TimeSeriesPoint.ts`'s OpenAPI description had said "Unix epoch seconds" since Phase 0 while actually always holding simulated minutes — now genuinely fixed, not just documented. `ts` is a real UNIX timestamp anchored to the run's start (`ObjectRuntimeState.run_started_at_unix + sim_time_minutes*60`); the old minute-offset value moved to a new `simulation_minute` field; a new `created_at` holds the real wall-clock recording time, audit-only. Real and virtual time are never mixed in one field again. |
| **F2 — Event lifecycle** | `EventJournalEntry`/`AlertItem.acknowledged: bool` replaced by a 3-state `status: active \| acknowledged \| resolved` (`app/models/common.py::EventStatus`). `StepEvent` (`app/modules/digital_twin.py`) now carries `condition_key`/`lifecycle` (`raised`/`resolved`/`instant`); `EventJournal.append_event()` (`app/journal.py`) uses `condition_key` to resolve the *same* entry a condition's clearing refers to, instead of creating a second one — exercised directly in `tests/test_journal.py` and end-to-end in `tests/test_digital_twin.py`/`test_api.py`. New `POST /events/{id}/acknowledge` — an operator action that never resolves the event itself (S-4-style separation). The old separate `.started`/`.ended` codes for scenario faults (e.g. `grid.outage.started`) are gone — one bare code (`grid.outage`) now carries the whole lifecycle via `status`. |
| **F3 — Real alerts** | `ObjectDetail.alerts`/`GET /objects/{id}/alerts` were always `[]`; now built by `app/modules/view.py::build_live_alerts()` as a trimmed projection of the Event Journal for the object's current run — not a second, independently-maintained store. `ObjectSummary.alerts` is always `len()` of that same list. `ObjectRegistry.get_alerts()` (the old always-`[]` stub) was removed as dead code. `AlertItem`'s shape changed to match (`type`, `reason_code`, `status`, `timestamp`, `params`, `acknowledged_at`). |
| **F4 — `simulation_run_id`** | Every `start()` generates a fresh one (`SimulationEngine.start()`, stored as the one source of truth on `ObjectRuntimeState.run_id`, not duplicated elsewhere); `null` again after `reset()`. `EventJournalEntry`/`SimulationStatus` both expose it. `EventJournal.list_events()` gained `simulation_run_id`/`status` filters. `reset()` already discarded the twin (so `.../alerts` naturally returns `[]` — no "current run" to report on) and already never touched `event_journal._entries` — both requirements were already true by the existing architecture; this just makes "current run" a well-defined, filterable concept instead of an implicit one. |

Tests: 106 → 132 (`tests/test_journal.py` — new, the lifecycle state machine in isolation; `tests/test_digital_twin.py`/`test_api.py` additions — timestamp correctness, no-duplicate-active-conditions, alert/summary consistency, reset-keeps-history, run-id filtering, acknowledge's 404/idempotency rules).

## In Progress

_Nothing — B3/B4 and its follow-up fixes are complete. See `docs/BACKEND_NEXT.md` for the B5/B6 prompt (Rule-Based Anomaly Detector & Isolation Forest)._

## Planned (B5+)

- [ ] Rule-Based Anomaly Detector (B5) — sensor `normal_min`/`normal_max` based, on top of the dependency/reserve events already raised
- [ ] Isolation Forest (B6) — the telemetry (with seeded sensor noise, Phase B2) is meant to feed this; ML output stays advisory-only (S-3) — see `docs/BACKEND_NEXT.md`
- [ ] SQLite persistence for journal + timeseries (currently in-memory for both — a backend restart clears history)
- [ ] Multi-stage/time-varying shedding schedules (B4's plan is a single "shed now, for the whole horizon" decision — documented simplification in `app/modules/optimizer.py`)
- [ ] A connectivity physics subsystem, if a future object config actually uses `kind: connectivity` / `type: network_link` (currently always `applicable: false` in forecasts)
