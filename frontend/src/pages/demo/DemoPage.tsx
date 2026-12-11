/**
 * Demo Control Panel (operator only; hidden in public mode — not a security
 * boundary, the backend must authorize simulation endpoints).
 *
 * - A run targets ONE object — start sends { object_id, scenario_id, speed_factor }.
 * - Backend B4 loop: start loads the run, then Play (POST /resume) starts the
 *   server-side auto-advance loop and Pause (POST /pause) stops it; Stop ends
 *   the run. Speed (simulated minutes per real second) can change mid-run.
 * - Manual "Step × N" (paused runs only): N sequential POST /step on that
 *   explicit click, cancellable.
 * - Per-action busy + error state; SimulationStatus polled every second.
 *   Polling only reads: it never steps the simulation.
 * - Optional operator token (X-Demo-Token) for servers that set SEAC_DEMO_TOKEN.
 * - Mock-only demo controls (incidents, levels, notices) when using the Mock API.
 */
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api, getDemoControls, getDemoToken, setDemoToken, type DemoIncident } from "../../api/client";
import ObjectSelector from "../../components/ObjectSelector";
import QueryState from "../../components/QueryState";
import { ErrorState } from "../../components/states";
import { formatNumber, formatSimTime } from "../../domain/format";
import { POLL, useApiQuery } from "../../hooks/useApiQuery";
import { rememberObject, SELECTED_OBJECT_KEY } from "../../hooks/useSelectedObject";
import { useLocalized } from "../../i18n/localized";

/**
 * speed_factor values. Contract: simulated minutes per real second; backend
 * B4 currently sleeps step_seconds / speed_factor, i.e. ×60 = 1 sim min/s
 * (reported to Developer 1). Shown as a neutral "×N" until that is settled.
 */
const SPEEDS = [1, 10, 60, 120, 300];
const STEP_BATCHES = [1, 10, 30, 60];
const DEFAULT_SPEED = 60;
const INCIDENTS: DemoIncident[] = ["grid_outage", "connectivity_loss", "water_supply_loss"];
type Action = "start" | "resume" | "pause" | "stop" | "step" | "reset" | "speed" | "demo";

function rememberedObject(): string {
  try {
    return globalThis.localStorage?.getItem(SELECTED_OBJECT_KEY) ?? "";
  } catch {
    return "";
  }
}

export default function DemoPage() {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const scenarios = useApiQuery(() => api.listScenarios(), []);
  const objects = useApiQuery(() => api.listObjects(), []);
  const status = useApiQuery(() => api.simulationStatus(), [], { pollMs: POLL.simulation });

  const [selected, setSelected] = useState("");
  const [objectChoice, setObjectChoice] = useState("");
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  const [batch, setBatch] = useState(1);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const cancelSteps = useRef(false);
  const [busy, setBusy] = useState<Action | null>(null);
  const [actionError, setActionError] = useState<{ action: Action; error: unknown } | null>(null);

  const s = status.data;
  const running = !!s?.running;
  const auto = running && !!s?.auto_running;
  const scenarioId = (running && s?.scenario_id) || selected || scenarios.data?.[0]?.id || "";
  const remembered = rememberedObject();
  const objectId = objectChoice || s?.object_id || (objects.data?.some((o) => o.id === remembered) ? remembered : "") || objects.data?.[0]?.id || "";
  const scenarioName = (id: string | null | undefined) => (id ? loc(scenarios.data?.find((x) => x.id === id)?.name) || id : t("common.notAvailable"));
  const objectName = (id: string | null | undefined) => (id ? loc(objects.data?.find((x) => x.id === id)?.name) || id : t("common.notAvailable"));

  const act = async (action: Action, fn: () => Promise<unknown>) => {
    setBusy(action);
    setActionError(null);
    try {
      await fn();
    } catch (error) {
      setActionError({ action, error });
    } finally {
      setBusy(null);
      setProgress(null);
      await status.refresh();
    }
  };

  /** Operator-initiated: N sequential POST /step; stops when the run ends or on cancel. */
  const stepMany = (n: number) =>
    act("step", async () => {
      cancelSteps.current = false;
      for (let i = 0; i < n && !cancelSteps.current; i++) {
        setProgress({ done: i, total: n });
        const r = await api.stepSimulation();
        if (!r.running) break;
      }
    });

  const changeSpeed = (f: number) => {
    setSpeed(f);
    if (running) void act("speed", () => api.setSimulationSpeed(f));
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
          <ObjectSelector value={objectId} onChange={setObjectChoice} label={t("demo.object")} disabled={running} />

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
          </div>

          <div className="field">
            <label htmlFor="demo-speed">{t("demo.speed")}</label>
            <select id="demo-speed" value={running && s ? s.speed_factor : speed} disabled={busy !== null} onChange={(e) => changeSpeed(Number(e.target.value))}>
              {(running && s && !SPEEDS.includes(s.speed_factor) ? [s.speed_factor, ...SPEEDS] : SPEEDS).map((f) => (
                <option key={f} value={f}>
                  {t("demo.speedOption", { value: formatNumber(f, lang) })}
                </option>
              ))}
            </select>
            <span className="muted small">{t("demo.speedHint")}</span>
          </div>

          <div className="button-row">
            <button
              type="button"
              className="button--primary"
              disabled={busy !== null || !scenarioId || !objectId || running}
              aria-busy={busy === "start"}
              onClick={() =>
                act("start", async () => {
                  await api.startSimulation({ object_id: objectId, scenario_id: scenarioId, speed_factor: speed });
                  rememberObject(objectId);
                  await api.resumeSimulation();
                })
              }
            >
              {busy === "start" ? t("demo.starting") : t("demo.start")}
            </button>
            {auto ? (
              <button type="button" disabled={busy !== null} aria-busy={busy === "pause"} onClick={() => act("pause", () => api.pauseSimulation())}>
                {t("demo.pause")}
              </button>
            ) : (
              <button type="button" disabled={busy !== null || !running} aria-busy={busy === "resume"} onClick={() => act("resume", () => api.resumeSimulation())}>
                {t("demo.resume")}
              </button>
            )}
            <button type="button" disabled={busy !== null || !running} onClick={() => act("stop", () => api.stopSimulation())}>
              {t("demo.stop")}
            </button>
            <button type="button" disabled={busy !== null} onClick={() => act("reset", () => api.resetSimulation())}>
              {t("demo.reset")}
            </button>
          </div>

          <fieldset className="fieldset">
            <legend>{t("demo.advance")}</legend>
            <p className="muted small">{t("demo.manualAdvance")}</p>
            <div className="inline-form">
              <div className="field">
                <label htmlFor="demo-batch">{t("demo.stepsPerClick")}</label>
                <select id="demo-batch" value={batch} onChange={(e) => setBatch(Number(e.target.value))} disabled={busy !== null}>
                  {STEP_BATCHES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <button type="button" disabled={busy !== null || !running || auto} aria-busy={busy === "step"} onClick={() => void stepMany(batch)}>
                {batch === 1 ? t("demo.step") : t("demo.stepN", { count: batch })}
              </button>
              {busy === "step" && progress && progress.total > 1 && (
                <>
                  <span className="small" role="status">
                    {t("demo.stepProgress", { done: progress.done, total: progress.total })}
                  </span>
                  <button type="button" onClick={() => (cancelSteps.current = true)}>
                    {t("common.cancel")}
                  </button>
                </>
              )}
            </div>
            {!running && <p className="muted small">{t("demo.stepNeedsRun")}</p>}
            {auto && <p className="muted small">{t("demo.stepNeedsPause")}</p>}
          </fieldset>

          <OperatorToken />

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
              <>
                <dl className="kv">
                  <dt>{t("demo.state")}</dt>
                  <dd>
                    <span className={`run-state run-state--${auto ? "running" : "stopped"}`}>{auto ? t("demo.running") : running ? t("demo.paused") : s.scenario_id ? t("demo.stopped") : t("demo.idle")}</span>
                  </dd>
                  <dt>{t("demo.object")}</dt>
                  <dd>{objectName(s.object_id)}</dd>
                  <dt>{t("demo.scenario")}</dt>
                  <dd>{scenarioName(s.scenario_id)}</dd>
                  <dt>{t("demo.simTime")}</dt>
                  <dd>{formatSimTime(s.sim_time, t)}</dd>
                  <dt>{t("demo.speed")}</dt>
                  <dd>{t("demo.speedOption", { value: formatNumber(s.speed_factor, lang) })}</dd>
                  <dt>{t("demo.realTime")}</dt>
                  <dd>{t("demo.seconds", { value: formatNumber(s.real_time, lang) })}</dd>
                </dl>
                {s.object_id && (
                  <p className="small">
                    <Link to={`/analytics/${encodeURIComponent(s.object_id)}`}>{t("demo.openAnalytics")}</Link>
                  </p>
                )}
              </>
            )}
          </QueryState>
        </section>

        <MockDemoControls disabled={busy !== null} onAction={(fn) => act("demo", fn)} />
      </div>
    </section>
  );
}

/** Operator token for servers that enforce X-Demo-Token (kept for this tab only). */
function OperatorToken() {
  const { t } = useTranslation();
  const [value, setValue] = useState(() => getDemoToken() ?? "");
  const [saved, setSaved] = useState(() => !!getDemoToken());
  return (
    <details className="fieldset">
      <summary>{t("demo.token.title")}</summary>
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          setDemoToken(value.trim());
          setSaved(!!value.trim());
        }}
      >
        <div className="field">
          <label htmlFor="demo-token">{t("demo.token.label")}</label>
          <input id="demo-token" type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        <button type="submit">{t("demo.token.save")}</button>
      </form>
      <p className="muted small">{saved ? t("demo.token.set") : t("demo.token.hint")}</p>
    </details>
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
