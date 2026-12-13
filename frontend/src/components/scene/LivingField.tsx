import { useEffect, useRef } from "react";
import { useInView, watchMedia } from "../../hooks/motion";
import "../../styles/field.css";
import { drawRing, drawWash, HUE, type Frame, type Lobe, type Pointer } from "./fieldEngine";

type Variant = "building" | "scene" | "card" | "demoHead" | "demoCorner";
interface Preset {
  size: [number, number];
  /** Frames per second: the colours move slowly, so this can stay low. */
  fps: number;
  pointer?: boolean;
  /** RGB dot layers over the glow. */
  dots?: boolean;
  draw: (f: Frame, t: number, p: Pointer) => void;
}

const wash = (lobes: Lobe[], bend: number, speed: number, depth: number): Preset["draw"] => (f, t, p) => drawWash(f, t, p, lobes, bend, speed, depth);

const PRESETS: Record<Variant, Preset> = {
  // Main page, right card: the full effect.
  building: { size: [112, 112], fps: 30, pointer: true, dots: true, draw: (f, t, p) => drawRing(f, t * 0.8, p) },
  // Main page, left card: the two corners of the mockup.
  card: {
    size: [64, 56], fps: 24, pointer: true,
    draw: wash([
      { x: 0.06, y: 0.03, rx: 0.52, ry: 0.5, hue: HUE.violet, amp: 0.62 },
      { x: 0.26, y: 0.2, rx: 0.4, ry: 0.38, hue: HUE.coral, amp: 0.44 },
      { x: 0.98, y: 0.94, rx: 0.62, ry: 0.56, hue: HUE.coral, amp: 0.42 },
      { x: 0.66, y: 1.08, rx: 0.46, ry: 0.36, hue: HUE.pink, amp: 0.3 },
    ], 0.075, 1, 0.4),
  },
  // Demo page: same language, much quieter, no dots and no pointer.
  scene: { size: [72, 72], fps: 15, draw: (f, t, p) => drawRing(f, t * 0.5, p, 1) },
  demoHead: {
    size: [56, 28], fps: 12,
    draw: wash([
      { x: 0.14, y: 0.1, rx: 0.56, ry: 0.66, hue: HUE.violet, amp: 0.5 },
      { x: 0.5, y: 0.36, rx: 0.4, ry: 0.5, hue: HUE.coral, amp: 0.4 },
    ], 0.04, 0.7, 0.24),
  },
  demoCorner: {
    size: [32, 36], fps: 12,
    draw: wash([{ x: 0.98, y: 0.62, rx: 0.74, ry: 0.46, hue: HUE.coral, amp: 0.42 }], 0.045, 0.7, 0.24),
  },
};

const DOTS = [[255, 64, 108], [30, 220, 134], [78, 104, 255]] as const;

/** Decorative living gradient (see fieldEngine). The parent decides size and position. */
export default function LivingField({ variant }: { variant: Variant }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  const clock = useRef(60); // seconds of own time: stops off-screen, so the picture never jumps
  const { dots } = PRESETS[variant];

  useEffect(() => {
    const el = ref.current;
    if (!el || !visible) return;
    return watchMedia("(prefers-reduced-motion: reduce)", (still) => run(el, PRESETS[variant], clock, still));
  }, [variant, visible]);

  return (
    <div ref={ref} className={`living living--${variant}`} aria-hidden="true" data-motion={visible ? undefined : "paused"}>
      <canvas />
      {dots && DOTS.map((_, i) => (
        <i key={i} className={`living__dots living__dots--${"rgb"[i]}`}>
          <canvas />
        </i>
      ))}
    </div>
  );
}

/** Starts drawing into the canvases of `el`; returns the cleanup. */
function run(el: HTMLElement, { size: [w, h], fps, pointer, draw }: Preset, clock: { current: number }, still: boolean): () => void {
  const layers = [...el.querySelectorAll("canvas")].map((canvas, i) => {
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    const image = ctx?.createImageData(w, h);
    if (image && i > 0) for (let k = 0; k < image.data.length; k += 4) image.data.set(DOTS[i - 1], k);
    return ctx && image ? { ctx, image } : null;
  });
  if (!layers.every((l) => l !== null)) return () => {};
  const [base, ...ink] = layers.map((l) => l.image.data);
  const frame: Frame = { w, h, base, ink: ink.length === 3 ? [ink[0], ink[1], ink[2]] : undefined };
  const p: Pointer = { x1: 0.5, y1: 0.5, x2: 0.5, y2: 0.5, on: 0 };
  const paint = () => {
    draw(frame, clock.current, p);
    for (const { ctx, image } of layers) ctx.putImageData(image, 0, 0);
  };
  paint();
  if (still) return () => {};

  const target = { x: 0.5, y: 0.5, until: 0 };
  const onMove = (e: PointerEvent) => {
    const box = el.getBoundingClientRect();
    target.x = (e.clientX - box.left) / box.width;
    target.y = (e.clientY - box.top) / box.height;
    target.until = e.timeStamp + 900;
  };
  const follows = pointer && matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (follows) window.addEventListener("pointermove", onMove, { passive: true });

  let last = performance.now();
  let id = requestAnimationFrame(function tick(now) {
    id = requestAnimationFrame(tick);
    const dt = now - last;
    if (dt < 1000 / fps - 4) return;
    last = now;
    const s = Math.min(dt, 100) / 1000;
    clock.current += s;
    if (follows) {
      const near = 1 - Math.exp(-s * 4), far = 1 - Math.exp(-s * 1.4);
      p.x1 += (target.x - p.x1) * near;
      p.y1 += (target.y - p.y1) * near;
      p.x2 += (target.x - p.x2) * far;
      p.y2 += (target.y - p.y2) * far;
      p.on += ((now < target.until ? 1 : 0) - p.on) * (1 - Math.exp(-s * 1.6));
    }
    paint();
  });
  return () => {
    cancelAnimationFrame(id);
    window.removeEventListener("pointermove", onMove);
  };
}
