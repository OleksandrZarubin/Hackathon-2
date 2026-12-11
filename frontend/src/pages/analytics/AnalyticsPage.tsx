/**
 * Object Analytics — resources of one object, chosen from the dynamic object list.
 * F1 skeleton: data wiring only. Charts, autonomy forecast and saving plan in F3.
 */
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import QueryState from "../../components/QueryState";
import { useApiQuery } from "../../hooks/useApiQuery";
import { useLocalized } from "../../i18n/localized";

export default function AnalyticsPage() {
  const { objectId } = useParams<{ objectId: string }>();
  const { t } = useTranslation();
  const { loc } = useLocalized();
  const navigate = useNavigate();

  const objects = useApiQuery(() => api.listObjects(), []);
  const detail = useApiQuery(() => api.getObject(objectId ?? ""), [objectId], { enabled: Boolean(objectId) });

  return (
    <section className="page">
      <h1>{t("analytics.title")}</h1>
      <label className="field">
        <span>{t("analytics.selectObject")}</span>
        <select value={objectId ?? ""} onChange={(e) => navigate(e.target.value ? `/analytics/${encodeURIComponent(e.target.value)}` : "/analytics")}>
          <option value="">{t("common.notAvailable")}</option>
          {objects.data?.map((o) => (
            <option key={o.id} value={o.id}>
              {loc(o.name)}
            </option>
          ))}
        </select>
      </label>

      {!objectId ? (
        <p className="muted">{t("analytics.selectPrompt")}</p>
      ) : (
        <QueryState loading={detail.loading} error={detail.error} hasData={detail.data !== null} onRetry={detail.refresh}>
          {detail.data && (
            <>
              <h2>{loc(detail.data.name)}</h2>
              <p className="muted">{loc(detail.data.description)}</p>
              <h3>{t("analytics.resources")}</h3>
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("analytics.resource")}</th>
                    <th>{t("analytics.level")}</th>
                    <th>{t("analytics.capacity")}</th>
                    <th>{t("analytics.trend")}</th>
                    <th>{t("analytics.status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.data.resources.map((r) => (
                    <tr key={r.resource_id}>
                      <td>{loc(r.name)}</td>
                      <td>
                        {r.level} {r.unit}
                      </td>
                      <td>{r.capacity !== null ? `${r.capacity} ${r.unit}` : t("common.notAvailable")}</td>
                      <td>{t(`common.trend.${r.trend}`)}</td>
                      <td className={`status status--${r.status}`}>{t(`common.status.${r.status}`)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {detail.data.timeseries.length === 0 && <p className="muted">{t("analytics.timeseriesEmpty")}</p>}
            </>
          )}
        </QueryState>
      )}
    </section>
  );
}
