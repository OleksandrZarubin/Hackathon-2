import { MathUtils, Vector3, type Box3 } from "three";

/**
 * Distance from `center`, along `direction` (unit, model → camera), at which all
 * boxes are in view. Pass the per-mesh boxes: one box around the whole
 * building leaves a lot of empty corner space.
 */
export function fitDistance(boxes: readonly Box3[], center: Vector3, direction: Vector3, fovDeg: number, aspect: number, margin = 1.04): number {
  const tanV = Math.tan(MathUtils.degToRad(fovDeg) / 2);
  const tanH = tanV * aspect;
  const right = new Vector3(0, 1, 0).cross(direction).normalize();
  const up = direction.clone().cross(right);
  let distance = 0;
  for (const box of boxes)
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          const p = new Vector3(x, y, z).sub(center);
          distance = Math.max(distance, p.dot(direction) + Math.max(Math.abs(p.dot(right)) / tanH, Math.abs(p.dot(up)) / tanV));
        }
  return distance * margin;
}
