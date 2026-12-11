# SEAC — Roadmap

> Hackathon deadline: **13 December 2026**.  
> All items below must be achievable within the remaining sprint.

## Phase 0 — Foundation ✅ (current session)

- [x] Project structure, CLAUDE.md, .gitignore
- [x] Pydantic models: `ObjectConfig`, `Scenario`, API schemas
- [x] JSON Schema for objects (`contracts/object.schema.json`)
- [x] Demo fixture: `configs/objects/demo_school_a1.json`
- [x] FastAPI skeleton: health, objects, events, simulation endpoints
- [x] Backend test suite: 19 tests, 100% pass
- [x] React + TypeScript + Vite scaffold
- [x] i18next with EN + UK translations
- [x] Mock API layer (`src/mocks/`)
- [x] 5 page skeletons: Resident, Dispatcher, Analytics, Events, Demo
- [x] OpenAPI contract (`contracts/openapi.json`)
- [x] GitHub Actions: backend CI, frontend CI

## Phase 1 — Core Backend (Developer 1)

- [ ] Digital Twin Simulator: step loop, event injection
- [ ] Electricity Balance Engine: grid + solar + battery + generator
- [ ] Battery Model: SoC, SoH, charge/discharge cycles
- [ ] Water Resource Model: tank levels, pump, demand
- [ ] Thermal Model: indoor temperature, heat source
- [ ] Generator & Fuel Model: startup, consumption
- [ ] Infrastructure Dependency Engine
- [ ] Rule-Based Anomaly Detector
- [ ] Autonomy Forecast Engine
- [ ] Event Journal (SQLite persistence)
- [ ] 3 scenario handlers: normal-day, voltage-sag, extended-outage

## Phase 2 — Core Frontend (Developer 2)

- [ ] Resident Dashboard: live status, polling
- [ ] Dispatcher Dashboard: table with alert badges, link to analytics
- [ ] Object Analytics: Recharts timeseries + resource bars
- [ ] Event Journal: filterable table
- [ ] Demo Control Panel: scenario run, real-time status
- [ ] Language toggle (EN/UK) functional on all pages
- [ ] Responsive layout (designer mockups expected)

## Phase 3 — ML + Optimization (Developer 1)

- [ ] Isolation Forest anomaly detector (train on synthetic data)
- [ ] Resource Optimization Engine (shedding plan generator)
- [ ] Plan display in Demo Control Panel
- [ ] Maintenance Tracking stub

## Phase 4 — Integration + Polish

- [ ] Backend ↔ Frontend integration (real API, remove mock flag)
- [ ] Designer mockups applied
- [ ] Design tokens wired
- [ ] Demo rehearsal: all 3 scenarios end-to-end
- [ ] README updated with screenshots

## Stretch Goals (post-hackathon)

- WebSocket push instead of polling
- Water cutoff, overheating, connectivity-loss scenarios
- PDF export of event journal
- Multi-object aggregate view
