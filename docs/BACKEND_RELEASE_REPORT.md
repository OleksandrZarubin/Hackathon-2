# Backend Release Report — Multi-Object (Phase B7)

> Branch: `feature/backend`. Date: 2026-12-13 (presentation day). No merge
> to `main` was performed — per the brief, this branch is ready for
> Developer 2 to pull and for joint review before merge.

## 1. What shipped

Three community objects, one unmodified computational core:

| `object_id` | Category | `model_key` (frontend convention) | New this release |
|---|---|---|---|
| `school-a1` | school | `school` | No — unchanged, verified byte-for-byte |
| `residential-osbb-a1` | residential | `residential` | Yes |
| `hospital-a1` | hospital | `hospital` | Yes |

No module under `backend/app/modules/` contains a per-object branch;
`grep -rn "school-a1" app/` matches only a comment in `roles.py`
describing the *principle* that nothing should be hardcoded. The two new
objects exercise the exact same `digital_twin.py` / `electricity.py` /
`battery.py` / `water.py` / `thermal.py` / `generator.py` /
`dependencies.py` / `forecast.py` / `optimizer.py` / `strategies.py` /
`anomaly_rules.py` / `ml/` pipeline `school-a1` already did.

## 2. Resources & equipment per object

Full detail (rationale, consumer-by-consumer table, 3D-group mapping):
`docs/OBJECT_MODEL_MAPPING.md`. Summary:

| | School A1 | Residential OSBB A1 | Hospital A1 |
|---|---|---|---|
| Battery | 100 kWh LFP | 50 kWh Li-ion | 180 kWh LFP |
| Solar | 30 kW | 12 kW | 20 kW |
| Generator | 40 kW | 25 kW | 100 kW |
| Fuel tank (reserve) | 500 L (80 L) | 250 L (40 L) | 2000 L (300 L) |
| Water tank (reserve) | 5000 L (1000 L) | 10000 L (2000 L) | 12000 L (2500 L) |
| Consumers (critical) | 7 (2) | 7 (2 critical + 1 non-sheddable normal) | 8 (4) |
| Sheddable consumers | 5 | 4 | 4 |

All equipment ratings are reasoned synthetic engineering assumptions, not
derived from the GLB model geometry and not calibrated against any real
facility — per the brief's explicit instruction, and documented as such
in each config's own `description` field and in
`docs/OBJECT_MODEL_MAPPING.md`.

## 3. ML (Isolation Forest) compatibility

Both new objects are **structurally compatible**
(`app/modules/ml/features.py::is_compatible()` returns `True` — all five
required roles resolve). **Neither has been trained or evaluated** — the
committed model (`data/ml/model/isolation_forest.joblib`) was trained
exclusively on `school-a1`-shaped synthetic data (`docs/ML_EVALUATION.md`).
No retraining, no threshold change, and no code change to `is_compatible()`
were made this release, per the brief's explicit instructions:
- don't treat structural compatibility as proof of ML quality for the
  new objects;
- don't retrain before the presentation without a need;
- don't change the threshold to flatter a result.
`docs/OBJECT_MODEL_MAPPING.md` §5 records this honestly for both new
objects; the rule-based detector (deterministic, config-driven, no
training data) remains the validated primary signal for all three.

## 4. Test results

| Suite | Before this release | After this release |
|---|---|---|
| `backend/tests/` (pytest) | 174 passed | **200 passed** (26 new, in `tests/test_multi_object.py`) |
| Ruff (`ruff check app tests`) | — | New file (`test_multi_object.py`) is clean; 15 pre-existing warnings in untouched files (`test_models.py` unused imports) were not introduced by, or fixed by, this release — out of scope |

New tests cover, for all three objects (parametrized where it applies to
all three) and specifically for the two new ones:
- registry loads all three from the real `configs/objects/` directory;
- `school-a1`'s id/category/resource set/consumer count are unchanged;
- all three resolve every physical role with no hardcoded id;
- all three are structurally ML-compatible;
- the two new objects' critical consumers are never `sheddable: true`
  (schema-level S-2 guarantee, checked directly against the real configs);
- the two new objects, run through **all four** scenarios
  (`normal-day`, `voltage-sag`, `extended-outage`, `prolonged-outage`)
  end-to-end, never go negative on battery/water/fuel stock;
- both are deterministic for the same seed;
- a fresh twin for the same config always starts from the config's own
  `initial_level` values (reset never mutates the JSON on disk);
- the optimizer never includes a critical consumer in its shed set for
  either new object, under a real measured deficit (`prolonged-outage`);
- the two honest, different optimizer outcomes are pinned as tests:
  residential → `partial_solution` with `unserved_critical_kwh > 0`;
  hospital → `no_action_needed` with an empty shed set.

## 5. Experiment results (measured, not asserted)

Full detail and reasoning: `docs/MULTI_OBJECT_EXPERIMENTS.md`. Headline,
same scenario (`prolonged-outage`, 72h) and target for all three:

| Object | Optimizer status | Critical energy unserved (best strategy) | Limiting resource |
|---|---|---|---|
| `school-a1` | `feasible` | 0 kWh | fuel |
| `residential-osbb-a1` | **`partial_solution`** | **86.17 kWh** (genuine shortfall — household load isn't sheddable) | fuel |
| `hospital-a1` | `no_action_needed` | 0 kWh | none found within the 72h horizon |

School A1's numbers are a byte-for-byte reproduction of the prior
published experiment (`docs/EXPERIMENT_RESULTS.md`) — confirms no
regression from adding the other two objects. The residential and
hospital results are reported exactly as measured, including the case
(residential) where the optimizer does **not** reach its target — per
the brief's explicit instruction not to hide that outcome.

## 6. API / contract

**No breaking change. `contracts/openapi.json` is unchanged this
release.** Every endpoint already worked for any `object_id` the
registry loads; `GET /api/v1/objects` now simply returns three entries
instead of one. `docs/FRONTEND_API_HANDOFF.md` gained a short "Phase B7"
section pointing at `docs/OBJECT_MODEL_MAPPING.md` for the 3D-group
mapping frontend needs — no field was added to any response model.

## 7. Documentation delivered this release

- `docs/OBJECT_MODEL_MAPPING.md` (new) — object_id↔model_key, per-object
  resource/consumer table, 3D-group↔backend-id/telemetry mapping, ML
  compatibility caveat.
- `docs/MULTI_OBJECT_EXPERIMENTS.md` (new) — measured Strategy Comparison
  + optimizer status for all three objects.
- `docs/DEMO_RUNBOOK.md` (new) — Windows PowerShell setup/run commands,
  recommended demo sequence per object, "what not to claim on stage."
- `docs/FRONTEND_API_HANDOFF.md` — Phase B7 section added.
- `docs/BACKEND_STATUS.md` — B7 section added.
- This report.

Pre-existing required docs checked, not rewritten (already adequate for
their stated scope): `docs/ARCHITECTURE.md`, `docs/BATTERY_DEGRADATION_MODEL.md`,
`docs/SAFETY_REQUIREMENTS.md`, `docs/PILOT_PLAN.md`.

## 8. Remaining limitations (carried forward, not addressed this release — out of scope per the brief)

- SQLite persistence for the journal/timeseries (still in-memory).
- Multi-stage/time-varying shedding schedules.
- No connectivity physics subsystem — `communication_unit` (all three
  objects) has no backend data source, by design, not an oversight.
- Isolation Forest is trained/evaluated on `school-a1` only; the two new
  objects run the model without error but without validated accuracy.
- `prolonged-outage`'s own outage event ends at minute 4310 — probing
  `hospital-a1`'s fuel-exhaustion point past 72h would need a new,
  longer scenario, not created this release (explicitly out of scope:
  "не реализовывай... многоэтапный оптимизатор" etc. did not list new
  scenarios, but the brief's overall scope discipline argues against
  adding one without a demonstrated need).

## 9. Readiness for integration / presentation

- Developer 2 can pull `configs/objects/residential_osbb_a1.json` and
  `configs/objects/hospital_a1.json` (and `docs/OBJECT_MODEL_MAPPING.md`
  for the 3D-group table) independently of any further backend work —
  pushed as the first commit of this release, per the brief's request.
- `docs/DEMO_RUNBOOK.md` has copy-pasteable PowerShell for all three
  objects and a recommended on-stage sequence.
- No merge to `main` was performed; this branch (`feature/backend`) is
  ready for review.
