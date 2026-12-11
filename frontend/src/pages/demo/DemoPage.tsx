/**
 * Demo Control Panel — simulation controls.
 * F1 skeleton: data wiring only. Live polling, plan display and plan save in F4.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import QueryState from "../../components/QueryState";
import { useApiQuery } from "../../hooks/useApiQuery";
import { useLocalized } from "../../i18n/localized";

export default function DemoPage() {
  const { t } = useTranslation();
  const { loc } = useLocalized();
  const scenarios = useApiQuery(() => api.listScenarios(), []);
  const status = useApiQuery(() => api.simulationStatus(), []);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const scenarioId = selected || scenarios.data?.[0]?.id || "";

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
      await status.refresh();
    }
  };

  const s = status.data;
  return (
    <section className="page">
      <h1>{t("demo.title")}</h1>
      <p className="notice">{t("app.simulationNotice")}</p>

      <label className="field">
        <span>{t("demo.scenario")}</span>
        <select value={scenarioId} onChange={(e) => setSelected(e.target.value)}>
          {scenarios.data?.map((sc) => (
            <option key={sc.id} value={sc.id}>
              {loc(sc.name)}
            </option>
          ))}
        </select>
      </label>

      <div className="button-row">
        <button type="button" disabled={busy || !scenarioId} onClick={() => act(() => api.startSimulation(scenarioId))}>
          {t("demo.start")}
        </button>
        <button type="button" disabled={busy} onClick={() => act(() => api.stopSimulation())}>
          {t("demo.stop")}
        </button>
        <button type="button" disabled={busy} onClick={() => act(() => api.stepSimulation())}>
          {t("demo.step")}
        </button>
        <button type="button" disabled={busy} onClick={() => act(() => api.resetSimulation())}>
          {t("demo.reset")}
        </button>
      </div>

      <QueryState loading={status.loading} error={status.error} hasData={s !== null} onRetry={status.refresh}>
        {s && (
          <dl className="kv">
            <dt>{t("demo.state")}</dt>
            <dd>{s.running ? t("demo.running") : t("demo.stopped")}</dd>
            <dt>{t("demo.scenario")}</dt>
            <dd>{s.scenario_id ? loc(scenarios.data?.find((x) => x.id === s.scenario_id)?.name) || s.scenario_id : t("common.notAvailable")}</dd>
            <dt>{t("demo.simTime")}</dt>
            <dd>{t("demo.minutes", { value: s.sim_time.toFixed(1) })}</dd>
            <dt>{t("demo.realTime")}</dt>
            <dd>{t("demo.seconds", { value: s.real_time.toFixed(1) })}</dd>
          </dl>
        )}
      </QueryState>
    </section>
  );
}
