/** Backend readings of the selected model component. */
import { useTranslation } from "react-i18next";
import { formatQuantity } from "../../domain/format";
import { useLocalized } from "../../i18n/localized";
import type { ComponentInfo } from "./infrastructureBindings";
import type { ComponentId } from "./modelRegistry";

export default function InfrastructureDetails({ id, info }: { id: ComponentId; info: ComponentInfo }) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const name = t(`workspace.viewer.component.${id}`);
  return (
    <section className={`viewer3d__details viewer3d__details--${info.status}`} aria-label={name}>
      <h3>{name}</h3>
      <p className="viewer3d__status">{t(`workspace.viewer.status.${info.status}`)}</p>
      <dl>
        {info.on !== null && (
          <div>
            <dt>{t("workspace.viewer.row.state")}</dt>
            <dd>{t(info.on ? "workspace.viewer.running" : "workspace.viewer.stopped")}</dd>
          </div>
        )}
        {info.direction && (
          <div>
            <dt>{t("workspace.viewer.row.mode")}</dt>
            <dd>{t(`workspace.viewer.${info.direction}`)}</dd>
          </div>
        )}
        {info.rows.map((row) => (
          <div key={row.key}>
            <dt>{t(`workspace.viewer.row.${row.key}`)}</dt>
            <dd className="num">{formatQuantity(row.value, row.unit, lang, t)}</dd>
          </div>
        ))}
      </dl>
      {info.configured && <p className="muted small">{t("workspace.viewer.configured")}</p>}
      {!info.rows.length && info.on === null && <p className="muted small">{t("workspace.viewer.noData")}</p>}
    </section>
  );
}
