/**
 * Event Journal — polled, filterable (object + severity server-side via the
 * contract's query params; state + code client-side).
 */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import DataFreshness from "../../components/DataFreshness";
import ObjectSelector from "../../components/ObjectSelector";
import QueryState from "../../components/QueryState";
import { formatDateTime } from "../../domain/format";
import { SEVERITIES } from "../../domain/status";
import { POLL, useApiQuery } from "../../hooks/useApiQuery";
import { useLocalized } from "../../i18n/localized";
import type { Severity } from "../../types/api";

type StateFilter = "" | "active" | "resolved";
const LIMIT = 200;

export default function EventsPage() {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const [objectId, setObjectId] = useState("");
  const [severity, setSeverity] = useState<Severity | "">("");
  const [state, setState] = useState<StateFilter>("");
  const [code, setCode] = useState("");

  const objects = useApiQuery(() => api.listObjects(), []);
  const q = useApiQuery(() => api.listEvents({ object_id: objectId || undefined, severity: severity || undefined, limit: LIMIT }), [objectId, severity], { pollMs: POLL.events });

  const objectName = (id: string | null) => {
    if (!id) return t("events.system");
    const o = objects.data?.find((x) => x.id === id);
    return o ? loc(o.name) : id;
  };

  const visible = useMemo(() => {
    const needle = code.trim().toLowerCase();
    return (q.data ?? []).filter(
      (e) => (!state || (state === "resolved") === (e.resolved_at !== null)) && (!needle || e.code.toLowerCase().includes(needle) || loc(e.message).toLowerCase().includes(needle)),
    );
  }, [q.data, state, code, loc]);

  const filtersActive = !!(objectId || severity || state || code);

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
            <option value="active">{t("events.active")}</option>
            <option value="resolved">{t("events.resolvedState")}</option>
          </select>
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
                <th scope="col">{t("events.resolved")}</th>
                <th scope="col">{t("events.decision")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((ev) => (
                <tr key={ev.id} className={ev.resolved_at ? "row--resolved" : undefined}>
                  <td className={`severity severity--${ev.severity}`}>{t(`common.severity.${ev.severity}`)}</td>
                  <td>{formatDateTime(ev.raised_at, lang)}</td>
                  <td>{objectName(ev.object_id)}</td>
                  <td>{loc(ev.message)}</td>
                  <td>
                    <code>{ev.code}</code>
                  </td>
                  <td>{ev.resolved_at ? formatDateTime(ev.resolved_at, lang) : <strong>{t("events.active")}</strong>}</td>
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
