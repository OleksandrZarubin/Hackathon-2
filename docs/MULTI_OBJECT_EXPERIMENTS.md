# Multi-Object Experiments — Final Backend Release

> Every number below came from actually running
> `app.modules.strategies.compare_strategies()` / `app.modules.optimizer.find_plan()`
> against the real physics engine (`app/modules/digital_twin.py`), on
> 2026-12-13, for all three objects currently shipped in
> `configs/objects/`. Nothing here is hand-written or adjusted to make
> any object or strategy look better — see §4 for the one case where the
> optimizer does **not** reach its target, reported as such.

## 0. Smoke test — all three objects × all four scenarios

Before any optimization experiment, each object was run start-to-finish
through all four scenarios (`normal-day`, `voltage-sag`,
`extended-outage`, `prolonged-outage`), checking for negative stocks and
re-run for determinism:

| Object | normal-day | voltage-sag | extended-outage | prolonged-outage | Determinism |
|---|---|---|---|---|---|
| `school-a1` | OK, no negative stock | OK | OK | OK (generator stalls at fuel reserve, 80 L) | ✅ identical on re-run |
| `residential-osbb-a1` | OK | OK | OK | OK (generator stalls at fuel reserve, 40 L) | ✅ identical on re-run |
| `hospital-a1` | OK | OK | OK | OK (generator **never stalls** — ends with 352 L of 300 L reserve) | ✅ identical on re-run |

No resource ever went negative for any object/scenario combination; a
fresh `DigitalTwin` for the same config/scenario always starts from the
same state (reset never mutates the on-disk config, `app/modules/state.py`).

## 1. Setup (same for all three objects)

- Scenario: `prolonged-outage` (grid outage from minute 10 to minute
  4310, scenario duration 4320 minutes / 72h) — **the existing scenario
  file, unmodified**. No object's resources/capacities were altered to
  manufacture a shortage or a success; only the object's own declared
  equipment/consumers determine the outcome.
- `target_horizon_minutes` = 4320 (cover the whole outage), `forecast_horizon_minutes` = 4320.
- Same initial state, RNG seed (`seed: 7`, from the scenario file) and
  step schedule for all three strategies per object — each evaluated via
  `DigitalTwin.fork()` of the same starting twin.
- Reproduced with the exact method `docs/EXPERIMENT_RESULTS.md` §"Reproducing this" already documents, substituting the object id.

## 2. School A1 (`school-a1`) — reproduced, unchanged

This is the same experiment `docs/EXPERIMENT_RESULTS.md` already
reports, re-run here only to confirm the two new object configs did not
regress the existing one. **Byte-for-byte reproduction** of the prior
measured numbers:

| Metric | A — no action | B — simple priority shed | C — optimizer |
|---|---|---|---|
| Consumers shed | none | `admin-it`, `cafeteria`, `elevator` | `admin-it`, `classrooms` |
| Overall autonomy | 42.67 h (fuel-limited) | ≥72 h | ≥72 h |
| Unserved critical energy | 80.21 kWh | 0 kWh | 0 kWh |
| Unserved non-critical energy | 932.3 kWh | 1728.2 kWh | 1152.25 kWh |
| Optimizer status | — | — | **feasible** (32 candidates, brute force) |

No regression: identical to the numbers already published.

## 3. Residential/OSBB A1 (`residential-osbb-a1`) — honest partial failure

| Metric | A — no action | B — simple priority shed | C — optimizer |
|---|---|---|---|
| Consumers shed | none | `admin-office`, `common-lighting`, `elevators`, `heating` (4) | `admin-office`, `common-lighting`, `elevators` (3) |
| Overall autonomy | 22.33 h (fuel-limited) | 29.97 h (fuel-limited) | 29.97 h (fuel-limited) |
| Unserved critical energy | **120.52 kWh** | **86.17 kWh** | **86.17 kWh** |
| Unserved non-critical energy | 1508.68 kWh | 1617.60 kWh | 1617.60 kWh |
| Final fuel remaining | 40.0 L (generator stalled, reserve) | 40.0 L (stalled) | 40.0 L (stalled) |
| Final battery energy | 10.0 kWh (at reserve) | 10.0 kWh (at reserve) | 10.0 kWh (at reserve) |
| Switch count | 62 | 20 | 19 |
| Candidates evaluated / method | — | fixed rule | 16, brute force |
| Compute time | 0.36 s | 0.36 s | 9.0 s (3-object batch total) |
| **Optimizer status** | — | — | **`partial_solution`** — target (72h, zero critical unserved) **not met** |

### What this honestly shows

1. **Even the best possible shed set cannot reach the 72h target.**
   `household-load` (18 kW, the dominant electrical draw) is `priority:
   normal` but **not sheddable** — the OSBB has no real mechanism to cut
   individual apartments' circuits — so it keeps drawing generator fuel
   for the entire outage regardless of what the optimizer sheds. The
   non-sheddable critical+normal floor (`life-safety` 1.5 kW +
   `water-supply` 3.0 kW + `household-load` 18 kW = 22.5 kW) alone,
   at the generator's `0.30 L/kWh` consumption rate, exhausts the
   (250 L, 40 L reserve) fuel tank's usable 210 L in **≈31.1 hours**
   even with every sheddable consumer shed from minute zero — well short
   of 72h. This is a genuine capacity shortfall of the configured
   generator+fuel reserve relative to this object's own non-sheddable
   load, not an optimizer bug.
2. **The optimizer still does its job honestly within that limit**: C
   matches B's best autonomy (29.97h) while shedding one fewer consumer
   (`heating` stays on) and leaving slightly more switches avoided (19 vs
   20) — i.e. it still minimizes collateral damage *given* the
   unreachable target, it just does not claim success it cannot deliver.
   `GET /simulation/optimization/plan` reports `status: "partial_solution"`
   for this object/scenario/target combination — exactly the status this
   case exists for, and the frontend's existing "show this honestly,
   don't claim success" handling (confirmed already implemented per
   `docs/FRONTEND_API_HANDOFF.md`) requires no backend-side workaround.
3. **This is a legitimate design finding, not a bug to silently fix
   before the demo.** A real OSBB facing this exact generator/fuel
   choice would face the same shortfall — the honest result is the
   product working as intended (S-4/S-5: never pretend a plan meets an
   unreachable target). If a future session wants residential to meet a
   72h target, the fix is a larger fuel tank or generator in the config
   — **not** a code change to the optimizer, and not done in this
   release per the brief's own instruction not to tune parameters purely
   for a flattering result.

## 4. Hospital A1 (`hospital-a1`) — adequate margin, not unlimited autonomy

| Metric | A — no action | B — simple priority shed | C — optimizer |
|---|---|---|---|
| Consumers shed | none | none | none |
| Overall autonomy | beyond 72h horizon (not exceeded within it) | same | same |
| Unserved critical energy | 0.00 kWh | 0.00 kWh | 0.00 kWh |
| Unserved non-critical energy | 0.20 kWh (brief generator-startup transient) | 0.20 kWh | 0.20 kWh |
| Final fuel remaining | **352.2 L** (of 2000 L capacity, 300 L reserve) | 352.2 L | 352.2 L |
| Final battery energy | 36.0 kWh (at reserve) | 36.0 kWh | 36.0 kWh |
| Switch count | 4 | 4 | 4 |
| **Optimizer status** | — | — | **`no_action_needed`** |

### What this honestly shows

1. **The hospital's generator (100 kW) and fuel reserve (2000 L) are
   sized with margin above its total critical load (53.5 kW)** — the
   full 72h `prolonged-outage` scenario is survived **without shedding
   anything at all**, critical or otherwise. The near-zero (0.20 kWh)
   non-critical deficit is a real, measured generator-startup transient
   (the few seconds before the generator reaches full output after the
   grid drops), not a fabricated zero.
2. **This is not evidence of unlimited autonomy.** `overall.horizon_exceeded:
   true` / `hours: null` means precisely "no deficit was found within the
   4320-minute horizon this scenario's own outage event lasts" — it does
   **not** mean the object can run forever. The outage event in
   `prolonged-outage.json` itself ends at minute 4310 (`duration_minutes:
   4300`), so grid power returns before any longer deficit could ever be
   observed with this scenario; probing further would need a longer-duration
   scenario, which was not created for this release (per the brief's
   scope limits). The one honest, measured fact available is: **352.2 L
   of fuel remained at the 72h mark** — a real, finite, shrinking margin,
   not an "infinite" one.
3. **No action was needed, so none was taken** — `optimizer.find_plan()`
   correctly short-circuits to `no_action_needed` (1 candidate evaluated,
   the baseline trace itself) rather than searching for sheds that would
   provide no benefit. Strategies B and C both agree with A here because
   there is genuinely nothing to improve — not because the comparison
   was skipped.
4. **Critical loads are structurally protected regardless of outcome**:
   `medical-critical`, `critical-lighting`, `ventilation-critical`,
   `water-supply` are all `priority: critical` / `sheddable: false`
   (enforced by the same three independent layers as every other
   object — Pydantic validator, optimizer search space, digital twin's
   own defensive re-check). Even in a scenario adverse enough to exhaust
   the hospital's fuel (not exercised by the current scenario set), the
   system would report critical consumers going unserved honestly
   (`power.critical_consumer_unserved`, `unserved_critical_kwh > 0`) —
   it does not and cannot guarantee indefinite critical service past
   physical resource exhaustion, per the brief's explicit instruction.

## 5. Cross-object summary

| | School A1 | Residential OSBB A1 | Hospital A1 |
|---|---|---|---|
| Optimizer status (72h target) | `feasible` | `partial_solution` | `no_action_needed` |
| Critical energy ever unserved (best strategy) | 0 kWh | **86.17 kWh** | 0 kWh |
| Limiting resource | fuel | fuel | none found within horizon |
| Candidates evaluated | 32 (brute force) | 16 (brute force) | 1 (short-circuit) |

The three objects produce three genuinely different, honestly-measured
outcomes from the same unmodified optimization engine — this is the
intended demonstration that the computational core is not tuned to any
one object's shape (`docs/OBJECT_MODEL_MAPPING.md` §5, ADR-001), and that
the system reports a real capacity shortfall (residential) exactly as
readily as a comfortable margin (hospital) or a solvable deficit
(school).

## 6. Recommended demo scenario

**School A1 on `prolonged-outage`** remains the most complete,
reproducible demo: it is the only one of the three where the optimizer
has a real deficit to close *and* actually closes it (`feasible`),
giving a clean before/after story (A fails → C fixes it with less
collateral than B). Suggested secondary beat: switch to **Residential
OSBB A1** on the same scenario to show the honest `partial_solution`
case — the operator sees the optimizer still minimizing harm instead of
silently failing or falsely claiming success. **Hospital A1** is best
shown as the "resilience" story — point at the autonomy forecast panel
showing `horizon_exceeded: true` for a critical-infrastructure object,
explicitly narrated as "adequate margin for this scenario," not
"infinite autonomy."

## 7. Reproducing this

```bash
cd backend
.venv/Scripts/python.exe -c "
import json
from pathlib import Path
from app.models.object_config import ObjectConfig
from app.scenarios import scenario_registry
from app.modules.digital_twin import DigitalTwin
from app.modules.strategies import compare_strategies

for fname, obj_id in [
    ('demo_school_a1.json', 'school-a1'),
    ('residential_osbb_a1.json', 'residential-osbb-a1'),
    ('hospital_a1.json', 'hospital-a1'),
]:
    cfg = ObjectConfig.model_validate(json.loads(Path('../configs/objects/' + fname).read_text(encoding='utf-8')))
    scenario_registry.load()
    twin = DigitalTwin(cfg, scenario_registry.get('prolonged-outage'))
    result = compare_strategies(twin, target_horizon_minutes=4320, forecast_horizon_minutes=4320)
    print(obj_id)
    for o in result.outcomes:
        print(' ', o.strategy, sorted(o.shed), o.trace.overall, o.trace.unserved_critical_kwh)
"
```

Or via the running API, for each object:
`POST /api/v1/simulation/start {"object_id": "<id>", "scenario_id": "prolonged-outage"}`
then `GET /api/v1/simulation/compare?target_horizon_minutes=4320`.
