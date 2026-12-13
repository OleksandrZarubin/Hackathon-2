/**
 * Imperative three.js viewer for one canvas. Renders on demand only (no
 * permanent loop). Loaded lazily, so three.js stays out of the main bundle.
 */
import { Box3, DirectionalLight, HemisphereLight, Mesh, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer, type Material, type Object3D } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { fitDistance } from "./cameraFit";
import { componentOf, paintComponents, presentComponents, setTintAmount, type Tints } from "./componentSelection";
import type { ComponentId } from "./modelRegistry";

const FOV = 24;
/** Three-quarter view: facade (+Z) and the ground equipment (+X). */
const VIEW = new Vector3(0.52, 0.5, 0.69).normalize();
const CLICK_SLOP_PX = 6;
/** Fade-in of a new highlight. Short and once: no permanent animation. */
const TINT_MS = 200;
const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface Viewer {
  /** Resolves to the model's selectable components, or null if a newer load replaced this one. */
  load(url: string): Promise<ComponentId[] | null>;
  paint(tints: Tints): void;
  zoom(factor: number): void;
  reset(): void;
  dispose(): void;
}

function disposeModel(root: Object3D) {
  paintComponents(root, {});
  const materials = new Set<Material>();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    materials.add(o.material as Material);
  });
  for (const m of materials) m.dispose();
  root.removeFromParent();
}

export function createViewer(host: HTMLElement, { onSelect, onLost }: { onSelect: (id: ComponentId | null) => void; onLost: () => void }): Viewer {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  host.append(canvas);

  const scene = new Scene();
  scene.add(new HemisphereLight(0xffffff, 0x9aa0b4, 1.7));
  const sun = new DirectionalLight(0xffffff, 1.5);
  sun.position.set(30, 50, 40);
  const fill = new DirectionalLight(0xdfe6ff, 0.5);
  fill.position.set(-40, 20, -10);
  scene.add(sun, fill);
  const camera = new PerspectiveCamera(FOV, 1, 1, 500);

  let model: Object3D | null = null;
  let box: Box3 | null = null;
  let parts: Box3[] = [];
  let fit = 100;
  let request = 0;
  let frame = 0;
  let disposed = false;
  /** Fade-in in progress: its frame and the groups it is fading. */
  let fade = { frame: 0, ids: [] as ReturnType<typeof paintComponents> };
  const finishFade = () => {
    cancelAnimationFrame(fade.frame);
    if (model && fade.ids.length) setTintAmount(model, fade.ids, 1);
    fade = { frame: 0, ids: [] };
  };

  const render = () => {
    frame = 0;
    renderer.render(scene, camera);
    // Read by the browser test: must not grow when models are swapped.
    canvas.dataset.geometries = String(renderer.info.memory.geometries);
  };
  const invalidate = () => {
    frame ||= requestAnimationFrame(render);
  };

  // Wheel zooms only after the model was touched, so the page still scrolls over it.
  // Registered before OrbitControls so a pinch is enabled when it starts.
  let down: { x: number; y: number } | null = null;
  const onDown = (e: PointerEvent) => {
    controls.enableZoom = true;
    down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
  };
  const onUp = (e: PointerEvent) => {
    const from = down;
    down = null;
    if (!from || !model || Math.hypot(e.clientX - from.x, e.clientY - from.y) > CLICK_SLOP_PX) return;
    const r = canvas.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
    const hit = ray.intersectObject(model, true)[0];
    onSelect(hit ? componentOf(hit.object, model) : null);
  };
  const onLeave = (e: PointerEvent) => {
    if (e.pointerType === "mouse") controls.enableZoom = false;
  };
  const onContextLost = (e: Event) => {
    e.preventDefault();
    onLost();
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("webglcontextlost", onContextLost);

  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minPolarAngle = 0.12 * Math.PI;
  controls.maxPolarAngle = 0.47 * Math.PI; // the models have no underside
  controls.addEventListener("change", invalidate);
  canvas.style.touchAction = "pan-y"; // vertical swipe scrolls the page, horizontal rotates

  const place = (direction: Vector3, distance: number) => {
    camera.position.copy(controls.target).addScaledVector(direction, distance);
    controls.update();
    invalidate();
  };
  const frameModel = (direction: Vector3, scale: number) => {
    if (!box) return;
    box.getCenter(controls.target);
    fit = fitDistance(parts, controls.target, direction, FOV, camera.aspect);
    controls.minDistance = fit * 0.45;
    controls.maxDistance = fit * 1.8;
    place(direction, fit * scale);
  };
  const direction = () => camera.position.clone().sub(controls.target).normalize();

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    const scale = camera.position.distanceTo(controls.target) / fit;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    frameModel(box ? direction() : VIEW, box ? scale : 1);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  const unload = () => {
    finishFade();
    if (model) disposeModel(model);
    model = null;
    box = null;
    invalidate();
  };

  return {
    async load(url) {
      const id = ++request;
      unload();
      const gltf = await new GLTFLoader().loadAsync(url);
      if (disposed || id !== request) {
        disposeModel(gltf.scene);
        return null;
      }
      const components = presentComponents(gltf.scene);
      if (!gltf.scene.getObjectByName("building_main")) throw new Error(`Unsupported model: ${url}`);
      model = gltf.scene;
      scene.add(model);
      box = new Box3().setFromObject(model);
      parts = [];
      model.traverse((o) => o instanceof Mesh && parts.push(new Box3().setFromObject(o)));
      frameModel(VIEW, 1);
      return components;
    },
    paint(tints) {
      if (!model) return;
      finishFade();
      const changed = paintComponents(model, tints);
      if (changed.length && !reducedMotion()) {
        const root = model;
        const start = performance.now();
        const step = (now: number) => {
          const t = Math.min(1, (now - start) / TINT_MS);
          setTintAmount(root, changed, 1 - (1 - t) ** 3); // ease-out
          renderer.render(scene, camera);
          fade.frame = t < 1 ? requestAnimationFrame(step) : 0;
          if (t >= 1) fade.ids = [];
        };
        setTintAmount(root, changed, 0);
        fade = { frame: requestAnimationFrame(step), ids: changed };
      }
      invalidate();
    },
    zoom(factor) {
      const distance = camera.position.distanceTo(controls.target) * factor;
      place(direction(), Math.min(Math.max(distance, controls.minDistance), controls.maxDistance));
    },
    reset: () => frameModel(VIEW, 1),
    dispose() {
      disposed = true;
      finishFade();
      observer.disconnect();
      cancelAnimationFrame(frame);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      controls.dispose();
      if (model) disposeModel(model);
      model = null;
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
