"""Convert a running DigitalTwin's state into the existing API response models.

Kept separate from app/registry.py on purpose: the registry's job is
loading/validating the static config (Phase B1); this module's job is
reading the live result of a simulation. The API layer (app/api/objects.py)
decides which one to use for a given request.
"""
from __future__ import annotations

from datetime import UTC, datetime

from ..models.api import (
    AlertItem,
    ObjectDetail,
    ObjectSummary,
    Quantity,
    ResourceState,
    TimeSeriesChannel,
    TimeSeriesPoint,
)
from ..models.object_config import ObjectConfig
from ..status import classify_level, worst_status
from .digital_twin import DigitalTwin
from .forecast import forecast_autonomy

_TREND_EPSILON = 1e-6

# GET /objects and GET /objects/{id} are polled frequently (ADR-004), so
# the embedded autonomy_hours uses a shorter horizon than the dedicated
# /simulation/forecast endpoint's 7-day default — forecast_autonomy()
# already caches per sim_time, so this only costs real compute once per
# step, not once per poll, but a 7-day horizon's worst case is still more
# than a polled endpoint should risk.
_LIVE_VIEW_HORIZON_MINUTES = 48 * 60.0


def _live_autonomy_hours(twin: DigitalTwin) -> Quantity | None:
    trace = forecast_autonomy(twin, horizon_minutes=_LIVE_VIEW_HORIZON_MINUTES)
    overall = trace.overall
    if not overall.applicable or overall.hours is None:
        return None
    return Quantity(value=round(overall.hours, 2), unit="h")


def _trend(resource_id: str, twin: DigitalTwin) -> str:
    prev = twin.state.prev_resource_levels.get(resource_id)
    curr = twin.state.resource_levels.get(resource_id)
    if prev is None or curr is None:
        return "stable"
    delta = curr - prev
    if delta > _TREND_EPSILON:
        return "rising"
    if delta < -_TREND_EPSILON:
        return "falling"
    return "stable"


def _resource_states(cfg: ObjectConfig, twin: DigitalTwin) -> list[ResourceState]:
    states = []
    for r in cfg.resources:
        level = twin.state.resource_levels.get(r.id, r.initial_level or 0.0)
        states.append(
            ResourceState(
                resource_id=r.id,
                name=r.name,
                unit=r.unit,
                level=level,
                capacity=r.capacity,
                status=classify_level(level, r.reserve_level),
                trend=_trend(r.id, twin),
            )
        )
    return states


def build_live_alerts(twin: DigitalTwin) -> list[AlertItem]:
    """The real source of ObjectDetail.alerts / GET /objects/{id}/alerts —
    a trimmed, object-scoped PROJECTION of the Event Journal's entries for
    this object_id + the twin's current simulation_run_id, not an
    independently-maintained second store (frontend feedback section 3).
    Only non-resolved entries count as "alerts" here; resolved history is
    still reachable via GET /events with an explicit status filter.
    """
    from ..journal import event_journal

    entries = event_journal.list_events(
        object_id=twin.cfg.id, simulation_run_id=twin.state.run_id, limit=10_000
    )
    alerts = []
    for e in entries:
        if e.status.value == "resolved":
            continue
        alerts.append(
            AlertItem(
                id=e.id,
                object_id=e.object_id or twin.cfg.id,
                type=e.code.split(".")[0],
                reason_code=e.code,
                severity=e.severity,
                status=e.status,
                timestamp=e.raised_at,
                message=e.message,
                params=e.params,
                acknowledged_at=e.acknowledged_at,
                resolved_at=e.resolved_at,
            )
        )
    return alerts


def build_live_summary(twin: DigitalTwin) -> ObjectSummary:
    cfg = twin.cfg
    resources = _resource_states(cfg, twin)
    alerts = build_live_alerts(twin)
    return ObjectSummary(
        id=cfg.id,
        name=cfg.name,
        category=cfg.category,
        status=worst_status([r.status for r in resources]),
        autonomy_hours=_live_autonomy_hours(twin),
        alerts=len(alerts),
    )


def build_live_detail(twin: DigitalTwin) -> ObjectDetail:
    cfg = twin.cfg
    resources = _resource_states(cfg, twin)
    return ObjectDetail(
        id=cfg.id,
        name=cfg.name,
        description=cfg.description,
        category=cfg.category,
        status=worst_status([r.status for r in resources]),
        autonomy_hours=_live_autonomy_hours(twin),
        resources=resources,
        timeseries=[],
        alerts=build_live_alerts(twin),
    )


_CHANNEL_UNITS: dict[str, str] = {
    "voltage_v": "V",
    "current_a": "A",
    "load_power_kw": "kW",
    "served_power_kw": "kW",
    "grid_power_kw": "kW",
    "solar_power_kw": "kW",
    "generator_power_kw": "kW",
    "battery_power_kw": "kW",
    "battery_soc_percent": "%",
    "battery_temperature_c": "degC",
    "fuel_remaining_l": "L",
    "water_remaining_l": "L",
    "indoor_temperature_c": "degC",
    "outdoor_temperature_c": "degC",
    "ml_anomaly_score": "score",
}


def build_live_timeseries(
    twin: DigitalTwin,
    *,
    resource: str | None,
    since: float | None,
    limit: int,
) -> list[TimeSeriesChannel]:
    """Transpose the twin's per-step telemetry samples into channels.

    `resource` filters by channel key (e.g. "battery_soc_percent"), not by
    object_config resource id, since one telemetry sample mixes several
    distinct physical quantities per step.
    """
    _META_KEYS = {"ts_minute", "ts_unix", "created_at_unix"}
    samples = twin.state.telemetry
    if since is not None:
        samples = [s for s in samples if s["ts_minute"] >= since]
    samples = samples[-limit:]

    keys = {k for s in samples for k in s if k not in _META_KEYS}
    if resource is not None:
        keys &= {resource}

    channels = []
    for key in sorted(keys):
        points = [
            TimeSeriesPoint(
                ts=s["ts_unix"],
                simulation_minute=s["ts_minute"],
                value=s[key],
                created_at=datetime.fromtimestamp(s["created_at_unix"], tz=UTC),
            )
            for s in samples
            if key in s
        ]
        channels.append(
            TimeSeriesChannel(
                resource_id=key,
                quantity=key,
                unit=_CHANNEL_UNITS.get(key, ""),
                data=points,
            )
        )
    return channels
