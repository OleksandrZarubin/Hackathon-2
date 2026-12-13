/** Components of a loaded model: lookup by stable group name, and reversible tinting. */
import { Color, Mesh, type Material, type MeshStandardMaterial, type Object3D } from "three";
import { COMPONENT_IDS, type ComponentId } from "./modelRegistry";

export interface Tint {
  /** sRGB hex. */
  color: string;
  /** 0..1 share of `color` in the result. */
  mix: number;
}
export type Tints = Partial<Record<ComponentId, Tint>>;

export const presentComponents = (root: Object3D): ComponentId[] => COMPONENT_IDS.filter((id) => !!root.getObjectByName(id));

/** The selectable component a hit mesh belongs to (the direct child of `root` above it). */
export function componentOf(object: Object3D, root: Object3D): ComponentId | null {
  let node: Object3D = object;
  while (node.parent && node.parent !== root) node = node.parent;
  if (node.parent !== root) return null;
  return COMPONENT_IDS.find((id) => id === node.name) ?? null;
}

/**
 * Restores every material, then tints the listed components. Materials are
 * shared between meshes, so tinting always works on a clone; only clones are disposed.
 */
export function paintComponents(root: Object3D, tints: Tints) {
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const original = o.userData.original as Material | undefined;
    if (!original) return;
    (o.material as Material).dispose();
    o.material = original;
    delete o.userData.original;
  });
  for (const [id, tint] of Object.entries(tints) as [ComponentId, Tint][]) {
    root.getObjectByName(id)?.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const color = new Color(tint.color);
      const clone = (o.material as MeshStandardMaterial).clone();
      clone.color.lerp(color, tint.mix);
      clone.emissive.copy(color).multiplyScalar(tint.mix * 0.25);
      o.userData.original = o.material;
      o.material = clone;
    });
  }
}
