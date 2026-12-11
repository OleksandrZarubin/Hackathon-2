"""Convert a running DigitalTwin's state into the existing API response models.

Kept separate from app/registry.py on purpose: the registry's job is
loading/validating the static config (Phase B1); this module's job is
reading the live result of a simulation. The API layer (app/api/objects.py)
decides which one to use for a given request.
"""
from __future__ import annotations

from ..models.api import (
    ObjectDetail,
    ObjectSummary,
    ResourceState,
    TimeSeriesChannel,
    TimeSeriesPoint,
)
from ..models.object_config import ObjectConfig
from ..status import classify_level, worst_status
from .digital_twin import DigitalTwin

_TREND_EPSILON = 1e-6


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


def build_live_summary(twin: DigitalTwin) -> ObjectSummary:
    cfg = twin.cfg
    resources = _resource_states(cfg, twin)
    unserved_alerts = sum(1 for c in twin.state.consumers.values() if not c.served)
    return ObjectSummary(
        id=cfg.id,
        name=cfg.name,
        category=cfg.category,
        status=worst_status([r.status for r in resources]),
        autonomy_hours=None,
        alerts=unserved_alerts,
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
        autonomy_hours=None,
        resources=resources,
        timeseries=[],
        alerts=[],
    )


_CHANNEL_UNITS: dict[str, str] = {
    "voltage_v": "V",
    "current_a": "A",
    "load_power_kw": "kW",
    "served_power_kw": "kW",
    "grid_power_kw": "kW",
    "solar_power_kw": "kW",
    "battery_power_kw": "kW",
    "battery_soc_percent": "%",
    "battery_temperature_c": "degC",
    "fuel_remaining_l": "L",
    "water_remaining_l": "L",
    "indoor_temperature_c": "degC",
    "outdoor_temperature_c": "degC",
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
    samples = twin.state.telemetry
    if since is not None:
        samples = [s for s in samples if s["ts_minute"] >= since]
    samples = samples[-limit:]

    keys = {k for s in samples for k in s if k != "ts_minute"}
    if resource is not None:
        keys &= {resource}

    channels = []
    for key in sorted(keys):
        points = [TimeSeriesPoint(ts=s["ts_minute"], value=s[key]) for s in samples if key in s]
        channels.append(
            TimeSeriesChannel(
                resource_id=key,
                quantity=key,
                unit=_CHANNEL_UNITS.get(key, ""),
                data=points,
            )
        )
    return channels
