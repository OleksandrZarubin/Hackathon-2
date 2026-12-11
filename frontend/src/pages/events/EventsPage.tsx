/**
 * Event Journal.
 * F1 skeleton: data wiring only. Filters and polling in F4.
 */
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import QueryState from "../../components/QueryState";
import { useApiQuery } from "../../hooks/useApiQuery";
import { useLocalized } from "../../i18n/localized";

export default function EventsPage() {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const { data, error, loading, refresh } = useApiQuery(() => api.listEvents({ limit: 100 }), []);
  const fmt = (iso: string) => new Date(iso).toLocaleString(lang === "uk" ? "uk-UA" : "en-GB");

  return (
    <section className="page">
      <h1>{t("events.title")}</h1>
      <QueryState loading={loading} error={error} hasData={data !== null} onRetry={refresh}>
        {data && data.length === 0 ? (
          <p className="muted">{t("events.noEvents")}</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>{t("events.severity")}</th>
                <th>{t("events.code")}</th>
                <th>{t("events.object")}</th>
                <th>{t("events.message")}</th>
                <th>{t("events.raised")}</th>
                <th>{t("events.resolved")}</th>
              </tr>
            </thead>
            <tbody>
              {data?.map((ev) => (
                <tr key={ev.id}>
                  <td className={`severity severity--${ev.severity}`}>{t(`common.severity.${ev.severity}`)}</td>
                  <td>
                    <code>{ev.code}</code>
                  </td>
                  <td>{ev.object_id ?? t("common.notAvailable")}</td>
                  <td>{loc(ev.message)}</td>
                  <td>{fmt(ev.raised_at)}</td>
                  <td>{ev.resolved_at ? fmt(ev.resolved_at) : t("common.notAvailable")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </QueryState>
    </section>
  );
}
