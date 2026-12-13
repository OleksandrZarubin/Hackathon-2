import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { ErrorState, LoadingState } from "../../components/states";
import { formatNumber } from "../../domain/format";
import { useApiQuery } from "../../hooks/useApiQuery";
import type { Simulation } from "../../hooks/useSimulation";
import { useLocalized } from "../../i18n/localized";

const SPEEDS = [1, 10, 60, 120, 300];
const STEP_BATCHES = [1, 10, 30, 60];

/** Scenario, speed and run controls. The scenario list comes from the backend. */
export default function ScenarioControl({ sim, objectId }: { sim: Simulation; objectId: string }) {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const scenarios = useApiQuery(() => api.listScenarios(), []);
  const [selected, setSelected] = useState("");
  const [batch, setBatch] = useState(1);

  const { running, auto, busy, speed, progress, failure, status } = sim;
  const idle = busy === null;
  const scenarioId = (running && status?.scenario_id) || selected || scenarios.data?.[0]?.id || "";
  const description = loc(scenarios.data?.find((s) => s.id === scenarioId)?.description);
  const state = auto ? "running" : running ? "paused" : status?.scenario_id ? "stopped" : "idle";

  return (
    <section className="demo-section" aria-labelledby="ws-controls">
      <div className="card__header">
        <h2 id="ws-controls" className="demo-section__title">
          {t("demo.controls")}
        </h2>
        {status && (
          <span className={`run-state run-state--${auto ? "running" : "stopped"}`} role="status">
            {t(`demo.${state}`)}
          </span>
        )}
      </div>

      {scenarios.data ? (
        <fieldset className="scenarios" disabled={running}>
          <legend className="visually-hidden">{t("demo.scenario")}</legend>
          {scenarios.data.map((sc, i) => (
            <label key={sc.id} className="scenario">
              <input type="radio" name="scenario" className="visually-hidden" value={sc.id} checked={sc.id === scenarioId} onChange={() => setSelected(sc.id)} />
              <span className="scenario__no" aria-hidden="true">
                {String(i + 1).padStart(2, "0")}
              </span>
              {loc(sc.name)}
            </label>
          ))}
        </fieldset>
      ) : scenarios.error ? (
        <ErrorState error={scenarios.error} onRetry={scenarios.refresh} inline />
      ) : (
        <LoadingState />
      )}
      {description && (
        <p className="muted small clamp" title={description}>
          {description}
        </p>
      )}

      <div className="field" title={t("demo.speedHelp")}>
        <label htmlFor="demo-speed">{t("demo.speed")}</label>
        <select id="demo-speed" value={speed} disabled={!idle} onChange={(e) => sim.setSpeed(Number(e.target.value))}>
          {(SPEEDS.includes(speed) ? SPEEDS : [speed, ...SPEEDS]).map((f) => (
            <option key={f} value={f}>
              {t("demo.speedOption", { value: formatNumber(f, lang) })}
            </option>
          ))}
        </select>
        <span className="muted small">{speed >= 60 ? t("demo.speedHint", { speed, value: formatNumber(speed / 60, lang) }) : t("demo.speedHintSlow", { speed })}</span>
      </div>

      <div className="run-buttons">
        {!running ? (
          <button type="button" className="button--mint" disabled={!idle || !scenarioId || !objectId} aria-busy={busy === "start"} onClick={() => sim.start(objectId, scenarioId)}>
            {busy === "start" ? t("demo.starting") : t("demo.start")}
          </button>
        ) : auto ? (
          <button type="button" className="button--mint" disabled={!idle} aria-busy={busy === "pause"} onClick={sim.pause}>
            {t("demo.pause")}
          </button>
        ) : (
          <button type="button" className="button--mint" disabled={!idle} aria-busy={busy === "resume"} onClick={sim.resume}>
            {t("demo.resume")}
          </button>
        )}
        <button type="button" disabled={!idle || !running} aria-busy={busy === "stop"} onClick={sim.stop}>
          {t("demo.stop")}
        </button>
        <button type="button" disabled={!idle} aria-busy={busy === "reset"} onClick={sim.reset}>
          {t("demo.reset")}
        </button>
      </div>

      {failure && (
        <div>
          <p className="small">{t("demo.actionFailed", { action: t(`demo.action.${failure.action}`) })}</p>
          <ErrorState error={failure.error} inline />
        </div>
      )}

      <details>
        <summary>{t("workspace.more")}</summary>
        <div className="more">
          <p className="muted small">{t("demo.manualAdvance")}</p>
          <div className="inline-form">
            <div className="field">
              <label htmlFor="demo-batch">{t("demo.stepsPerClick")}</label>
              <select id="demo-batch" value={batch} onChange={(e) => setBatch(Number(e.target.value))} disabled={!idle}>
                {STEP_BATCHES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <button type="button" disabled={!idle || !running || auto} aria-busy={busy === "step"} onClick={() => void sim.step(batch)}>
              {batch === 1 ? t("demo.step") : t("demo.stepN", { count: batch })}
            </button>
          </div>
          {busy === "step" && progress && progress.total > 1 && (
            <p className="small">
              <span role="status">{t("demo.stepProgress", { done: progress.done, total: progress.total })}</span>{" "}
              <button type="button" className="button--small" onClick={sim.cancelSteps}>
                {t("common.cancel")}
              </button>
            </p>
          )}
          {!running && <p className="muted small">{t("demo.stepNeedsRun")}</p>}
          {auto && <p className="muted small">{t("demo.stepNeedsPause")}</p>}
        </div>
      </details>
    </section>
  );
}
