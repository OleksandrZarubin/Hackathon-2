"""Demo Control Panel API — object/scenario selection, run/pause/resume/
step/reset, autonomy forecast, optimization plan, strategy comparison.

Every mutating endpoint depends on `require_demo_token` (app/security.py)
— a no-op unless SEAC_DEMO_TOKEN is set, a real server-enforced gate once
it is. Read-only endpoints (status, forecast, scenarios, compare) are open.
"""
from __future__ import annotations

from fastapi import APIRouter, Body, Depends, HTTPException

from ..models.api import (
    AutonomyForecastResponse,
    ForecastMetrics,
    MLEvaluationMetrics,
    MLEvaluationSummary,
    MLModelStatusResponse,
    MLScoreHistoryPoint,
    MLTrainingDatasetInfo,
    OptimizationPlanResponse,
    ResourceAutonomy,
    RuntimeStateResponse,
    SavedPlan,
    ScenarioSummary,
    SimulationStatus,
    StrategyComparisonResponse,
    StrategyOutcome,
    VirtualExecutionResponse,
)
from ..models.common import Priority as _Priority
from ..scenarios import ScenarioNotFoundError, scenario_registry
from ..security import require_demo_token

router = APIRouter(prefix="/simulation", tags=["simulation"])


def _no_active_simulation() -> HTTPException:
    return HTTPException(409, "No simulation is currently active — call /simulation/start first")


def _metrics_from_trace(trace) -> ForecastMetrics:
    def ra(m) -> ResourceAutonomy:
        return ResourceAutonomy(applicable=m.applicable, hours=m.hours, horizon_exceeded=m.horizon_exceeded)

    return ForecastMetrics(
        horizon_minutes=trace.horizon_minutes,
        steps_run=trace.steps_run,
        power=ra(trace.power_critical),
        water_reserve=ra(trace.water_reserve),
        water_availability=ra(trace.water_unavailable),
        thermal=ra(trace.thermal_min),
        fuel=ra(trace.fuel_exhausted),
        connectivity=ra(trace.connectivity),
        overall=ra(trace.overall),
        limiting_factor=trace.limiting_factor,
        unserved_critical_kwh=trace.unserved_critical_kwh,
        unserved_noncritical_kwh=trace.unserved_noncritical_kwh,
        min_indoor_temp_c=trace.min_indoor_temp_c,
        final_battery_energy_kwh=trace.final_battery_energy_kwh,
        final_water_volume_l=trace.final_water_volume_l,
        final_fuel_l=trace.final_fuel_l,
        shed_consumer_count=trace.shed_consumer_count,
        switch_count=trace.switch_count,
        compute_seconds=trace.compute_seconds,
    )


@router.get("/status", response_model=SimulationStatus)
async def simulation_status() -> SimulationStatus:
    from ..simulator import sim_engine
    return sim_engine.status()


@router.get("/scenarios", response_model=list[ScenarioSummary])
async def list_scenarios() -> list[ScenarioSummary]:
    return [
        ScenarioSummary(
            id=s.id, name=s.name, description=s.description,
            duration_minutes=s.duration_minutes, step_seconds=s.step_seconds,
        )
        for s in scenario_registry.list_scenarios()
    ]


@router.post("/start", dependencies=[Depends(require_demo_token)])
async def start_simulation(
    object_id: str = Body(..., embed=True),
    scenario_id: str = Body(..., embed=True),
    speed_factor: float = Body(1.0, embed=True),
) -> dict:
    from ..simulator import ObjectNotFoundError, sim_engine
    try:
        sim_engine.start(object_id, scenario_id, speed_factor=speed_factor)
    except ObjectNotFoundError:
        raise HTTPException(404, f"Object '{object_id}' not found")
    except ScenarioNotFoundError:
        raise HTTPException(404, f"Scenario '{scenario_id}' not found")
    return {"started": True, "object_id": object_id, "scenario_id": scenario_id}


@router.post("/stop", dependencies=[Depends(require_demo_token)])
async def stop_simulation() -> dict:
    from ..simulator import sim_engine
    sim_engine.stop()
    return {"stopped": True}


@router.post("/pause", dependencies=[Depends(require_demo_token)])
async def pause_simulation() -> dict:
    from ..simulator import sim_engine
    sim_engine.pause()
    return {"paused": True}


@router.post("/resume", dependencies=[Depends(require_demo_token)])
async def resume_simulation() -> dict:
    from ..simulator import ObjectNotFoundError, sim_engine
    try:
        sim_engine.resume()
    except ObjectNotFoundError:
        raise _no_active_simulation()
    return {"resumed": True, "auto_running": True}


@router.post("/speed", dependencies=[Depends(require_demo_token)])
async def set_speed(speed_factor: float = Body(..., embed=True)) -> dict:
    from ..simulator import sim_engine
    try:
        sim_engine.set_speed(speed_factor)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    return {"speed_factor": speed_factor}


@router.post("/step", dependencies=[Depends(require_demo_token)])
async def step_simulation() -> dict:
    from ..simulator import sim_engine
    return await sim_engine.step_and_journal()


@router.post("/reset", dependencies=[Depends(require_demo_token)])
async def reset_simulation() -> dict:
    from ..simulator import sim_engine
    sim_engine.reset()
    return {"reset": True}


@router.get("/runtime-state", response_model=RuntimeStateResponse)
async def runtime_state() -> RuntimeStateResponse:
    from ..simulator import sim_engine
    twin = sim_engine.current_twin()
    if twin is None:
        raise _no_active_simulation()
    from ..models.api import ConsumerStateInfo

    consumers = [
        ConsumerStateInfo(
            consumer_id=c.id,
            name=c.name,
            priority=c.priority,
            sheddable=c.sheddable,
            served=twin.state.consumers[c.id].served,
            unserved_reason=twin.state.consumers[c.id].unserved_reason,
        )
        for c in twin.cfg.consumers
    ]
    return RuntimeStateResponse(
        object_id=twin.cfg.id,
        scenario_id=twin.scenario.id,
        sim_time_minutes=twin.state.sim_time_minutes,
        consumers=consumers,
        services=dict(twin.state.service_availability),
    )


@router.get("/forecast", response_model=AutonomyForecastResponse)
async def autonomy_forecast(horizon_minutes: float | None = None) -> AutonomyForecastResponse:
    from ..modules.forecast import DEFAULT_HORIZON_MINUTES, forecast_autonomy
    from ..simulator import sim_engine

    twin = sim_engine.current_twin()
    if twin is None:
        raise _no_active_simulation()
    trace = forecast_autonomy(twin, horizon_minutes=horizon_minutes or DEFAULT_HORIZON_MINUTES)
    return AutonomyForecastResponse(
        object_id=twin.cfg.id,
        scenario_id=twin.scenario.id,
        computed_at_sim_time=twin.state.sim_time_minutes,
        metrics=_metrics_from_trace(trace),
    )


@router.get("/optimization/plan", response_model=OptimizationPlanResponse)
async def optimization_plan(
    target_horizon_minutes: float, forecast_horizon_minutes: float | None = None
) -> OptimizationPlanResponse:
    from ..modules.optimizer import find_plan
    from ..simulator import sim_engine

    twin = sim_engine.current_twin()
    if twin is None:
        raise _no_active_simulation()

    result = find_plan(
        twin, target_horizon_minutes=target_horizon_minutes, forecast_horizon_minutes=forecast_horizon_minutes
    )
    actions = _plan_to_actions(twin, result, target_horizon_minutes)
    trace = result.candidate.trace if result.candidate else None
    return OptimizationPlanResponse(
        object_id=twin.cfg.id,
        scenario_id=twin.scenario.id,
        status=result.status,
        target_horizon_minutes=target_horizon_minutes,
        search_method=result.search_method,
        candidates_evaluated=result.candidates_evaluated,
        compute_seconds=result.compute_seconds,
        actions=actions,
        resulting_metrics=_metrics_from_trace(trace) if trace else _metrics_from_trace(result.candidate.trace),
    )


def _plan_to_actions(twin, result, target_horizon_minutes: float) -> list:
    from ..models.api import DynamicPlanAction

    if result.candidate is None:
        return []
    shed = result.candidate.shed
    now = twin.state.sim_time_minutes
    actions = []
    for c in twin.cfg.consumers:
        if not c.sheddable or c.priority == _Priority.critical:
            continue
        demand_kw = sum(d.nominal for d in c.demands)
        action = "shed" if c.id in shed else "restore"
        actions.append(
            DynamicPlanAction(
                consumer_id=c.id,
                action=action,
                planned_sim_time=now,
                priority=c.priority,
                reason_code=(
                    "optimizer.shed_to_extend_critical_autonomy" if action == "shed"
                    else "optimizer.no_shed_needed"
                ),
                reason_params={
                    "status": result.status,
                    "target_horizon_minutes": target_horizon_minutes,
                    "limiting_factor": result.candidate.trace.limiting_factor or "",
                },
                estimated_power_saving_kw=demand_kw if action == "shed" else 0.0,
                estimated_resource_effect=(
                    f"extends overall critical-service autonomy toward {target_horizon_minutes / 60:.1f}h"
                    if action == "shed" else "no effect — not part of the chosen plan"
                ),
                safety_constraints=["never-critical", "respects-reserve-level"],
            )
        )
    return actions


@router.get("/compare", response_model=StrategyComparisonResponse)
async def compare_strategies(
    target_horizon_minutes: float, forecast_horizon_minutes: float | None = None
) -> StrategyComparisonResponse:
    from ..modules.strategies import compare_strategies as run_compare
    from ..simulator import sim_engine

    twin = sim_engine.current_twin()
    if twin is None:
        raise _no_active_simulation()

    comparison = run_compare(
        twin, target_horizon_minutes=target_horizon_minutes, forecast_horizon_minutes=forecast_horizon_minutes
    )
    outcomes = [
        StrategyOutcome(
            strategy=o.strategy, shed_consumer_ids=sorted(o.shed), metrics=_metrics_from_trace(o.trace)
        )
        for o in comparison.outcomes
    ]
    return StrategyComparisonResponse(
        object_id=twin.cfg.id,
        scenario_id=twin.scenario.id,
        target_horizon_minutes=comparison.target_horizon_minutes,
        forecast_horizon_minutes=comparison.forecast_horizon_minutes,
        outcomes=outcomes,
    )


@router.post("/plan/virtual-execute", response_model=VirtualExecutionResponse)
async def virtual_execute(
    shed_consumer_ids: list[str] = Body(..., embed=True),  # noqa: B008 — FastAPI idiom
    horizon_minutes: float | None = Body(None, embed=True),
) -> VirtualExecutionResponse:
    """Apply a shed set to a COPY of the live twin and report the result.
    Never touches the live twin, its history, or the event journal."""
    from ..modules.forecast import DEFAULT_HORIZON_MINUTES
    from ..modules.forecast import run_trace as forecast_run_trace
    from ..simulator import sim_engine

    twin = sim_engine.current_twin()
    if twin is None:
        raise _no_active_simulation()

    critical_ids = {c.id for c in twin.cfg.consumers if c.priority == _Priority.critical}
    requested = set(shed_consumer_ids)
    if requested & critical_ids:
        raise HTTPException(422, f"Cannot shed critical consumers: {sorted(requested & critical_ids)}")

    trace = forecast_run_trace(
        twin,
        horizon_minutes=horizon_minutes or DEFAULT_HORIZON_MINUTES,
        shed_consumers=frozenset(requested),
    )
    return VirtualExecutionResponse(
        object_id=twin.cfg.id,
        scenario_id=twin.scenario.id,
        shed_consumer_ids=sorted(requested),
        metrics=_metrics_from_trace(trace),
    )


@router.get("/ml/status", response_model=MLModelStatusResponse)
async def ml_status(history_limit: int = 200) -> MLModelStatusResponse:
    """Phase B5/B6, section 8 — model status/version/threshold/current
    score/history/evaluation metrics/dataset info for the frontend. Never
    404s: "not_trained" is a valid, expected status (S-3's "the system
    keeps running on rules alone" applies to this endpoint too — it just
    reports that state honestly instead of erroring)."""
    from ..modules.ml import ml_detector
    from ..modules.ml.features import is_compatible
    from ..simulator import sim_engine

    twin = sim_engine.current_twin()
    active_object_id = twin.cfg.id if twin else None
    active_object_compatible = is_compatible(twin.roles) if twin else None

    history = ml_detector.score_history(limit=history_limit, object_id=active_object_id)
    current_score = history[-1]["score"] if history else None
    current_is_anomaly = history[-1]["is_anomaly"] if history else None

    meta = ml_detector.metadata
    evaluation = None
    training_dataset = None
    if meta is not None:
        ev = meta.evaluation
        evaluation = MLEvaluationSummary(
            isolation_forest=MLEvaluationMetrics(**ev["isolation_forest"]),
            isolation_forest_scenario_fault_only=MLEvaluationMetrics(**ev["isolation_forest_scenario_fault_only"]),
            isolation_forest_synthetic_combination_only=MLEvaluationMetrics(**ev["isolation_forest_synthetic_combination_only"]),
            rule_based_comparison=MLEvaluationMetrics(**ev["rule_based_comparison"]),
            target_val_fpr=ev["target_val_fpr"],
            train_seconds=ev["train_seconds"],
        )
        training_dataset = MLTrainingDatasetInfo(**meta.training_dataset)

    return MLModelStatusResponse(
        status=ml_detector.status,
        load_error=ml_detector.load_error,
        version=meta.version if meta else None,
        trained_at=meta.trained_at if meta else None,
        feature_names=meta.feature_names if meta else [],
        threshold=meta.threshold if meta else None,
        training_dataset=training_dataset,
        evaluation=evaluation,
        active_object_id=active_object_id,
        active_object_compatible=active_object_compatible,
        current_score=current_score,
        current_is_anomaly=current_is_anomaly,
        score_history=[
            MLScoreHistoryPoint(ts_minute=h.get("ts_minute"), score=h["score"], is_anomaly=h["is_anomaly"])
            for h in history
        ],
    )


@router.post("/plan/save", response_model=SavedPlan, dependencies=[Depends(require_demo_token)])
async def save_plan(actions: list = Body(...)) -> SavedPlan:  # noqa: B008 — FastAPI idiom
    """Record a plan to the journal only — never changes simulator state (S-4)."""
    from ..models.api import DynamicPlanAction
    from ..simulator import sim_engine

    parsed = [DynamicPlanAction.model_validate(a) for a in actions]
    return sim_engine.save_plan(parsed)
