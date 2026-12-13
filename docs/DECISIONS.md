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

---

## ADR-011 · Anomaly signals never duplicate an existing physics event (Phase B5)

**Decision**: `app/modules/anomaly_rules.py`'s critical-severity check (`evaluate_reserve_critical`) explicitly excludes the battery/water/fuel resources `app/modules/roles.py` resolves — `digital_twin.py` already raises a dedicated edge-triggered event (`battery.low_reserve`/`.depleted`, `water.low_reserve`, `fuel.critically_low`/`generator.stalled`) for exactly that condition on those three roles.
**Why**: Two independently-tracked signals for the same underlying fault can drift out of sync (different edge-trigger timing, different severity) and give a dispatcher two things to reconcile instead of one. The brief itself forbids this ("не создавай параллельный расходящийся сигнал").
**How**: `evaluate_reserve_critical` is resource-kind-agnostic and uses `Resource.reserve_level` as its only critical threshold — it still fires for any *other* resource with a `reserve_level` (proven by a synthetic-config test, since no such resource exists in `demo_school_a1` today). Warning-tier sensor-range checks (`evaluate_sensor_rules`) are unaffected — they're a genuinely different signal (a specific sensor's own configured range) even when it happens to be the same underlying resource.
**Full category mapping**: `docs/ANOMALY_RULES.md`.

---

## ADR-012 · One config-normalized Isolation Forest model, refused for incompatible objects (Phase B6)

**Decision**: a single Isolation Forest is trained on 12 features normalized relative to each object's own declared capacities (`app/modules/ml/features.py`), rather than one model per object or raw physical units. `features.is_compatible(roles)` requires an object to resolve every one of bus/battery/water/heat/generator roles (the shape `demo_school_a1` has); `MLAnomalyDetector.score()` returns `None` — never a value — for any object that doesn't.
**Why**: Normalized features are what would let one model generalize across objects of the same subsystem shape but different physical scale (a 30kW school vs. a 5kW household), which is the whole point of training once instead of per-object. But `demo_school_a1` is the only fixture that exists today, so there is no way to actually verify generalization yet — refusing an incompatible object, rather than silently scoring it against a feature space built for a different shape, is the honest choice given that unverified state.
**Trade-off**: if a future object has a genuinely different subsystem shape, it gets `status: "not_trained"`-equivalent behavior (always `None` from `score()`) until either a second model is trained for that shape or this feature set is extended — a deliberate limitation, not an oversight (`docs/ML_MODEL.md`'s "Documented limitations" #2).

---

## ADR-013 · Anomaly detection (rules + ML) is skipped for forked/synthetic Digital Twin steps (Phase B5/B6)

**Decision**: `DigitalTwin._skip_anomaly_detection` (set by `fork()` for every forecast/optimizer/strategy what-if evaluation, and set directly by `app/modules/ml/dataset.py` on the standalone twins it builds for training-data generation) disables both the rule-based checks and ML scoring for that twin's steps.
**Why**: `forecast.py`'s own design already discards every `StepEvent` a fork produces without journaling it ("the forecast never touches... the event journal itself") — computing anomaly checks there is pure wasted work, and a 32-candidate brute-force search already runs thousands of forked steps (`docs/EXPERIMENT_RESULTS.md`'s measured 14.2s for Strategy C). Scoring through the global `ml_detector` singleton would also record phantom entries in its score history for a hypothetical future that never happened, polluting what should be a record of the live run only.
**Verification**: this is a pure performance/correctness fix with no behavior change for the live twin — re-running `docs/EXPERIMENT_RESULTS.md`'s exact reproduction snippet after this change reproduces the identical strategy outcomes (same shed sets, same `unserved_noncritical_kwh` for A/B/C: 932.3 / 1728.2 / 1152.25). Absolute wall-clock compute time depends on machine load at the moment of the run and was not re-asserted as an exact figure here — only that no anomaly-detection work is wastefully performed on forked/synthetic steps any more.
