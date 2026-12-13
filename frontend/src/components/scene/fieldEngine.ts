/**
 * SEAC living colour field — the maths, no DOM.
 *
 * A tiny picture (about 100 px wide) is computed per frame and stretched by
 * the browser, which gives the softness for free: no blur filter, no WebGL.
 * The colours are one closed loop, so a hue can only flow into its neighbour.
 * Space itself is bent by slow waves with unrelated periods ("domain warp"),
 * which is what makes the shapes melt instead of sliding, and means the
 * picture does not return to a visible starting point.
 */

/** Pointer influence: two followers with different lag and a 0…1 presence. Positions are 0…1 of the box. */
export interface Pointer { x1: number; y1: number; x2: number; y2: number; on: number }

/** Output pixels: the opaque field and, optionally, one alpha map per RGB dot layer. */
export interface Frame { w: number; h: number; base: Uint8ClampedArray; ink?: [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray] }

/** Colour area of a "wash": centre and radius in box units, hue on the loop, strength. */
export interface Lobe { x: number; y: number; rx: number; ry: number; hue: number; amp: number }

// --- Lookup tables ---------------------------------------------------------
const SIZE = 4096;
const TABLE = Float32Array.from({ length: SIZE }, (_, i) => Math.sin((i / SIZE) * 2 * Math.PI));
const TO_INDEX = SIZE / (2 * Math.PI);
const sin = (x: number) => TABLE[(x * TO_INDEX) & (SIZE - 1)];

/** Brand loop: violet → blue → cyan → mint → green → a little yellow → coral → pink → violet. */
const STOPS: [number, number, number, number][] = [
  [0, 139, 126, 255], [0.12, 110, 152, 255], [0.23, 94, 214, 250], [0.34, 92, 240, 210], [0.46, 104, 240, 158],
  [0.57, 255, 224, 128], [0.69, 255, 130, 118], [0.85, 255, 138, 206], [1, 139, 126, 255],
];
export const HUE = { violet: 0, blue: 0.12, cyan: 0.23, mint: 0.34, green: 0.46, yellow: 0.57, coral: 0.69, pink: 0.85 } as const;
const HUES = 1024;
const LOOP = new Float32Array(HUES * 3);
for (let i = 0; i < HUES; i++) {
  const p = i / HUES;
  const k = STOPS.findIndex((s) => s[0] > p);
  const [p0, ...a] = STOPS[k - 1];
  const [p1, ...b] = STOPS[k];
  const f = (p - p0) / (p1 - p0);
  const s = f * f * (3 - 2 * f);
  for (let c = 0; c < 3; c++) LOOP[i * 3 + c] = a[c] + (b[c] - a[c]) * s;
}
const hueIndex = (h: number) => ((h * HUES) & (HUES - 1)) * 3;

/** Soft bump: 1 at 0, 0 from 1 on, no visible edge. */
const bump = (u2: number) => (u2 >= 1 ? 0 : (1 - u2) * (1 - u2));

/** Ambient breathing, separate from the waves; two periods (18 s and 29 s) that never line up. */
const breath = (t: number, depth: number) => 1 - depth * (0.5 - 0.32 * sin(t * 0.349) - 0.18 * sin(t * 0.2167 + 1.3));

/** Energy ring around the building. `calm` 0…1 lowers every amplitude. */
export function drawRing(f: Frame, t: number, p: Pointer, calm = 0): void {
  const { w, h, base, ink } = f;
  const live = 1 - calm * 0.55;
  const glow = 0.92 * breath(t, 0.34 * live);
  for (let j = 0, i = 0; j < h; j++) {
    const y0 = ((j + 0.5) / h) * 2 - 1;
    for (let k = 0; k < w; k++, i += 4) {
      const x0 = ((k + 0.5) / w) * 2 - 1;
      let x = x0;
      let y = y0;
      let push = 0;
      if (p.on > 0.002) {
        // The near follower dents the field, the far one only turns its colour a moment later.
        const dx = x0 - (p.x1 * 2 - 1), dy = y0 - (p.y1 * 2 - 1);
        const g = p.on * bump((dx * dx + dy * dy) * 0.9);
        x += dx * g * 0.16;
        y += dy * g * 0.16;
        const ex = x0 - (p.x2 * 2 - 1), ey = y0 - (p.y2 * 2 - 1);
        push = p.on * bump((ex * ex + ey * ey) * 0.6);
      }
      // Two octaves of slow bending; the second one is bent by the first.
      const a1 = sin(2.3 * y + 0.43 * t) + sin(1.7 * x - 0.31 * t + 2.1);
      const a2 = sin(2.1 * x - 0.37 * t + 0.7) + sin(1.9 * y + 0.29 * t + 4.2);
      const b1 = sin(3.1 * y + 1.5 * a2 - 0.53 * t);
      const b2 = sin(2.9 * x + 1.4 * a1 + 0.47 * t + 1.1);
      const r = Math.sqrt(x * x + y * y);
      // The band itself wanders, swells and thins.
      const mid = 0.575 + live * (0.035 * a1 + 0.04 * b2);
      const inv = 1 / (0.35 + live * (0.03 * a2 + 0.035 * b1));
      const d = r - mid;
      // Crests that run through the band.
      const crest = 0.8 + 0.2 * live * sin(7 * r + 2.2 * a2 + 1.3 * b1 - 0.8 * t);
      const force = glow * crest * (1 + 0.12 * push);
      // Channels leave the band at slightly different radii: coloured fringes on the glow.
      const split = 0.032 + 0.012 * b1;
      const uR = (d - split) * inv, uG = d * inv, uB = (d + split) * inv;
      const aR = bump(uR * uR) * force, aG = bump(uG * uG) * force, aB = bump(uB * uB) * force;
      if (aR + aG + aB < 0.004) {
        base[i] = base[i + 1] = base[i + 2] = base[i + 3] = 255;
        if (ink) ink[0][i + 3] = ink[1][i + 3] = ink[2][i + 3] = 0;
        continue;
      }
      // Place on the loop: violet left, green on top, coral right — then let it flow.
      const turn = Math.atan2(y, x) / (2 * Math.PI) + 0.5;
      const hue = turn + 0.15 * sin(turn * Math.PI) + live * (0.075 * a1 + 0.085 * b1 + 0.05 * b2) + 0.42 * d + 0.1 * push + 0.05 * sin(0.11 * t);
      const c = hueIndex(hue);
      const R = LOOP[c], G = LOOP[c + 1], B = LOOP[c + 2];
      base[i] = 255 - (255 - R) * Math.min(1, aG + (aG - aR) * 0.9);
      base[i + 1] = 255 - (255 - G) * Math.min(1, aG);
      base[i + 2] = 255 - (255 - B) * Math.min(1, aG + (aG - aB) * 0.9);
      base[i + 3] = 255;
      if (ink) {
        // Each dot layer prints its own share of the colour under it; the shares
        // drift diagonally against each other like an interference film.
        const lo = Math.min(R, G, B);
        const span = 1 / (Math.max(R, G, B) - lo + 1);
        const film = 4.2 * (x0 + y0) + 1.6 * b1 - 0.62 * t;
        ink[0][i + 3] = 215 * aR * (0.22 + 0.78 * (R - lo) * span) * (0.68 + 0.32 * sin(film));
        ink[1][i + 3] = 215 * aG * (0.16 + 0.84 * (G - lo) * span) * (0.68 + 0.32 * sin(film + 2.1));
        ink[2][i + 3] = 215 * aB * (0.22 + 0.78 * (B - lo) * span) * (0.68 + 0.32 * sin(film + 4.2));
      }
    }
  }
}

/** Pastel wash behind content: the design's colour corners, melting into each other. */
export function drawWash(f: Frame, t: number, p: Pointer, lobes: readonly Lobe[], bend: number, speed: number, depth: number): void {
  const { w, h, base } = f;
  const s = t * speed;
  // Per lobe: own drift of centre, size and strength.
  const now = lobes.map((l, n) => {
    const q = n * 2.4;
    return {
      x: l.x + bend * 0.9 * sin(0.31 * s + q),
      y: l.y + bend * 0.9 * sin(0.27 * s + q * 1.7 + 1),
      ix: 1 / (l.rx * (1 + 0.13 * sin(0.23 * s + q * 1.3))),
      iy: 1 / (l.ry * (1 + 0.13 * sin(0.29 * s + q * 0.8 + 2))),
      amp: l.amp * breath(t * 0.9 + n * 7, depth),
      hue: l.hue,
    };
  });
  for (let j = 0, i = 0; j < h; j++) {
    const y0 = (j + 0.5) / h;
    for (let k = 0; k < w; k++, i += 4) {
      const x0 = (k + 0.5) / w;
      const a1 = sin(5.1 * y0 + 0.41 * s) + sin(3.7 * x0 - 0.33 * s + 2.1);
      const a2 = sin(4.6 * x0 - 0.36 * s + 0.7) + sin(4.1 * y0 + 0.28 * s + 4.2);
      const b = sin(4.3 * (x0 + y0) + 1.3 * a1 - 0.5 * s);
      let x = x0 + bend * (0.6 * a1 + 0.5 * b);
      let y = y0 + bend * (0.6 * a2 - 0.5 * b);
      let push = 0;
      if (p.on > 0.002) {
        const dx = x0 - p.x1, dy = y0 - p.y1;
        const g = p.on * bump((dx * dx + dy * dy) * 5);
        x += dx * g * 0.22;
        y += dy * g * 0.22;
        const ex = x0 - p.x2, ey = y0 - p.y2;
        push = p.on * bump((ex * ex + ey * ey) * 3);
      }
      let clear = 1, sum = 0, R = 0, G = 0, B = 0;
      for (const l of now) {
        const dx = (x - l.x) * l.ix, dy = (y - l.y) * l.iy;
        const a = bump(dx * dx + dy * dy) * l.amp;
        if (a <= 0) continue;
        const c = hueIndex(l.hue + 0.06 * b + 0.035 * a1 + 0.06 * push);
        clear *= 1 - a;
        sum += a;
        R += LOOP[c] * a;
        G += LOOP[c + 1] * a;
        B += LOOP[c + 2] * a;
      }
      const a = 1 - clear;
      const n = sum > 0 ? a / sum : 0;
      base[i] = 255 * clear + R * n;
      base[i + 1] = 255 * clear + G * n;
      base[i + 2] = 255 * clear + B * n;
      base[i + 3] = 255;
    }
  }
}
