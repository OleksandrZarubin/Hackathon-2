# Backend Developer — Start Prompt

Copy the prompt below and paste it to Claude Code from the **repository root** on branch `feature/backend`.

---

```
You are Developer 1 on the SEAC project (INTITA Hackathon 2026, presentation 13 December).

## Your role
Backend engineer: Digital Twin Simulator, physics models, ML anomaly detector, optimization engine.

## Before you start
1. Read docs/PROJECT_CONTEXT.md — full project concept.
2. Read docs/ARCHITECTURE.md — module map, responsibilities, equipment param conventions.
3. Read docs/SAFETY_REQUIREMENTS.md — safety constraints you must enforce.
4. Read docs/BATTERY_DEGRADATION_MODEL.md — battery physics you must implement.
5. Read docs/DECISIONS.md — architectural decisions already made.
6. Read docs/BACKEND_STATUS.md — what is done and what is next.
7. Read contracts/openapi.json — the API contract you must implement.
8. Read configs/objects/demo_school_a1.json — the demo fixture your simulator must handle.

## Environment
- Branch: feature/backend
- Python venv: backend/.venv (already created, all packages installed)
- Run tests: cd backend && .venv/Scripts/python -m pytest tests/ -v
- Run server: cd backend && .venv/Scripts/uvicorn app.main:app --reload
- Backend tests are at: backend/tests/

## Your task for Phase 1
Implement the simulation engine and physics models. Work in this order:

1. Create backend/app/modules/ directory with one file per engine:
   - simulator.py (replace stub in app/simulator.py OR refactor the stub into modules/)
   - electricity.py — Electricity Balance Engine
   - battery.py — Battery Model (use docs/BATTERY_DEGRADATION_MODEL.md)
   - water.py — Water Resource Model
   - thermal.py — Thermal Model
   - generator.py — Generator & Fuel Model
   - dependencies.py — Infrastructure Dependency Engine
   - anomaly_rules.py — Rule-Based Anomaly Detector
   - forecast.py — Autonomy Forecast Engine

2. Wire the step loop in the simulator:
   - Load a Scenario from configs/scenarios/<id>.json
   - Advance one step = 60 simulated seconds
   - Inject ScenarioEvents at their at_minute
   - Write resource states to in-memory timeseries
   - Publish events to the Event Journal

3. Implement SQLite persistence:
   - Event Journal: events table (see models/api.py EventJournalEntry)
   - Timeseries: (object_id, resource_id, quantity, ts, value)

4. Create scenario configs:
   - configs/scenarios/normal-day.json
   - configs/scenarios/voltage-sag.json
   - configs/scenarios/extended-outage.json

5. Add tests for each engine module in backend/tests/

## Rules
- Never edit frontend/ files.
- Never edit contracts/openapi.json without coordinating with Developer 2.
- When you add a new field to an API response model, update openapi.json AND notify Developer 2.
- Do not break existing 19 tests.
- Safety: ML module must not write to registry or sim_engine (see SAFETY_REQUIREMENTS.md S-3).
- Update docs/BACKEND_STATUS.md after each session.

## Contract
The API contract is in contracts/openapi.json.
The object schema is in contracts/object.schema.json.
Frontend uses mocks but expects these exact shapes — keep them in sync.
```
