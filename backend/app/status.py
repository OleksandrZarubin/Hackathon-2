"""Static resource/object status snapshot, derived only from configured levels.

This is deliberately *not* the Rule-Based Anomaly Detector (Phase B5) or the
Autonomy Forecast Engine (Phase B3) — both require live state produced by the
Digital Twin Simulator. Before any simulation step has run, the only honest
signal available is how each resource's configured ``initial_level`` compares
to its own ``reserve_level`` / ``capacity``. This module computes exactly that
and nothing more; it must not be mistaken for a physics-based forecast.
"""
from __future__ import annotations

from .models.common import HealthStatus
from .models.object_config import ObjectConfig, Resource

_SEVERITY_ORDER: dict[HealthStatus, int] = {
    HealthStatus.ok: 0,
    HealthStatus.degraded: 1,
    HealthStatus.critical: 2,
    HealthStatus.offline: 3,
}


def resource_status(resource: Resource) -> HealthStatus:
    """Classify a single resource from its configured level, with no simulation input.

    Only ``reserve_level`` is an honest signal here: it is the one threshold
    the schema itself defines for a resource. There is no schema-level
    "critical" threshold for a bare resource (that needs sensor normal_min/
    normal_max or the anomaly detector — see Phase B5), and a flow-type
    resource such as instantaneous solar output can legitimately read 0
    without anything being wrong, so a zero level is never classified as
    critical here.
    """
    level = resource.initial_level
    if level is None or resource.reserve_level is None:
        return HealthStatus.ok
    if level <= resource.reserve_level:
        return HealthStatus.degraded
    return HealthStatus.ok


def object_status(cfg: ObjectConfig) -> HealthStatus:
    """Worst resource status across the object, by severity order."""
    worst = HealthStatus.ok
    for r in cfg.resources:
        s = resource_status(r)
        if _SEVERITY_ORDER[s] > _SEVERITY_ORDER[worst]:
            worst = s
    return worst
