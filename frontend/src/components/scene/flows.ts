/**
 * 2D energy links: where the equipment sits on each preview picture, and how a
 * link looks for a card state. Pure; the DOM measuring is in EnergyFlows.tsx.
 */
import type { InfraId, InfraNode } from "../../domain/infrastructure";
import type { ModelKey } from "./modelRegistry";

export interface FlowLayout {
  /** Pixel size of `{key}_preview.webp`. */
  size: [number, number];
  /** Equipment positions, 0..1 of the picture. */
  anchors: Record<InfraId, [number, number]>;
  /** Card columns, top to bottom, ordered so the links do not cross. */
  left: InfraId[];
  right: InfraId[];
}

const columns = { left: ["solar", "grid"], right: ["heat", "battery", "water", "generator"] } satisfies Pick<FlowLayout, "left" | "right">;

/** The models have no grid equipment: its link enters the facade. Heating points at the roof HVAC units. */
export const FLOW_LAYOUT: Record<ModelKey, FlowLayout> = {
  school: {
    size: [1199, 801],
    anchors: { solar: [0.16, 0.41], grid: [0.075, 0.6], heat: [0.68, 0.375], water: [0.918, 0.75], battery: [0.86, 0.8], generator: [0.79, 0.875] },
    ...columns,
  },
  residential: {
    size: [793, 884],
    anchors: { solar: [0.16, 0.17], grid: [0.09, 0.62], heat: [0.68, 0.25], water: [0.89, 0.775], battery: [0.745, 0.84], generator: [0.645, 0.895] },
    ...columns,
  },
  hospital: {
    size: [1189, 1141],
    anchors: { solar: [0.255, 0.28], grid: [0.075, 0.45], heat: [0.545, 0.385], water: [0.917, 0.79], battery: [0.77, 0.865], generator: [0.7, 0.915] },
    ...columns,
  },
};

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The area `object-fit: contain` paints inside `box`. */
export function containRect(box: Rect, [w, h]: [number, number]): Rect {
  const scale = Math.min(box.width / w, box.height / h);
  const width = w * scale;
  const height = h * scale;
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

export function anchorPoint(box: Rect, size: [number, number], [x, y]: [number, number]): [number, number] {
  const r = containRect(box, size);
  return [r.x + r.width * x, r.y + r.height * y];
}

const px = (v: number) => Math.round(v * 10) / 10;

/**
 * Smooth curve from the equipment to the card, arriving horizontally. A link
 * that climbs leaves the equipment upwards, so it does not run across its
 * neighbours on the ground (battery over the water tank).
 */
export function flowPath([ax, ay]: [number, number], [cx, cy]: [number, number]): string {
  const mid = px((ax + cx) / 2);
  const start = ay - cy > 40 ? `${px(ax)},${px((ay + cy) / 2)}` : `${mid},${px(ay)}`;
  return `M${px(ax)},${px(ay)} C${start} ${mid},${px(cy)} ${px(cx)},${px(cy)}`;
}

export type FlowTone = "active" | "warning" | "critical" | "off";

export interface FlowLook {
  tone: FlowTone;
  /** 0 = nothing moves; 1..3 = intensity reported by the view model. */
  pulse: 0 | 1 | 2 | 3;
  /** false: equipment → card. true: card → equipment (grid supply, battery charging). */
  reverse: boolean;
}

export function flowLook(node: InfraNode | undefined): FlowLook {
  if (!node) return { tone: "off", pulse: 0, reverse: false };
  const tone: FlowTone =
    node.state === "warning" ? "warning" : node.state === "critical" || node.state === "offline" ? "critical" : node.state === "normal" && node.flow > 0 ? "active" : "off";
  const reverse = node.id === "grid" || (node.id === "battery" && node.direction === "out");
  return { tone, pulse: node.state === "offline" ? 0 : node.flow, reverse };
}
