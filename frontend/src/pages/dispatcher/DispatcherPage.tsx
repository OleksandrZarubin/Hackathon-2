/**
 * Dispatcher Dashboard — object list with alert counts.
 * F1 skeleton: data wiring only. Full view in F2.
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import QueryState from "../../components/QueryState";
import { useApiQuery } from "../../hooks/useApiQuery";
import { useLocalized } from "../../i18n/localized";

export default function DispatcherPage() {
  const { t } = useTranslation();
  const { loc } = useLocalized();
  const { data, error, loading, refresh } = useApiQuery(() => api.listObjects(), []);

  return (
    <section className="page">
      <h1>{t("dispatcher.title")}</h1>
      <QueryState loading={loading} error={error} hasData={data !== null} onRetry={refresh}>
        <table className="table">
          <thead>
            <tr>
              <th>{t("dispatcher.object")}</th>
              <th>{t("dispatcher.category")}</th>
              <th>{t("dispatcher.status")}</th>
              <th>{t("dispatcher.autonomy")}</th>
              <th>{t("dispatcher.alerts")}</th>
            </tr>
          </thead>
          <tbody>
            {data?.map((o) => (
              <tr key={o.id}>
                <td>
                  <Link to={`/analytics/${encodeURIComponent(o.id)}`} title={t("dispatcher.open")}>
                    {loc(o.name)}
                  </Link>
                </td>
                <td>{o.category}</td>
                <td className={`status status--${o.status}`}>{t(`common.status.${o.status}`)}</td>
                <td>
                  {o.autonomy_hours.value} {o.autonomy_hours.unit}
                </td>
                <td>{o.alerts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </QueryState>
    </section>
  );
}
