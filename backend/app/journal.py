"""Event Journal in-memory store. Persisted to SQLite by Developer 1."""
from __future__ import annotations

import uuid
from datetime import UTC, datetime

from .event_messages import event_message
from .models.api import EventJournalEntry
from .modules.digital_twin import StepEvent


class EventJournal:
    def __init__(self) -> None:
        self._entries: list[EventJournalEntry] = []

    def append(self, entry: EventJournalEntry) -> None:
        self._entries.append(entry)

    def append_event(self, *, object_id: str | None, step_event: StepEvent) -> EventJournalEntry:
        """Convert a physics StepEvent (app/modules/digital_twin.py) into a
        journal entry with a bilingual message (app/event_messages.py) and append it."""
        entry = EventJournalEntry(
            id=str(uuid.uuid4()),
            object_id=object_id,
            code=step_event.code,
            severity=step_event.severity,  # pydantic coerces the matching str to Severity
            message=event_message(step_event.code),
            params=step_event.params,
            raised_at=datetime.now(UTC),
        )
        self.append(entry)
        return entry

    def list_events(
        self,
        *,
        object_id: str | None = None,
        severity: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[EventJournalEntry]:
        entries = self._entries
        if object_id:
            entries = [e for e in entries if e.object_id == object_id]
        if severity:
            entries = [e for e in entries if e.severity.value == severity]
        return entries[offset : offset + limit]


event_journal = EventJournal()
