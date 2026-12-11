"""Event Journal API."""
from __future__ import annotations
from fastapi import APIRouter, Query
from ..models.api import EventJournalEntry

router = APIRouter(prefix="/events", tags=["events"])


@router.get("", response_model=list[EventJournalEntry])
async def list_events(
    object_id: str | None = Query(None),
    severity: str | None = Query(None),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
) -> list[EventJournalEntry]:
    from ..journal import event_journal
    return event_journal.list_events(object_id=object_id, severity=severity, limit=limit, offset=offset)
