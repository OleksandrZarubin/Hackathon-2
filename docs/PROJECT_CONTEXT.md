# SEAC — Project Context

> **INTITA Hackathon 2026 · Presentation: 13 December 2026**

## What is SEAC?

**Smart Energy & Autonomy Coordinator** — a web platform for monitoring, simulation, analysis and optimization of community object autonomy.  
Local-first: runs entirely offline. No paid cloud APIs required.

## Problem

Ukrainian communities face regular power, water and heat disruptions.  
Dispatchers lack a unified view of object autonomy and resource reserves.  
No existing tool simulates "how long does this school survive without grid?" and suggests a prioritized resource-saving plan in real time.

## Solution

A local web platform where:

| Role | View | Capability |
|---|---|---|
| Resident | Public board | Sees all-green / warning / critical at a glance |
| Dispatcher | Object list + alerts | Monitors autonomy, acknowledges alerts |
| Analyst | Object Analytics | Drills into timeseries, resource trends, sensor readings |
| Operator | Demo Control Panel | Runs scenarios, confirms saving plans |

## Screens

1. **Resident Dashboard** — public community status board.
2. **Dispatcher Dashboard** — object list, alert summary.
3. **Object Analytics** — resource states, sensor history, charts.
4. **Event Journal** — all faults, anomalies, decisions.
5. **Demo Control Panel** — scenario selector, run/stop/step/reset, plan save.

## Technology Stack

| Layer | Stack |
|---|---|
| Backend | Python 3.12+, FastAPI, Pydantic v2, NumPy, Pandas, scikit-learn, SQLite, Pytest |
| Frontend | React 19, TypeScript, Vite, Recharts, i18next, React Router |
| Transport | REST + polling (MVP) |
| ML | Isolation Forest (scikit-learn) for anomaly detection |
| DB | SQLite — no server required |

## Object Model

Objects are **fully data-driven**: each object is a JSON file in `configs/objects/` validated against `contracts/object.schema.json`.  
No code change is needed to add a new community object.

Each object declares: `resources`, `equipment`, `consumers`, `dependencies`, `sensors`.  
The backend validates cross-references and circular dependency detection at load time.

## Simulation

Three built-in scenarios:
- **Normal Day** — baseline with solar generation and normal load.
- **Voltage Sag** — brief grid dip, battery compensates.
- **Extended Outage** — multi-hour blackout, generator + battery management, optimizer proposes shedding plan.

The architecture supports adding: water cutoff, overheating, generator failure, connectivity loss.

**Safety principle**: ML (Isolation Forest) detects anomalies but never makes critical decisions.  
Deterministic rules have priority. Operator confirmation only records a plan to the journal — no physical actuation.

## Languages

All frontend text is served through **i18next** with `en` and `uk` resources.  
Backend returns structured `code`, `params` and `unit` values — never hardcoded text in one language.

## Directory Layout

```
backend/        Python FastAPI app + simulation engine
frontend/       React SPA
configs/
  objects/      Object JSON configs (data-driven)
  scenarios/    Scenario JSON configs
contracts/      openapi.json + object.schema.json
data/           Synthetic telemetry, climate profiles
design/         Designer mockups, assets, tokens (pending)
docs/           Architecture and engineering docs
scripts/        Dev utilities
.github/
  workflows/    CI for backend and frontend
```

## Constraints

- No real actuator connections — simulation only.
- No paid APIs.
- MVP: REST + polling (WebSocket is a stretch goal).
- ML (Isolation Forest) is trained on synthetic normal telemetry; model limitations are documented.
