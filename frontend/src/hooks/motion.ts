/**
 * Small motion hooks shared by the whole UI. Durations and easings live in
 * styles/motion.css; here is only what CSS cannot do. Everything respects
 * prefers-reduced-motion, pauses off-screen and cleans up after itself.
 */
import { useEffect, useRef, useState, type RefObject } from "react";

/** True when motion must be minimal (also where matchMedia does not exist, e.g. tests). */
export function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? true;
}

/** Is the element on screen? `once` latches true after the first appearance. */
export function useInView<T extends Element>(ref: RefObject<T | null>, { once = false, margin = "0px" }: { once?: boolean; margin?: string } = {}): boolean {
  const [inView, setInView] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          if (once) io.disconnect();
        } else if (!once) setInView(false);
      },
      { rootMargin: margin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, once, margin]);
  return inView;
}

/**
 * Runs `start(matches)` now and again whenever the media query flips; the
 * function returned by `start` cleans up before each rerun. Does nothing
 * where matchMedia does not exist (tests).
 */
export function watchMedia(query: string, start: (matches: boolean) => () => void): () => void {
  const mq = globalThis.matchMedia?.(query);
  if (!mq) return () => {};
  let stop = start(mq.matches);
  const onChange = () => {
    stop();
    stop = start(mq.matches);
  };
  mq.addEventListener("change", onChange);
  return () => {
    mq.removeEventListener("change", onChange);
    stop();
  };
}

/**
 * Ids that appeared after the first non-null list — for "new row" highlights
 * and notifications. Changing `scope` (e.g. another run) starts over.
 */
export function useNewIds(ids: readonly string[] | null, scope: string): ReadonlySet<string> {
  const [state, setState] = useState<{ scope: string; known: ReadonlySet<string>; fresh: ReadonlySet<string> } | null>(null);
  if (ids) {
    // Derived state, adjusted during render (React's documented pattern).
    if (state?.scope !== scope) setState({ scope, known: new Set(ids), fresh: new Set() });
    else if (ids.some((id) => !state.known.has(id))) {
      const added = ids.filter((id) => !state.known.has(id));
      setState({ scope, known: new Set([...state.known, ...added]), fresh: new Set([...state.fresh, ...added]) });
    }
  }
  return state?.scope === scope ? state.fresh : EMPTY;
}
const EMPTY: ReadonlySet<string> = new Set();

/**
 * Sliding indicator for tabs / navigation: writes the position of the child
 * matching `selector` to `--ind-x` / `--ind-w` on the container.
 */
export function useSlidingIndicator<T extends HTMLElement>(selector: string, dep: unknown): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const active = el.querySelector<HTMLElement>(selector);
      el.style.setProperty("--ind-x", `${active?.offsetLeft ?? 0}px`);
      el.style.setProperty("--ind-w", `${active?.offsetWidth ?? 0}px`);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [selector, dep]);
  return ref;
}
