"""Event Journal API."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query

from ..models.api import EventJournalEntry
from ..security import require_demo_token

router = APIRouter(prefix="/events", tags=["events"])


@router.get("", response_model=list[EventJournalEntry])
async def list_events(
    object_id: str | None = Query(None),
    simulation_run_id: str | None = Query(
        None, description="Filter to one simulation run — pass the current one from GET /simulation/status "
        "for 'this run only'; omit for all history."
    ),
    status: Literal["active", "acknowledged", "resolved"] | None = Query(None),
    severity: str | None = Query(None),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
) -> list[EventJournalEntry]:
    from ..journal import event_journal
    return event_journal.list_events(
        object_id=object_id, simulation_run_id=simulation_run_id, status=status, severity=severity,
        limit=limit, offset=offset,
    )


@router.post("/{event_id}/acknowledge", response_model=EventJournalEntry, dependencies=[Depends(require_demo_token)])
async def acknowledge_event(event_id: str) -> EventJournalEntry:
    """Operator action: active -> acknowledged. Never resolves the event
    itself (S-4-style separation: an operator's acknowledgment is a
    journaling action, not a claim the underlying condition is fixed)."""
    from ..journal import event_journal
    entry = event_journal.acknowledge(event_id)
    if entry is None:
        raise HTTPException(404, f"Event '{event_id}' not found, or already resolved")
    return entry
