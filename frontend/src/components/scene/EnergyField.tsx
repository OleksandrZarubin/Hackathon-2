import { useRef } from "react";
import { useInView, usePointerDrift } from "../../hooks/motion";
import "../../styles/scene.css";

/**
 * Living Energy Field — the ring from the mockup rebuilt as three offset
 * colour rings (violet / green / red = chromatic aberration) plus small
 * drifting accents under a white halftone. CSS only; decorative.
 * Each layer has its own long cycle, so the motion does not visibly repeat.
 */
export default function EnergyField({ interactive = false }: { interactive?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  usePointerDrift(ref, interactive);
  return (
    <div ref={ref} className="field-ring" aria-hidden="true" data-motion={visible ? undefined : "paused"}>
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
