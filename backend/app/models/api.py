"""API-layer response models.  One model per API resource matches the OpenAPI contract."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field

from .common import (
    Code,
    EventStatus,
    HealthStatus,
    LocalizedText,
    Priority,
    Quantity,
    Severity,
    Slug,
    StrictModel,
)


class ObjectSummary(StrictModel):
    """Short record used in Dispatcher Dashboard lists."""

    id: Slug
    name: LocalizedText
    category: str
    status: HealthStatus
    autonomy_hours: Quantity | None = Field(
        default=None,
        description="null until the Autonomy Forecast Engine (Phase B3) is implemented.",
    )
    alerts: int = Field(ge=0)


class AlertItem(StrictModel):
    """A trimmed, object-scoped projection of EventJournalEntry — never an
    independently-maintained alert store (frontend feedback section 3).
    `GET /objects/{id}/alerts` and `ObjectDetail.alerts` both build this
    from the same app.journal.event_journal `GET /events` reads, by
    filtering to this object_id and status != resolved (see
    app/modules/view.py::build_live_alerts`)."""

    id: str
    object_id: Slug
    type: str = Field(
        description="Coarse category — the first dot-segment of reason_code, e.g. 'battery', 'water', 'fuel', "
        "'power', 'generator', 'dep' — for icon/grouping; reason_code is the specific one."
    )
    reason_code: Code
    severity: Severity
    status: EventStatus
    timestamp: datetime = Field(description="When the alert first occurred (= the underlying event's raised_at).")
    message: LocalizedText
    params: dict[str, str | float | int | bool] = Field(
        default_factory=dict, description="For EN/UK localization alongside reason_code — never pre-rendered text."
    )
    acknowledged_at: datetime | None = None
    resolved_at: datetime | None = None


class ResourceState(StrictModel):
    resource_id: Slug
    name: LocalizedText
    unit: str
    level: float
    capacity: float | None = None
    status: HealthStatus
    trend: Literal["rising", "stable", "falling"] = "stable"


class TimeSeriesPoint(StrictModel):
    """Frontend feedback section 1 — real and virtual time are kept separate,
    never mixed into one field."""

    ts: float = Field(
        description="A real UNIX timestamp (seconds) for this sample's VIRTUAL simulation instant: "
        "run_started_at_unix + simulation_minute*60. NOT the wall-clock time the sample was recorded — see created_at."
    )
    simulation_minute: float = Field(description="Minutes since the current simulation run started.")
    value: float
    created_at: datetime | None = Field(
        default=None, description="The real wall-clock time this sample was recorded, for audit only."
    )


class TimeSeriesChannel(StrictModel):
    resource_id: Slug
    quantity: Code
    unit: str
    data: list[TimeSeriesPoint]


class ObjectDetail(StrictModel):
    id: Slug
    name: LocalizedText
    description: LocalizedText
    category: str
    status: HealthStatus
    autonomy_hours: Quantity | None = Field(
        default=None,
        description="null until the Autonomy Forecast Engine (Phase B3) is implemented.",
    )
    resources: list[ResourceState]
    timeseries: list[TimeSeriesChannel]
    alerts: list[AlertItem]


class EventJournalEntry(StrictModel):
    """Lifecycle (frontend feedback section 2): active -> acknowledged is an
    operator action (POST /events/{id}/acknowledge) that never resolves
    the event by itself; active/acknowledged -> resolved happens only when
    the underlying condition actually clears (resolved_at auto-filled by
    the same code path that raised it — see app/modules/digital_twin.py's
    StepEvent.lifecycle and app/journal.py). resolved is terminal."""

    id: str
    object_id: Slug | None
    simulation_run_id: Slug | None = Field(
        default=None, description="Ties this entry to one start()/reset() lifecycle — see SimulationStatus."
    )
    code: Code
    severity: Severity
    status: EventStatus = EventStatus.active
    message: LocalizedText
    params: dict[str, str | float | int | bool]
    raised_at: datetime
    acknowledged_at: datetime | None = None
    resolved_at: datetime | None = None
    decision: str | None = None


class SimulationStatus(StrictModel):
    object_id: Slug | None = None
    scenario_id: Slug | None
    simulation_run_id: Slug | None = Field(
        default=None,
        description="New per start() (and absent after reset()) — filter GET /events by this for 'current run only'.",
    )
    running: bool
    auto_running: bool = Field(
        default=False, description="Whether the background auto-advance loop (Phase B4) is currently stepping."
    )
    sim_time: float = Field(description="Simulated minutes from scenario start.")
    real_time: float = Field(description="Wall-clock seconds of simulation runtime.")
    speed_factor: float = Field(description="Simulated minutes advanced per real second while auto_running.")


# ---------------------------------------------------------------------------
# Phase B3/B4 — Autonomy Forecast, Resource Optimization, Strategy Comparison
# ---------------------------------------------------------------------------

class ResourceAutonomy(StrictModel):
    """One first-crossing metric. applicable=false means the object has no
    such subsystem at all — distinct from "not yet available"."""

    applicable: bool
    hours: float | None = Field(default=None, description="null if not applicable or horizon_exceeded.")
    horizon_exceeded: bool = False


class ForecastMetrics(StrictModel):
    horizon_minutes: float
    steps_run: int
    power: ResourceAutonomy = Field(description="Time until a critical consumer first goes unserved.")
    water_reserve: ResourceAutonomy = Field(description="Time until the water tank reaches reserve_level (warning, not loss of service).")
    water_availability: ResourceAutonomy = Field(description="Time until water delivery is actually lost (pump unpowered).")
    thermal: ResourceAutonomy = Field(description="Time until indoor temperature reaches the minimum safe threshold.")
    fuel: ResourceAutonomy = Field(description="Time until the generator stalls (fuel at its reserve_level).")
    connectivity: ResourceAutonomy = Field(
        description="Always applicable=false — no connectivity physics model exists yet (documented B2/B3 limitation)."
    )
    overall: ResourceAutonomy = Field(
        description="min(power, water_availability, thermal, fuel) — the object's overall autonomy. "
        "water_reserve is an early warning, not counted toward this (see app/modules/forecast.py)."
    )
    limiting_factor: Literal["power", "water_availability", "thermal", "fuel"] | None = None
    unserved_critical_kwh: float = Field(description="Energy NOT delivered to critical consumers over the run.")
    unserved_noncritical_kwh: float
    min_indoor_temp_c: float | None = None
    final_battery_energy_kwh: float | None = None
    final_water_volume_l: float | None = None
    final_fuel_l: float | None = None
    shed_consumer_count: int
    switch_count: int = Field(description="Number of served/unserved flips across all consumers over the run.")
    compute_seconds: float


class AutonomyForecastResponse(StrictModel):
    object_id: Slug
    scenario_id: Slug
    computed_at_sim_time: float
    metrics: ForecastMetrics


class ConsumerStateInfo(StrictModel):
    consumer_id: Slug
    name: LocalizedText
    priority: Priority
    sheddable: bool
    served: bool
    unserved_reason: str | None = None


class RuntimeStateResponse(StrictModel):
    object_id: Slug
    scenario_id: Slug
    sim_time_minutes: float
    consumers: list[ConsumerStateInfo]
    services: dict[str, bool] = Field(description="equipment_id -> is it powered/running this step.")


class ScenarioSummary(StrictModel):
    id: Slug
    name: LocalizedText
    description: LocalizedText
    duration_minutes: int
    step_seconds: int


class DynamicPlanAction(StrictModel):
    consumer_id: Slug
    action: Literal["shed", "restore"]
    planned_sim_time: float = Field(description="Simulated minutes from scenario start when this action applies.")
    priority: Priority
    reason_code: Code
    reason_params: dict[str, str | float | int | bool] = Field(default_factory=dict)
    estimated_power_saving_kw: float
    estimated_resource_effect: str = Field(
        description="Free-text (bilingual via reason_code/reason_params, not this field) summary of which "
        "resource autonomy this action is expected to extend and by roughly how much."
    )
    safety_constraints: list[str] = Field(
        default_factory=list, description="e.g. 'never-critical', 'respects-reserve-level' — informational, already enforced by the engine."
    )


class OptimizationPlanResponse(StrictModel):
    object_id: Slug
    scenario_id: Slug
    status: Literal["feasible", "partial_solution", "infeasible", "no_action_needed"]
    target_horizon_minutes: float
    search_method: Literal["brute_force", "beam_search"]
    candidates_evaluated: int
    compute_seconds: float
    actions: list[DynamicPlanAction]
    resulting_metrics: ForecastMetrics


class StrategyOutcome(StrictModel):
    strategy: Literal["A", "B", "C"]
    shed_consumer_ids: list[Slug]
    metrics: ForecastMetrics


class StrategyComparisonResponse(StrictModel):
    object_id: Slug
    scenario_id: Slug
    target_horizon_minutes: float
    forecast_horizon_minutes: float
    outcomes: list[StrategyOutcome]


class VirtualExecutionResponse(StrictModel):
    """Result of applying a shed set to a COPY of the live twin — the live
    twin/journal/history are never touched (see app/api/simulation.py)."""

    object_id: Slug
    scenario_id: Slug
    shed_consumer_ids: list[Slug]
    metrics: ForecastMetrics


class SavedPlan(StrictModel):
    plan_id: str
    scenario_id: Slug
    created_at: datetime
    actions: list[DynamicPlanAction]
