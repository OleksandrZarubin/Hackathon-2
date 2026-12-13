/**
 * Telemetry cards around the building, identical in the 3D and 2D views.
 * Readings come from domain/infrastructure.ts; a missing one says so.
 */
import { useTranslation } from "react-i18next";
import { formatPercent, formatQuantity } from "../../domain/format";
import type { InfraId, InfraNode } from "../../domain/infrastructure";
import { useLocalized } from "../../i18n/localized";
import AnimatedNumber from "../AnimatedNumber";

interface Props {
  ids: InfraId[];
  nodes: InfraNode[];
  picked: InfraId | null;
  onPick: (id: InfraId, chart: InfraNode["chart"]) => void;
}

export default function InfraCards({ ids, nodes, picked, onPick }: Props) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const noData = t("workspace.scene.nodeState.unknown");

  return (
    <div className="viewer3d__side" role="group" aria-label={t("workspace.viewer.readings")}>
      {ids.map((id) => {
        const n = nodes.find((x) => x.id === id);
        const name = t(`workspace.scene.node.${id}`);
        // The object has no such subsystem, or the backend does not describe it.
        if (!n)
          return (
            <div key={id} data-infra={id} className="infra-node infra-node--unknown">
              <span className="infra-node__name">{name}</span>
              <span className="infra-node__value">{noData}</span>
            </div>
          );
        const reading = n.value && <AnimatedNumber value={n.value.value} format={(v) => formatQuantity(v, n.value!.unit, lang, t)} />;
        const main = id === "battery" && n.fill !== null ? formatPercent(n.fill, lang) : reading || null;
        const transfer = id === "battery" && n.flow > 0 && n.state === "normal" ? t(n.direction === "out" ? "workspace.scene.charging" : "workspace.scene.discharging") : null;
        return (
          <button key={id} data-infra={id} type="button" className={`infra-node infra-node--${n.state}`} aria-pressed={picked === id} onClick={() => onPick(id, n.chart)}>
            <span className="infra-node__name">{name}</span>
            <span className="infra-node__value">{main ?? noData}</span>
            {id === "battery" && reading && <span className="infra-node__extra">{reading}</span>}
            {id === "generator" && n.fill !== null && (
              <span className="infra-node__extra">
                {t("workspace.viewer.row.fuel")}: {formatPercent(n.fill, lang)}
              </span>
            )}
            {(main !== null || n.state !== "unknown") && <span className="infra-node__state">{transfer ?? t(`workspace.scene.nodeState.${n.state}`)}</span>}
            {n.fill !== null && (
              <span className="infra-node__fill" aria-hidden="true">
                <i style={{ "--v": n.fill } as React.CSSProperties} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
