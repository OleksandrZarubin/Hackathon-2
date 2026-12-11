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

## In Progress

_Nothing — B2 complete. See `docs/BACKEND_NEXT.md` for the B3–B4 prompt (Autonomy Forecast & Resource Optimization)._

## Planned (B3+)

- [ ] Autonomy Forecast Engine (B3) — will replace the `autonomy_hours = null` above with a real estimate
- [ ] Resource Optimization Engine (B4) — a real shedding *plan*, ahead of time, replacing B2's fixed priority-order allocation
- [ ] Rule-Based Anomaly Detector (B5) — sensor normal_min/normal_max based, on top of the dependency/reserve events B2 already raises
- [ ] Isolation Forest (B6) — the B2 telemetry (with seeded sensor noise) is meant to feed this
- [ ] SQLite persistence for journal + timeseries (currently in-memory for both)
