/** Shared pieces for journal entries and alerts: category icon, lifecycle badge, acknowledge action. */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { resolveAppMode } from "../app/appMode";
import { canAcknowledge, EVENT_ICON, eventTypeOf } from "../domain/events";
import type { EventStatus } from "../types/api";
import { ErrorState } from "./states";

export function EventIcon({ code }: { code: string }) {
  const { t } = useTranslation();
  const type = eventTypeOf(code);
  return (
    <span className="event-icon" title={t(`eventType.${type}`)}>
      <span aria-hidden="true">{EVENT_ICON[type]}</span>
      <span className="visually-hidden">{t(`eventType.${type}`)}</span>
    </span>
  );
}

export function EventStatusBadge({ status }: { status: EventStatus }) {
  const { t } = useTranslation();
  return <span className={`event-status event-status--${status}`}>{t(`eventStatus.${status}`)}</span>;
}

/**
 * Operator action: active → acknowledged (journaling only; never resolves).
 * Hidden in public mode (UI only — the backend gates it with X-Demo-Token).
 */
export function AcknowledgeButton({ id, status, onDone }: { id: string; status: EventStatus; onDone?: () => void | Promise<void> }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!canAcknowledge(status) || resolveAppMode() === "public") return null;
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.acknowledgeEvent(id);
      await onDone?.();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" className="button--small" disabled={busy} aria-busy={busy} onClick={() => void run()}>
        {busy ? t("events.acknowledging") : t("events.acknowledge")}
      </button>
      {error ? <ErrorState error={error} inline /> : null}
    </>
  );
}
