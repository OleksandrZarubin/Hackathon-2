/**
 * Infrastructure scheme of the Demo workspace: the designer's building with
 * live overlays. It is an illustration with data on top, NOT a 3D model —
 * no 3D asset was supplied.
 *
 * Everything that moves or lights up comes from backend data through
 * domain/infrastructure.ts: flow lines run only where power, water or heat
 * is moving (direction included), lit windows = share of the load that is
 * served. Without a run nothing flows; a paused run pauses the flow.
 *
 * Stage units: 1860 × 980; the picture is 1100 wide at (380, 17).
 */
import { useRef, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import building from "../../assets/building.webp";
import { formatPercent, formatQuantity } from "../../domain/format";
import type { InfraId, InfraNode, SceneState } from "../../domain/infrastructure";
import { useInView } from "../../hooks/motion";
import { useLocalized } from "../../i18n/localized";
import AnimatedNumber from "../AnimatedNumber";
import "../../styles/scene.css";
import LivingField from "./LivingField";

/** Lines along the cables of the drawing (picture units). `link` = runs to a node beside the picture. */
const FLOWS: { id: InfraId; d: string; link?: boolean }[] = [
  { id: "grid", d: "M1158,262 H1000 Q962,262 962,300 V384", link: true },
  { id: "grid", d: "M903,477 L822,433 Q808,427 790,436" },
  { id: "generator", d: "M1158,515 H1132 Q1110,515 1092,526 L1021,512", link: true },
  { id: "generator", d: "M903,489 L822,445 Q808,439 790,448" },
  { id: "battery", d: "M752,714 L706,687" },
  { id: "solar", d: "M360,705 L431,667" },
  { id: "water", d: "M-58,262 H200 Q232,262 250,272 L330,318", link: true },
  { id: "heat", d: "M-58,470 H140 Q170,470 190,460 L330,384", link: true },
];
const FLOW_COLOR: Partial<Record<InfraId, string>> = { water: "#257de0", heat: "#f47230" };

/** Node positions, % of the stage. */
const NODE_AT: Record<InfraId, [number, number]> = {
  water: [8.8, 28],
  heat: [8.8, 50],
  solar: [8.8, 79],
  grid: [91.2, 28],
  generator: [91.2, 54],
  battery: [91.2, 79],
};

const PANEL = "M180,602 L260,650 L218,714 L135,665 Z";
const PANEL_OFFSETS = [[0, 0], [-100, 63], [100, 56], [1, 119], [199, 112], [100, 175]];
const ZONES: { id: InfraId; d: string }[] = [
  { id: "grid", d: "M903,418 L961,385 L1020,418 L1018,533 L963,569 L903,533 Z" },
  { id: "battery", d: "M735,718 L877,640 L938,675 V770 L796,841 L735,808 Z" },
];

const WINDOWS: string[] = [
  ...[0, 89, 179, 267].map((dy) => `M352,${248 + dy} l39,20 v52 l-39,-20 Z`),
  ...[0, 86, 176, 265].map((dy) => `M497,${331 + dy} l40,20 v52 l-40,-20 Z`),
  ...[0, 88, 177, 266].map((dy) => `M583,${352 + dy} l41,-21 v51 l-41,21 Z`),
  ...[0, 89, 178].map((dy) => `M647,${315 + dy} l40,-21 v50 l-40,21 Z`),
];
/** Fixed shuffle, so fewer lit windows do not read as "the top floors went dark". */
const WINDOW_ORDER = [5, 12, 0, 9, 14, 3, 7, 10, 1, 13, 6, 11, 2, 8, 4];

interface Props {
  nodes: InfraNode[];
  state: SceneState;
  /** 0..1 of the requested load; null = no live data. */
  served: number | null;
  /** Time is moving (auto-advance is on). */
  moving: boolean;
  picked: InfraId | null;
  onPick: (node: InfraNode) => void;
}

export default function InfrastructureScene({ nodes, state, served, moving, picked, onPick }: Props) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const zone = (id: InfraId) => {
    const n = byId.get(id);
    return n ? `scene__zone scene__zone--${n.state} ${n.flow ? "is-flowing" : ""}` : "scene__zone";
  };
  // The cabinet is fed by the grid or, in an outage, by the generator.
  const cabinet: InfraId = !byId.get("grid")?.flow && byId.get("generator")?.flow ? "generator" : "grid";
  const lit = served === null ? 0 : Math.round(served * WINDOWS.length);

  return (
    <div ref={ref} className={`scene scene--${state}`}>
      <div className="scene__stage">
        <div className="scene__picture">
          <div className="scene__wide">
            <div className="scene__field">
              <LivingField variant="scene" />
            </div>
            <svg viewBox="0 0 1860 980" aria-hidden="true" data-motion={moving && visible ? undefined : "paused"}>
              <g transform="translate(380 17)">
                <image href={building} width="1100" height="946" />
                {WINDOW_ORDER.map((w, i) => (
                  <path key={w} d={WINDOWS[w]} className={`scene__window ${i < lit ? "is-lit" : ""}`} />
                ))}
                {ZONES.map((z) => (
                  <path key={z.id} d={z.d} className={zone(z.id === "grid" ? cabinet : z.id)} />
                ))}
                {PANEL_OFFSETS.map(([x, y]) => (
                  <path key={`${x},${y}`} d={PANEL} transform={`translate(${x} ${y})`} className={zone("solar")} />
                ))}
                {FLOWS.map((f) => {
                  const n = byId.get(f.id);
                  if (!n) return null;
                  const link = f.link ? "flow--link" : "";
                  return (
                    <g key={f.d} style={{ "--flow-color": FLOW_COLOR[f.id] } as CSSProperties}>
                      {f.link && <path d={f.d} className={`flow flow--base ${link} ${n.state === "offline" ? "flow--off" : ""}`} />}
                      <path d={f.d} className={`flow flow--run ${link} flow--${n.flow || 1} ${n.direction === "out" ? "flow--out" : ""} ${n.flow ? "is-on" : ""}`} />
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>
        </div>
        <div className="scene__nodes">
          {nodes.map((n) => {
            const transfer = n.id === "battery" && n.flow > 0 ? t(n.direction === "out" ? "workspace.scene.charging" : "workspace.scene.discharging") : null;
            return (
              <button
                key={n.id}
                type="button"
                className={`infra-node infra-node--${n.state}`}
                style={{ "--x": NODE_AT[n.id][0], "--y": NODE_AT[n.id][1] } as CSSProperties}
                aria-pressed={picked === n.id}
                onClick={() => onPick(n)}
              >
                <span className="infra-node__name">{t(`workspace.scene.node.${n.id}`)}</span>
                <span className="infra-node__value">
                  {n.value ? <AnimatedNumber value={n.value.value} format={(v) => formatQuantity(v, n.value!.unit, lang, t)} /> : n.fill !== null ? formatPercent(n.fill, lang) : t("common.notAvailable")}
                </span>
                <span className="infra-node__state">{transfer && n.state === "normal" ? transfer : t(`workspace.scene.nodeState.${n.state}`)}</span>
                {n.fill !== null && (
                  <span className="infra-node__fill" aria-hidden="true">
                    <i style={{ "--v": n.fill } as CSSProperties} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
