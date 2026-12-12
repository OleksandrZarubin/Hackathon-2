# Isolation Forest ML Anomaly Detector (Phase B6)

> Code: `backend/app/modules/ml/` (`features.py`, `dataset.py`, `train.py`,
> `model.py`). Training/evaluation script:
> `backend/scripts/train_anomaly_detector.py`. Measured results:
> `docs/ML_EVALUATION.md`.

## S-3 / ADR-003 — advisory only, non-negotiable

- The entire `app/modules/ml/` package never imports `app.registry` or
  `app.simulator`. Every function is either pure (`features.py`,
  `dataset.py`, `train.py`) or a read-only, lazily-loaded wrapper
  (`model.py::MLAnomalyDetector`).
- `MLAnomalyDetector.score()` returns at most an advisory result; the
  caller (`digital_twin.py`'s `step()`) only ever turns it into an
  `EventJournalEntry`/`AlertItem` with `severity="info"` — never
  `warning` or `critical`. It cannot shed a consumer, cannot block a
  step, cannot override the optimizer or the safety rules.
- If no trained model exists on disk, `MLAnomalyDetector.status` is
  `"not_trained"` and `score()` always returns `None` — the rule-based
  detector (Phase B5) keeps running regardless; nothing about the
  simulation depends on the ML model being present.
- A broken/incompatible model/object never interrupts a step:
  `digital_twin.py` wraps the scoring call in a `try/except` and simply
  skips it on any failure (`tests/test_api.py::test_ml_never_blocks_the_simulation_when_object_is_incompatible`).

## What problem this solves (and what it doesn't)

The rule-based detector (Phase B5) only ever looks at **one sensor at a
time** against its own configured range. It is deliberately blind to
**combinations**: e.g. a battery discharging hard while load is low and
generation is abundant is individually unremarkable on every single
channel, yet physically makes no sense together. The Isolation Forest is
the one piece of this system meant to catch exactly that kind of
multivariate incoherence — see `docs/ML_EVALUATION.md` for the measured
comparison, which shows the two detectors are genuinely complementary,
not redundant (rule-based wins decisively on real scenario faults;
Isolation Forest is the only one of the two that can even be evaluated
against hand-built combination anomalies at all).

**What it is not**: a probability of equipment failure, a replacement
for the rule-based detector, or a classifier of *which* subsystem is at
fault. It is an unsupervised outlier score over a chosen feature space,
nothing more.

## Feature set (12 features) — chosen, not default

See `app/modules/ml/features.py`'s module docstring for the full,
line-by-line rationale. Summary:

| # | Feature | What | Why normalized this way |
|---|---|---|---|
| 1 | `voltage_norm` | bus voltage / 230V | dimensionless, comparable across any object |
| 2 | `current_norm` | bus current / reference current (derived from the object's total declared demand) | makes two differently-sized objects comparable |
| 3 | `load_norm` | served power / total declared demand | ditto |
| 4 | `generation_norm` | (solar+grid+generator power) / total declared demand | "available generation" |
| 5 | `battery_power_norm` | signed battery power / `max_discharge_kw` | bounded ~[-1, 1] regardless of pack size |
| 6 | `battery_soc_percent` | raw SoC | already 0–100 by construction |
| 7 | `battery_temperature_c` | raw °C | a degree C means the same thing on any pack — NOT capacity-normalized |
| 8 | `battery_temp_rate_c_per_min` | Δtemperature/Δt | "скорость изменения температуры" |
| 9 | `voltage_rate_norm_per_min` | Δ(voltage/230V)/Δt | "скорость изменения напряжения" |
| 10 | `load_rate_norm_per_min` | Δload_norm/Δt | "скорость изменения нагрузки" |
| 11 | `indoor_temperature_c` | raw °C | same reasoning as #7 |
| 12 | `water_flow_norm_per_min` | -Δ(water_level)/capacity/Δt | "расход воды" |

**Deliberately excluded** (the brief's explicit instruction):
`scenario_id`, `event_type`, `anomaly_label`, or anything else that
reveals the correct answer rather than describing physical state.
Verified by `tests/test_ml.py::test_feature_vector_excludes_leaky_fields`.

## One normalized model, not one model per object (documented choice)

`features.is_compatible(roles)` requires an object to resolve ALL of:
bus, battery, water, heat, generator roles (`app/modules/roles.py`) —
exactly the shape `demo_school_a1` has, the only object fixture that
exists today. Normalizing features relative to each object's own
declared capacities (see table above) is what lets a single trained
model, in principle, generalize across objects of the same *shape* but
different *size* — but a structurally different object (e.g. one with no
generator) is **refused**, not silently scored against features that
don't apply to it (`MLAnomalyDetector.score()` returns `None` in that
case; `tests/test_ml.py::test_incompatible_object_is_refused_not_scored`).
If a second, structurally different object fixture is added later, this
is the place a second model (or an extended feature set) would be
needed — not a vague future TODO, a concrete, testable condition.

## Dataset generation (reproducible)

`app/modules/ml/dataset.py::generate_normal_runs` builds independent
`DigitalTwin` instances (never the live simulation) varied across:

- **time of day** (random 0–1439 minute warm-up, since solar/climate are
  pure functions of `sim_time_minutes % 1440`),
- **initial reserves** (battery/water/fuel `initial_level`, redrawn
  within a band above each one's own `reserve_level`),
- **load** (a random subset of sheddable, non-critical consumers shed
  for the whole run, reusing `ObjectRuntimeState.externally_shed` —
  the exact mechanism `optimizer.py`/`strategies.py` already use),
- **noise** (each run's own scenario `seed`, driving the twin's existing
  seeded telemetry jitter).

Every choice is drawn from one seeded `numpy.random.Generator`, so a
fixed `rng_seed` reproduces byte-identical data —
`tests/test_ml.py::test_dataset_generation_is_reproducible_for_the_same_seed`.
No scenario fault is ever injected during normal-run generation.

Train/validation/test are split **by independent run** (never by
shuffling individual rows across runs), so no two splits ever share
telemetry from the same simulated day — see
`backend/scripts/train_anomaly_detector.py::_split_runs`.

## Anomalous evaluation data — two clearly distinct sources

1. **Scenario-fault rows**: real `DigitalTwin` runs with actual fault
   events (a 72h grid outage; a grid outage plus a forced generator
   failure), sliced to the portion of the run with a measured deficit.
2. **Synthetic combination vectors**: hand-written feature vectors
   (`dataset.py::synthetic_combination_anomalies`), each individually
   near-normal but jointly incoherent — the brief's explicit "individual
   values in range, combination abnormal" test case. These are **not**
   sampled from the physics engine and are never pretended to be.

## Training & threshold calibration

`IsolationForest(n_estimators=200, contamination="auto")` behind a
`StandardScaler`, fit on the **train** split (normal telemetry only).
The anomaly-score threshold is calibrated on the **validation** split
(also normal-only) as the score percentile corresponding to a target
false-positive rate (default 2%) — the standard approach when validation
has no anomaly labels to compute a supervised metric against. Final
honesty check: precision/recall/F1/confusion matrix/FPR are computed on
the **held-out test** split plus the anomalous evaluation data — never
seen during fitting or threshold calibration. See `docs/ML_EVALUATION.md`
for the actual numbers.

## Anomaly score — direction and meaning (documented per the brief)

**Higher score = more anomalous.** This is the *opposite* of scikit-
learn's own `IsolationForest.score_samples()` (lower = more abnormal) —
`model.py` negates it exactly once, so every consumer of this module
(the live step, the API, this doc) agrees on one direction. The score is
**not** a probability of failure; it has no calibrated relationship to
real-world failure likelihood — it is an unsupervised outlier score,
nothing more.

## Integration into the simulation pipeline

`digital_twin.py`'s `step()` calls `ml_detector.score(cfg, roles, sample,
prev_sample, simulation_run_id=...)` exactly once per **live** step
(skipped for forecast/optimizer/strategy *forks*, and for dataset-
generation twins — see `DigitalTwin._skip_anomaly_detection`'s
docstring: those steps are hypothetical/synthetic and their StepEvents
are discarded unjournaled anyway, so scoring them would be wasted
compute and would pollute the score history with phantom entries). On a
successful score:

- the raw score is written into the step's own telemetry sample as
  `ml_anomaly_score`, which flows automatically through the *existing*
  `GET /objects/{id}/timeseries` channel mechanism (no new endpoint
  needed for "historical anomaly scores" — the brief's explicit
  preference),
- an edge-triggered `anomaly.ml_detected` event (severity `info`) is
  raised/resolved on the score crossing the threshold, through the exact
  same Event Journal / `AlertItem` pipeline every other event already
  uses.

Model status/version/threshold/current score/evaluation metrics/
training-dataset info are exposed via the one new endpoint this phase
adds: `GET /api/v1/simulation/ml/status` (see
`docs/FRONTEND_API_HANDOFF.md`).

## Documented limitations

1. **Synthetic data only.** Trained and evaluated entirely on
   `app/modules/digital_twin.py`'s physics engine output and hand-written
   combination vectors — never real industrial telemetry. ADR-008
   already states this general limitation; this is its B6-specific
   instance.
2. **One object shape.** Only verified compatible with objects that
   resolve all of bus/battery/water/heat/generator roles. A structurally
   different object is refused, not silently mis-scored (see above).
3. **Threshold transfer variance.** The validation-calibrated threshold
   does not perfectly transfer to the test split in the measured run
   (see `docs/ML_EVALUATION.md`) — a real, reported limitation of this
   dataset's run-to-run variance, not smoothed over.
4. **No retraining loop.** Training is a deliberate, separate,
   reproducible step (`backend/scripts/train_anomaly_detector.py`), never
   triggered from a live request — per the brief's explicit instruction
   against training on live simulation data (data leakage / demo
   instability risk).
5. **`schedule` field is not modulated.** Dataset generation varies load
   only via proactive shedding (`externally_shed`), not via the
   `Consumer.schedule` field, which `digital_twin.py` itself does not yet
   implement (a pre-existing B1/B2 limitation, not introduced here).
