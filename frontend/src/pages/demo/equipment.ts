/**
 * Engineering groups present in each building model, for the equipment list in
 * the left panel. Mirrors the GLB node names (equipment.test.ts reads the
 * files). Colours, icons and names come from the shared registry in
 * components/scene/equipment.ts — do not add another palette here.
 */
import { COMPONENT_IDS, type ComponentId, type ModelKey } from "../../components/scene/modelRegistry";

const ABSENT: Record<ModelKey, readonly ComponentId[]> = {
  school: ["pump_unit", "elevator_core", "medical_technical_unit"],
  residential: ["medical_technical_unit", "service_core"],
  hospital: ["pump_unit", "elevator_core"],
};

export const equipmentOf = (key: ModelKey): ComponentId[] => COMPONENT_IDS.filter((id) => !ABSENT[key].includes(id));
