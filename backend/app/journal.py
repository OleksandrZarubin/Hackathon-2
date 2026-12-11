"""Event Journal in-memory store. Persisted to SQLite by Developer 1.

Lifecycle (frontend feedback, Phase B3/B4 follow-up): a "raised"
StepEvent creates a new `status=active` entry and remembers it as the
*open* entry for its `(simulation_run_id, object_id, condition_key)`; a
later "resolved" StepEvent for that same key fills THAT SAME entry's
`resolved_at` (status -> resolved) instead of creating a second one.
`acknowledge()` is a separate operator action (active -> acknowledged)
that never resolves anything by itself — resolution only ever happens via
a "resolved" StepEvent, i.e. the underlying condition actually clearing.
"""
from __future__ import annotations

import uuid
from datetime import UTC, datetime

from .event_messages import event_message
from .models.api import EventJournalEntry
from .models.common import EventStatus
from .modules.digital_twin import StepEvent


class EventJournal:
    def __init__(self) -> None:
        self._entries: list[EventJournalEntry] = []
        self._entries_by_id: dict[str, EventJournalEntry] = {}
        # (simulation_run_id, object_id, condition_key) -> open entry id.
        # Keyed by run id so a condition recurring in a LATER run is never
        # confused with a stale open entry from a previous one.
        self._open_entries: dict[tuple[str | None, str | None, str], str] = {}

    def append(self, entry: EventJournalEntry) -> None:
        self._entries.append(entry)
        self._entries_by_id[entry.id] = entry

    def append_event(
        self, *, object_id: str | None, simulation_run_id: str | None, step_event: StepEvent
    ) -> EventJournalEntry | None:
        """Convert a physics StepEvent (app/modules/digital_twin.py) into a
        journal entry with a bilingual message (app/event_messages.py).

        Returns None for a "resolved" event whose matching "raised" entry
        isn't found (should not normally happen — each DigitalTwin starts
        its own _active_conditions fresh per run, so "resolved" only ever
        follows a "raised" within the same run).
        """
        now = datetime.now(UTC)

        if step_event.lifecycle == "resolved":
            key = (simulation_run_id, object_id, step_event.condition_key)
            entry_id = self._open_entries.pop(key, None)
            if entry_id is None:
                return None
            entry = self._entries_by_id.get(entry_id)
            if entry is not None:
                entry.status = EventStatus.resolved
                entry.resolved_at = now
            return entry

        status = EventStatus.resolved if step_event.lifecycle == "instant" else EventStatus.active
        entry = EventJournalEntry(
            id=str(uuid.uuid4()),
            object_id=object_id,
            simulation_run_id=simulation_run_id,
            code=step_event.code,
            severity=step_event.severity,  # pydantic coerces the matching str to Severity
            status=status,
            message=event_message(step_event.code),
            params=step_event.params,
            raised_at=now,
            resolved_at=now if status == EventStatus.resolved else None,
        )
        self.append(entry)
        if step_event.lifecycle == "raised":
            key = (simulation_run_id, object_id, step_event.condition_key)
            self._open_entries[key] = entry.id
        return entry

    def acknowledge(self, entry_id: str) -> EventJournalEntry | None:
        """Operator action: active -> acknowledged. Idempotent if already
        acknowledged. Returns None if the entry doesn't exist or is already
        resolved (acknowledging a closed event is not meaningful — the
        cause it would flag as "seen" is no longer present)."""
        entry = self._entries_by_id.get(entry_id)
        if entry is None or entry.status == EventStatus.resolved:
            return None
        if entry.status == EventStatus.active:
            entry.status = EventStatus.acknowledged
            entry.acknowledged_at = datetime.now(UTC)
        return entry

    def list_events(
        self,
        *,
        object_id: str | None = None,
        simulation_run_id: str | None = None,
        status: str | None = None,
        severity: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[EventJournalEntry]:
        entries = self._entries
        if object_id:
            entries = [e for e in entries if e.object_id == object_id]
        if simulation_run_id:
            entries = [e for e in entries if e.simulation_run_id == simulation_run_id]
        if status:
            entries = [e for e in entries if e.status.value == status]
        if severity:
            entries = [e for e in entries if e.severity.value == severity]
        return entries[offset : offset + limit]


event_journal = EventJournal()
