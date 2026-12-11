/**
 * Demo Control Panel (operator only; hidden in public mode — not a security
 * boundary, the backend must authorize simulation endpoints).
 *
 * - Scenario start / pause / step / reset with per-action busy + error state.
 * - SimulationStatus polled every second (read-only; never drives the sim).
 * - Object scope and speed control are enabled only when the active data
 *   source supports them (adapter capabilities); otherwise shown disabled.
 * - Mock-only demo controls (incidents, levels, notices) when using the Mock API.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api, getCapabilities, getDemoControls, type DemoIncident } from "../../api/client";
import ObjectSelector from "../../components/ObjectSelector";
import QueryState from "../../components/QueryState";
import { ErrorState } from "../../components/states";
import { formatNumber, formatSimTime } from "../../domain/format";
import { POLL, useApiQuery } from "../../hooks/useApiQuery";
import { useLocalized } from "../../i18n/localized";

const SPEEDS = [1, 10, 60, 300, 600];
const INCIDENTS: DemoIncident[] = ["grid_outage", "connectivity_loss", "water_supply_loss"];
type Action = "start" | "stop" | "step" | "reset" | "speed" | "demo";

export default function DemoPage() {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const scenarios = useApiQuery(() => api.listScenarios(), []);
  const caps = useApiQuery(getCapabilities, []);
  const status = useApiQuery(() => api.simulationStatus(), [], { pollMs: POLL.simulation });

  const [selected, setSelected] = useState("");
  const [scopeObject, setScopeObject] = useState("");
  const [busy, setBusy] = useState<Action | null>(null);
  const [actionError, setActionError] = useState<{ action: Action; error: unknown } | null>(null);

  const scenarioId = selected || scenarios.data?.[0]?.id || "";
  const s = status.data;
  const running = !!s?.running;
  const scenarioName = (id: string | null | undefined) => (id ? loc(scenarios.data?.find((x) => x.id === id)?.name) || id : t("common.notAvailable"));

  const act = async (action: Action, fn: () => Promise<unknown>) => {
    setBusy(action);
    setActionError(null);
    try {
      await fn();
    } catch (error) {
      setActionError({ action, error });
    } finally {
      setBusy(null);
      await status.refresh();
    }
  };

  return (
    <section className="page">
      <header className="page__header">
        <h1>{t("demo.title")}</h1>
      </header>
      <p className="notice">{t("app.simulationNotice")}</p>

      <div className="demo-grid">
        <section className="card" aria-labelledby="demo-controls">
          <h2 id="demo-controls" className="card__title">
            {t("demo.controls")}
          </h2>
          <div className="field">
            <label htmlFor="demo-scenario">{t("demo.scenario")}</label>
            <select id="demo-scenario" value={scenarioId} onChange={(e) => setSelected(e.target.value)} disabled={!scenarios.data || running}>
              {scenarios.data?.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {loc(sc.name)}
                </option>
              ))}
            </select>
            {scenarios.data && <span className="muted small">{loc(scenarios.data.find((x) => x.id === scenarioId)?.description)}</span>}
            {caps.data && !caps.data.scenarioCatalog && <span className="muted small">{t("demo.builtinCatalog")}</span>}
          </div>

          <ObjectSelector value={scopeObject} onChange={setScopeObject} allowAll label={t("demo.scope")} />
          {caps.data && !caps.data.objectScopedSimulation && <p className="muted small">{t("demo.scopeUnsupported")}</p>}

          <div className="field">
            <label htmlFor="demo-speed">{t("demo.speed")}</label>
            <select
              id="demo-speed"
              value={s?.speed_factor ?? ""}
              disabled={!caps.data?.speedControl || busy !== null}
              onChange={(e) => {
                const f = Number(e.target.value);
                void act("speed", async () => (await getDemoControls())?.setSpeed(f));
              }}
            >
              {s && !SPEEDS.includes(s.speed_factor) && <option value={s.speed_factor}>×{formatNumber(s.speed_factor, lang)}</option>}
              {SPEEDS.map((f) => (
                <option key={f} value={f}>
                  ×{f}
                </option>
              ))}
            </select>
            {caps.data && !caps.data.speedControl && <span className="muted small">{t("demo.speedUnsupported")}</span>}
          </div>

          <div className="button-row">
            <button
              type="button"
              className="button--primary"
              disabled={busy !== null || !scenarioId || running}
              aria-busy={busy === "start"}
              onClick={() => act("start", () => api.startSimulation(scenarioId, { objectId: scopeObject || null }))}
            >
              {busy === "start" ? t("demo.starting") : t("demo.start")}
            </button>
            <button type="button" disabled={busy !== null || !running} onClick={() => act("stop", () => api.stopSimulation())}>
              {t("demo.pause")}
            </button>
            <button type="button" disabled={busy !== null || !s?.scenario_id} onClick={() => act("step", () => api.stepSimulation())}>
              {t("demo.step")}
            </button>
            <button type="button" disabled={busy !== null} onClick={() => act("reset", () => api.resetSimulation())}>
              {t("demo.reset")}
            </button>
          </div>
          {actionError && (
            <div>
              <p className="small">{t("demo.actionFailed", { action: t(`demo.action.${actionError.action}`) })}</p>
              <ErrorState error={actionError.error} inline />
            </div>
          )}
        </section>

        <section className="card" aria-labelledby="demo-status" aria-live="polite">
          <h2 id="demo-status" className="card__title">
            {t("demo.status")}
          </h2>
          <QueryState loading={status.loading} error={status.error} hasData={s !== null} onRetry={status.refresh}>
            {s && (
              <dl className="kv">
                <dt>{t("demo.state")}</dt>
                <dd>
                  <span className={`run-state run-state--${running ? "running" : "stopped"}`}>{running ? t("demo.running") : s.scenario_id ? t("demo.paused") : t("demo.idle")}</span>
                </dd>
                <dt>{t("demo.scenario")}</dt>
                <dd>{scenarioName(s.scenario_id)}</dd>
                {s.object_id !== undefined && (
                  <>
                    <dt>{t("demo.scope")}</dt>
                    <dd>{s.object_id ?? t("objectSelector.all")}</dd>
                  </>
                )}
                <dt>{t("demo.simTime")}</dt>
                <dd>{formatSimTime(s.sim_time, t)}</dd>
                <dt>{t("demo.speed")}</dt>
                <dd>×{formatNumber(s.speed_factor, lang)}</dd>
                <dt>{t("demo.realTime")}</dt>
                <dd>{t("demo.seconds", { value: formatNumber(s.real_time, lang) })}</dd>
              </dl>
            )}
          </QueryState>
        </section>

        <MockDemoControls disabled={busy !== null} onAction={(fn) => act("demo", fn)} />
      </div>
    </section>
  );
}

/** Mock-only: inject incidents, change levels, add notices. Hidden with the real backend. */
function MockDemoControls({ disabled, onAction }: { disabled: boolean; onAction: (fn: () => Promise<unknown>) => Promise<void> }) {
  const { t } = useTranslation();
  const { loc } = useLocalized();
  const demo = useApiQuery(getDemoControls, []);
  const [objectId, setObjectId] = useState("");
  const [resourceId, setResourceId] = useState("");
  const [level, setLevel] = useState("");

  const incidents = useApiQuery(async () => (demo.data && objectId ? demo.data.getIncidents(objectId) : null), [objectId, !!demo.data], { pollMs: POLL.simulation, enabled: !!demo.data && !!objectId });
  const detail = useApiQuery(() => api.getObject(objectId), [objectId], { enabled: !!demo.data && !!objectId });

  if (!demo.data) return null;
  const controls = demo.data;
  const resource = detail.data?.resources.find((r) => r.resource_id === resourceId);

  return (
    <section className="card card--mock" aria-labelledby="demo-mock">
      <h2 id="demo-mock" className="card__title">
        {t("demo.mock.title")}
      </h2>
      <p className="muted small">{t("demo.mock.hint")}</p>
      <ObjectSelector value={objectId} onChange={(id) => (setObjectId(id), setResourceId(""))} />

      {objectId && (
        <>
          <fieldset className="fieldset">
            <legend>{t("demo.mock.incidents")}</legend>
            {INCIDENTS.map((inc) => (
              <label key={inc} className="checkbox">
                <input
                  type="checkbox"
                  checked={!!incidents.data?.[inc]}
                  disabled={disabled || !incidents.data}
                  onChange={(e) => {
                    const on = e.target.checked;
                    void onAction(async () => {
                      await controls.setIncident(objectId, inc, on);
                      await incidents.refresh();
                    });
                  }}
                />
                {t(`demo.mock.incident.${inc}`)}
              </label>
            ))}
          </fieldset>

          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              const v = Number(level);
              if (!resourceId || !Number.isFinite(v)) return;
              void onAction(() => controls.setResourceLevel(objectId, resourceId, v));
            }}
          >
            <div className="field">
              <label htmlFor="mock-res">{t("demo.mock.resource")}</label>
              <select id="mock-res" value={resourceId} onChange={(e) => setResourceId(e.target.value)}>
                <option value="">{t("objectSelector.placeholder")}</option>
                {detail.data?.resources.map((r) => (
                  <option key={r.resource_id} value={r.resource_id}>
                    {loc(r.name)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="mock-level">{t("demo.mock.level")}</label>
              <input id="mock-level" type="number" min={0} max={resource?.capacity ?? undefined} step="any" value={level} placeholder={resource ? String(resource.level) : ""} onChange={(e) => setLevel(e.target.value)} />
            </div>
            <button type="submit" disabled={disabled || !resourceId || level === ""}>
              {t("demo.mock.apply")}
            </button>
          </form>
        </>
      )}

      <button type="button" disabled={disabled} onClick={() => void onAction(() => controls.injectNotice(objectId || null))}>
        {t("demo.mock.injectNotice")}
      </button>
    </section>
  );
}
