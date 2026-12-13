/**
 * Engineering groups present in each building model, for the equipment list in
 * the left panel. Mirrors the GLB node names (equipment.test.ts reads the
 * files). Replace with Developer 1's registry once the 3D handoff lands.
 */
import { COMPONENT_IDS, type ComponentId, type ModelKey } from "../../components/scene/modelRegistry";

const ABSENT: Record<ModelKey, readonly ComponentId[]> = {
  school: ["pump_unit", "elevator_core", "medical_technical_unit"],
  residential: ["medical_technical_unit", "service_core"],
  hospital: ["pump_unit", "elevator_core"],
};

export const equipmentOf = (key: ModelKey): ComponentId[] => COMPONENT_IDS.filter((id) => !ABSENT[key].includes(id));

export const EQUIPMENT_ICON: Record<ComponentId, string> = {
  solar_panels: "☀️",
  generator: "⚙️",
  battery_room: "🔋",
  water_tank: "💧",
  pump_unit: "🚰",
  hvac: "🌀",
  elevator_core: "🛗",
  communication_unit: "📡",
  medical_technical_unit: "🩺",
  service_core: "🧰",
};
