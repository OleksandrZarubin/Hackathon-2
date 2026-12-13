# Frontend API Handoff — Phase B3/B4

> Full contract: `contracts/openapi.json` (source of truth). This document
> is the readable walkthrough: what changed, what's new, units, nullable
> fields, and example JSON. All mutating endpoints are under
> `/api/v1/simulation/*`; everything here is relative to
> `http://localhost:8000`.

## Phase B7 — Multi-object release (read this first if you're wiring the 3D models)

**No contract change.** `contracts/openapi.json` is unchanged this phase
— every endpoint below already worked for any `object_id`, not just
`school-a1` (`app/registry.py` loads every file in `configs/objects/`;
no module under `app/modules/` branches on an object id).

Two new objects shipped: `residential-osbb-a1` and `hospital-a1`.
`GET /api/v1/objects` now returns three entries. Full per-object
resources/equipment/consumers/ML-compatibility detail and the **3D group
↔ backend id/telemetry mapping table** (what `solar_panels`,
`generator`, `battery_room`, `water_tank`, `hvac`, `communication_unit`,
`service_core`, `pump_unit`, `elevator_core`, `medical_technical_unit`,
`main_entrance`, `emergency_entrance` map to, or honestly don't) live in
the new **`docs/OBJECT_MODEL_MAPPING.md`** — read that doc before wiring
the GLB models, not this section.

Quick facts you need right here:
- `object_id` ↔ `model_key` is a **frontend-local convention**, not a
  backend field: `school-a1` → `school`, `residential-osbb-a1` →
  `residential`, `hospital-a1` → `hospital`. Keep that mapping in your
  own registry (no backend schema change was made just to add a
  `model_key` field).
- Both new objects resolve the same physical roles school-a1 does (bus,
  battery, solar, water, heat, fuel, generator) — every chart/panel that
  already works for `school-a1` works unmodified for the other two; no
  per-object frontend branching should be needed beyond the `model_key`
  lookup above.
- `GET /simulation/ml/status.active_object_compatible` will be `true`
  for all three objects (structural check only). **Do not infer ML
  quality from that flag for the two new objects** — the trained model
  was only ever evaluated against `school-a1`; `docs/OBJECT_MODEL_MAPPING.md`
  §5 has the full caveat if you want to surface it in the UI (e.g. a
  tooltip distinguishing "model runs for this object" from "model was
  validated for this object").
- Real measured optimizer/forecast results differ *by object*, honestly:
  `school-a1` → `feasible`, `residential-osbb-a1` → `partial_solution`
  (a genuine capacity shortfall — your existing "show this honestly"
  handling for `partial_solution` already covers it), `hospital-a1` →
  `no_action_needed`. See `docs/MULTI_OBJECT_EXPERIMENTS.md` for the full
  numbers. None of this requires a frontend code change — it's the same
  `status` enum you already render.
- `communication_unit` (all three) and `medical_technical_unit` (hospital
  only) have **no backend telemetry at all** — no connectivity physics
  subsystem exists, and no fictitious channel was invented for either.
  Render those GLB groups as static geometry.

## Follow-up fixes from your B2 integration feedback (read this first)

Four fixes landed on top of the B3/B4 work below, directly from your
feedback. All four are **breaking shape changes** — update your client.

### F1. Telemetry timestamps — real vs. virtual time, finally separated

`TimeSeriesPoint` was `{ts, value}` where `ts` was documented as "Unix
epoch seconds" but was actually always simulated minutes (a pre-existing
mislabel, not something B3/B4 introduced). It is now:

```json
{
  "ts": 1734000120.0,
  "simulation_minute": 2.0,
  "value": 229.8,
  "created_at": "2026-12-12T10:00:03.142Z"
}
```

- **`ts`**: a real UNIX timestamp (seconds) for this sample's *virtual*
  instant — `run_started_at_unix + simulation_minute * 60`. It is anchored
  to when the current simulation run began, not to real "now".
- **`simulation_minute`**: minutes since the current run started — this
  is what the old (mislabeled) `ts` actually held. **If your charting
  code used `ts` as a minute offset, switch it to `simulation_minute`.**
  If it assumed `ts` was a real epoch second count, it was already wrong;
  it can now actually be used that way.
- **`created_at`**: the real wall-clock instant the sample was recorded —
  audit-only, never use it as a chart axis (stepping 100 times manually
  in under a second gives 100 nearly-identical `created_at` values, by
  design).

### F2. Event lifecycle — `active` → `acknowledged` → `resolved`

`EventJournalEntry.acknowledged: bool` is gone. There's now a `status`
field with three states:

```json
{
  "id": "e1...", "object_id": "school-a1", "simulation_run_id": "run-1...",
  "code": "grid.outage", "severity": "warning", "status": "active",
  "message": {"en": "External grid outage.", "uk": "Відключення зовнішньої мережі."},
  "params": {}, "raised_at": "2026-12-12T10:10:00Z",
  "acknowledged_at": null, "resolved_at": null
}
```

- **`active`**: the underlying condition is still present.
- **`acknowledged`**: an operator called `POST /events/{id}/acknowledge`
  (🔒 gated like other mutating endpoints) — **this does not resolve the
  event**. The condition can still be ongoing.
- **`resolved`**: the underlying condition actually cleared — the backend
  fills `resolved_at` automatically, on the exact same entry (never a
  second entry for the same occurrence). Terminal state.
- One journal entry per *occurrence*, not per simulation step: a grid
  outage lasting 460 simulated minutes produces exactly one
  `grid.outage` entry, `active` until it clears, then `resolved`.
- `POST /events/{id}/acknowledge` returns `404` for an unknown id **or**
  an already-`resolved` one (acknowledging a closed event isn't
  meaningful).

### F3. `ObjectDetail.alerts` / `GET /objects/{id}/alerts` are now real

Both used to always return `[]`. Both now return the object's real,
currently non-resolved events (`active` + `acknowledged`), built from the
same Event Journal `GET /events` reads — not a second, independently
maintained list. `ObjectSummary.alerts` (the integer count) is always
exactly `len(that same list)`.

`AlertItem`'s shape changed (`code`→`reason_code`, new `type`, new
`status` replacing the boolean, new `params`):

```json
{
  "id": "e1...", "object_id": "school-a1",
  "type": "grid",
  "reason_code": "grid.outage",
  "severity": "warning", "status": "active",
  "timestamp": "2026-12-12T10:10:00Z",
  "message": {"en": "...", "uk": "..."},
  "params": {},
  "acknowledged_at": null, "resolved_at": null
}
```

`type` is a coarse category (first dot-segment of `reason_code` — `grid`,
`battery`, `water`, `fuel`, `power`, `dep`, ...) for icon/grouping;
`reason_code` is the specific one, for i18n lookup same as elsewhere.

When no simulation is running for an object, `alerts` is `[]` — there is
no "current run" to report on; history stays reachable via `GET /events`.

### F4. `simulation_run_id` — every start (and reset) gets a fresh one

`SimulationStatus` gained `simulation_run_id` (`null` after `reset()`,
a fresh UUID-shaped string on every `start()` — never reused, even for
the same object/scenario run twice in a row). `EventJournalEntry` gained
the same field.

**What this changes for you:**
- `POST /simulation/reset` restores the static object state, zeroes
  virtual time, clears current telemetry, and makes `.../alerts` return
  `[]` again — but it **never deletes** the Event Journal's history.
- `GET /events?simulation_run_id=<id>` (`id` from `GET /simulation/status`)
  filters to one run; `GET /events?status=active` filters by lifecycle
  state; both compose. **Default UX we recommend**: show the current
  run's events by default (pass the current `simulation_run_id`), with an
  explicit toggle/filter to browse previous runs' history (omit the
  param, or pass an old id you've kept).

## Breaking changes from Phase B2 — update your client for these

### 1. `POST /api/v1/simulation/start` now requires `object_id`

```json
// before (B2)
{ "scenario_id": "extended-outage" }

// now (B3/B4)
{ "object_id": "school-a1", "scenario_id": "extended-outage", "speed_factor": 1.0 }
```
`speed_factor` is optional (default `1.0`) and is now **actually enforced** by the new auto-advance loop (see below) — in B2 it was accepted but ignored.

### 2. `autonomy_hours` semantics changed again

- Phase 0/B1: a fake constant `24.0`.
- Phase B2: always `null` (explicitly not faked, but not computed either).
- **Phase B3 (now)**: a *real* `Quantity | null` while a simulation is running — `null` means either no simulation is active, the object has nothing critical to protect, or the 48-hour live-view forecast horizon found no deficit within that window (not "not implemented" anymore). For a longer-horizon check, call `GET /simulation/forecast?horizon_minutes=...` directly.

### 3. `POST /api/v1/simulation/plan/save` body shape changed

`actions` was `list[object]` (arbitrary dicts) in B2. It is now
`list[DynamicPlanAction]` — see the schema below. Pydantic validates the
shape server-side; an old-style arbitrary dict will now be rejected
(`422`) unless it happens to match the new required fields.

### 4. `TimeSeriesPoint.ts` — now actually fixed, not just documented

Superseded by **F1 above**: `ts` is now a genuine real-time-anchored
value (`run_started_at_unix + simulation_minute*60`) and the old
minute-offset value moved to the new `simulation_minute` field. See F1
for the full shape and migration note.

### 5. `SimulationStatus` gained `auto_running`

Separate from `running` (scenario loaded, not finished/stopped/reset).
`auto_running` is whether the new background loop is currently advancing
sim time on its own.

## New endpoints (Phase B3/B4)

All read-only unless noted. Mutating ones (noted "🔒") are gated by
`X-Demo-Token` **only if** the backend has `SEAC_DEMO_TOKEN` set — ask the
operator running the demo whether it's configured; if not, the header is
simply ignored.

| Method | Path | Purpose |
|---|---|---|
| GET | `/simulation/scenarios` | List scenarios for a picker UI |
| 🔒 POST | `/simulation/pause` | Stop auto-advancing, keep the twin loaded |
| 🔒 POST | `/simulation/resume` | Start/continue auto-advancing an *existing* simulation (404→409 if none started) |
| 🔒 POST | `/simulation/speed` | `{"speed_factor": 60}` — live-update the auto-advance rate |
| GET | `/simulation/runtime-state` | Per-consumer served state + per-equipment service availability |
| GET | `/simulation/forecast` | Autonomy Forecast Engine result (see below) |
| GET | `/simulation/optimization/plan` | Resource Optimization Engine's chosen plan |
| GET | `/simulation/compare` | Strategy Comparison A/B/C — **slow, do not poll** (see below) |
| POST | `/simulation/plan/virtual-execute` | Apply a shed set to a copy of the twin, see the result, nothing changes live |
| 🔒 POST | `/events/{event_id}/acknowledge` | Operator action: active -> acknowledged (see F2 above) |
| GET | `/simulation/ml/status` | **New in Phase B6.** ML model status/version/threshold/current score/history/evaluation metrics/dataset info — see the dedicated section below |

### `GET /simulation/forecast?horizon_minutes=10080`

Independent forward simulation of the *active* twin — never mutates it.
`horizon_minutes` optional, default 7 days, server-clamped to ≤14 days.

```json
{
  "object_id": "school-a1",
  "scenario_id": "prolonged-outage",
  "computed_at_sim_time": 20.0,
  "metrics": {
    "horizon_minutes": 4320,
    "steps_run": 4300,
    "power": { "applicable": true, "hours": 42.63, "horizon_exceeded": false },
    "water_reserve": { "applicable": true, "hours": null, "horizon_exceeded": true },
    "water_availability": { "applicable": true, "hours": null, "horizon_exceeded": true },
    "thermal": { "applicable": true, "hours": null, "horizon_exceeded": true },
    "fuel": { "applicable": true, "hours": 42.63, "horizon_exceeded": false },
    "connectivity": { "applicable": false, "hours": null, "horizon_exceeded": false },
    "overall": { "applicable": true, "hours": 42.63, "horizon_exceeded": false },
    "limiting_factor": "fuel",
    "unserved_critical_kwh": 0.0,
    "unserved_noncritical_kwh": 0.0,
    "min_indoor_temp_c": 19.99,
    "final_battery_energy_kwh": 20.0,
    "final_water_volume_l": 4999.4,
    "final_fuel_l": 80.0,
    "shed_consumer_count": 0,
    "switch_count": 3,
    "compute_seconds": 0.38
  }
}
```

Field notes:
- **`applicable: false`** means the object has no such subsystem at all (e.g. `connectivity` — no model exists yet for any object). This is different from `hours: null, horizon_exceeded: true`, which means the subsystem exists but nothing crossed its threshold within the horizon.
- **`water_reserve` is an early warning**, not counted toward `overall` — it means the tank *level* crossed its configured `reserve_level`, not that water became unavailable (that's `water_availability`, which tracks the pump actually losing power).
- **`overall`/`limiting_factor`**: `overall` = min(`power`, `water_availability`, `thermal`, `fuel`); `limiting_factor` names which one. `power` here specifically means "a critical consumer went unserved," which already captures a critical consumer losing water too (most critical consumers in the demo fixture draw both electricity and water).
- 409 if no simulation is active.

### `GET /simulation/optimization/plan?target_horizon_minutes=4320`

```json
{
  "object_id": "school-a1",
  "scenario_id": "prolonged-outage",
  "status": "feasible",
  "target_horizon_minutes": 4320,
  "search_method": "brute_force",
  "candidates_evaluated": 32,
  "compute_seconds": 14.2,
  "actions": [
    {
      "consumer_id": "admin-it",
      "action": "shed",
      "planned_sim_time": 20.0,
      "priority": "deferrable",
      "reason_code": "optimizer.shed_to_extend_critical_autonomy",
      "reason_params": { "status": "feasible", "target_horizon_minutes": 4320, "limiting_factor": "" },
      "estimated_power_saving_kw": 4.0,
      "estimated_resource_effect": "extends overall critical-service autonomy toward 72.0h",
      "safety_constraints": ["never-critical", "respects-reserve-level"]
    },
    { "consumer_id": "classrooms", "action": "shed", "...": "..." },
    { "consumer_id": "cafeteria", "action": "restore", "...": "not part of the chosen plan" },
    { "consumer_id": "elevator", "action": "restore", "...": "..." },
    { "consumer_id": "heating", "action": "restore", "...": "..." }
  ],
  "resulting_metrics": { "...": "same shape as ForecastMetrics above" }
}
```

- `status`: `feasible` (target met), `partial_solution` (best found, target NOT met — show this honestly, don't claim success), `infeasible` (nothing sheddable could help), `no_action_needed` (already fine without any plan).
- `reason_code`/`reason_params` are structured, not pre-rendered text — translate `reason_code` client-side (e.g. `optimizer.shed_to_extend_critical_autonomy` → "Shed to extend critical-service autonomy" / "Відключено для продовження автономності критичних послуг"), interpolating `reason_params` as needed. Add these two codes to your i18n tables now (`optimizer.shed_to_extend_critical_autonomy`, `optimizer.no_shed_needed`); more will follow as B4 continues.
- **Every sheddable consumer appears in `actions`**, either `"shed"` or `"restore"` (meaning "no change needed") — render the full list, not just the shed ones, so the operator sees the complete picture.
- This endpoint can take several seconds for a complex object (32 candidates × a multi-day simulation each) — show a loading state, don't block the UI thread assumption.

### `GET /simulation/compare?target_horizon_minutes=4320`

Same shape as the plan endpoint but returns all three strategies (`A`,
`B`, `C`) side by side — see `docs/EXPERIMENT_RESULTS.md` for a full
worked example with real numbers. **This is the slowest endpoint in the
API** (16+ seconds observed for the demo fixture) — call it only on an
explicit "Compare Strategies" user action, never on a timer/poll.

### `POST /simulation/plan/virtual-execute`

```json
// request
{ "shed_consumer_ids": ["admin-it", "classrooms"], "horizon_minutes": 4320 }
// response: same ForecastMetrics-shaped "metrics" as above, plus the ids echoed back
```
`422` if `shed_consumer_ids` includes a critical consumer — this is refused server-side (S-2), not just hidden in the UI.

### `GET /simulation/runtime-state`

```json
{
  "object_id": "school-a1",
  "scenario_id": "prolonged-outage",
  "sim_time_minutes": 20.0,
  "consumers": [
    { "consumer_id": "life-safety", "name": {"en": "Life Safety Systems", "uk": "..."}, "priority": "critical", "sheddable": false, "served": true, "unserved_reason": null },
    { "consumer_id": "admin-it", "...": "...", "served": false, "unserved_reason": "plan_shed" }
  ],
  "services": { "borehole-pump": true, "elevator-1": false, "generator-dg1": true }
}
```
`unserved_reason` is one of `null`, `"insufficient_supply"` (physically couldn't be served) or `"plan_shed"` (proactively shed by a plan via `/plan/virtual-execute` — never happens on the live twin itself, only relevant if you later wire a "confirm and apply" feature; today confirming a plan only journals it, per S-4). 409 if no simulation is active.

## Auto-advance loop (Phase B4, section 8)

- `POST /simulation/start` does **not** start it — you still get the old manual-stepping behavior by default.
- `POST /simulation/resume` starts/continues it; `POST /simulation/pause` stops it without discarding the twin; `POST /simulation/stop` and `POST /simulation/reset` also stop it (reset also discards the twin).
- `POST /simulation/speed {"speed_factor": N}` changes the rate live. **Confirmed semantics (B5/B6 — this supersedes any earlier, confusingly-worded version of this paragraph):** `speed_factor` is a dimensionless multiplier of virtual time over real time. `×1` = real time (1 simulated minute takes 1 real minute). `×60` = one simulated minute per one real second. `×120` = two simulated minutes per one real second. In general, for a scenario whose `step_seconds` is `S`, the real time between auto-advance steps is:
  ```
  real_interval_seconds = (S / 60) * (60 / speed_factor) = S / speed_factor
  ```
  Every shipped scenario uses `step_seconds: 60` (one step = one simulated minute), so this reduces to the simple form `real_interval_seconds = 60 / speed_factor`. Concretely: `speed_factor: 60` → one step every real second; `speed_factor: 360` → one step every ≈0.167 real seconds (supported for fast demo playback — see `docs/BACKEND_STATUS.md`'s B5/B6 section for the measured step rate and the floor that bounds how high this can practically go). This was already the implemented behavior (`app/simulator.py::_auto_loop`'s `interval = step_seconds / speed_factor`, floored at `MIN_AUTO_INTERVAL_S`) — only this document's wording was unclear.
- Manual `POST /simulation/step` still works at any time, auto-running or not — useful for "step through" demo control alongside a paused auto-loop.
- Poll `GET /simulation/status` for `auto_running`/`sim_time` to drive a live-updating UI; it's cheap (no forecast computation).

## Security

Every **mutating** `/simulation/*` endpoint (`start`, `stop`, `pause`,
`resume`, `speed`, `step`, `reset`, `plan/save`) requires the
`X-Demo-Token` header to match the server's `SEAC_DEMO_TOKEN` environment
variable — **only if that variable is set**. For local dev with it unset,
no header is needed (today's default). Read-only endpoints never require
it. If the operator enables it for a demo, the frontend needs a way to
collect and attach that header — a simple config field, not baked into
the bundle.

## Units reference (unchanged fields omitted)

| Field | Unit |
|---|---|
| `*_kwh` | kilowatt-hours (energy) |
| `*_kw` | kilowatts (power) |
| `*_l` | liters |
| `*_c` | °C |
| `*_percent` | 0–100 |
| `sim_time`, `sim_time_minutes`, `*_minutes`, `TimeSeriesPoint.simulation_minute` | simulated minutes from scenario start |
| `TimeSeriesPoint.ts` | real UNIX seconds, anchored to the run's start — see F1 |
| `real_time`, `compute_seconds`, `created_at` | wall-clock (real) seconds/timestamp |
| `horizon_minutes`, `*.hours` in forecast metrics | the `hours` field is **hours**, everything else with "minutes" in its name is minutes — don't mix them up in the same screen |

## Still unimplemented / explicitly `null`-by-design

- `connectivity` autonomy: always `applicable: false` — no connectivity physics model exists (would need a dedicated subsystem, candidate for a future phase).
- SQLite persistence for the journal/timeseries — still in-memory; restarting the backend process clears history.

## Phase B5/B6 — Rule-Based Anomaly Detector & Isolation Forest ML detector

### Anomaly events — same `AlertItem`/`EventJournalEntry` you already use

No new model, no new shape. Rule-based findings
(`app/modules/anomaly_rules.py`) and the ML detector's findings both
flow through the exact same Event Journal → `AlertItem` path every
physics event already uses — `GET /events`, `GET /objects/{id}/alerts`,
`ObjectDetail.alerts`. `AlertItem.type` is now also seen with the value
`"anomaly"` (the first dot-segment of a `reason_code` like
`anomaly.voltage_sag` or `anomaly.ml_detected`). Full code list and the
warning/critical severity policy: `docs/ANOMALY_RULES.md`. These codes
need EN/UK i18n entries added to your translation tables (same
`reason_code` → text pattern as everything else): `anomaly.voltage_sag`,
`anomaly.voltage_surge`, `anomaly.load_abnormal`,
`anomaly.battery_soc_low`, `anomaly.battery_overheat`,
`anomaly.water_level_low`, `anomaly.fuel_level_low`,
`anomaly.indoor_temp_out_of_range`, `anomaly.sensor_out_of_range`,
`anomaly.resource_critical_reserve`, `anomaly.ml_detected`.

Example (`GET /api/v1/events`):
```json
{
  "id": "e42...", "object_id": "school-a1", "simulation_run_id": "run-9...",
  "code": "anomaly.voltage_sag", "severity": "warning", "status": "active",
  "message": {"en": "Sensor reading below its normal voltage range (possible voltage sag).",
              "uk": "Показання датчика нижче норми напруги (можливий провал напруги)."},
  "params": {"sensor_id": "sens-grid-voltage", "quantity": "electricity.voltage", "value": 180.4,
             "normal_min": 207, "normal_max": 253},
  "raised_at": "2026-12-12T10:10:00Z", "acknowledged_at": null, "resolved_at": null
}
```
ML-detected example — note `severity` is always `info`, never higher (S-3):
```json
{
  "code": "anomaly.ml_detected", "severity": "info", "status": "active",
  "params": {"score": 0.6123, "threshold": 0.5479}
}
```

### `ml_anomaly_score` — a new telemetry channel, not a new endpoint

Once a trained model is loaded server-side, every live step's telemetry
sample gains an `ml_anomaly_score` value — it shows up automatically as
one more channel from the **existing** `GET /objects/{id}/timeseries`
endpoint (`resource_id: "ml_anomaly_score"`, `unit: "score"`), exactly
like `voltage_v` or `battery_soc_percent` already do. **Higher = more
anomalous** — this is NOT a probability of failure, it's an unsupervised
outlier score (see `docs/ML_MODEL.md`). If no model is trained yet, this
channel simply never appears — don't assume it's always present.

`generator_power_kw` is also a new telemetry channel (was computed
internally but not exposed before this phase) — purely additive.

### `GET /simulation/ml/status` — the one new endpoint this phase adds

Read-only, no `X-Demo-Token`, never 404s.

```json
{
  "status": "ready",
  "load_error": null,
  "version": "b6-v1",
  "trained_at": "2026-12-12T08:22:36.934242+00:00",
  "feature_names": ["voltage_norm", "current_norm", "load_norm", "generation_norm",
    "battery_power_norm", "battery_soc_percent", "battery_temperature_c",
    "battery_temp_rate_c_per_min", "voltage_rate_norm_per_min", "load_rate_norm_per_min",
    "indoor_temperature_c", "water_flow_norm_per_min"],
  "threshold": 0.5479,
  "training_dataset": {
    "object_config": "school-a1", "generator_rng_seed": 20261213,
    "num_normal_runs": 120, "steps_per_run": 250,
    "n_train": 21000, "n_val": 4500, "n_test": 4500,
    "n_scenario_anomalous": 2372, "n_synthetic_combination_anomalous": 8,
    "split_method": "by independent run (train/val/test runs never share rows)",
    "generation_seconds": 11.73,
    "note": "All data is synthetic ... (see docs/ML_EVALUATION.md)."
  },
  "evaluation": {
    "isolation_forest": { "precision": 0.668, "recall": 0.437, "f1": 0.528,
      "false_positive_rate": 0.115, "confusion_matrix": {"tp": 1040, "fp": 516, "tn": 3984, "fn": 1340},
      "n_normal": 4500, "n_anomalous": 2380, "inference_seconds_per_sample": 0.0000245 },
    "isolation_forest_scenario_fault_only": { "...": "..." },
    "isolation_forest_synthetic_combination_only": { "recall": 1.0, "...": "..." },
    "rule_based_comparison": { "precision": 1.0, "recall": 0.986, "f1": 0.993, "...": "..." },
    "target_val_fpr": 0.02,
    "train_seconds": 0.614
  },
  "active_object_id": "school-a1",
  "active_object_compatible": true,
  "current_score": 0.21,
  "current_is_anomaly": false,
  "score_history": [{"ts_minute": 12.0, "score": 0.21, "is_anomaly": false}]
}
```

If no model has been trained yet (run
`backend/scripts/train_anomaly_detector.py` once): `status` is
`"not_trained"`, `load_error` explains why, `version`/`threshold`/
`training_dataset`/`evaluation` are all `null`, and `score_history` is
`[]` — this is a normal, expected state, not an error condition. The
rule-based detector keeps producing real events regardless.

### Confirmed `speed_factor` semantics (no code change — docs were unclear)

See the "Auto-advance loop" section above, now rewritten: `x1` = real
time, `x60` = 1 simulated minute/real second, `x120` = 2 simulated
minutes/real second, general formula `real_interval_seconds =
step_seconds / speed_factor`. `x360` (fast demo) works and does not
drop steps — it only ever runs slower than the nominal rate if the
machine is under load, never faster and never by skipping a step.
