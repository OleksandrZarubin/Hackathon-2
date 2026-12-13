/** Which GLB shows which backend object, and which of its groups can be selected. No three.js here. */
export type ModelKey = "school" | "residential" | "hospital";
export type Quality = "web" | "lite";

/** Object ids agreed with Developer 1; any other object falls back to its `category`. */
const BY_OBJECT: Record<string, ModelKey> = {
  "school-a1": "school",
  "residential-osbb-a1": "residential",
  "hospital-a1": "hospital",
};
const BY_CATEGORY: Record<string, ModelKey> = { school: "school", residential: "residential", hospital: "hospital" };

export function modelKeyFor(objectId: string, category?: string): ModelKey | null {
  return BY_OBJECT[objectId] ?? BY_CATEGORY[category ?? ""] ?? null;
}

export const modelUrl = (key: ModelKey, quality: Quality, base: string = import.meta.env.BASE_URL) =>
  `${base}models/${key}_web${quality === "lite" ? "_lite" : ""}.glb`;

/** Render of the same model for the 2D view (cropped from the asset factory preview). */
export const previewUrl = (key: ModelKey, base: string = import.meta.env.BASE_URL) => `${base}models/${key}_preview.webp`;

/**
 * Selectable engineering groups, by their stable node name in the GLB.
 * building_main, roof, windows, balconies, entrances and signage are the
 * building itself: clicking them clears the selection.
 */
export const COMPONENT_IDS = [
  "solar_panels",
  "generator",
  "battery_room",
  "water_tank",
  "pump_unit",
  "hvac",
  "elevator_core",
  "communication_unit",
  "medical_technical_unit",
  "service_core",
] as const;
export type ComponentId = (typeof COMPONENT_IDS)[number];
