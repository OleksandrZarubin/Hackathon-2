"""Objects API — drives Dispatcher Dashboard and Object Analytics."""
from __future__ import annotations
from fastapi import APIRouter, HTTPException, Path, Query
from ..models.api import AlertItem, ObjectDetail, ObjectSummary, TimeSeriesChannel

router = APIRouter(prefix="/objects", tags=["objects"])


@router.get("", response_model=list[ObjectSummary])
async def list_objects() -> list[ObjectSummary]:
    """Return summary list of all community objects."""
    # TODO: replace with real registry
    from ..registry import object_registry
    return object_registry.list_summaries()


@router.get("/{object_id}", response_model=ObjectDetail)
async def get_object(object_id: str = Path(...)) -> ObjectDetail:
    from ..registry import object_registry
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
    from ..registry import object_registry
    return object_registry.get_timeseries(object_id, resource=resource, since=since, limit=limit)


@router.get("/{object_id}/alerts", response_model=list[AlertItem])
async def get_alerts(object_id: str = Path(...)) -> list[AlertItem]:
    from ..registry import object_registry
    return object_registry.get_alerts(object_id)
