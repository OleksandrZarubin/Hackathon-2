/**
 * useApiQuery — load data through `api`, with optional polling (ADR-004).
 *
 *   const { data, error, loading, refresh } =
 *     useApiQuery(() => api.listObjects(), [], { pollMs: 10_000 });
 *
 * - `deps` must be JSON-serialisable (ids, filters); results are keyed by
 *   them, so data for a previous key is never shown for a new one.
 * - Keeps the last good `data` after a failed refresh/poll (error is set too).
 * - Ignores responses that arrive after deps changed.
 * - Skips poll ticks while the tab is hidden.
 */
import { useCallback, useEffect, useRef, useState, type DependencyList } from "react";

export interface ApiQueryOptions {
  pollMs?: number;
  enabled?: boolean;
}

export interface ApiQueryState<T> {
  data: T | null;
  error: unknown;
  /** True until the first response (success or failure) for the current deps. */
  loading: boolean;
  updatedAt: Date | null;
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
  useEffect(() => {
    fetcherRef.current = fetcher;
    keyRef.current = key;
  });

  const runFor = useCallback(async (forKey: string) => {
    try {
      const data = await fetcherRef.current();
      if (forKey !== keyRef.current) return;
      setResult({ key: forKey, data, error: null, updatedAt: new Date() });
    } catch (error) {
      if (forKey !== keyRef.current) return;
      setResult((prev) => ({
        key: forKey,
        data: prev?.key === forKey ? prev.data : null,
        error,
        updatedAt: prev?.key === forKey ? prev.updatedAt : null,
      }));
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    keyRef.current = key;
    void runFor(key);
    if (!pollMs) return;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void runFor(key);
    }, pollMs);
    return () => clearInterval(id);
  }, [key, pollMs, enabled, runFor]);

  const refresh = useCallback(() => runFor(keyRef.current), [runFor]);
  const current = result?.key === key ? result : null;

  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: enabled && current === null,
    updatedAt: current?.updatedAt ?? null,
    refresh,
  };
}
