/** Small line icon per equipment, drawn in currentColor (the equipment accent where styled). */
import type { EquipmentId } from "./equipment";

const PATHS: Record<EquipmentId, string> = {
  solar_panels: "M3 15l2-8h14l2 8zM4.5 11h15M9.5 7l-1 8M14.5 7l1 8M12 15v4M8 19h8",
  generator: "M4 8h16v10H4zM7 8V6h4v2M13 10l-2 3h3l-2 3",
  battery_room: "M5 7h12v10H5zM17 10h2v4h-2M8 12h6",
  water_tank: "M12 4c3 4 5 6.5 5 9a5 5 0 0 1-10 0c0-2.5 2-5 5-9z",
  hvac: "M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 12c0-3 1-5 3-5M12 12c3 0 5 1 5 3M12 12c0 3-1 5-3 5M12 12c-3 0-5-1-5-3",
  grid: "M12 3l-5 18M12 3l5 18M8 9h8M6.5 15h11M9 3h6",
  pump_unit: "M12 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0M3 12h4M17 12h4M12 9v6M9.5 12h5",
  elevator_core: "M6 4h12v16H6zM10 9l2-2 2 2M10 15l2 2 2-2",
  communication_unit: "M12 12v8M9 20h6M8.5 8.5a5 5 0 0 1 7 0M6 6a8.5 8.5 0 0 1 12 0M12 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0",
  medical_technical_unit: "M5 5h14v14H5zM12 8v8M8 12h8",
  service_core: "M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-2.5z",
};

export default function EquipmentIcon({ id, className }: { id: EquipmentId; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[id]} />
    </svg>
  );
}
