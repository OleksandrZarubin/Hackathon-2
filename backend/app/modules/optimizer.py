"""Resource Optimization Engine (Phase B4).

Searches over *which sheddable consumers to shed proactively, starting
now, for the rest of the forecast horizon* — evaluating each candidate by
running it through the exact same forward simulation as
`forecast.run_trace()` (not a separate model), so the plan this module
picks is scored by the same physics the rest of the system trusts.

Documented simplifications (not hidden):
- A plan is a single "shed now, for the whole horizon" decision per
  consumer, not a time-varying schedule (e.g. "shed at hour 3, restore at
  hour 6"). Multi-stage scheduling is a reasonable extension but adds a
  much larger search space; out of scope for this session.
- For small sheddable-consumer counts (the common case — a handful of
  consumers per object) every subset is evaluated exactly
  (2^n combinations). Past `BRUTE_FORCE_LIMIT` consumers, a greedy
  beam search is used instead, clearly reported as a heuristic: the
  result is never described as a proven global optimum.
- Critical (non-sheddable) consumers are never candidates — enforced
  twice: they are excluded from the search space here, AND
  digital_twin.py refuses to shed one even if asked (S-2 defense in
  depth).
"""
from __future__ import annotations

import time
from dataclasses import dataclass
from itertools import combinations

from ..models.common import Priority
from ..models.object_config import Consumer
from .digital_twin import DigitalTwin
from .forecast import TraceResult, run_trace

BRUTE_FORCE_LIMIT = 12  # 2**12 = 4096 candidates; still cheap to evaluate exactly
BEAM_WIDTH = 6
BEAM_MAX_ROUNDS = 12

_HARM_WEIGHT_BY_PRIORITY = {
    Priority.important: 3.0,
    Priority.normal: 2.0,
    Priority.deferrable: 1.0,
    Priority.critical: float("inf"),  # never actually used — critical is excluded from candidates
}


@dataclass
class PlanCandidate:
    shed: frozenset[str]
    trace: TraceResult
    harm_score: float


@dataclass
class OptimizationResult:
    status: str  # "feasible" | "partial_solution" | "infeasible" | "no_action_needed"
    candidate: PlanCandidate | None
    candidates_evaluated: int
    search_method: str  # "brute_force" | "beam_search"
    target_horizon_minutes: float
    compute_seconds: float


def _sheddable_consumers(cfg) -> list[Consumer]:
    return [c for c in cfg.consumers if c.sheddable and c.priority != Priority.critical]


def _harm(cfg, shed: frozenset[str]) -> float:
    """A simple, documented proxy for "damage to non-critical consumers":
    priority-weighted demand, summed. Not a calibrated cost model."""
    by_id = {c.id: c for c in cfg.consumers}
    total = 0.0
    for cid in shed:
        c = by_id.get(cid)
        if c is None:
            continue
        demand_kw = sum(d.nominal for d in c.demands)
        total += _HARM_WEIGHT_BY_PRIORITY.get(c.priority, 1.0) * demand_kw
    return total


def _is_feasible(trace: TraceResult, target_horizon_minutes: float) -> bool:
    """Critical services covered for the whole target horizon (or indefinitely)."""
    overall = trace.overall
    if not overall.applicable:
        return True  # nothing critical to protect at all
    if overall.horizon_exceeded:
        return True
    return overall.hours is not None and overall.hours * 60.0 >= target_horizon_minutes


def find_plan(
    twin: DigitalTwin,
    *,
    target_horizon_minutes: float,
    forecast_horizon_minutes: float | None = None,
) -> OptimizationResult:
    start = time.perf_counter()
    horizon = forecast_horizon_minutes or max(target_horizon_minutes, 24 * 60.0)
    cfg = twin.cfg
    sheddable = _sheddable_consumers(cfg)

    baseline_trace = run_trace(twin, horizon_minutes=horizon, shed_consumers=frozenset())
    if _is_feasible(baseline_trace, target_horizon_minutes):
        return OptimizationResult(
            status="no_action_needed",
            candidate=PlanCandidate(shed=frozenset(), trace=baseline_trace, harm_score=0.0),
            candidates_evaluated=1,
            search_method="brute_force",
            target_horizon_minutes=target_horizon_minutes,
            compute_seconds=time.perf_counter() - start,
        )

    if not sheddable:
        return OptimizationResult(
            status="infeasible",
            candidate=PlanCandidate(shed=frozenset(), trace=baseline_trace, harm_score=0.0),
            candidates_evaluated=1,
            search_method="brute_force",
            target_horizon_minutes=target_horizon_minutes,
            compute_seconds=time.perf_counter() - start,
        )

    ids = [c.id for c in sheddable]

    if len(ids) <= BRUTE_FORCE_LIMIT:
        candidates, evaluated = _brute_force(twin, ids, cfg, horizon)
        method = "brute_force"
    else:
        candidates, evaluated = _beam_search(twin, ids, cfg, horizon)
        method = "beam_search"

    feasible = [c for c in candidates if _is_feasible(c.trace, target_horizon_minutes)]
    if feasible:
        best = min(feasible, key=lambda c: c.harm_score)
        status = "feasible"
    else:
        # Honest partial result: the candidate that gets closest (longest
        # overall autonomy), never claimed as meeting the target.
        def autonomy_hours(c: PlanCandidate) -> float:
            o = c.trace.overall
            if not o.applicable or o.horizon_exceeded:
                return float("inf")
            return o.hours or 0.0

        best = max(candidates, key=autonomy_hours) if candidates else PlanCandidate(
            shed=frozenset(), trace=baseline_trace, harm_score=0.0
        )
        status = "partial_solution"

    return OptimizationResult(
        status=status,
        candidate=best,
        candidates_evaluated=evaluated,
        search_method=method,
        target_horizon_minutes=target_horizon_minutes,
        compute_seconds=time.perf_counter() - start,
    )


def _evaluate(twin: DigitalTwin, cfg, horizon: float, shed: frozenset[str]) -> PlanCandidate:
    trace = run_trace(twin, horizon_minutes=horizon, shed_consumers=shed)
    return PlanCandidate(shed=shed, trace=trace, harm_score=_harm(cfg, shed))


def _brute_force(twin, ids: list[str], cfg, horizon: float) -> tuple[list[PlanCandidate], int]:
    candidates: list[PlanCandidate] = []
    evaluated = 0
    for r in range(len(ids) + 1):
        for combo in combinations(ids, r):
            candidates.append(_evaluate(twin, cfg, horizon, frozenset(combo)))
            evaluated += 1
    return candidates, evaluated


def _beam_search(twin, ids: list[str], cfg, horizon: float) -> tuple[list[PlanCandidate], int]:
    """Heuristic, not exhaustive — never report its result as a proven optimum.

    Greedily grows the shed set one consumer at a time, keeping the
    BEAM_WIDTH best partial solutions (by (feasible, -harm, autonomy)) at
    each round, for up to BEAM_MAX_ROUNDS rounds or until every id has
    been considered.
    """
    evaluated = 0
    beam: list[frozenset[str]] = [frozenset()]
    all_candidates: list[PlanCandidate] = [_evaluate(twin, cfg, horizon, frozenset())]
    evaluated += 1
    remaining_rounds = min(BEAM_MAX_ROUNDS, len(ids))

    for _ in range(remaining_rounds):
        scored: list[PlanCandidate] = []
        for base in beam:
            for cid in ids:
                if cid in base:
                    continue
                candidate = _evaluate(twin, cfg, horizon, base | {cid})
                evaluated += 1
                scored.append(candidate)
                all_candidates.append(candidate)
        if not scored:
            break

        def key(c: PlanCandidate) -> tuple[float, float]:
            o = c.trace.overall
            autonomy = float("inf") if (not o.applicable or o.horizon_exceeded) else (o.hours or 0.0)
            return (-autonomy, c.harm_score)  # maximize autonomy first, then minimize harm

        scored.sort(key=key)
        beam = [c.shed for c in scored[:BEAM_WIDTH]]

    return all_candidates, evaluated
