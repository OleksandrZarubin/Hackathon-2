/**
 * Dispatcher Dashboard — all objects, their state, reserves, alarms,
 * warnings and maintenance; links to analytics. Sortable + filterable.
 *
 * Contract note: ObjectSummary carries only an alert count, so per-object
 * details are fetched too (allSettled: one failing object does not hide the
 * rest). An aggregated endpoint would reduce requests — see FRONTEND_NEXT.md.
 *
 * Backend B2: only the object of the active run has live state (marked in
 * the table); `autonomy_hours` is null when no deficit is forecast or no run (sorted last, shown as
 * unavailable); live detail has no alert list, so the summary's alert count
 * is shown as "unclassified" only if it exceeds the detail's alert list
 * (by contract 0.3.1 they are equal; this covers a failed detail load).
 */
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import AlertBadge from "../../components/AlertBadge";
import DataFreshness from "../../components/DataFreshness";
import QueryState from "../../components/QueryState";
import ResourceLevelBar from "../../components/ResourceLevelBar";
import StatusBadge from "../../components/StatusBadge";
import { formatHours } from "../../domain/format";
import { HEALTH_STATUSES, healthRank } from "../../domain/status";
import { POLL, useApiQuery } from "../../hooks/useApiQuery";
import { useLocalized } from "../../i18n/localized";
import type { HealthStatus, ObjectDetail, ObjectSummary } from "../../types/api";

interface Row {
  summary: ObjectSummary;
  detail: ObjectDetail | null;
  alarms: number;
  warnings: number;
  /** Alerts counted by the summary but not present in the detail's alert list. */
  unclassified: number;
  maintenanceDue: number | null;
  overdue: number;
}

type SortKey = "name" | "status" | "autonomy" | "alarms";

async function loadRows(): Promise<Row[]> {
  const list = await api.listObjects();
  const details = await Promise.allSettled(list.map((o) => api.getObject(o.id)));
  return list.map((summary, i) => {
    const d = details[i].status === "fulfilled" ? details[i].value : null;
    // Contract 0.3.1: detail.alerts = the run's non-resolved events (active + acknowledged).
    const active = d?.alerts.filter((a) => a.status !== "resolved") ?? [];
    const alarms = active.filter((a) => a.severity === "critical").length;
    const warnings = active.filter((a) => a.severity === "warning").length;
    return {
      summary,
      detail: d,
      alarms,
      warnings,
      // Summary count == len(detail.alerts) by contract; any remainder (e.g. detail failed to load) stays visible.
      unclassified: Math.max(0, summary.alerts - active.length),
      maintenanceDue: d?.maintenance ? d.maintenance.length : null,
      overdue: d?.maintenance?.filter((m) => m.overdue).length ?? 0,
    };
  });
}

export default function DispatcherPage() {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const navigate = useNavigate();
  const q = useApiQuery(loadRows, [], { pollMs: POLL.list });
  const sim = useApiQuery(() => api.simulationStatus(), [], { pollMs: POLL.list });
  const liveId = sim.data?.scenario_id ? sim.data.object_id : null;

  const [statusFilter, setStatusFilter] = useState<HealthStatus | "">("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "status", dir: -1 });

  const rows = useMemo(() => q.data ?? [], [q.data]);
  const categories = useMemo(() => [...new Set(rows.map((r) => r.summary.category))].sort(), [rows]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const filtered = rows.filter(
      (r) =>
        (!statusFilter || r.summary.status === statusFilter) &&
        (!categoryFilter || r.summary.category === categoryFilter) &&
        (!needle || loc(r.summary.name).toLowerCase().includes(needle) || r.summary.id.includes(needle)),
    );
    const cmp = (a: Row, b: Row): number => {
      switch (sort.key) {
        case "name":
          return loc(a.summary.name).localeCompare(loc(b.summary.name), lang);
        case "status":
          return healthRank(a.summary.status) - healthRank(b.summary.status);
        case "autonomy":
          return (a.summary.autonomy_hours?.value ?? 0) - (b.summary.autonomy_hours?.value ?? 0);
        case "alarms":
          return a.alarms * 100 + a.warnings + a.unclassified - (b.alarms * 100 + b.warnings + b.unclassified);
      }
    };
    // Unknown autonomy always sorts last, whatever the direction.
    const unknownLast = (a: Row, b: Row) => (sort.key === "autonomy" ? Number(a.summary.autonomy_hours === null) - Number(b.summary.autonomy_hours === null) : 0);
    return [...filtered].sort((a, b) => unknownLast(a, b) || cmp(a, b) * sort.dir || loc(a.summary.name).localeCompare(loc(b.summary.name), lang));
  }, [rows, statusFilter, categoryFilter, search, sort, loc, lang]);

  const totals = useMemo(
    () => ({
      objects: rows.length,
      critical: rows.filter((r) => r.summary.status === "critical").length,
      alarms: rows.reduce((s, r) => s + r.alarms, 0),
      warnings: rows.reduce((s, r) => s + r.warnings, 0),
      maintenance: rows.reduce((s, r) => s + (r.maintenanceDue ?? 0), 0),
    }),
    [rows],
  );

  const sortHeader = (key: SortKey, label: string) => {
    const active = sort.key === key;
    return (
      <th scope="col" aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
        <button type="button" className="sort-button" onClick={() => setSort({ key, dir: active ? (sort.dir === 1 ? -1 : 1) : key === "name" ? 1 : -1 })}>
          {label}
          <span aria-hidden="true">{active ? (sort.dir === 1 ? " ▲" : " ▼") : ""}</span>
        </button>
      </th>
    );
  };

  const category = (c: string) => t(`category.${c}` as "category.school", { defaultValue: c });

  return (
    <section className="page">
      <header className="page__header">
        <h1>{t("dispatcher.title")}</h1>
        <DataFreshness updatedAt={q.updatedAt} isStale={q.isStale} pollMs={q.pollMs} />
      </header>

      <QueryState loading={q.loading} error={q.error} hasData={q.data !== null} isEmpty={rows.length === 0} emptyTitle={t("dispatcher.noObjects")} onRetry={q.refresh}>
        <dl className="kpis">
          <div>
            <dt>{t("dispatcher.kpi.objects")}</dt>
            <dd>{totals.objects}</dd>
          </div>
          <div className="kpi--critical">
            <dt>{t("dispatcher.kpi.critical")}</dt>
            <dd>{totals.critical}</dd>
          </div>
          <div className="kpi--critical">
            <dt>{t("dispatcher.kpi.alarms")}</dt>
            <dd>{totals.alarms}</dd>
          </div>
          <div className="kpi--warning">
            <dt>{t("dispatcher.kpi.warnings")}</dt>
            <dd>{totals.warnings}</dd>
          </div>
          <div>
            <dt>{t("dispatcher.kpi.maintenance")}</dt>
            <dd>{totals.maintenance}</dd>
          </div>
        </dl>

        <div className="filters" role="search">
          <div className="field">
            <label htmlFor="disp-search">{t("dispatcher.search")}</label>
            <input id="disp-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="disp-status">{t("dispatcher.status")}</label>
            <select id="disp-status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as HealthStatus | "")}>
              <option value="">{t("common.all")}</option>
              {HEALTH_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`common.status.${s}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="disp-category">{t("dispatcher.category")}</label>
            <select id="disp-category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="">{t("common.all")}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {category(c)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="muted">{t("dispatcher.noMatches")}</p>
        ) : (
          <div className="table-scroll">
            <table className="table table--interactive">
              <thead>
                <tr>
                  {sortHeader("name", t("dispatcher.object"))}
                  <th scope="col">{t("dispatcher.category")}</th>
                  {sortHeader("status", t("dispatcher.status"))}
                  {sortHeader("autonomy", t("dispatcher.autonomy"))}
                  <th scope="col">{t("dispatcher.reserves")}</th>
                  {sortHeader("alarms", t("dispatcher.alarmsWarnings"))}
                  <th scope="col">{t("dispatcher.maintenance")}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const href = `/analytics/${encodeURIComponent(r.summary.id)}`;
                  return (
                    <tr key={r.summary.id} className={r.summary.status !== "ok" ? `row--attention row--${r.summary.status}` : undefined} onClick={() => navigate(href)}>
                      <th scope="row">
                        <Link to={href} onClick={(e) => e.stopPropagation()}>
                          {loc(r.summary.name)}
                        </Link>
                        {liveId === r.summary.id && <span className="live-chip">{t("dispatcher.liveSimulation")}</span>}
                      </th>
                      <td>{category(r.summary.category)}</td>
                      <td>
                        <StatusBadge status={r.summary.status} />
                      </td>
                      <td>{r.summary.autonomy_hours ? formatHours(r.summary.autonomy_hours.value, lang, t) : <span className="muted">{t("common.unavailable")}</span>}</td>
                      <td>
                        {r.detail ? (
                          <ul className="reserve-list">
                            {r.detail.resources
                              .filter((res) => res.capacity !== null)
                              .map((res) => (
                                <li key={res.resource_id}>
                                  <span className="small">{loc(res.name)}</span>
                                  <ResourceLevelBar level={res.level} capacity={res.capacity} unit={res.unit} status={res.status} reserve={res.reserve_level} label={loc(res.name)} compact />
                                </li>
                              ))}
                          </ul>
                        ) : (
                          <span className="muted">{t("common.unavailable")}</span>
                        )}
                      </td>
                      <td>
                        <AlertBadge count={r.alarms} severity="critical" /> <AlertBadge count={r.warnings} severity="warning" />
                        {r.unclassified > 0 && <span className="small"> · {t("dispatcher.unclassified", { count: r.unclassified })}</span>}
                      </td>
                      <td>
                        {r.maintenanceDue === null ? (
                          <span className="muted">{t("common.unavailable")}</span>
                        ) : (
                          <>
                            {r.maintenanceDue}
                            {r.overdue > 0 && <strong className="text-critical"> · {t("maintenance.overdueCount", { count: r.overdue })}</strong>}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </QueryState>
    </section>
  );
}
