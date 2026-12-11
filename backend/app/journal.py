"""Event Journal in-memory store. Persisted to SQLite by Developer 1."""
from __future__ import annotations

from .models.api import EventJournalEntry


class EventJournal:
    def __init__(self) -> None:
        self._entries: list[EventJournalEntry] = []

    def append(self, entry: EventJournalEntry) -> None:
        self._entries.append(entry)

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
