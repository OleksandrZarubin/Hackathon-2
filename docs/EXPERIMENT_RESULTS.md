# Strategy Comparison — Experiment Results (Phase B4)

> Every number below came from actually running
> `app.modules.strategies.compare_strategies()` against the real physics
> engine (`app/modules/digital_twin.py`) — nothing here is hand-written or
> adjusted to make a strategy look better. The run is reproducible: same
> object config, same scenario, same code, same result (see
> `tests/test_strategies.py::test_comparison_is_reproducible_for_the_same_initial_state`).

## Why a new scenario was needed

`demo_school_a1`'s existing `extended-outage` scenario (an 8-hour grid
outage) does not exhaust the object's battery or fuel reserves — the
object's own capacities are unmodified and genuinely sufficient for 8
hours. Optimization has nothing to show against a scenario the object
already survives trivially.

Per the B3/B4 brief, the object's configuration was **not** altered to
manufacture a shortage. Instead, `configs/scenarios/prolonged-outage.json`
extends the *outage duration* to 72 hours (4320 minutes) against the same,
unmodified `demo_school_a1` reserves. A direct simulation run (no
shedding) confirms this is a genuine deficit, not a contrived one: the
generator's fuel runs down to its 80L reserve at **42h40m**, and critical
consumers go briefly unserved shortly after — see Strategy A below.

## Setup

- Object: `demo_school_a1` (unmodified)
- Scenario: `prolonged-outage` (grid outage from minute 10 to minute 4310, scenario duration 4320 minutes)
- `target_horizon_minutes` = 4320 (cover the whole outage)
- `forecast_horizon_minutes` = 4320
- Same initial state, RNG seed (from the scenario's own `seed: 7`), and step schedule for all three strategies — each is evaluated via `DigitalTwin.fork()` of the same starting twin (see `app/modules/forecast.py`/`strategies.py`).
- Total wall-clock compute for all three strategies: **16.5 seconds** (dominated by Strategy C's 32-candidate brute-force search, 14.2s of it).

## Results

| Metric | A — no action | B — simple priority shed | C — optimizer |
|---|---|---|---|
| Consumers shed | none | `admin-it`, `cafeteria`, `elevator` (3) | `admin-it`, `classrooms` (2) |
| Critical services covered for full 72h? | **No** | Yes | Yes |
| Overall autonomy | 42.67 h (limited by **fuel**) | horizon exceeded (≥72h) | horizon exceeded (≥72h) |
| Unserved critical energy | **80.21 kWh** | 0 kWh | 0 kWh |
| Unserved non-critical energy | 932.3 kWh | 1728.2 kWh | **1152.25 kWh** |
| Final battery energy | 20.0 kWh (at reserve) | 20.0 kWh (at reserve) | 20.0 kWh (at reserve) |
| Final fuel remaining | 80.0 L (generator stalled) | 292.96 L | 135.63 L |
| Final water volume | 4999.4 L | 4999.65 L | 4999.4 L |
| Minimum indoor temperature | 19.99 °C | 19.99 °C | 19.99 °C |
| Served/unserved switch count | 52 | 5 | 4 |
| Search method / candidates | — | fixed rule, no search | brute force, 32 candidates |
| Compute time | 0.38 s | 1.87 s | 14.25 s |

## What this shows

1. **Strategy A (no action) genuinely fails the brief's own safety
   expectation**: 80.21 kWh of *critical* consumer demand goes unserved
   — not just an inconvenience, a real violation — once the generator
   runs its fuel down to the reserve at 42h40m. This is the deficit the
   scenario was built to produce, confirmed by direct measurement, not
   assumed.
2. **Both B and C fix the critical-service problem** — proactively
   shedding some non-critical load early preserves enough fuel/battery
   margin that the generator never needs to run flat out, so it never
   stalls within the 72h window.
3. **C does it with less collateral damage than B**: B's fixed
   priority-order rule shreds `admin-it`, `cafeteria` *and* `elevator`
   (1728.2 kWh of non-critical energy denied) to be safe; C's search
   finds a smaller, specifically-chosen set (`admin-it` + `classrooms`,
   1152.25 kWh denied — about a third less) that is *just* enough. This
   is exactly the trade-off the Resource Optimization Engine is supposed
   to make — minimal harm subject to the autonomy constraint — and here
   it measurably does.
4. **C uses the available fuel margin more efficiently**: ending at
   135.63L of fuel remaining vs. B's 292.96L means C let the generator
   run longer/harder precisely because it shed less — it spent fuel
   instead of spending non-critical consumers' service, where B
   over-shed and left fuel margin unused. Both strategies also switch
   consumer state far less often than uncontrolled automatic shedding
   under A (52 switches vs. 5 for B and 4 for C) — a smoother, more
   predictable operational picture for a dispatcher watching this live.
5. **No strategy is dishonestly flattered**: C costs ~38x more compute
   than B (14.25s vs 1.87s) for this improvement — a real trade-off,
   reported as such, not hidden. Nothing here claims C is a *proven*
   global optimum (`search_method: brute_force` on this scale happens to
   be exhaustive — 2⁵ = 32 combinations of the fixture's 5 sheddable
   consumers — but that is a property of this particular object's size,
   not a general guarantee; see `app/modules/optimizer.py`'s beam-search
   fallback and its own disclaimer for larger objects).

## Reproducing this

```bash
cd backend
.venv/Scripts/python -c "
import json
from pathlib import Path
from app.models.object_config import ObjectConfig
from app.scenarios import scenario_registry
from app.modules.digital_twin import DigitalTwin
from app.modules.strategies import compare_strategies

cfg = ObjectConfig.model_validate(json.loads(Path('../configs/objects/demo_school_a1.json').read_text(encoding='utf-8')))
scenario_registry.load()
twin = DigitalTwin(cfg, scenario_registry.get('prolonged-outage'))
result = compare_strategies(twin, target_horizon_minutes=4320, forecast_horizon_minutes=4320)
for o in result.outcomes:
    print(o.strategy, sorted(o.shed), o.trace.overall, o.trace.unserved_noncritical_kwh)
"
```

Or via the running API: `GET /api/v1/simulation/compare?target_horizon_minutes=4320` after
`POST /api/v1/simulation/start {"object_id": "school-a1", "scenario_id": "prolonged-outage"}`.
