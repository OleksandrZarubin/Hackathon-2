"""Objects API — drives Dispatcher Dashboard and Object Analytics.

Each handler prefers the live Digital Twin state (app/modules/view.py)
when a simulation is currently running for the requested object_id, and
falls back to the static config-derived snapshot (app/registry.py)
otherwise — e.g. before any simulation has been started.
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Path, Query

from ..models.api import AlertItem, ObjectDetail, ObjectSummary, TimeSeriesChannel

router = APIRouter(prefix="/objects", tags=["objects"])


def _active_twin_for(object_id: str):
    from ..simulator import sim_engine

    twin = sim_engine.current_twin()
    return twin if twin is not None and twin.cfg.id == object_id else None


@router.get("", response_model=list[ObjectSummary])
async def list_objects() -> list[ObjectSummary]:
    """Return summary list of all community objects."""
    from ..modules.view import build_live_summary
    from ..registry import object_registry
    from ..simulator import sim_engine

    summaries = object_registry.list_summaries()
    twin = sim_engine.current_twin()
    if twin is not None:
        live = build_live_summary(twin)
        summaries = [live if s.id == live.id else s for s in summaries]
    return summaries


@router.get("/{object_id}", response_model=ObjectDetail)
async def get_object(object_id: str = Path(...)) -> ObjectDetail:
    from ..modules.view import build_live_detail
    from ..registry import object_registry

    twin = _active_twin_for(object_id)
    if twin is not None:
        return build_live_detail(twin)

    obj = object_registry.get_detail(object_id)
    if obj is None:
        raise HTTPException(404, f"Object '{object_id}' not found")
    return obj


@router.get("/{object_id}/timeseries", response_model=list[TimeSeriesChannel])
async def get_timeseries(
    object_id: str = Path(...),
    resource: str | None = Query(None),
    since: float | None = Query(None),
    limit: int = Query(200, ge=1, le=1000),
) -> list[TimeSeriesChannel]:
    from ..modules.view import build_live_timeseries
    from ..registry import object_registry

    twin = _active_twin_for(object_id)
    if twin is not None:
        return build_live_timeseries(twin, resource=resource, since=since, limit=limit)
    return object_registry.get_timeseries(object_id, resource=resource, since=since, limit=limit)


@router.get("/{object_id}/alerts", response_model=list[AlertItem])
async def get_alerts(object_id: str = Path(...)) -> list[AlertItem]:
    """Real active/acknowledged alerts for the object's current simulation
    run (frontend feedback section 3) — built from the Event Journal, the
    same single source list_events() reads, not a separate store. Empty
    when no simulation is currently running for this object (there is no
    "current run" to show; history remains reachable via GET /events)."""
    from ..modules.view import build_live_alerts
    from ..registry import object_registry

    twin = _active_twin_for(object_id)
    if twin is not None:
        return build_live_alerts(twin)

    if object_registry.get_config(object_id) is None:
        raise HTTPException(404, f"Object '{object_id}' not found")
    return []
