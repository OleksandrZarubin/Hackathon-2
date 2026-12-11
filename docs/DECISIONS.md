# SEAC — Architecture Decision Record

## ADR-001 · Data-driven object configuration

**Decision**: Objects are JSON files, not code classes.  
**Why**: Allows the team (and Claude Code agents) to add new community objects by writing a JSON file — no Python or TypeScript changes.  
**Trade-off**: Validation must be robust. Cross-reference checks (resource IDs, dependency cycles) are enforced by Pydantic at load time and in CI.

---

## ADR-002 · Unified entity namespace

**Decision**: Resource, equipment and consumer `id` values share one namespace per object.  
**Why**: Dependency and sensor `source`/`target` fields reference any entity type. A shared namespace makes references unambiguous.  
**Trade-off**: Slightly more restrictive ID uniqueness requirement.

---

## ADR-003 · ML is advisory only

**Decision**: Isolation Forest flags anomalies; deterministic rules govern all safety limits and load-shedding.  
**Why**: ML models can produce false positives/negatives. In energy management, a missed alert or false trigger has safety implications.  
**How**: ML output is a `severity: info/warning` journal entry. It never blocks a process or triggers an actuator.

---

## ADR-004 · REST + polling for MVP

**Decision**: Frontend polls the backend every N seconds. No WebSocket in MVP.  
**Why**: Simpler to implement, debug and demo. Time is the primary constraint.  
**When to change**: If demo requires real-time animation of simulator steps, upgrade to SSE or WebSocket post-hackathon.

---

## ADR-005 · Mock layer in frontend

**Decision**: `VITE_USE_MOCK=true` bypasses the backend and reads `src/mocks/*.json` directly.  
**Why**: Developer 2 can build and validate all pages before backend simulation is complete.  
**Contract**: Both developers must keep `contracts/openapi.json` in sync. Breaking change to a schema → update openapi.json + mocks + Pydantic models in the same PR.

---

## ADR-006 · i18next with typed translation keys

**Decision**: `src/i18n/en.ts` exports a typed `I18nNamespace`; `uk.ts` implements the same type.  
**Why**: TypeScript enforces that both languages cover every key. Missing translations are caught at compile time.

---

## ADR-007 · SQLite for persistence

**Decision**: Event journal and timeseries history are stored in SQLite.  
**Why**: No server required, file-based, works offline. Appropriate for a local deployment serving a single community.

---

## ADR-008 · scikit-learn Isolation Forest

**Decision**: Only scikit-learn is used for ML. No deep learning, no external model APIs.  
**Why**: Hackathon constraint (no paid APIs). Isolation Forest is interpretable, fast to train on synthetic data, and well-suited for multivariate telemetry anomaly detection.  
**Limitation**: Model trained on synthetic data; production deployment requires retraining on real telemetry.

---

## ADR-009 · grid-ac split is a runtime-model fix, not a schema migration (Phase B2)

**Decision**: `configs/objects/*.json` keeps a single `grid-ac` electricity resource — no schema change, no migration script. The B2 Digital Twin Simulator instead treats `grid-ac` purely as the *internal electrical bus* at the runtime-model level (`app/modules/state.py::ElectricityBusState`), and tracks external grid availability as a separate runtime flag (`external_grid_available`) driven by scenario events.  
**Why**: The original Phase 0 schema conflated "is the external grid up" with "is the internal bus energized" in one resource. Splitting it in the JSON schema would be a breaking contract change requiring Developer 2 coordination and a migration of every existing object config, for a distinction that is purely about *how the simulator interprets* the resource — not about what data an object author needs to supply. Fixing it in the runtime model achieves the same correctness (a grid outage no longer silently de-energizes the whole bus if battery/solar/generator can cover the load) with zero config changes and zero frontend-visible contract change to `ObjectConfig`/`contracts/object.schema.json`.  
**Trade-off**: A reader of the JSON schema alone would still see one `grid-ac` resource and might assume it only means "the grid." The actual interpretation lives in code (`app/modules/roles.py` resolves which resource plays which role) and in this ADR, not in the schema's own field names. If a future phase needs an author to configure grid-specific numbers (e.g. a distinct external grid capacity) separately from bus-level numbers, a real schema split should happen then — deferred, not ruled out.

---

## ADR-010 · autonomy_hours is null until the Autonomy Forecast Engine exists (Phase B2)

**Decision**: `ObjectSummary.autonomy_hours` / `ObjectDetail.autonomy_hours` changed from a required `Quantity` (hardcoded `24.0h` for every object since Phase 0) to an optional `Quantity | null`, returned as `null` until Phase B3.  
**Why**: A fabricated constant that looks like a real computed forecast, but isn't, is exactly the kind of stub the project rules forbid (CLAUDE.md: "Не создавай заглушки, которые изображают несуществующую математическую логику"). B2 adds the physics needed to compute a real value, but not the forecasting logic itself (that's B3's job) — so the honest value for this session is "not yet available," not a guess.  
**Impact on frontend**: any UI reading `autonomy_hours` must handle `null` (e.g. show "—" or "calculating…", not "0h" or a stale `24h`).
