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

### Rule-Based Anomaly Detector — **Planned (Phase B5)**
- Reads `Sensor.normal_min / normal_max`.
- Raises `severity: warning` when a sensor is outside normal range.
- Raises `severity: critical` for safety thresholds (defined per resource kind).

### Isolation Forest ML Detector — **Planned (Phase B6)**
- Trained on synthetic normal-day telemetry — the B2 Digital Twin's per-step telemetry (with seeded, reproducible sensor noise on voltage/current) is meant to supply this.
- Scores each step's feature vector; threshold → `severity: info` anomaly event.
- **Does not block any action.**

### Autonomy Forecast Engine — **Planned (Phase B3)**
- Given current resource levels and demand schedule → estimate hours until first critical resource exhaustion.
- Output: `autonomy_hours` per resource and overall minimum — will replace the `null` that `ObjectSummary`/`ObjectDetail.autonomy_hours` return as of B2 (ADR-010).

### Resource Optimization Engine — **Planned (Phase B4)**
- Given a constraint (e.g. "grid offline for ≥ N hours") → proposes ordered shedding plan, decided *ahead of time* and confirmable by an operator.
- Output: list of `{consumer_id, action: "shed"|"restore", priority_rank}`.
- Operator saves plan to journal; virtual execution is a separate simulation branch.
- Distinct from the Digital Twin's own B2 consumer allocation (`digital_twin.py`'s fixed critical→deferrable priority order), which decides who actually gets served *this step* from whatever power is physically available — a direct physical consequence, not a plan.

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
