import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { EventIcon } from "../../components/EventBits";
import { useNewIds } from "../../hooks/motion";
import { useEventText } from "../../hooks/useEventText";
import type { EventJournalEntry } from "../../types/api";

const MAX_VISIBLE = 3;
const SHOW_MS = 7000;
const LEAVE_MS = 240;

/**
 * Short notifications for warnings and critical events raised while the page
 * is open. Each event id notifies once; the journal keeps everything.
 */
export default function EventToasts({ events, runId }: { events: EventJournalEntry[] | null; runId: string }) {
  const { t } = useTranslation();
  const fresh = useNewIds(events?.map((e) => e.id) ?? null, runId);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const shown = (events ?? []).filter((e) => fresh.has(e.id) && e.severity !== "info" && !dismissed.has(e.id)).slice(0, MAX_VISIBLE);
  return (
    <div className="toasts" role="status" aria-label={t("workspace.notifications")}>
      {shown.map((e) => (
        <Toast key={e.id} event={e} onDone={() => setDismissed((d) => new Set(d).add(e.id))} />
      ))}
    </div>
  );
}

function Toast({ event, onDone }: { event: EventJournalEntry; onDone: () => void }) {
  const { t } = useTranslation();
  const text = useEventText();
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLeaving(true), SHOW_MS);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    if (!leaving) return;
    const id = setTimeout(onDone, LEAVE_MS);
    return () => clearTimeout(id);
    // onDone is recreated every render; the timer must start once.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);
  return (
    <div className={`toast toast--${event.severity} ${leaving ? "toast--leaving" : ""}`}>
      <EventIcon code={event.code} />
      <p>
        <strong>{t(`common.severity.${event.severity}`)}.</strong> {text(event.code, event.message)}
      </p>
      <button type="button" aria-label={t("common.close")} onClick={() => setLeaving(true)}>
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
