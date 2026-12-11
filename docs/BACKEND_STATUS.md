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

**Known limitation carried forward on purpose**: `autonomy_hours` on `ObjectSummary`/`ObjectDetail` is still the Phase 0 placeholder (`24.0h` for every object). A real value needs the Autonomy Forecast Engine (B3), which itself needs the physics models (B2). Computing something now would be exactly the kind of stub that fakes non-existent math the project rules forbid, so it is left as an explicitly labeled placeholder (`_AUTONOMY_HOURS_PLACEHOLDER` in `registry.py`) rather than guessed at.

## In Progress

_Nothing — B1 complete, ready for B2 (physics models)._

## Planned (Phase 1 / B2+)

- [ ] Digital Twin step loop (apply scenario events to resource state)
- [ ] Electricity Balance Engine
- [ ] Battery Model
- [ ] Water Resource Model
- [ ] Thermal Model
- [ ] Generator/Fuel Model
- [ ] Dependency Engine (runtime propagation; schema-level cycle detection already done in B1/Phase 0)
- [ ] Rule-Based Anomaly Detector (B5)
- [ ] Autonomy Forecast Engine (B3) — will replace the `autonomy_hours` placeholder above
- [ ] SQLite persistence for journal + timeseries
