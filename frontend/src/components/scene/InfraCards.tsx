/**
 * Telemetry cards around the building, identical in the 3D and 2D views.
 * Readings come from domain/infrastructure.ts; a missing one says so, and
 * before a run no number is shown (configured values are not telemetry).
 * Each card wears its equipment colour (equipment.ts); the active one is filled with it.
 */
import { useTranslation } from "react-i18next";
import { formatPercent, formatQuantity } from "../../domain/format";
import type { InfraId, InfraNode } from "../../domain/infrastructure";
import { useLocalized } from "../../i18n/localized";
import AnimatedNumber from "../AnimatedNumber";
import { EQUIPMENT_OF_INFRA, equipmentStyle } from "./equipment";
import EquipmentIcon from "./EquipmentIcon";

interface Props {
  ids: InfraId[];
  nodes: InfraNode[];
  /** Card of the selected equipment. */
  active: InfraId | null;
  live: boolean;
  onPick: (id: InfraId, chart: InfraNode["chart"]) => void;
}

export default function InfraCards({ ids, nodes, active, live, onPick }: Props) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const noData = t("workspace.scene.nodeState.unknown");

  return (
    <div className="viewer3d__side" role="group" aria-label={t("workspace.viewer.readings")}>
      {ids.map((id) => {
        const n = nodes.find((x) => x.id === id);
        const equipment = EQUIPMENT_OF_INFRA[id];
        const title = (
          <span className="infra-node__name">
            <EquipmentIcon id={equipment} className="infra-node__icon" />
            {t(`workspace.scene.node.${id}`)}
          </span>
        );
        // The object has no such subsystem, or the backend does not describe it.
        if (!n)
          return (
            <div key={id} data-infra={id} className="infra-node infra-node--unknown" style={equipmentStyle(equipment)}>
              {title}
              <span className="infra-node__value infra-node__value--empty">{t("workspace.viewer.noData")}</span>
            </div>
          );
        const reading = live && n.value && <AnimatedNumber value={n.value.value} format={(v) => formatQuantity(v, n.value!.unit, lang, t)} />;
        const fill = live ? n.fill : null;
        const main = id === "battery" && fill !== null ? formatPercent(fill, lang) : reading || null;
        const transfer = id === "battery" && n.flow > 0 && n.state === "normal" ? t(n.direction === "out" ? "workspace.scene.charging" : "workspace.scene.discharging") : null;
        return (
          <button key={id} data-infra={id} type="button" className={`infra-node infra-node--${live ? n.state : "waiting"}`} style={equipmentStyle(equipment)} aria-pressed={active === id} onClick={() => onPick(id, n.chart)}>
            {title}
            {!live ? (
              <span className="infra-node__value infra-node__value--empty">{t("workspace.viewer.waiting")}</span>
            ) : (
              <>
                <span className={`infra-node__value ${main ? "" : "infra-node__value--empty"}`}>{main ?? noData}</span>
                {id === "battery" && reading && <span className="infra-node__extra">{reading}</span>}
                {id === "generator" && fill !== null && (
                  <span className="infra-node__extra">
                    {t("workspace.viewer.row.fuel")}: {formatPercent(fill, lang)}
                  </span>
                )}
                {(main !== null || n.state !== "unknown") && <span className="infra-node__state">{transfer ?? t(`workspace.scene.nodeState.${n.state}`)}</span>}
                {fill !== null && (
                  <span className="infra-node__fill" aria-hidden="true">
                    <i style={{ "--v": fill } as React.CSSProperties} />
                  </span>
                )}
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
