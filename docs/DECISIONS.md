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
