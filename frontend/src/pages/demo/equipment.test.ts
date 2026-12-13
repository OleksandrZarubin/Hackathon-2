import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { COMPONENT_IDS } from "../../components/scene/modelRegistry";
import { equipmentOf } from "./equipment";

/** Names of the root nodes of a GLB (header 12 bytes, then the JSON chunk). */
function rootNodes(file: string): string[] {
  const data = readFileSync(resolve(process.cwd(), "public/models", file));
  const json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString("utf8")) as { scenes: { nodes: number[] }[]; nodes: { name?: string }[] };
  return json.scenes[0].nodes.map((i) => json.nodes[i].name ?? "");
}

describe("equipment list", () => {
  it.each(["school", "residential", "hospital"] as const)("%s lists exactly the groups of its models", (key) => {
    for (const file of [`${key}_web.glb`, `${key}_web_lite.glb`]) {
      const names = rootNodes(file);
      expect(equipmentOf(key)).toEqual(COMPONENT_IDS.filter((id) => names.includes(id)));
    }
  });
});
