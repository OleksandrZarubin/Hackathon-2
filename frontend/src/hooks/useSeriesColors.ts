/**
 * Reads chart colours from CSS custom properties (styles/tokens.css), so the
 * designer's tokens apply to SVG charts too. SVG presentation attributes do
 * not resolve var(), hence the computed-style lookup. Re-reads on colour
 * scheme change.
 */
import { useEffect, useState } from "react";

export interface SeriesColors {
  series: string[];
  grid: string;
  axis: string;
  text: string;
  surface: string;
}

const FALLBACK: SeriesColors = {
  series: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"],
  grid: "#e5e7eb",
  axis: "#9ca3af",
  text: "#4b5563",
  surface: "#ffffff",
};

function read(): SeriesColors {
  if (typeof window === "undefined" || typeof getComputedStyle === "undefined") return FALLBACK;
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb;
  return {
    series: FALLBACK.series.map((fb, i) => v(`--series-${i + 1}`, fb)),
    grid: v("--chart-grid", FALLBACK.grid),
    axis: v("--chart-axis", FALLBACK.axis),
    text: v("--text-muted", FALLBACK.text),
    surface: v("--surface", FALLBACK.surface),
  };
}

export function useSeriesColors(): SeriesColors {
  const [colors, setColors] = useState(read);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const onChange = () => setColors(read());
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return colors;
}
