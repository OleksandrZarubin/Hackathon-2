/**
 * Info plaque of the selected equipment, in its accent colour (equipment.ts).
 * Name, one main reading, a short activity, at most one extra reading, and the
 * backend status as a separate badge: the accent never stands for "OK".
 * Before a run nothing is shown as a reading, configured values included.
 */
import { useTranslation } from "react-i18next";
import { formatQuantity } from "../../domain/format";
import { useLocalized } from "../../i18n/localized";
import { equipmentLabelKey, equipmentStyle, type EquipmentId } from "./equipment";
import EquipmentIcon from "./EquipmentIcon";
import type { Plaque, PlaqueStatus } from "./infrastructureBindings";

const BADGE: Record<PlaqueStatus, string> = { normal: "ok", warning: "degraded", critical: "critical", offline: "offline", unavailable: "unknown" };
type Row = NonNullable<Plaque["main"]>;

interface Props {
  id: EquipmentId;
  plaque: Plaque;
}

export default function InfrastructureDetails({ id, plaque }: Props) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const name = t(equipmentLabelKey(id));
  const quantity = (r: Row) => formatQuantity(r.value, r.unit, lang, t);
  const { main, extra, activity, status, empty } = plaque;
  return (
    <section className="eq-plaque" style={equipmentStyle(id)} aria-label={name} data-equipment={id}>
      <span className="eq-plaque__icon">
        <EquipmentIcon id={id} />
      </span>
      <div className="eq-plaque__body">
        <h3 className="eq-plaque__name">{name}</h3>
        {empty ? (
          <p className="eq-plaque__empty">{t(`workspace.viewer.${empty}`)}</p>
        ) : (
          <>
            {main && <p className="eq-plaque__value num">{quantity(main)}</p>}
            <p className="eq-plaque__meta">
              {activity && <span>{t(`workspace.viewer.${activity}`)}</span>}
              {extra && (
                <span>
                  {t(`workspace.viewer.row.${extra.key}`)}: <span className="num">{quantity(extra)}</span>
                </span>
              )}
            </p>
          </>
        )}
      </div>
      {!empty && <span className={`status-badge status-badge--${BADGE[status]} eq-plaque__status`}>{t(`workspace.viewer.status.${status}`)}</span>}
    </section>
  );
}
