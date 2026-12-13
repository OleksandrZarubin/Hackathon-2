/**
 * Digital twin of the object: the telemetry cards around either the 3D model
 * or its still preview (2D). Switching views changes only the middle.
 * three.js is loaded on demand; a missing WebGL context, a broken GLB or a
 * lost context drop back to 2D without affecting the rest of the page.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { InfraId, InfraNode } from "../../domain/infrastructure";
import type { ObjectDetail, RuntimeStateResponse, TimeSeriesChannel } from "../../types/api";
import "../../styles/viewer3d.css";
import type { Tints } from "./componentSelection";
import EnergyFlows from "./EnergyFlows";
import { FLOW_LAYOUT } from "./flows";
import InfraCards from "./InfraCards";
import InfrastructureDetails from "./InfrastructureDetails";
import LivingField from "./LivingField";
import { componentOfEquipment, EQUIPMENT_OF_INFRA, EQUIPMENT_TONES, equipmentLabelKey, equipmentStyle, infraOf, SELECTION_TINT, type EquipmentId } from "./equipment";
import EquipmentIcon from "./EquipmentIcon";
import { componentInfo, plaqueOf, type ComponentStatus } from "./infrastructureBindings";
import { modelKeyFor, modelUrl, previewUrl, type ComponentId, type Quality } from "./modelRegistry";
import type { Viewer } from "./viewer";

/**
 * Selection is not a state: the selected part wears its own equipment colour
 * (equipment.ts); amber / red on other parts come from the backend during a run.
 */
const STATE_TINT: Partial<Record<ComponentStatus, Tints[ComponentId]>> = {
  warning: { color: "#f59e0b", mix: 0.35 },
  critical: { color: "#dc2626", mix: 0.45 },
};

function stored<T extends string>(key: string, allowed: readonly T[], otherwise: T): T {
  try {
    const value = localStorage.getItem(key) as T | null;
    return value && allowed.includes(value) ? value : otherwise;
  } catch {
    return otherwise;
  }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}
/** Lite by default only on devices that report little memory. */
const weakDevice = () => ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4;

interface Props {
  objectId: string;
  category?: string;
  detail: ObjectDetail | null;
  channels: TimeSeriesChannel[];
  runtime: RuntimeStateResponse | null;
  live: boolean;
  /**
   * Controlled selection, one state for the model, the list, the cards and
   * the 2D links. The selected equipment is `pickedNode`'s when set (a card
   * was picked last), else `selected`; see docs/DEMO_3D_POLISH_HANDOFF.md.
   */
  selected: ComponentId | null;
  /** Model click or list choice; null clears the selection. */
  onSelect: (id: ComponentId | null) => void;
  /** Card readings; used by both views. */
  nodes: InfraNode[];
  pickedNode: InfraId | null;
  /** A card was picked: selects its equipment and opens its chart. */
  onNode: (id: InfraId, chart: InfraNode["chart"]) => void;
  /** Virtual time is advancing: the 2D pulses move. */
  moving: boolean;
}

export default function InfrastructureViewer3D({ objectId, category, detail, channels, runtime, live, selected, onSelect, nodes, pickedNode, onNode, moving }: Props) {
  const { t } = useTranslation();
  const [mode, setMode] = useState(() => stored("seac-view", ["3d", "2d"], "3d"));
  const [quality, setQuality] = useState<Quality>(() => stored("seac-quality", ["web", "lite"], weakDevice() ? "lite" : "web"));
  /** URL that failed, or "webgl" when there is no usable context. */
  const [failed, setFailed] = useState<string | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [loaded, setLoaded] = useState<{ url: string; components: ComponentId[] } | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  });

  const key = objectId ? modelKeyFor(objectId, category) : null;
  const url = key ? modelUrl(key, quality) : null;
  const broken = failed === "webgl" || (failed !== null && failed === url);
  const show3d = mode === "3d" && !!url && !broken;
  const preview = key ? previewUrl(key) : null;
  const [noPreview, setNoPreview] = useState<string | null>(null);

  // One WebGL context for as long as the 3D view is on screen.
  useEffect(() => {
    if (!show3d) return;
    let cancelled = false;
    let created: Viewer | null = null;
    const giveUp = () => !cancelled && setFailed("webgl");
    if (typeof WebGL2RenderingContext === "undefined") {
      queueMicrotask(giveUp);
    } else {
      import("./viewer")
        .then(({ createViewer }) => {
          if (cancelled || !host.current) return;
          created = createViewer(host.current, { onSelect: (id) => select.current(id), onLost: giveUp });
          setViewer(created);
        })
        .catch(giveUp);
    }
    return () => {
      cancelled = true;
      created?.dispose();
      setViewer(null);
      setLoaded(null);
    };
  }, [show3d]);

  useEffect(() => {
    if (!viewer || !url) return;
    let stale = false;
    viewer.load(url).then(
      (components) => !stale && components && setLoaded({ url, components }),
      () => !stale && setFailed(url),
    );
    return () => {
      stale = true;
    };
  }, [viewer, url]);

  const components = show3d && loaded?.url === url ? loaded.components : [];
  const info = (id: ComponentId) => componentInfo(id, detail, channels, runtime, live);
  // One selected piece of equipment, whichever control picked it.
  const active: EquipmentId | null = pickedNode ? EQUIPMENT_OF_INFRA[pickedNode] : selected;
  const activeComponent = active && componentOfEquipment(active);
  const picked = activeComponent && components.includes(activeComponent) ? activeComponent : null;
  const activeNode = active && infraOf(active);
  const plaque = active && detail ? plaqueOf(active, activeComponent && info(activeComponent), nodes.find((n) => n.id === activeNode) ?? null, live) : null;
  const pickCard = (id: InfraId, chart: InfraNode["chart"]) => (activeNode === id ? onSelect(null) : onNode(id, chart));

  const tintKey = [...components.map((id) => `${id}:${live ? info(id).status : "-"}`), picked].join();
  useEffect(() => {
    if (!viewer || !components.length) return;
    const tints: Tints = {};
    for (const id of components) {
      const tint = live ? STATE_TINT[info(id).status] : undefined;
      if (tint) tints[id] = tint;
    }
    if (picked) tints[picked] = { color: EQUIPMENT_TONES[picked].accent, ...SELECTION_TINT };
    viewer.paint(tints);
    // tintKey captures everything the colours depend on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewer, tintKey]);

  const pressed = (on: boolean, label: string, onClick: () => void) => (
    <button type="button" className="button--small" aria-pressed={on} onClick={onClick}>
      {label}
    </button>
  );

  const flat = !show3d && preview !== null && noPreview !== preview;
  // In 2D each building arranges its cards so the links to its equipment do not cross.
  const links = flat && detail ? FLOW_LAYOUT[key!] : null;

  const cards = (ids: InfraId[]) => detail && <InfraCards ids={ids} nodes={nodes} active={activeNode} live={live} onPick={pickCard} />;

  return (
    <div className="viewer3d">
      {url && (
        <div className="viewer3d__bar">
          <div role="group" aria-label={t("workspace.viewer.view")}>
            {pressed(show3d, "3D", () => {
              setFailed(null);
              setMode("3d");
              remember("seac-view", "3d");
            })}
            {pressed(!show3d, "2D", () => {
              setMode("2d");
              remember("seac-view", "2d");
            })}
          </div>
          {show3d && (
            <>
              <div role="group" aria-label={t("workspace.viewer.quality")}>
                {(["web", "lite"] as const).map((q) => (
                  <span key={q}>
                    {pressed(quality === q, q === "web" ? "Web" : "Lite", () => {
                      setQuality(q);
                      remember("seac-quality", q);
                    })}
                  </span>
                ))}
              </div>
              <div role="group" aria-label={t("workspace.viewer.camera")}>
                <button type="button" className="button--small" aria-label={t("workspace.viewer.zoomIn")} onClick={() => viewer?.zoom(0.8)}>
                  +
                </button>
                <button type="button" className="button--small" aria-label={t("workspace.viewer.zoomOut")} onClick={() => viewer?.zoom(1.25)}>
                  −
                </button>
                <button type="button" className="button--small" onClick={() => viewer?.reset()}>
                  {t("workspace.viewer.reset")}
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {mode === "3d" && broken && (
        <p className="notice small" role="status">
          {t(failed === "webgl" ? "workspace.viewer.noWebgl" : "workspace.viewer.loadError")}
        </p>
      )}
      <div className={`viewer3d__layout ${links ? "viewer3d__layout--links" : ""}`}>
        {cards(links?.left ?? ["water", "heat", "solar"])}
        <div className={`viewer3d__stage ${show3d ? "" : "viewer3d__stage--flat"}`}>
          {show3d ? (
            <>
              <div ref={host} className="viewer3d__canvas" role="img" aria-label={t(`workspace.viewer.model.${key!}`)} />
              {!components.length && <p className="viewer3d__loading muted">{t("common.loading")}</p>}
            </>
          ) : flat ? (
            <>
              <div className="viewer3d__glow">
                <LivingField variant="scene" />
              </div>
              <img className="viewer3d__preview" src={preview} alt={t(`workspace.viewer.preview.${key!}`)} onError={() => setNoPreview(preview)} />
            </>
          ) : (
            <p className="viewer3d__loading muted">{t("workspace.viewer.noPreview")}</p>
          )}
        </div>
        {cards(links?.right ?? ["grid", "generator", "battery"])}
        {links && <EnergyFlows layout={links} nodes={nodes} picked={activeNode} moving={moving} />}
      </div>
      {show3d && (
        <>
          <p className="muted small">{t("workspace.viewer.hint")}</p>
          <ul className="viewer3d__parts" aria-label={t("workspace.viewer.components")}>
            {components.map((id) => (
              <li key={id}>
                <button type="button" className="button--small eq-chip" style={equipmentStyle(id)} aria-pressed={picked === id} onClick={() => onSelect(picked === id ? null : id)}>
                  <EquipmentIcon id={id} className="eq-chip__icon" />
                  {t(equipmentLabelKey(id))}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {detail && (
        <div className="viewer3d__plaque" aria-live="polite">
          {active && plaque ? <InfrastructureDetails key={active} id={active} plaque={plaque} /> : <p className="muted small viewer3d__pick">{t("workspace.viewer.pick")}</p>}
        </div>
      )}
    </div>
  );
}
