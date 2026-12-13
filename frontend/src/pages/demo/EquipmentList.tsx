/** Equipment of the selected building. Selection is owned by the Demo page and shared with the 3D model. */
import { useTranslation } from "react-i18next";
import { componentInfo } from "../../components/scene/infrastructureBindings";
import EquipmentIcon from "../../components/scene/EquipmentIcon";
import { equipmentLabelKey, equipmentStyle, type EquipmentId } from "../../components/scene/equipment";
import { modelKeyFor, type ComponentId } from "../../components/scene/modelRegistry";
import type { ObjectDetail, RuntimeStateResponse, TimeSeriesChannel } from "../../types/api";
import { equipmentOf } from "./equipment";

interface Props {
  objectId: string;
  detail: ObjectDetail | null;
  channels: TimeSeriesChannel[];
  runtime: RuntimeStateResponse | null;
  live: boolean;
  /** The one active equipment of the page (picked here, on the model or on a card). */
  active: EquipmentId | null;
  onSelect: (id: ComponentId | null) => void;
}

export default function EquipmentList({ objectId, detail, channels, runtime, live, active, onSelect }: Props) {
  const { t } = useTranslation();
  const key = objectId ? modelKeyFor(objectId, detail?.category) : null;
  if (!key) return null;
  return (
    <section className="demo-section" aria-labelledby="ws-equipment">
      <h2 id="ws-equipment" className="demo-section__title">
        {t("workspace.viewer.components")}
      </h2>
      <ul className="equipment">
        {equipmentOf(key).map((id) => {
          const status = live ? componentInfo(id, detail, channels, runtime, live).status : "unavailable";
          return (
            <li key={id}>
              <button type="button" className={`equipment__item equipment__item--${status}`} style={equipmentStyle(id)} aria-pressed={active === id} onClick={() => onSelect(active === id ? null : id)}>
                <EquipmentIcon id={id} className="equipment__icon" />
                <span>{t(equipmentLabelKey(id))}</span>
                {status !== "unavailable" && <span className="visually-hidden">, {t(`workspace.viewer.status.${status}`)}</span>}
                <span className="equipment__dot" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
