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

### Digital Twin Simulator (`backend/app/modules/simulator/`)
- Owns the simulation clock and step loop.
- Loads a `Scenario`, applies `ScenarioEvent`s at their scheduled `at_minute`.
- Calls each sub-model in dependency order.
- Writes telemetry to the timeseries store.
- Publishes events to the Event Journal.

### Electricity Balance Engine
- Inputs: grid status, solar power (from solar model), battery SoC, generator output, load demands.
- Outputs: net balance (kW), bus voltage (V), frequency (Hz), overload flag.
- Simplified model: single bus, no cable losses.

### Battery Model
- State: SoC (%), SoH (%).
- Physics: charge/discharge efficiency, C-rate limits, temperature derating.
- SoH degradation: linearized cycle-count model (see `docs/BATTERY_DEGRADATION_MODEL.md`).

### Water Resource Model
- State: tank level (L), pump running (bool), supply pressure (kPa).
- Demand: consumer daily/hourly demand profiles.
- Event: `water.supply_loss` sets supply flow to 0.

### Thermal Model
- State: indoor temperature (°C).
- Simplified: thermal mass, heat source power, outdoor temperature from climate profile.
- No HVAC zoning — single zone per object.

### Generator & Fuel Model
- State: running (bool), output power (kW), fuel remaining (L).
- Startup delay: configurable via equipment params.
- Consumption: `fuel_consumption_l_per_kwh × output_kw / 60` per step (60s).

### Infrastructure Dependency Engine
- Reads `Dependency` entries from `ObjectConfig`.
- At each step: if a `requires` dependency source is unavailable → target goes offline.
- Raises dependency failure events.

### Rule-Based Anomaly Detector
- Reads `Sensor.normal_min / normal_max`.
- Raises `severity: warning` when a sensor is outside normal range.
- Raises `severity: critical` for safety thresholds (defined per resource kind).

### Isolation Forest ML Detector
- Trained on 24h synthetic normal-day telemetry.
- Scores each step's feature vector; threshold → `severity: info` anomaly event.
- **Does not block any action.**

### Autonomy Forecast Engine
- Given current resource levels and demand schedule → estimate hours until first critical resource exhaustion.
- Output: `autonomy_hours` per resource and overall minimum.

### Resource Optimization Engine
- Given a constraint (e.g. "grid offline for ≥ N hours") → proposes ordered shedding plan.
- Output: list of `{consumer_id, action: "shed"|"restore", priority_rank}`.
- Operator saves plan to journal; virtual execution is a separate simulation branch.

### Event Journal
- SQLite table: `events(id, object_id, code, severity, params_json, raised_at, resolved_at, decision)`.
- Append-only during simulation; decisions are written separately.

## Equipment Parameter Conventions

| Equipment Type | Required params |
|---|---|
| `solar_array` | `rated_power_kw`, `panel_efficiency`, `area_m2` |
| `battery` | `capacity_kwh`, `soh_percent`, `max_charge_kw`, `max_discharge_kw`, `charge_efficiency`, `discharge_efficiency`, `chemistry` |
| `generator` | `rated_power_kw`, `fuel_consumption_l_per_kwh`, `startup_seconds` |
| `pump` | `rated_power_kw`, `flow_rate_l_per_min` |
| `heat_source` | `rated_power_kw`, `efficiency` |

All other params are passed through as-is and may be used by custom modules.
