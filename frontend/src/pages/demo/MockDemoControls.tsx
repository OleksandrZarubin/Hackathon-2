import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api, getDemoControls, type DemoIncident } from "../../api/client";
import ObjectSelector from "../../components/ObjectSelector";
import { POLL, useApiQuery } from "../../hooks/useApiQuery";
import { useLocalized } from "../../i18n/localized";

const INCIDENTS: DemoIncident[] = ["grid_outage", "connectivity_loss", "water_supply_loss"];

/** Mock-only: inject incidents, change levels, add notices. Hidden with the real backend. */
export default function MockDemoControls({ disabled, onAction }: { disabled: boolean; onAction: (fn: () => Promise<unknown>) => Promise<void> }) {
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
