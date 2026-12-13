# SEAC — Architecture

## Overview

```
┌──────────────┐   REST/JSON   ┌─────────────────────────────────────┐
│   Browser    │◄─────────────►│          FastAPI (port 8000)         │
│  React SPA   │               │                                      │
│  (port 5173) │               │  /health                             │
└──────────────┘               │  /api/v1/objects       ← registry    │
                               │  /api/v1/events        ← journal     │
                               │  /api/v1/simulation/*  ← sim_engine  │
                               └────────────┬────────────────────────┘
                                            │
                              ┌─────────────▼─────────────┐
                              │    Object Registry         │
                              │  (loads configs/objects/)  │
                              └─────────────┬─────────────┘
                                            │ ObjectConfig
                              ┌─────────────▼─────────────┐
                              │   Digital Twin Simulator   │
                              │   (step loop, 60s/step)    │
                              └──┬──────┬────────┬────────┘
                                 │      │        │
                 ┌───────────────▼┐  ┌──▼──┐  ┌─▼────────────┐
                 │ Electricity    │  │Water│  │ Thermal      │
                 │ Balance Engine │  │Model│  │ Model        │
                 └────────────────┘  └─────┘  └──────────────┘
                 ┌──────────────┐  ┌──────────────────────┐
                 │ Battery      │  │ Generator/Fuel       │
                 │ Model        │  │ Model                │
                 └──────────────┘  └──────────────────────┘
                 ┌──────────────────────────────────────┐
                 │ Infrastructure Dependency Engine     │
                 └──────────────────────────────────────┘
                 ┌──────────────┐  ┌──────────────────────┐
                 │ Anomaly      │  │ Autonomy Forecast    │
                 │ Detector     │  │ Engine               │
                 │ (rules + IF) │  └──────────────────────┘
                 └──────────────┘
                 ┌──────────────────────────────────────┐
                 │ Resource Optimization Engine         │
                 │ (shedding plan generator)            │
                 └──────────────────────────────────────┘
                 ┌──────────────────────────────────────┐
                 │ Event Journal (SQLite)               │
                 └──────────────────────────────────────┘
```

## Module Responsibilities

Everything in this section down to "Event Journal" is implemented in
`backend/app/modules/` as of Phase B2 (see `docs/BACKEND_STATUS.md` for
the exact file list and `docs/DECISIONS.md` ADR-009/ADR-010 for the two
decisions that changed behavior visibly from Phase 0/B1).

### Digital Twin Simulator (`backend/app/modules/digital_twin.py`)
- Owns one object's runtime state (`app/modules/state.py::ObjectRuntimeState`) across a running scenario; `app/simulator.py::SimulationEngine` is the thin lifecycle wrapper the API talks to (one active object+scenario at a time).
- Loads a `Scenario`, applies `ScenarioEvent`s as a pure function of absolute sim time (`_active_events`) — a fault starting and ending (via `duration_minutes`) needs no separate "restore" bookkeeping.
- Calls each sub-model in dependency order each step: electricity dispatch → consumer priority allocation → battery/water/thermal/generator → dependency-effect events → telemetry.
- Appends one telemetry sample per step to in-memory history (`ObjectRuntimeState.telemetry`); SQLite persistence is not yet implemented (see Event Journal below).
- Returns `StepEvent`s for the caller (`app/api/simulation.py`) to write to the Event Journal.

### Electricity Balance Engine (`app/modules/electricity.py`)
- **grid-ac is the internal bus, not the external grid** (ADR-009): a grid outage clears `external_grid_available` without necessarily de-energizing the bus, as long as solar/battery/generator can cover some or all of the load.
- Inputs: requested load (summed per-consumer electrical demand), solar output (`solar.py`, synthetic), battery state, generator running-state, external grid availability/capacity.
- Merit order: solar → grid → battery (down to `reserve_level`, S-5) → generator (only if already running — starting it for a future step is the Digital Twin's decision, from this step's deficit).
- Outputs: `served_load_kw`/`unserved_load_kw` (never fabricated — conservation holds by construction), a derived `voltage_v`/`current_a` indicator (not a real power-flow solve).
- Simplified model: single bus, no cable losses, no reactive power/frequency.

### Battery Model (`app/modules/battery.py`)
- State: energy (kWh), SoH (%), temperature (°C), lifetime throughput (kWh).
- Physics: exact SoC/SoH update formulas from `docs/BATTERY_DEGRADATION_MODEL.md` (charge/discharge efficiency, per-FEC SoH loss by chemistry).
- Temperature: simplified, explicitly-uncalibrated first-order relaxation toward ambient with power-proportional self-heating.

### Water Resource Model (`app/modules/water.py`)
- State: tank volume (L), pump running (bool), `estimated_pressure_kpa` (rough, not a hydraulic model).
- Demand: consumer `L/day` profiles converted to per-step volume.
- Event: `water.supply_loss` sets `external_supply_available` to false (handled in `digital_twin.py`'s fault-effects mapping); tank volume and actual delivery are tracked separately — a full tank with an unpowered pump still delivers nothing.

### Thermal Model (`app/modules/thermal.py`)
- State: indoor temperature (°C).
- `C_thermal·dT/dt = Q_heating − UA·(T_indoor − T_outdoor)`; thermal mass makes temperature change gradual, never an instant jump to outdoor temperature.
- Outdoor temperature: `app/modules/climate.py` synthetic daily sinusoid — real climate-profile data (`data/`, named by `environment.outdoor_profile`) does not exist yet.
- No HVAC zoning — single zone per object.

### Generator & Fuel Model (`app/modules/generator.py`)
- State: running/starting (bool), output power (kW), fuel remaining (L), runtime hours, stalled (bool).
- Startup delay: configurable via `startup_seconds` equipment param.
- Consumption: `fuel_used_l = output_kw × dt_hours × fuel_consumption_l_per_kwh`; stalls (stops running) rather than dipping fuel below its `reserve_level` (S-5).
- Limitation: no minimum-load enforcement, no load-dependent efficiency curve.

### Infrastructure Dependency Engine (`app/modules/dependencies.py`)
- Reads `Dependency` entries from `ObjectConfig`, `requires` kind only (`supplies` is realized by the Electricity Balance Engine's own dispatch order; `degrades` is accepted but not evaluated — documented limitation).
- At each step: a `requires` dependency with `min_source_level` checks the source resource's level/capacity fraction; one without it checks the target's own already-decided powered/served state (since in the current fixtures the declared `source` is the shared bus, not a specific breaker).
- Returns failing dependency ids; `digital_twin.py` edge-triggers each dependency's declared `effect` code as a journal event exactly once per occurrence (not once per step).

### Rule-Based Anomaly Detector (`backend/app/modules/anomaly_rules.py`) — **Done (Phase B5)**
- Reads `Sensor.normal_min / normal_max` → `severity: warning` edge-triggered events.
- `severity: critical` for `Resource.reserve_level`, the one threshold the schema itself already defines — deliberately NOT a per-resource-kind invented number, and deliberately skipped for battery/water/fuel roles that `digital_twin.py` already raises a dedicated event for (no duplicate/diverging signal for the same fault).
- Runs once per live step (`DigitalTwin.step()`), skipped for forecast/optimizer/strategy forks. Full category/code table: `docs/ANOMALY_RULES.md`.

### Isolation Forest ML Detector (`backend/app/modules/ml/`) — **Done (Phase B6)**
- Trained on synthetic normal-day telemetry generated by independent `DigitalTwin` instances (`app/modules/ml/dataset.py`) — never the live simulation. 12 config-normalized features (`app/modules/ml/features.py`); a structurally incompatible object is refused, never mis-scored.
- Training is a separate, reproducible script (`backend/scripts/train_anomaly_detector.py`), never triggered from a live request. Scores each live step's feature vector; threshold → `severity: info` anomaly event, plus the raw score is exposed as a new telemetry channel (`ml_anomaly_score`).
- **Does not block any action** — never imports `app.registry`/`app.simulator` (S-3/ADR-003); a missing/broken model degrades to "rule-based detector only," never an error.
- Measured results and the honest comparison against the rule-based detector: `docs/ML_EVALUATION.md`.

### Autonomy Forecast Engine (`app/modules/forecast.py`)
- An independent, accelerated forward run of the existing Digital Twin (`DigitalTwin.fork()` — deep-copied state, fresh RNG; never mutates the live twin, its telemetry history, or the Event Journal), not a separate analytical model.
- Tracks first-crossing times for: a critical consumer going unserved (power), the water tank reaching `reserve_level` (an early warning) vs. water delivery actually being lost, indoor temperature reaching a minimum-safe threshold, and the generator stalling on fuel. `connectivity` is always `applicable: false` — no connectivity physics subsystem exists.
- `overall`/`limiting_factor` = min across the *service-loss* metrics (power, water availability, thermal, fuel) — a resource merely crossing its own `reserve_level` is an early warning, not itself counted (a documented judgment call, not an arbitrary one — see the module's docstring).
- Hard-capped step budget regardless of requested horizon; results are cached per `(sim_time, horizon_minutes)`.
- Output replaces the `null` that `ObjectSummary`/`ObjectDetail.autonomy_hours` returned unconditionally in B2 (ADR-010) with a real value when a simulation is running and a deficit exists within a (shorter, latency-bounded) live-view horizon.

### Resource Optimization Engine (`app/modules/optimizer.py`)
- Given a target horizon (e.g. "grid offline for N hours") → searches which sheddable, non-critical consumers to shed *proactively* (brute force for small consumer counts — exhaustive for the demo fixture's 5; a beam-search heuristic beyond that, explicitly never reported as a proven optimum), each candidate scored by `forecast.run_trace()` — the same simulation the rest of the system trusts, not a separate cost model.
- Output: `feasible` / `partial_solution` / `infeasible` / `no_action_needed`, plus a list of `{consumer_id, action: "shed"|"restore", planned_sim_time, priority, reason_code, reason_params, estimated_power_saving_kw, estimated_resource_effect, safety_constraints}` per sheddable consumer.
- Never includes a critical or non-sheddable consumer (enforced in the search space here, and again — defensively — by `digital_twin.py` itself via `ObjectRuntimeState.externally_shed`, S-2).
- Operator confirmation (`POST /simulation/plan/save`) journals the plan only (S-4) — it does not change simulator state. `POST /simulation/plan/virtual-execute` shows the result of applying a shed set to a *copy* of the twin, for exploring a plan before confirming it.
- Distinct from the Digital Twin's own B2 consumer allocation (`digital_twin.py`'s fixed critical→deferrable priority order), which decides who actually gets served *this step* from whatever power is physically available — a direct physical consequence, not a plan.
- **Strategy Comparison** (`app/modules/strategies.py`): runs three strategies — A (no action), B (a simple fixed priority-order greedy shed, no search), C (this engine) — against independent forks of the same starting state/scenario/seed, for an apples-to-apples comparison. See `docs/EXPERIMENT_RESULTS.md` for a real worked example.

### Auto-Advance Loop (`app/simulator.py`)
- A single persistent background asyncio task (created once from `app.main`'s lifespan at startup, cancelled cleanly on shutdown), gated by an `_auto_running` flag flipped by `pause()`/`resume()`/`stop()`/`reset()` rather than by creating/cancelling tasks repeatedly — so there is, by construction, never more than one.
- Advances real time at `speed_factor` simulated-minutes-per-real-second once resumed; manual `POST /simulation/step` and the loop call the exact same `step_and_journal()`.

### Event Journal (`backend/app/journal.py`)
- Currently in-memory (`EventJournal`); SQLite persistence (`events(id, object_id, code, severity, params_json, raised_at, resolved_at, decision)`) is still planned, not yet implemented.
- Append-only during simulation (`app/api/simulation.py`'s `/simulation/step` drains and journals `StepEvent`s via `app/event_messages.py` for bilingual text); decisions (`/simulation/plan/save`) are written separately and never change simulator state (S-4).

## Equipment Parameter Conventions

| Equipment Type | Required params |
|---|---|
| `solar_array` | `rated_power_kw`, `panel_efficiency`, `area_m2` |
| `battery` | `capacity_kwh`, `soh_percent`, `max_charge_kw`, `max_discharge_kw`, `charge_efficiency`, `discharge_efficiency`, `chemistry` |
| `generator` | `rated_power_kw`, `fuel_consumption_l_per_kwh`, `startup_seconds` |
| `pump` | `rated_power_kw`, `flow_rate_l_per_min` |
| `heat_source` | `rated_power_kw`, `efficiency` |

All other params are passed through as-is and may be used by custom modules.
