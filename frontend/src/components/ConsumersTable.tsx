import { useTranslation } from "react-i18next";
import { formatQuantity } from "../domain/format";
import { priorityRank } from "../domain/status";
import { useLocalized } from "../i18n/localized";
import type { ConsumerState, ResourceState } from "../types/api";

interface Props {
  consumers: ConsumerState[];
  resources: ResourceState[];
}

/** Consumers sorted by priority (critical first). Critical consumers are never sheddable (safety rule 2). */
export default function ConsumersTable({ consumers, resources }: Props) {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const resName = (id: string) => loc(resources.find((r) => r.resource_id === id)?.name) || id;
  const sorted = [...consumers].sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority));

  return (
    <div className="table-scroll">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">{t("consumers.name")}</th>
            <th scope="col">{t("consumers.priority")}</th>
            <th scope="col">{t("consumers.sheddable")}</th>
            <th scope="col">{t("consumers.demand")}</th>
            <th scope="col">{t("consumers.supplied")}</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((c) => (
            <tr key={c.id}>
              <td>{loc(c.name)}</td>
              <td>
                <span className={`priority priority--${c.priority}`}>{t(`priority.${c.priority}`)}</span>
              </td>
              <td>{c.priority === "critical" || !c.sheddable ? t("consumers.never") : t("common.yes")}</td>
              <td>
                {c.demands.map((d) => (
                  <div key={d.resource} className="small">
                    {resName(d.resource)}: {formatQuantity(d.nominal, d.unit, lang, t)}
                  </div>
                ))}
              </td>
              <td>{c.powered === undefined ? t("common.unavailable") : c.powered ? t("common.yes") : <strong>{t("common.no")}</strong>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
