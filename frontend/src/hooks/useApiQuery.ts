/**
 * useApiQuery — the single data-loading + polling mechanism (ADR-004).
 *
 *   const q = useApiQuery(() => api.getObject(id), [id], { pollMs: POLL.live });
 *
 * Guarantees:
 * - Results are keyed by `deps` (JSON-serialisable): data of a previous
 *   object is never shown for a new one; late responses are dropped.
 * - At most one request per hook in flight: a poll tick is skipped while the
 *   previous request is pending (no pile-up on a slow backend).
 * - Last good data is kept after a failed refresh; `error` + `isStale` are set.
 * - Interval cleared on unmount/deps change; ticks skipped while tab hidden.
 * - Read-only: polling never advances the simulation.
 */
import { useCallback, useEffect, useRef, useState, type DependencyList } from "react";

/** Poll intervals (ms). One place to tune refresh rates. */
export const POLL = {
  /** Live object state on Resident / Analytics. */
  live: 2000,
  /** Object list on Dispatcher. */
  list: 3000,
  events: 3000,
  /** Simulation status on the Demo panel. */
  simulation: 1000,
} as const;

export interface ApiQueryOptions {
  pollMs?: number;
  enabled?: boolean;
}

export interface ApiQueryState<T> {
  data: T | null;
  error: unknown;
  /** True until the first response (success or failure) for the current deps. */
  loading: boolean;
  /** Data is shown but the latest refresh failed. */
  isStale: boolean;
  updatedAt: Date | null;
  /** Polling interval in effect (for freshness indicators). */
  pollMs: number | undefined;
  refresh: () => Promise<void>;
}

interface Result<T> {
  key: string;
  data: T | null;
  error: unknown;
  updatedAt: Date | null;
}

export function useApiQuery<T>(fetcher: () => Promise<T>, deps: DependencyList, { pollMs, enabled = true }: ApiQueryOptions = {}): ApiQueryState<T> {
  const key = JSON.stringify(deps);
  const [result, setResult] = useState<Result<T> | null>(null);

  const fetcherRef = useRef(fetcher);
  const keyRef = useRef(key);
  const inFlight = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const latestSeq = useRef(0);
  useEffect(() => {
    fetcherRef.current = fetcher;
    keyRef.current = key;
  });

  /** `force` starts a new request even if one is pending (e.g. after a mutation). */
  const runFor = useCallback((forKey: string, force = false): Promise<void> => {
    if (!force && inFlight.current?.key === forKey) return inFlight.current.promise;
    const seq = ++latestSeq.current;
    const entry: { key: string; promise: Promise<void> } = { key: forKey, promise: Promise.resolve() };
    // A response is applied only if it belongs to the newest request for the current deps.
    const current = () => seq === latestSeq.current && forKey === keyRef.current;
    entry.promise = (async () => {
      try {
        const data = await fetcherRef.current();
        if (!current()) return;
        setResult({ key: forKey, data, error: null, updatedAt: new Date() });
      } catch (error) {
        if (!current()) return;
        setResult((prev) => ({
          key: forKey,
          data: prev?.key === forKey ? prev.data : null,
          error,
          updatedAt: prev?.key === forKey ? prev.updatedAt : null,
        }));
      } finally {
        if (inFlight.current === entry) inFlight.current = null;
      }
    })();
    inFlight.current = entry;
    return entry.promise;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    keyRef.current = key;
    void runFor(key);
    if (!pollMs) return;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (inFlight.current) return; // skip tick: previous request still pending
      void runFor(key);
    }, pollMs);
    return () => clearInterval(id);
  }, [key, pollMs, enabled, runFor]);

  const refresh = useCallback(() => runFor(keyRef.current, true), [runFor]);
  const current = result?.key === key ? result : null;

  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: enabled && current === null,
    isStale: current !== null && current.data !== null && current.error !== null,
    updatedAt: current?.updatedAt ?? null,
    pollMs,
    refresh,
  };
}
