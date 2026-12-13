/**
 * Equipment of the digital twin: one stable colour per engineering system.
 * Single source of truth for the 3D highlight, the info plaque, the 2D link
 * markers, the cards and any equipment list (Developer 2's left panel).
 *
 * The colour says WHICH system is selected, never HOW it is doing: status
 * (normal / warning / critical / offline / unavailable) is shown separately.
 * No three.js and no React here, so any page can import it cheaply.
 */
import type { CSSProperties } from "react";
import type { InfraId } from "../../domain/infrastructure";
import type { ComponentId } from "./modelRegistry";

/** A 3D component group, or the grid (no geometry in the models, card and 2D link only). */
export type EquipmentId = ComponentId | "grid";

export interface EquipmentTone {
  /** Highlight on the model, plaque border, icon, markers. */
  accent: string;
  /** Soft plaque / card background. */
  background: string;
}

export const EQUIPMENT_TONES: Record<EquipmentId, EquipmentTone> = {
  solar_panels: { accent: "#A098FD", background: "#EFEDFF" },
  generator: { accent: "#D6A43E", background: "#FFF2D5" },
  battery_room: { accent: "#249D7D", background: "#D8FFF3" },
  water_tank: { accent: "#5689CE", background: "#E3EEFF" },
  hvac: { accent: "#CE8465", background: "#FCE9DF" },
  grid: { accent: "#64748B", background: "#EDF0F5" },
  pump_unit: { accent: "#36A5B5", background: "#E0F5F7" },
  elevator_core: { accent: "#8B79B8", background: "#F0EBFA" },
  communication_unit: { accent: "#477C8E", background: "#E5F0F3" },
  medical_technical_unit: { accent: "#C9708A", background: "#FCE8EE" },
  service_core: { accent: "#8A8172", background: "#F3F0EA" },
};

/** Card / 2D link id → equipment. Heating is the HVAC group on the roof. */
export const EQUIPMENT_OF_INFRA: Record<InfraId, EquipmentId> = {
  solar: "solar_panels",
  grid: "grid",
  battery: "battery_room",
  generator: "generator",
  water: "water_tank",
  heat: "hvac",
};

export const infraOf = (id: EquipmentId): InfraId | null => (Object.keys(EQUIPMENT_OF_INFRA) as InfraId[]).find((k) => EQUIPMENT_OF_INFRA[k] === id) ?? null;

/** The GLB group to highlight; null for the grid. */
export const componentOfEquipment = (id: EquipmentId): ComponentId | null => (id === "grid" ? null : id);

/** i18n key of the equipment name. */
export const equipmentLabelKey = (id: EquipmentId) => `workspace.viewer.component.${id}` as const;

/** CSS variables `--eq` and `--eq-bg` for an element styled by viewer3d.css. */
export const equipmentStyle = (id: EquipmentId): CSSProperties => ({ "--eq": EQUIPMENT_TONES[id].accent, "--eq-bg": EQUIPMENT_TONES[id].background }) as CSSProperties;

/** Share of the accent blended into the selected component's materials, and its emissive glow. */
export const SELECTION_TINT = { mix: 0.5, glow: 0.12 } as const;
