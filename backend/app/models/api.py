"""API-layer response models.  One model per API resource matches the OpenAPI contract."""

from __future__ import annotations

from datetime import datetime

from pydantic import Field

from .common import Code, HealthStatus, LocalizedText, Priority, Quantity, Severity, Slug, StrictModel


class ObjectSummary(StrictModel):
    """Short record used in Dispatcher Dashboard lists."""

    id: Slug
    name: LocalizedText
    category: str
    status: HealthStatus
    autonomy_hours: Quantity
    alerts: int = Field(ge=0)


class AlertItem(StrictModel):
    id: str
    object_id: Slug
    code: Code
    severity: Severity
    message: LocalizedText
    raised_at: datetime
    acknowledged: bool = False


class ResourceState(StrictModel):
    resource_id: Slug
    name: LocalizedText
    unit: str
    level: float
    capacity: float | None = None
    status: HealthStatus
    trend: Literal["rising", "stable", "falling"] = "stable"


class TimeSeriesPoint(StrictModel):
    ts: float = Field(description="Unix epoch seconds.")
    value: float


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
    autonomy_hours: Quantity
    resources: list[ResourceState]
    timeseries: list[TimeSeriesChannel]
    alerts: list[AlertItem]


class EventJournalEntry(StrictModel):
    id: str
    object_id: Slug | None
    code: Code
    severity: Severity
    message: LocalizedText
    params: dict[str, str | float | int | bool]
    raised_at: datetime
    resolved_at: datetime | None = None
    decision: str | None = None


class SimulationStatus(StrictModel):
    scenario_id: Slug | None
    running: bool
    sim_time: float = Field(description="Simulated minutes from scenario start.")
    real_time: float = Field(description="Wall-clock seconds of simulation runtime.")
    speed_factor: float


class SavedPlan(StrictModel):
    plan_id: str
    scenario_id: Slug
    created_at: datetime
    actions: list[dict]


from typing import Literal  # noqa: E402  (Literal used above, import below to avoid F821)

