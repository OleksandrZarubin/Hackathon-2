"""Strategy Comparison (Phase B4, section 5).

Three strategies, run against the *same* forked twin (same initial state,
weather/outdoor-temperature function, load, outage schedule, resource
levels and RNG seed — `DigitalTwin.fork()` guarantees this):

- A — "existing management, no recommendations": the plain B2 behavior,
  `run_trace()` with no shedding at all.
- B — "simple priority-order shedding": a fixed greedy rule — shed
  sheddable consumers one at a time in ascending priority order
  (deferrable first, then normal, then important), stopping as soon as
  the target horizon is met or everything sheddable is shed. No search,
  no harm-minimization — deliberately simpler than C.
- C — `optimizer.find_plan()`'s result: a search over shed-subsets scored
  by the same simulation, minimizing harm among feasible candidates.

All reported numbers come from actually running each strategy through
`forecast.run_trace()` — none are hand-written.
"""
from __future__ import annotations

import time
from dataclasses import dataclass

from ..models.common import Priority
from .digital_twin import DigitalTwin
from .forecast import TraceResult, run_trace
from .optimizer import OptimizationResult, find_plan

_PRIORITY_SHED_ORDER = {
    Priority.deferrable: 0,
    Priority.normal: 1,
    Priority.important: 2,
    Priority.critical: 99,  # never actually shed — excluded before sorting
}


@dataclass
class StrategyOutcome:
    strategy: str  # "A" | "B" | "C"
    shed: frozenset[str]
    trace: TraceResult
    compute_seconds: float
    optimizer_result: OptimizationResult | None = None  # set for "C" only


@dataclass
class StrategyComparison:
    target_horizon_minutes: float
    forecast_horizon_minutes: float
    outcomes: list[StrategyOutcome]


def _strategy_b_shed_set(twin: DigitalTwin, *, target_horizon_minutes: float, horizon: float) -> frozenset[str]:
    sheddable = sorted(
        (c for c in twin.cfg.consumers if c.sheddable and c.priority != Priority.critical),
        key=lambda c: _PRIORITY_SHED_ORDER[c.priority],
    )
    shed: set[str] = set()
    for c in sheddable:
        trace = run_trace(twin, horizon_minutes=horizon, shed_consumers=frozenset(shed))
        overall = trace.overall
        met = (not overall.applicable) or overall.horizon_exceeded or (
            overall.hours is not None and overall.hours * 60.0 >= target_horizon_minutes
        )
        if met:
            break
        shed.add(c.id)
    return frozenset(shed)


def compare_strategies(
    twin: DigitalTwin,
    *,
    target_horizon_minutes: float,
    forecast_horizon_minutes: float | None = None,
) -> StrategyComparison:
    horizon = forecast_horizon_minutes or max(target_horizon_minutes, 24 * 60.0)

    t0 = time.perf_counter()
    trace_a = run_trace(twin, horizon_minutes=horizon, shed_consumers=frozenset())
    outcome_a = StrategyOutcome(strategy="A", shed=frozenset(), trace=trace_a, compute_seconds=time.perf_counter() - t0)

    t0 = time.perf_counter()
    shed_b = _strategy_b_shed_set(twin, target_horizon_minutes=target_horizon_minutes, horizon=horizon)
    trace_b = run_trace(twin, horizon_minutes=horizon, shed_consumers=shed_b)
    outcome_b = StrategyOutcome(strategy="B", shed=shed_b, trace=trace_b, compute_seconds=time.perf_counter() - t0)

    t0 = time.perf_counter()
    opt_result = find_plan(twin, target_horizon_minutes=target_horizon_minutes, forecast_horizon_minutes=horizon)
    shed_c = opt_result.candidate.shed if opt_result.candidate else frozenset()
    trace_c = opt_result.candidate.trace if opt_result.candidate else trace_a
    outcome_c = StrategyOutcome(
        strategy="C", shed=shed_c, trace=trace_c, compute_seconds=time.perf_counter() - t0, optimizer_result=opt_result
    )

    return StrategyComparison(
        target_horizon_minutes=target_horizon_minutes,
        forecast_horizon_minutes=horizon,
        outcomes=[outcome_a, outcome_b, outcome_c],
    )
