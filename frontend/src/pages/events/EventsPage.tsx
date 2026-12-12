/**
 * Event Journal — polled, filterable. Object, severity, lifecycle status and
 * simulation run are server-side filters (contract 0.3.1); text search is
 * client-side. Default scope: the current run (as the backend recommends),
 * with a toggle to browse all history. Reset never deletes history.
 */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import DataFreshness from "../../components/DataFreshness";
import { AcknowledgeButton, EventIcon, EventStatusBadge } from "../../components/EventBits";
import { useEventText } from "../../hooks/useEventText";
import ObjectSelector from "../../components/ObjectSelector";
import QueryState from "../../components/QueryState";
import { formatDateTime } from "../../domain/format";
import { EVENT_STATUSES } from "../../domain/events";
import { SEVERITIES } from "../../domain/status";
import { POLL, useApiQuery } from "../../hooks/useApiQuery";
import { useLocalized } from "../../i18n/localized";
import type { EventStatus, Severity } from "../../types/api";

type StateFilter = "" | EventStatus;
type RunScope = "current" | "all";
const LIMIT = 200;

export default function EventsPage() {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const [objectId, setObjectId] = useState("");
  const [severity, setSeverity] = useState<Severity | "">("");
  const [state, setState] = useState<StateFilter>("");
  const [code, setCode] = useState("");
  const [scope, setScope] = useState<RunScope>("current");
  const text = useEventText();

  const objects = useApiQuery(() => api.listObjects(), []);
  const sim = useApiQuery(() => api.simulationStatus(), [], { pollMs: POLL.live });
  const runId = sim.data?.simulation_run_id ?? null;
  // "Current run" only narrows the list when a run exists; otherwise all history is shown.
  const runFilter = scope === "current" && runId ? runId : undefined;
  const q = useApiQuery(
    () => api.listEvents({ object_id: objectId || undefined, severity: severity || undefined, status: state || undefined, simulation_run_id: runFilter, limit: LIMIT }),
    [objectId, severity, state, runFilter],
    { pollMs: POLL.events },
  );

  const objectName = (id: string | null) => {
    if (!id) return t("events.system");
    const o = objects.data?.find((x) => x.id === id);
    return o ? loc(o.name) : id;
  };

  const visible = useMemo(() => {
    const needle = code.trim().toLowerCase();
    return (q.data ?? []).filter(
      (e) => !needle || e.code.toLowerCase().includes(needle) || text(e.code, e.message).toLowerCase().includes(needle),
    );
  }, [q.data, code, text]);

  const filtersActive = !!(objectId || severity || state || code || scope !== "current");

  return (
    <section className="page">
      <header className="page__header">
        <h1>{t("events.title")}</h1>
        <DataFreshness updatedAt={q.updatedAt} isStale={q.isStale} pollMs={q.pollMs} />
      </header>

      <div className="filters" role="search">
        <ObjectSelector value={objectId} onChange={setObjectId} allowAll label={t("events.object")} />
        <div className="field">
          <label htmlFor="ev-sev">{t("events.severity")}</label>
          <select id="ev-sev" value={severity} onChange={(e) => setSeverity(e.target.value as Severity | "")}>
            <option value="">{t("common.all")}</option>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {t(`common.severity.${s}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ev-state">{t("events.state")}</label>
          <select id="ev-state" value={state} onChange={(e) => setState(e.target.value as StateFilter)}>
            <option value="">{t("common.all")}</option>
            {EVENT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {t(`eventStatus.${st}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ev-run">{t("events.run")}</label>
          <select id="ev-run" value={scope} onChange={(e) => setScope(e.target.value as RunScope)}>
            <option value="current">{t("events.currentRun")}</option>
            <option value="all">{t("events.allRuns")}</option>
          </select>
          {scope === "current" && !runId && <span className="muted small">{t("events.noCurrentRun")}</span>}
        </div>
        <div className="field">
          <label htmlFor="ev-code">{t("events.search")}</label>
          <input id="ev-code" type="search" value={code} onChange={(e) => setCode(e.target.value)} />
        </div>
        {filtersActive && (
          <button
            type="button"
            className="filters__reset"
            onClick={() => {
              setObjectId("");
              setSeverity("");
              setState("");
              setCode("");
              setScope("current");
            }}
          >
            {t("common.resetFilters")}
          </button>
        )}
      </div>

      <QueryState loading={q.loading} error={q.error} hasData={q.data !== null} isEmpty={visible.length === 0} emptyTitle={filtersActive ? t("events.noMatches") : t("events.noEvents")} onRetry={q.refresh}>
        <p className="muted small">{t("events.shown", { count: visible.length })}</p>
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{t("events.severity")}</th>
                <th scope="col">{t("events.raised")}</th>
                <th scope="col">{t("events.object")}</th>
                <th scope="col">{t("events.message")}</th>
                <th scope="col">{t("events.code")}</th>
                <th scope="col">{t("events.status")}</th>
                <th scope="col">{t("events.decision")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((ev) => (
                <tr key={ev.id} className={ev.status === "resolved" ? "row--resolved" : undefined}>
                  <td className={`severity severity--${ev.severity}`}>
                    <EventIcon code={ev.code} /> {t(`common.severity.${ev.severity}`)}
                  </td>
                  <td>{formatDateTime(ev.raised_at, lang)}</td>
                  <td>{objectName(ev.object_id)}</td>
                  <td>{text(ev.code, ev.message)}</td>
                  <td>
                    <code>{ev.code}</code>
                  </td>
                  <td>
                    <EventStatusBadge status={ev.status} />
                    {ev.status === "resolved" && ev.resolved_at && <div className="muted small">{formatDateTime(ev.resolved_at, lang)}</div>}
                    {ev.status === "acknowledged" && ev.acknowledged_at && <div className="muted small">{formatDateTime(ev.acknowledged_at, lang)}</div>}
                    <AcknowledgeButton id={ev.id} status={ev.status} onDone={q.refresh} />
                  </td>
                  <td>{ev.decision ?? t("common.notAvailable")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </QueryState>
    </section>
  );
}
