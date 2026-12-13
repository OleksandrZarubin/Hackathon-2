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
import { componentInfo, type ComponentStatus } from "./infrastructureBindings";
import { modelKeyFor, modelUrl, previewUrl, type ComponentId, type Quality } from "./modelRegistry";
import type { Viewer } from "./viewer";

/** Selection is not a state: blue means "picked", amber / red come from the backend. */
const SELECTED = { color: "#2f5bff", mix: 0.7 };
const STATE_TINT: Partial<Record<ComponentStatus, Tints[ComponentId]>> = {
  warning: { color: "#f59e0b", mix: 0.45 },
  critical: { color: "#dc2626", mix: 0.55 },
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
  selected: ComponentId | null;
  onSelect: (id: ComponentId | null) => void;
  /** Card readings; used by both views. */
  nodes: InfraNode[];
  pickedNode: InfraId | null;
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
  const picked = selected && components.includes(selected) ? selected : null;

  const tintKey = [...components.map((id) => `${id}:${live ? info(id).status : "-"}`), picked].join();
  useEffect(() => {
    if (!viewer || !components.length) return;
    const tints: Tints = {};
    for (const id of components) {
      const tint = live ? STATE_TINT[info(id).status] : undefined;
      if (tint) tints[id] = tint;
    }
    if (picked) tints[picked] = SELECTED;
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

  const cards = (ids: InfraId[]) => detail && <InfraCards ids={ids} nodes={nodes} picked={pickedNode} onPick={onNode} />;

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
        {links && <EnergyFlows layout={links} nodes={nodes} picked={pickedNode} moving={moving} />}
      </div>
      {show3d && (
        <>
          <p className="muted small">{t("workspace.viewer.hint")}</p>
          <ul className="viewer3d__parts" aria-label={t("workspace.viewer.components")}>
            {components.map((id) => (
              <li key={id}>{pressed(picked === id, t(`workspace.viewer.component.${id}`), () => onSelect(picked === id ? null : id))}</li>
            ))}
          </ul>
          {picked && <InfrastructureDetails id={picked} info={info(picked)} />}
        </>
      )}
    </div>
  );
}
