import { useLayoutEffect, useRef } from "react";
import { prefersReducedMotion } from "../hooks/motion";

interface Props {
  value: number;
  /** Full text for a value, unit included. */
  format: (value: number) => string;
  durationMs?: number;
}

/**
 * Eases the displayed text between two API values. Purely visual: the final
 * text is always `format(value)`, and an unchanged value never re-animates.
 * Frames write to the DOM node directly, so React does not re-render.
 */
export default function AnimatedNumber({ value, format, durationMs = 350 }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const formatRef = useRef(format);
  useLayoutEffect(() => {
    formatRef.current = format;
  });

  useLayoutEffect(() => {
    const el = ref.current;
    const from = shown.current;
    if (!el || from === value || prefersReducedMotion()) {
      shown.current = value;
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const p = Math.min(Math.max((now - start) / durationMs, 0), 1);
      shown.current = p === 1 ? value : from + (value - from) * (1 - (1 - p) ** 3);
      el.textContent = formatRef.current(shown.current);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    tick(start);
    return () => {
      cancelAnimationFrame(frame);
      el.textContent = formatRef.current(value);
    };
  }, [value, durationMs]);

  return (
    <span ref={ref} className="num">
      {format(value)}
    </span>
  );
}
