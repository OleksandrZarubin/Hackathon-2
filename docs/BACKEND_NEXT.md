# Backend Next Session

> Prepared at the end of the B5/B6 (Rule-Based Anomaly Detector &
> Isolation Forest ML Detector) session. Branch: `feature/backend`.

## What B5/B6 left you

- `backend/app/modules/anomaly_rules.py` — the Rule-Based Anomaly
  Detector. Pure functions (`evaluate_sensor_rules`,
  `evaluate_reserve_critical`); integrated into
  `DigitalTwin.step()`. Full category/code table and the "why isn't X
  duplicated" reasoning: `docs/ANOMALY_RULES.md`.
- `backend/app/modules/ml/` — the Isolation Forest ML detector
  (`features.py`, `dataset.py`, `train.py`, `model.py`). Training is a
  separate, reproducible script:
  `backend/scripts/train_anomaly_detector.py`. Trained artifacts are
  committed: `data/ml/model/isolation_forest.joblib` +
  `model_metadata.json` (small — a few MB; the raw dataset CSVs are
  gitignored, see `.gitignore`'s `data/ml/datasets/` entry).
- Both run inside `DigitalTwin.step()`, once per **live** step only —
  `DigitalTwin._skip_anomaly_detection` turns them off for forecast/
  optimizer/strategy forks and for the standalone twins
  `app/modules/ml/dataset.py` builds to generate training data (ADR-013).
  If you add a third thing that needs to run "once per live step,
  regardless of manual/auto-advance," this is the pattern and the flag
  to reuse — don't invent a second one.
- New endpoint: `GET /simulation/ml/status`. No new endpoint was needed
  for the rule-based detector or for ML alerts themselves — both flow
  through the *existing* `AlertItem`/`EventJournalEntry` (`reason_code`
  in the `anomaly.*` namespace). `ml_anomaly_score` is a new telemetry
  channel (flows through the existing `GET /objects/{id}/timeseries`),
  not a new endpoint either.
- `speed_factor`'s implementation was already correct
  (`app/simulator.py::auto_interval_seconds`, now extracted as a pure,
  directly-tested function) — only the docs were confusingly worded.
  x360 fast-demo speed works and is tested
  (`tests/test_api.py::test_x360_auto_advance_does_not_skip_steps`).
- `docs/FRONTEND_STATUS.md`'s "For Developer 1" section, referenced in
  the B5/B6 brief, **does not exist** in the file as it stands today —
  checked, not invented. If Developer 2 has feedback to give, it needs
  to actually be added to that file (or communicated some other way)
  before a future session can act on it.
- Tests: 132 → 174. Full list of new files:
  `tests/test_anomaly_rules.py`, `tests/test_ml.py`,
  `tests/test_simulator.py`; additions to `tests/test_api.py`.

## What's still open

- **SQLite persistence** for the journal + timeseries — still in-memory
  (pre-existing, carried forward from every prior session's notes).
- **Multi-stage/time-varying shedding schedules** — the optimizer's plan
  is still a single "shed now, for the whole horizon" decision
  (pre-existing, `app/modules/optimizer.py`'s own documented
  simplification).
- **A connectivity physics subsystem** — if a future object config uses
  `kind: connectivity`/`type: network_link`, `anomaly_rules.py`'s generic
  `evaluate_reserve_critical` would automatically cover a `reserve_level`
  on it with zero extra code, but no sensor-range mapping exists yet for
  a connectivity quantity (no telemetry channel exists to read from).
- **A second object fixture, or a documented second ML model.** Today's
  Isolation Forest only scores objects that resolve all of bus/battery/
  water/heat/generator roles (`is_compatible()`) — `demo_school_a1` is
  the only one that does. If a structurally different community object
  is ever added (e.g. one with no generator), it will correctly get
  `score() -> None` forever until this is addressed — not a bug, but
  worth planning for before it's needed live.
- **Threshold transfer gap.** The ML model's validation-calibrated
  threshold (target 2% FPR) realizes 11.5% FPR on the held-out test
  split (`docs/ML_EVALUATION.md`) — real measured variance in the
  synthetic dataset's run-to-run diversity, reported honestly, not
  papered over. Worth a closer look (larger validation set? narrower
  "normal" perturbation bands?) before a live demo audience sees a lot
  of ML-driven false positives, though the rule-based detector's own
  accuracy is unaffected by this (it uses a completely different,
  non-learned threshold).
- **Training script hyperparameters are defaults**, not exhaustively
  tuned — per the brief's own instruction not to fit test data for a
  nicer-looking number. A future session COULD explore `contamination`,
  `n_estimators`, or the validation-set size, but should keep reporting
  honest test-split numbers either way, not chase a target metric.

## Rules for the next session

- Don't touch `frontend/` or `design/` (Developer 2 / Designer owned).
- Don't rewrite `forecast.py`/`optimizer.py`/`strategies.py` without a
  real need — they're finished and tested, and B5/B6 left them
  completely alone except for the one defensive addition
  (`_skip_anomaly_detection`, ADR-013) needed to keep their own
  (pre-existing, already-measured) performance characteristics intact.
- Any further `contracts/openapi.json` or `backend/app/models/api.py`
  change needs an explicit note for the frontend developer, same as
  every prior session.
