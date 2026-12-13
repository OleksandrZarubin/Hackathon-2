import { useRef, type JSX } from "react";
import { useInView } from "../../hooks/motion";

export type FeatureId = "monitoring" | "scenarios" | "forecast" | "optimizer" | "anomaly" | "safety";

/** Small drawings that show the idea of a feature; not measurements. */
const ART: Record<FeatureId, JSX.Element> = {
  // A live reading
  monitoring: (
    <>
      <path className="art-grid" d="M0 70H240M0 40H240" />
      <path className="art-line art-draw" pathLength={1} d="M4 62 C30 58 40 30 64 34 S100 66 124 56 S160 18 186 26 S220 44 232 38" />
      <circle className="art-dot art-blink" cx="232" cy="38" r="5" />
    </>
  ),
  // Grid supply drops to zero and returns
  scenarios: (
    <>
      <path className="art-grid" d="M0 76H240" />
      <path className="art-line" d="M4 28 H84 V76 H156 V28 H236" />
      <circle className="art-dot art-travel" r="5" />
    </>
  ),
  // Reserves running down at different speeds
  forecast: (
    <>
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(4 ${14 + i * 28})`}>
          <rect className="art-track" width="232" height="12" rx="6" />
          <rect className={`art-fill art-drain art-drain--${i}`} width="232" height="12" rx="6" />
        </g>
      ))}
    </>
  ),
  // One load is set aside, the rest stay
  optimizer: (
    <>
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} className={i === 3 ? "art-load art-shed" : "art-load"} x={10 + i * 46} y="22" width="34" height="50" rx="8" />
      ))}
      <path className="art-grid" d="M0 86H240" />
    </>
  ),
  // A reading above the threshold
  anomaly: (
    <>
      <path className="art-threshold" d="M0 34H240" />
      {[62, 70, 58, 66, 60, 18, 64, 69].map((y, i) => (
        <circle key={i} className={y < 34 ? "art-outlier" : "art-point"} cx={18 + i * 29} cy={y} r="6" />
      ))}
    </>
  ),
  // Protected consumer
  safety: (
    <>
      <path className="art-shield" d="M120 8 L154 20 V48 C154 70 138 82 120 90 C102 82 86 70 86 48 V20 Z" />
      <path className="art-line art-draw" pathLength={1} d="M104 48 L116 60 L138 36" />
    </>
  ),
};

export default function FeatureArt({ id }: { id: FeatureId }) {
  const ref = useRef<SVGSVGElement>(null);
  const visible = useInView(ref);
  return (
    <svg ref={ref} viewBox="0 0 240 96" className="feature__art" aria-hidden="true" data-motion={visible ? undefined : "paused"}>
      {ART[id]}
    </svg>
  );
}
