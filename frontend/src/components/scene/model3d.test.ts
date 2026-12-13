/// <reference types="node" />
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, Vector3, Box3 } from "three";
import { describe, expect, it } from "vitest";
import type { ObjectDetail, RuntimeStateResponse, TimeSeriesChannel } from "../../types/api";
import { fitDistance } from "./cameraFit";
import { componentOf, paintComponents, presentComponents, setTintAmount } from "./componentSelection";
import { EQUIPMENT_OF_INFRA, EQUIPMENT_TONES, componentOfEquipment, infraOf } from "./equipment";
import { componentInfo, plaqueOf } from "./infrastructureBindings";
import { COMPONENT_IDS, modelKeyFor, modelUrl, type ModelKey } from "./modelRegistry";

/** Node names of a shipped GLB, read from its JSON chunk. */
function topNodes(key: ModelKey, quality: "web" | "lite"): string[] {
  const buf = readFileSync(resolve("public", modelUrl(key, quality, "/").slice(1)));
  const gltf = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8"));
  return gltf.scenes[0].nodes.map((i: number) => gltf.nodes[i].name);
}

function fakeModel() {
  const shared = new MeshStandardMaterial({ color: "#ffffff" });
  const root = new Group();
  for (const name of ["generator", "building_main", "battery_room"]) {
    const group = new Object3D();
    group.name = name;
    group.add(new Mesh(new BoxGeometry(), shared), new Mesh(new BoxGeometry(), shared));
    root.add(group);
  }
  return { root, shared, mesh: (name: string) => root.getObjectByName(name)!.children[0] as Mesh };
}

describe("model registry", () => {
  it("maps the agreed object ids, then the category, else nothing", () => {
    expect(modelKeyFor("school-a1")).toBe("school");
    expect(modelKeyFor("residential-osbb-a1")).toBe("residential");
    expect(modelKeyFor("hospital-a1")).toBe("hospital");
    expect(modelKeyFor("clinic-7", "hospital")).toBe("hospital");
    expect(modelKeyFor("warehouse-1", "warehouse")).toBeNull();
  });

  it("builds URLs under the Vite base", () => {
    expect(modelUrl("school", "web", "/")).toBe("/models/school_web.glb");
    expect(modelUrl("hospital", "lite", "/seac/")).toBe("/seac/models/hospital_web_lite.glb");
  });

  it("finds the shipped files and their component groups", () => {
    for (const key of ["school", "residential", "hospital"] as const) {
      for (const quality of ["web", "lite"] as const) {
        const names = topNodes(key, quality);
        expect(names).toEqual(expect.arrayContaining(["solar_panels", "generator", "battery_room", "water_tank", "hvac", "communication_unit", "building_main"]));
        expect(names.includes("pump_unit")).toBe(key === "residential");
        expect(names.includes("medical_technical_unit")).toBe(key === "hospital");
      }
    }
  });
});

describe("component selection", () => {
  it("lists only selectable groups that the model has", () => {
    expect(presentComponents(fakeModel().root)).toEqual(["generator", "battery_room"]);
    expect(COMPONENT_IDS).not.toContain("building_main");
  });

  it("maps a mesh to its component; building parts and strangers select nothing", () => {
    const { root, mesh } = fakeModel();
    expect(componentOf(mesh("generator"), root)).toBe("generator");
    expect(componentOf(mesh("building_main"), root)).toBeNull();
    expect(componentOf(new Mesh(), root)).toBeNull();
  });

  it("tints a clone, leaves the shared material alone and restores it", () => {
    const { root, shared, mesh } = fakeModel();
    paintComponents(root, { generator: { color: "#0000ff", mix: 0.5 } });
    expect(mesh("generator").material).not.toBe(shared);
    expect(mesh("building_main").material).toBe(shared);
    expect(shared.color.getHexString()).toBe("ffffff");

    let disposed = 0;
    (mesh("generator").material as MeshStandardMaterial).addEventListener("dispose", () => disposed++);
    paintComponents(root, {});
    expect(mesh("generator").material).toBe(shared);
    expect(disposed).toBe(1);
  });

  it("gives meshes that shared a material one shared clone", () => {
    const { root } = fakeModel();
    paintComponents(root, { generator: { color: "#0000ff", mix: 0.5 } });
    const [a, b] = root.getObjectByName("generator")!.children as Mesh[];
    expect(a.material).toBe(b.material);
  });

  it("repaints only the groups whose tint changed", () => {
    const { root, mesh } = fakeModel();
    const red = { color: "#ff0000", mix: 0.4 };
    expect(paintComponents(root, { generator: red })).toEqual(["generator"]);
    const tinted = mesh("generator").material;
    expect(paintComponents(root, { generator: { ...red }, battery_room: { color: "#249d7d", mix: 0.5 } })).toEqual(["battery_room"]);
    expect(mesh("generator").material).toBe(tinted);
  });

  it("switching the selection ten times leaves no clone behind", () => {
    const { root, shared } = fakeModel();
    let created = 0;
    let disposed = 0;
    const clone = shared.clone.bind(shared);
    shared.clone = () => {
      created++;
      const c = clone();
      c.addEventListener("dispose", () => disposed++);
      return c;
    };
    for (let i = 0; i < 10; i++) {
      const id = i % 2 ? "generator" : "battery_room";
      paintComponents(root, { [id]: { color: EQUIPMENT_TONES[id].accent, mix: 0.5 } });
    }
    paintComponents(root, {});
    expect(created).toBe(10);
    expect(disposed).toBe(10);
    root.traverse((o) => o instanceof Mesh && expect(o.material).toBe(shared));
    expect(shared.color.getHexString()).toBe("ffffff");
  });

  it("fades a tint in from the original colour", () => {
    const { root, mesh } = fakeModel();
    paintComponents(root, { generator: { color: "#000000", mix: 1, glow: 0 } });
    const m = () => mesh("generator").material as MeshStandardMaterial;
    setTintAmount(root, ["generator"], 0);
    expect(m().color.getHexString()).toBe("ffffff");
    setTintAmount(root, ["generator"], 1);
    expect(m().color.getHexString()).toBe("000000");
    expect(() => setTintAmount(root, ["battery_room", "pump_unit"], 0.5)).not.toThrow();
  });

  it("ignores a tint for a group the model does not have", () => {
    const { root } = fakeModel();
    expect(() => paintComponents(root, { pump_unit: { color: "#ff0000", mix: 1 } })).not.toThrow();
  });
});

describe("camera fit", () => {
  it("puts every corner of the box inside the view, at any aspect", () => {
    const box = new Box3(new Vector3(-20, 0, -12), new Vector3(25, 19, 12));
    const dir = new Vector3(0.5, 0.5, 0.7).normalize();
    for (const aspect of [0.6, 1.6, 3]) {
      const camera = new PerspectiveCamera(24, aspect, 1, 500);
      const center = box.getCenter(new Vector3());
      camera.position.copy(center).addScaledVector(dir, fitDistance([box], center, dir, camera.fov, aspect));
      camera.lookAt(center);
      camera.updateMatrixWorld();
      let widest = 0;
      for (const x of [box.min.x, box.max.x])
        for (const y of [box.min.y, box.max.y])
          for (const z of [box.min.z, box.max.z]) {
            const p = new Vector3(x, y, z).project(camera);
            widest = Math.max(widest, Math.abs(p.x), Math.abs(p.y));
          }
      expect(widest).toBeLessThanOrEqual(1);
      expect(widest).toBeGreaterThan(0.8);
    }
  });
});

const detail = {
  alerts: [],
  resources: [
    { resource_id: "battery-dc", name: { en: "B", uk: "B" }, unit: "kWh", level: 85, capacity: 100, status: "ok", trend: "stable" },
    { resource_id: "water-tank", name: { en: "W", uk: "W" }, unit: "L", level: 900, capacity: 5000, status: "degraded", trend: "falling" },
    { resource_id: "fuel-tank", name: { en: "F", uk: "F" }, unit: "L", level: 400, capacity: 500, status: "ok", trend: "stable" },
  ],
} as unknown as ObjectDetail;
const channel = (quantity: string, unit: string, value: number): TimeSeriesChannel => ({ resource_id: quantity, quantity, unit, data: [{ ts: 0, simulation_minute: 1, value }] });
const runtime = { services: { "borehole-pump": false, "generator-dg1": true, "elevator-1": true } } as unknown as RuntimeStateResponse;
const keys = (i: { rows: { key: string }[] }) => i.rows.map((r) => r.key);

describe("component bindings", () => {
  it("reads live battery telemetry and derives the direction from the sign", () => {
    const channels = [channel("battery_soc_percent", "%", 64), channel("battery_temperature_c", "°C", 22), channel("battery_power_kw", "kW", -5)];
    const info = componentInfo("battery_room", detail, channels, null, true);
    expect(keys(info)).toEqual(["charge", "temperature", "power"]);
    expect(info.rows[2]).toMatchObject({ value: 5, unit: "kW" });
    expect(info.direction).toBe("charging");
    expect(componentInfo("battery_room", detail, [channel("battery_power_kw", "kW", 3)], null, true).direction).toBe("discharging");
  });

  it("without telemetry gives no numbers for solar, and configured levels for storages", () => {
    expect(componentInfo("solar_panels", detail, [], null, false)).toMatchObject({ rows: [], status: "unavailable" });
    const water = componentInfo("water_tank", detail, [channel("water_remaining_l", "L", 1)], null, false);
    expect(water.rows).toEqual([{ key: "water", value: 900, unit: "L" }, { key: "capacity", value: 5000, unit: "L" }]);
    expect(water.status).toBe("warning");
    expect(water.configured).toBe(true);
  });

  it("uses runtime services for pump, generator and elevator", () => {
    expect(componentInfo("pump_unit", detail, [], runtime, true)).toMatchObject({ on: false, status: "critical" });
    expect(componentInfo("generator", detail, [], runtime, true).on).toBe(true);
    expect(componentInfo("elevator_core", detail, [], runtime, true)).toMatchObject({ on: true, status: "normal" });
    expect(componentInfo("pump_unit", detail, [], runtime, false)).toMatchObject({ on: null, status: "unavailable" });
  });

  it("colours the generator by the severity of its alert", () => {
    const alerted = (severity: string) => ({ ...detail, alerts: [{ type: "generator", severity, status: "active" }] }) as unknown as ObjectDetail;
    expect(componentInfo("generator", alerted("warning"), [], null, true).status).toBe("warning");
    expect(componentInfo("generator", alerted("critical"), [], null, true).status).toBe("critical");
  });

  it("has no data for parts the backend does not describe", () => {
    for (const id of ["hvac", "communication_unit", "medical_technical_unit", "service_core"] as const)
      expect(componentInfo(id, detail, [channel("indoor_temperature_c", "°C", 20)], runtime, true)).toEqual({ rows: [], status: "unavailable", on: null, direction: null, configured: false });
  });

  it("works without an object detail", () => {
    expect(componentInfo("battery_room", null, [], null, false).status).toBe("unavailable");
  });
});

describe("equipment colours", () => {
  it("has one distinct colour per equipment and maps every card to it", () => {
    const accents = Object.values(EQUIPMENT_TONES).map((t) => t.accent.toLowerCase());
    expect(new Set(accents).size).toBe(accents.length);
    for (const id of COMPONENT_IDS) expect(EQUIPMENT_TONES[id]).toBeDefined();
    for (const [infra, eq] of Object.entries(EQUIPMENT_OF_INFRA)) expect(infraOf(eq)).toBe(infra);
    expect(componentOfEquipment("grid")).toBeNull();
    expect(infraOf("pump_unit")).toBeNull();
  });
});

describe("equipment plaque", () => {
  const battery = () => componentInfo("battery_room", detail, [channel("battery_soc_percent", "%", 84), channel("battery_temperature_c", "°C", 25), channel("battery_power_kw", "kW", -4)], null, true);

  it("battery: charge first, temperature second, charging, status from the backend", () => {
    expect(plaqueOf("battery_room", battery(), null, true)).toMatchObject({ main: { key: "charge", value: 84 }, extra: { key: "temperature", value: 25 }, activity: "charging", status: "normal", empty: null });
  });

  it("solar: power and generation", () => {
    const info = componentInfo("solar_panels", detail, [channel("solar_power_kw", "kW", 18.4)], null, true);
    expect(plaqueOf("solar_panels", info, null, true)).toMatchObject({ main: { value: 18.4, unit: "kW" }, activity: "generating" });
  });

  it("waits before the run even when configured levels exist", () => {
    const water = componentInfo("water_tank", detail, [], null, false);
    expect(water.rows.length).toBeGreaterThan(0);
    expect(plaqueOf("water_tank", water, null, false)).toMatchObject({ main: null, empty: "waiting" });
  });

  it("says no data for parts the backend does not describe, live or not", () => {
    const hvac = componentInfo("hvac", detail, [], runtime, true);
    expect(plaqueOf("hvac", hvac, null, true).empty).toBe("noData");
    expect(plaqueOf("hvac", hvac, null, false).empty).toBe("noData");
  });

  it("heating takes the reading of its card", () => {
    const heat = { id: "heat", state: "idle", value: { value: 0, unit: "kW" }, fill: null, flow: 0, direction: "in", chart: "temperature" } as const;
    expect(plaqueOf("hvac", null, heat, true)).toMatchObject({ main: { value: 0, unit: "kW" }, status: "normal", empty: null });
  });

  it("grid: reading and offline status from its card", () => {
    const node = { id: "grid", state: "offline", value: null, fill: null, flow: 0, direction: "in", chart: "supply" } as const;
    expect(plaqueOf("grid", null, node, true)).toMatchObject({ main: null, status: "offline", empty: null });
    expect(plaqueOf("grid", null, { ...node, state: "normal", value: { value: 12, unit: "kW" } }, true)).toMatchObject({ main: { value: 12 }, status: "normal", empty: null });
  });
});
