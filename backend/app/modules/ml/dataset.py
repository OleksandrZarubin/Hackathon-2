"""Reproducible synthetic telemetry dataset generation (Phase B6).

Pure functions, no I/O (see `app/modules/ml/__init__.py`'s package
docstring for the S-3/ADR-003 decoupling rule this follows). Every
randomized choice below is drawn from one `numpy.random.Generator` seeded
by the caller, so a fixed `rng_seed` always reproduces byte-identical
runs — this is `tests/test_ml.py::test_dataset_generation_is_reproducible`'s
exact claim, not just a hope.

## Normal-day variety (`generate_normal_runs`)

Each "run" is an independent `DigitalTwin` instance (never the live
simulation — see `DigitalTwin.fork()`'s own docstring for the same
isolation principle applied here) over an ad hoc, event-free `Scenario`,
varied across these axes per the brief's list:

- **Time of day** — a random 0..1439-minute warm-up is stepped (and
  discarded) before recording, since `solar.py`/`climate.py` are pure
  functions of `sim_time_minutes % 1440`.
- **Initial reserves** — battery/water/fuel `initial_level` are each
  redrawn within a documented band above their own `reserve_level`
  (`_perturb_initial_reserves`) — never below it, since a run that starts
  already past its own reserve threshold would not be "normal" telemetry.
- **Load** — a random subset of sheddable, non-critical consumers is
  proactively shed for the whole run (`_random_shed_subset`), using the
  exact same `ObjectRuntimeState.externally_shed` mechanism
  `optimizer.py`/`strategies.py` already use — not a second ad hoc lever.
- **Noise** — each run gets its own scenario `seed`, which drives the
  digital twin's existing seeded telemetry jitter (`digital_twin.py`'s
  `_jitter`).

No scenario fault events are ever injected here — this is "normal
operation" data by construction, not merely by the absence of a label.

## Anomalous evaluation data (`generate_anomalous_scenario_rows`,
`synthetic_combination_anomalies`)

Two deliberately distinct sources, both clearly labeled as such wherever
they're reported (see `docs/ML_EVALUATION.md`) — neither is pretended to
be "real" data:

1. **Scenario-fault rows** — real `DigitalTwin` runs with actual fault
   events injected (a long grid outage; a grid outage plus a forced
   generator failure), sliced to the portion of the run where a genuine
   service deficit has already been measured (not merely "a fault
   exists" — see the slicing comment in `generate_anomalous_scenario_rows`).
2. **Synthetic combination vectors** — hand-written feature vectors in
   `synthetic_combination_anomalies()`, each one deliberately keeping
   every individual value inside its own normal-ish range while making
   the *combination* physically incoherent (the brief's explicit request
   for "individually normal, jointly abnormal" test cases — exactly what
   a per-sensor rule-based detector cannot catch, and the reason a
   multivariate model earns its place next to the rule-based detector at
   all). These are NOT sampled from the physics engine; they exist only
   to probe whether the fitted model's multivariate structure, not just
   univariate ranges, drives its score.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from ...models.common import LocalizedText, Priority
from ...models.object_config import ObjectConfig
from ...models.scenario import Scenario, ScenarioEvent
from ..digital_twin import DigitalTwin
from ..roles import ObjectRoles
from .features import ObjectNormalizers, build_normalizers, extract_features

_WARMUP_MAX_MINUTES = 1439  # one full day-of-week-independent cycle (solar/climate repeat every 1440 min)

# (role attribute, (min_fraction_above_reserve, max_fraction_of_capacity))
_RESERVE_PERTURBATION_BOUNDS: dict[str, tuple[float, float]] = {
    "battery_resource_id": (0.5, 0.95),
    "water_resource_id": (0.4, 0.95),
    "fuel_resource_id": (0.4, 0.95),
}


def _perturb_initial_reserves(cfg: ObjectConfig, roles: ObjectRoles, rng: np.random.Generator) -> ObjectConfig:
    cfg2 = cfg.model_copy(deep=True)
    role_resource_ids = {getattr(roles, role) for role in _RESERVE_PERTURBATION_BOUNDS}
    for r in cfg2.resources:
        if r.id not in role_resource_ids or r.capacity is None:
            continue
        role_name = next(role for role, _ in _RESERVE_PERTURBATION_BOUNDS.items() if getattr(roles, role) == r.id)
        lo_frac, hi_frac = _RESERVE_PERTURBATION_BOUNDS[role_name]
        lo = max(r.reserve_level or 0.0, lo_frac * r.capacity)
        hi = hi_frac * r.capacity
        if hi > lo:
            r.initial_level = float(rng.uniform(lo, hi))
    return cfg2


def _random_shed_subset(cfg: ObjectConfig, rng: np.random.Generator) -> set[str]:
    sheddable = sorted(c.id for c in cfg.consumers if c.sheddable and c.priority != Priority.critical)
    if not sheddable:
        return set()
    k = int(rng.integers(0, len(sheddable) + 1))
    if k == 0:
        return set()
    chosen = rng.choice(sheddable, size=k, replace=False)
    return set(chosen.tolist())


def _ad_hoc_scenario(scenario_id: str, duration_minutes: int, seed: int, events: list[ScenarioEvent]) -> Scenario:
    return Scenario(
        id=scenario_id,
        name=LocalizedText(en="Synthetic (dataset generation)", uk="Синтетичний (генерація датасету)"),
        description=LocalizedText(
            en="Generated by app/modules/ml/dataset.py — not a hand-authored demo scenario.",
            uk="Згенеровано app/modules/ml/dataset.py — не є демо-сценарієм, створеним вручну.",
        ),
        duration_minutes=duration_minutes,
        step_seconds=60,
        seed=seed,
        events=events,
    )


@dataclass(frozen=True)
class GeneratedRun:
    run_index: int
    rows: list[dict[str, float]]
    # Raw telemetry samples, 1:1 aligned with `rows` — kept alongside the
    # normalized ML feature vectors so the rule-based detector
    # (app/modules/anomaly_rules.py, which reads raw telemetry keys like
    # "voltage_v", not normalized features) can be evaluated on the exact
    # same underlying data for an honest side-by-side comparison
    # (docs/ML_EVALUATION.md).
    raw_samples: list[dict[str, float]]


def generate_normal_runs(
    cfg: ObjectConfig,
    roles: ObjectRoles,
    *,
    num_runs: int,
    steps_per_run: int,
    rng_seed: int,
) -> list[GeneratedRun]:
    """See module docstring. Fully reproducible for a fixed rng_seed."""
    norm = build_normalizers(cfg, roles)
    master_rng = np.random.default_rng(rng_seed)
    runs: list[GeneratedRun] = []
    for run_idx in range(num_runs):
        cfg_variant = _perturb_initial_reserves(cfg, roles, master_rng)
        warmup_steps = int(master_rng.integers(0, _WARMUP_MAX_MINUTES))
        scenario = _ad_hoc_scenario(
            f"synthetic-normal-{run_idx}",
            duration_minutes=warmup_steps + steps_per_run + 5,
            seed=int(master_rng.integers(0, 2**31 - 1)),
            events=[],
        )
        twin = DigitalTwin(cfg_variant, scenario)
        twin._skip_anomaly_detection = True  # dataset generation, not a live/forked run — see digital_twin.py
        twin.state.externally_shed = _random_shed_subset(cfg_variant, master_rng)

        for _ in range(warmup_steps):
            twin.step(scenario.step_seconds)

        rows: list[dict[str, float]] = []
        raw_samples: list[dict[str, float]] = []
        prev_sample: dict[str, float] | None = None
        for _ in range(steps_per_run):
            twin.step(scenario.step_seconds)
            sample = twin.state.telemetry[-1]
            feats = extract_features(norm, sample, prev_sample)
            if feats is not None:
                rows.append(feats)
                raw_samples.append(sample)
            prev_sample = sample
        runs.append(GeneratedRun(run_idx, rows, raw_samples))
    return runs


@dataclass(frozen=True)
class AnomalousRowSet:
    rows: list[dict[str, float]]
    raw_samples: list[dict[str, float]]


def generate_anomalous_scenario_rows(cfg: ObjectConfig, roles: ObjectRoles) -> dict[str, AnomalousRowSet]:
    """Real DigitalTwin runs with actual fault events, sliced to rows
    where a genuine deficit has already been measured. Two cases:

    - `prolonged_outage_deficit`: a 72h grid outage (same duration as
      `configs/scenarios/prolonged-outage.json`, reconstructed ad hoc
      here to keep this module decoupled from the scenario registry) —
      sliced from minute 2550 (just before `docs/EXPERIMENT_RESULTS.md`'s
      measured 42h40m fuel-exhaustion point for this exact fixture) to
      the end, where voltage sags and critical load genuinely goes
      unserved.
    - `generator_failure_during_outage`: a grid outage with the generator
      ALSO forced offline shortly after — a harder, faster-onset deficit,
      sliced from shortly after the failure event.
    """
    norm = build_normalizers(cfg, roles)
    out: dict[str, AnomalousRowSet] = {}

    prolonged = _ad_hoc_scenario(
        "synthetic-anomaly-prolonged-outage",
        duration_minutes=4320,
        seed=7,
        events=[ScenarioEvent(at_minute=10, duration_minutes=4300, type="grid.outage", target=None, params={})],
    )
    out["prolonged_outage_deficit"] = _run_and_slice(cfg, norm, prolonged, slice_from_minute=2550)

    gen_failure = _ad_hoc_scenario(
        "synthetic-anomaly-generator-failure",
        duration_minutes=720,
        seed=11,
        events=[
            ScenarioEvent(at_minute=10, duration_minutes=700, type="grid.outage", target=None, params={}),
            ScenarioEvent(at_minute=60, duration_minutes=650, type="generator.failure", target=None, params={}),
        ],
    )
    out["generator_failure_during_outage"] = _run_and_slice(cfg, norm, gen_failure, slice_from_minute=120)

    return out


def _run_and_slice(
    cfg: ObjectConfig, norm: ObjectNormalizers, scenario: Scenario, *, slice_from_minute: float
) -> AnomalousRowSet:
    twin = DigitalTwin(cfg, scenario)
    twin._skip_anomaly_detection = True  # dataset generation, not a live/forked run — see digital_twin.py
    prev_sample: dict[str, float] | None = None
    rows: list[dict[str, float]] = []
    raw_samples: list[dict[str, float]] = []
    for _ in range(int(scenario.duration_minutes * 60 / scenario.step_seconds)):
        twin.step(scenario.step_seconds)
        sample = twin.state.telemetry[-1]
        if sample["ts_minute"] >= slice_from_minute:
            feats = extract_features(norm, sample, prev_sample)
            if feats is not None:
                rows.append(feats)
                raw_samples.append(sample)
        prev_sample = sample
    return AnomalousRowSet(rows, raw_samples)


def synthetic_combination_anomalies() -> list[dict[str, float]]:
    """Hand-written feature vectors, each individually near-normal but
    jointly incoherent — see module docstring. Values are in the exact
    `features.FEATURE_NAMES` space (already normalized), not raw
    telemetry, since these do not correspond to any physics run."""
    base = {
        "voltage_norm": 1.0,
        "current_norm": 0.3,
        "load_norm": 0.3,
        "generation_norm": 0.3,
        "battery_power_norm": 0.0,
        "battery_soc_percent": 70.0,
        "battery_temperature_c": 21.0,
        "battery_temp_rate_c_per_min": 0.0,
        "voltage_rate_norm_per_min": 0.0,
        "load_rate_norm_per_min": 0.0,
        "indoor_temperature_c": 20.0,
        "water_flow_norm_per_min": 0.02,
    }

    def variant(**overrides: float) -> dict[str, float]:
        return {**base, **overrides}

    return [
        # Battery discharging hard while load is low AND generation is
        # abundant — no physical reason to drain the battery here.
        variant(load_norm=0.05, generation_norm=1.0, battery_power_norm=0.9),
        # Battery hot with no power flow and no self-heating — each of
        # temperature/power is individually unremarkable, the pairing isn't.
        variant(battery_power_norm=0.0, battery_temperature_c=48.0, battery_temp_rate_c_per_min=0.0),
        # Water draining fast while electrical load (which powers the
        # pump) is essentially zero — delivery without demand.
        variant(load_norm=0.02, water_flow_norm_per_min=0.25),
        # Nominal voltage and normal current, but their ratio implies an
        # implausible power factor / load — current far exceeds what the
        # declared load could draw at nominal voltage.
        variant(current_norm=1.4, load_norm=0.1),
        # Indoor temperature dropping fast while heating demand (reflected
        # in load_norm) is simultaneously reported as high.
        variant(load_norm=0.8, indoor_temperature_c=19.0, battery_temp_rate_c_per_min=0.0),
        # High generation with simultaneously high unexplained load swing
        # in the opposite direction within one step.
        variant(generation_norm=0.9, load_rate_norm_per_min=-0.5, load_norm=0.1),
        # Voltage sagging while current proportionally rises instead of
        # falling (served load should drop with voltage, not current grow).
        variant(voltage_norm=0.85, current_norm=1.2, voltage_rate_norm_per_min=-0.01),
        # Battery at a healthy SoC but its temperature trend is runaway
        # while power draw is near zero.
        variant(battery_soc_percent=65.0, battery_power_norm=0.02, battery_temp_rate_c_per_min=1.5),
    ]
