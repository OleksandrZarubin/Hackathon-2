/**
 * Resident Dashboard — public community status board.
 * F1 skeleton: data wiring only. Full view in F2, design in F5.
 */
import { useTranslation } from "react-i18next";
import { getCommunityStatus } from "../../api/client";
import QueryState from "../../components/QueryState";
import { useApiQuery } from "../../hooks/useApiQuery";
import { useLocalized } from "../../i18n/localized";

export default function ResidentPage() {
  const { t } = useTranslation();
  const { loc } = useLocalized();
  const { data, error, loading, refresh } = useApiQuery(getCommunityStatus, []);

  return (
    <section className="page">
      <h1>{t("resident.title")}</h1>
      <p className="muted">{t("resident.subtitle")}</p>
      <QueryState loading={loading} error={error} hasData={data !== null} onRetry={refresh}>
        {data && (
          <>
            <dl className="kpis">
              <div>
                <dt>{t("resident.totalObjects")}</dt>
                <dd>{data.objects.length}</dd>
              </div>
              <div>
                <dt>{t("resident.criticalAlerts")}</dt>
                <dd>{data.critical_count}</dd>
              </div>
              <div>
                <dt>{t("resident.degraded")}</dt>
                <dd>{data.degraded_count}</dd>
              </div>
            </dl>
            <ul className="plain-list">
              {data.objects.map((o) => (
                <li key={o.id}>
                  {loc(o.name)} — <span className={`status status--${o.status}`}>{t(`common.status.${o.status}`)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </QueryState>
    </section>
  );
}
