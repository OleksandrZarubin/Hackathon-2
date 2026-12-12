import { useRef } from "react";
import { useInView, usePointerDrift } from "../../hooks/motion";
import "../../styles/scene.css";
import "../../styles/field.css";

const WAVES = ["violet", "red", "green", "blue", "rose", "cyan", "yellow"] as const;

/**
 * Living Energy Field, decorative and CSS only.
 * Default: the calm ring behind the Demo scheme.
 * `live`: the Main page hero — independent colour waves seen through a soft
 * ring, a slow "breath" and a fine RGB halftone, with a faint pointer drift.
 */
export default function EnergyField({ live = false }: { live?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  usePointerDrift(ref, live);
  const motion = visible ? undefined : "paused";
  if (live) {
    return (
      <div ref={ref} className="live-field" aria-hidden="true" data-motion={motion}>
        {WAVES.map((w) => <i key={w} className={`wave wave--${w}`} />)}
        <i className="halftone halftone--rgb" />
        <i className="halftone halftone--light" />
      </div>
    );
  }
  return (
    <div ref={ref} className="field-ring" aria-hidden="true" data-motion={motion}>
      <i className="field-ring__layer field-ring__layer--violet" />
      <i className="field-ring__layer field-ring__layer--red" />
      <i className="field-ring__layer field-ring__layer--green" />
      <i className="field-ring__spot field-ring__spot--cyan" />
      <i className="field-ring__spot field-ring__spot--pink" />
      <i className="field-ring__spot field-ring__spot--yellow" />
      <i className="field-ring__dots" />
    </div>
  );
}
