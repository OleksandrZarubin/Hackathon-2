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

## B5/B6 — Rule-Based Anomaly Detector & Isolation Forest ML — DONE

### B5 — Rule-Based Anomaly Detector

| Item | Status |
|---|---|
| `app/modules/anomaly_rules.py` — sensor `normal_min`/`normal_max` checks (severity `warning`) + a generic `resource.reserve_level` critical check for resources not already covered by a dedicated physics event | ✅ |
| Integrated into `DigitalTwin.step()`, exactly once per live step (manual and auto-advanced both call the same `step()`) | ✅ |
| Edge-triggered via the existing `_emit_edge` (shared with the physics events) — one journal entry per occurrence, never one per step | ✅ |
| 12 named categories from the brief mapped explicitly — some get a new code, some are deliberately left to an already-existing physics event instead of duplicating it | ✅ — full table in `docs/ANOMALY_RULES.md` |

**No new API model was needed for B5** — anomaly findings surface through the *existing* `AlertItem`/`EventJournalEntry` (`reason_code` in the `anomaly.*` namespace), the same path every physics event already uses.

### B6 — Isolation Forest ML Anomaly Detector

| Item | Status |
|---|---|
| `app/modules/ml/` package: `features.py` (12-feature extraction, config-normalized, object-compatibility check), `dataset.py` (reproducible synthetic normal/anomalous data generation), `train.py` (fit + honest evaluation), `model.py` (`MLAnomalyDetector` — lazy-loads a trained artifact, scores, never imports `registry`/`sim_engine` — S-3/ADR-003) | ✅ |
| `backend/scripts/train_anomaly_detector.py` — standalone, reproducible training/evaluation step; writes `data/ml/model/isolation_forest.joblib` + `model_metadata.json` (both committed — small, a few MB) | ✅ |
| Integrated into `DigitalTwin.step()`, scored exactly once per **live** step; `ml_anomaly_score` written into the telemetry sample (flows through the existing `GET /objects/{id}/timeseries` channel mechanism — no new endpoint needed for history); an edge-triggered `anomaly.ml_detected` event (`severity=info`, never higher) raised/resolved on threshold crossing | ✅ |
| Skipped entirely for forecast/optimizer/strategy *forks* and for dataset-generation twins (`DigitalTwin._skip_anomaly_detection`) — those steps are hypothetical/synthetic, their events are discarded unjournaled anyway, and scoring them would both waste compute (the 32-candidate brute-force search already runs thousands of forked steps — see `docs/EXPERIMENT_RESULTS.md`) and pollute the score history with phantom entries | ✅ |
| New endpoint `GET /simulation/ml/status` — model status/version/threshold/current score/score history/evaluation metrics/training-dataset info, all read-only, never 404s (`not_trained` is a valid, honestly-reported status) | ✅ |
| At absence of a trained model, the system runs on the rule-based detector alone — verified by a test that forces the load path empty | ✅ |

**Measured results** (full detail in `docs/ML_EVALUATION.md` — synthetic data, explicitly disclosed, not real industrial telemetry):
- Dataset: 120 normal runs × 250 steps = 30,000 observations, generated in 11.7s; split by independent run (train 21,000 / val 4,500 / test 4,500); 2,372 scenario-fault anomalous rows + 8 hand-written combination-anomaly vectors.
- Training: 0.61s (`IsolationForest(n_estimators=200)` behind a `StandardScaler`). Inference: ≈0.02–0.03 ms/sample.
- Isolation Forest vs. the rule-based detector on the *same* scenario-fault rows: rule-based wins decisively (F1 0.993 vs. 0.528) — real univariate sensor excursions are exactly what rule-based is built for.
- Isolation Forest on the 8 synthetic "individually normal, jointly abnormal" combination vectors: **100% recall** — the rule-based detector cannot even be scored against these (they aren't raw telemetry). This is the measured justification for running both detectors, not merely "because the brief asked for two."
- Honest limitation reported, not hidden: the validation-calibrated threshold (target 2% FPR) realizes an 11.5% FPR on the held-out test split — real run-to-run variance in the (deliberately wide) synthetic "normal" envelope, not a hidden/re-tuned number.

### Also landed this session

- **speed_factor semantics confirmed, docs fixed, formula made testable.** The implementation (`app/simulator.py::auto_interval_seconds`, extracted as a pure, directly-tested function) was *already* correct (`real_interval_seconds = step_seconds / speed_factor`, i.e. `60 / speed_factor` for every shipped scenario) — only `docs/FRONTEND_API_HANDOFF.md`'s wording was confusing. ×360 fast-demo speed works (`tests/test_api.py::test_x360_auto_advance_does_not_skip_steps`, `tests/test_simulator.py`) — the auto-loop never *skips* a step to catch up; at an extreme `speed_factor` it only ever runs *slower* than nominal, floored at `MIN_AUTO_INTERVAL_S`.
- `TimeSeriesChannel`/telemetry gained `generator_power_kw` (was computed but not exposed) and `ml_anomaly_score` (B6) — both additive, non-breaking.
- **`docs/FRONTEND_STATUS.md`'s "For Developer 1" section referenced in the B5/B6 brief does not exist in the current file** (checked — the file only has the Phase 0 content from the initial scaffold). Nothing was actioned or invented for it; flagging this explicitly rather than guessing at absent feedback, per the brief's own instruction not to invent missing content.

Tests: 132 → 174 (`tests/test_anomaly_rules.py` — new, 13 tests; `tests/test_ml.py` — new, 16 tests; `tests/test_simulator.py` — new, 7 tests for the speed_factor formula; plus 6 new tests in `tests/test_api.py` for live anomaly events, the ML status endpoint, x360 timing, and the ML-never-blocks-a-step guarantee).

## B7 — Multi-object release (School + Residential/OSBB + Hospital) — DONE

Two new object configs, same unmodified computational core (no per-object
code branch anywhere in `app/modules/`):

| Item | Status |
|---|---|
| `configs/objects/residential_osbb_a1.json` (`residential-osbb-a1`) — nine-storey OSBB: battery, solar, generator, fuel, water, heating, elevators, common lighting, non-sheddable household load | ✅ |
| `configs/objects/hospital_a1.json` (`hospital-a1`) — district hospital: 4 critical non-sheddable consumers (medical equipment, critical lighting, critical ventilation, water), battery, solar, generator sized above critical load, fuel, heating, 3 sheddable non-critical consumers | ✅ |
| `demo_school_a1.json` — **unchanged**, byte-for-byte, id and all parameters | ✅ — verified by `tests/test_multi_object.py::test_school_a1_config_and_id_are_unchanged` |
| Both new configs validate against `contracts/object.schema.json` / `ObjectConfig` | ✅ |
| Both resolve all 5 physical roles (`app/modules/roles.py`) with no hardcoded id | ✅ |
| Both are structurally Isolation-Forest-compatible (`is_compatible()`) — **not** evidence of validated ML quality for them; no retraining/threshold change was made | ✅ — documented honestly in `docs/OBJECT_MODEL_MAPPING.md` §5 |
| All three objects × all four scenarios: no negative resource stock, deterministic reset | ✅ — `tests/test_multi_object.py` |
| S-2 (critical never sheddable) holds for all three, at all three enforcement layers (Pydantic validator, optimizer search space, digital twin's own re-check) | ✅ |
| `docs/OBJECT_MODEL_MAPPING.md` — object_id ↔ model_key, per-object resource/equipment/consumer table, 3D-group ↔ backend-id/telemetry mapping (with honest "no backend data source" entries for `communication_unit`/`medical_technical_unit`/etc.) | ✅ — new |
| `docs/MULTI_OBJECT_EXPERIMENTS.md` — real measured Strategy Comparison + optimizer status for all three objects on `prolonged-outage` | ✅ — new. **Results are genuinely different per object**: school `feasible`, residential `partial_solution` (honest capacity shortfall — household load isn't sheddable), hospital `no_action_needed` (adequate margin, not unlimited autonomy) |
| `docs/FRONTEND_API_HANDOFF.md` — new "Phase B7" section: no contract change, `model_key` convention, ML-compatibility caveat | ✅ |
| `docs/DEMO_RUNBOOK.md` — PowerShell commands for all three objects, recommended demo sequence, "what not to claim on stage" | ✅ — new |
| `tests/test_multi_object.py` — 26 new tests (registry loads all three, role resolution, ML structural compatibility, S-2, no-negative-stock × 2 objects × 4 scenarios, determinism, reset, optimizer never sheds critical, the two honest status results) | ✅ |

**No breaking API change.** `contracts/openapi.json` is unchanged this
phase — `GET /api/v1/objects` already worked for any number of objects;
nothing in the live request path was ever hardcoded to `school-a1`
(verified: `grep -rn "school-a1" app/` only matches a docstring comment
in `roles.py` explaining the *principle* that nothing should be).

Tests: 174 → 200.

## In Progress

_Nothing — B7 is complete. See `docs/BACKEND_NEXT.md` for what's left._

## Planned (next)

- [ ] SQLite persistence for journal + timeseries (currently in-memory for both — a backend restart clears history)
- [ ] Multi-stage/time-varying shedding schedules (B4's plan is a single "shed now, for the whole horizon" decision — documented simplification in `app/modules/optimizer.py`)
- [ ] A connectivity physics subsystem, if a future object config actually uses `kind: connectivity` / `type: network_link` (currently always `applicable: false` in forecasts; B5's `evaluate_reserve_critical` would automatically cover a `reserve_level` on such a resource the moment one exists)
- [ ] A second object fixture (or a documented second model) if a structurally different community object is ever added — today's Isolation Forest only covers objects shaped like `demo_school_a1` (`app/modules/ml/features.py::is_compatible`)
- [ ] Retraining/threshold-recalibration workflow if the validation→test FPR transfer gap (see `docs/ML_EVALUATION.md`) needs tightening before a real demo audience sees it live
