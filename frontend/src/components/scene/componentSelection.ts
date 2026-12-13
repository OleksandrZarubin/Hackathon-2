/** Components of a loaded model: lookup by stable group name, and reversible tinting. */
import { Color, Mesh, type Material, type MeshStandardMaterial, type Object3D } from "three";
import { COMPONENT_IDS, type ComponentId } from "./modelRegistry";

export interface Tint {
  /** sRGB hex. */
  color: string;
  /** 0..1 share of `color` in the result. */
  mix: number;
  /** 0..1 emissive strength of `color`; default mix × 0.25. */
  glow?: number;
}
export type Tints = Partial<Record<ComponentId, Tint>>;

/** Where a clone came from and where it is going; lets the viewer fade a tint in. */
interface CloneTint {
  color: Color;
  emissive: Color;
  toColor: Color;
  toEmissive: Color;
}

export const presentComponents = (root: Object3D): ComponentId[] => COMPONENT_IDS.filter((id) => !!root.getObjectByName(id));

/** The selectable component a hit mesh belongs to (the direct child of `root` above it). */
export function componentOf(object: Object3D, root: Object3D): ComponentId | null {
  let node: Object3D = object;
  while (node.parent && node.parent !== root) node = node.parent;
  if (node.parent !== root) return null;
  return COMPONENT_IDS.find((id) => id === node.name) ?? null;
}

const sameTint = (a?: Tint, b?: Tint) => a === b || (!!a && !!b && a.color === b.color && a.mix === b.mix && a.glow === b.glow);
const tintable = (m: Material): m is MeshStandardMaterial => "color" in m && "emissive" in m;

/** Puts back the original materials of one group and disposes its clones (each once). */
function restore(group: Object3D) {
  const clones = new Set<Material>();
  group.traverse((o) => {
    if (!(o instanceof Mesh) || !o.userData.original) return;
    for (const m of [o.material].flat() as Material[]) clones.add(m);
    o.material = o.userData.original;
    delete o.userData.original;
  });
  for (const m of clones) m.dispose();
}

/** One clone per original material of the group: meshes that shared a material share its clone. */
function tint(group: Object3D, t: Tint) {
  const target = new Color(t.color);
  const glow = t.glow ?? t.mix * 0.25;
  const clones = new Map<Material, Material>();
  const cloneOf = (m: Material) => {
    let c = clones.get(m);
    if (!c) {
      c = m.clone();
      if (tintable(m) && tintable(c)) {
        const info: CloneTint = { color: m.color.clone(), emissive: m.emissive.clone(), toColor: m.color.clone().lerp(target, t.mix), toEmissive: m.emissive.clone().lerp(target, glow) };
        c.userData.seacTint = info;
        c.color.copy(info.toColor);
        c.emissive.copy(info.toEmissive);
      }
      clones.set(m, c);
    }
    return c;
  };
  group.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.userData.original = o.material;
    o.material = Array.isArray(o.material) ? o.material.map(cloneOf) : cloneOf(o.material as Material);
  });
}

/**
 * Makes the model show `tints`, touching only the groups whose tint changed.
 * Shared materials are never modified: a tinted group gets clones, and only
 * clones are disposed. Returns the groups that were (re)tinted, at full strength.
 */
export function paintComponents(root: Object3D, tints: Tints): ComponentId[] {
  const applied = (root.userData.seacTints ?? {}) as Tints;
  const next: Tints = {};
  const changed: ComponentId[] = [];
  for (const id of COMPONENT_IDS) {
    const group = root.getObjectByName(id);
    const before = applied[id];
    const after = group ? tints[id] : undefined;
    if (after) next[id] = after;
    if (sameTint(before, after) || !group) continue;
    if (before) restore(group);
    if (after) {
      tint(group, after);
      changed.push(id);
    }
  }
  root.userData.seacTints = next;
  return changed;
}

/** Strength 0..1 of the current tint of `ids` (fade-in). Allocation-free, safe on untinted groups. */
export function setTintAmount(root: Object3D, ids: readonly ComponentId[], amount: number) {
  for (const id of ids) {
    root.getObjectByName(id)?.traverse((o) => {
      if (!(o instanceof Mesh) || !o.userData.original) return;
      for (const m of [o.material].flat() as Material[]) {
        const info = m.userData.seacTint as CloneTint | undefined;
        if (!info || !tintable(m)) continue;
        m.color.copy(info.color).lerp(info.toColor, amount);
        m.emissive.copy(info.emissive).lerp(info.toEmissive, amount);
      }
    });
  }
}
