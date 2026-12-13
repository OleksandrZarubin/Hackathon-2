/**
 * SVG overlay of the 2D view: a link from each piece of equipment on the
 * preview to its card. Geometry is measured from the DOM and only changes on
 * resize; telemetry changes classes, so running animations are not restarted.
 * A card stacked below the picture (narrow screens) gets the anchor dot only.
 */
import { useLayoutEffect, useRef, useState } from "react";
import type { InfraId, InfraNode } from "../../domain/infrastructure";
import { useInView } from "../../hooks/motion";
import { EQUIPMENT_OF_INFRA, equipmentStyle } from "./equipment";
import { anchorPoint, flowLook, flowPath, type FlowLayout, type Rect } from "./flows";

interface Link {
  id: InfraId;
  anchor: [number, number];
  /** null: the card is not beside the picture. */
  end: [number, number] | null;
}

interface Props {
  layout: FlowLayout;
  nodes: InfraNode[];
  /** Link of the selected equipment: its marker takes the equipment colour, the line keeps the state colour. */
  picked: InfraId | null;
  /** Virtual time is advancing. */
  moving: boolean;
}

export default function EnergyFlows({ layout, nodes, picked, moving }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const visible = useInView(ref);
  const [links, setLinks] = useState<Link[]>([]);
  // Cards are replaced when a subsystem appears or disappears: observe the new ones.
  const present = nodes.map((n) => n.id).join();

  useLayoutEffect(() => {
    const host = ref.current?.parentElement;
    const stage = host?.querySelector<HTMLElement>(".viewer3d__stage");
    if (!host || !stage) return;
    const measure = () => {
      const origin = host.getBoundingClientRect();
      const local = (el: Element): Rect => {
        const r = el.getBoundingClientRect();
        return { x: r.left - origin.left, y: r.top - origin.top, width: r.width, height: r.height };
      };
      const area = local(stage);
      const next = [...layout.left, ...layout.right].map((id): Link => {
        const anchor = anchorPoint(area, layout.size, layout.anchors[id]);
        const card = host.querySelector(`[data-infra="${id}"]`);
        if (!card) return { id, anchor, end: null };
        const c = local(card);
        const y = c.y + c.height / 2;
        if (c.x + c.width <= area.x + 1) return { id, anchor, end: [c.x + c.width, y] };
        if (c.x >= area.x + area.width - 1) return { id, anchor, end: [c.x, y] };
        return { id, anchor, end: null };
      });
      setLinks((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    observer.observe(stage);
    for (const card of host.querySelectorAll("[data-infra]")) observer.observe(card);
    return () => observer.disconnect();
  }, [layout, present]);

  return (
    <svg ref={ref} className="energy" aria-hidden="true" data-motion={moving && visible ? undefined : "paused"}>
      {links.map(({ id, anchor, end }) => {
        const look = flowLook(nodes.find((n) => n.id === id));
        const d = end && flowPath(anchor, end);
        return (
          <g key={id} data-infra={id} className={`energy__link energy__link--${look.tone} ${picked === id ? "is-picked" : ""}`} style={equipmentStyle(EQUIPMENT_OF_INFRA[id])}>
            {d && <path className="energy__line" d={d} />}
            {d && look.pulse > 0 && <path className={`energy__pulse energy__pulse--${look.pulse} ${look.reverse ? "is-reverse" : ""}`} d={d} />}
            {end && <circle className="energy__end" cx={end[0]} cy={end[1]} r={3} />}
            <circle className="energy__node" cx={anchor[0]} cy={anchor[1]} r={5} />
          </g>
        );
      })}
    </svg>
  );
}
