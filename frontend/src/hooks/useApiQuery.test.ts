import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useApiQuery } from "./useApiQuery";

describe("useApiQuery", () => {
  afterEach(() => vi.useRealTimers());

  it("loads data and exposes loading state", async () => {
    const { result } = renderHook(() => useApiQuery(async () => 42, []));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.data).toBe(42));
    expect(result.current.loading).toBe(false);
    expect(result.current.updatedAt).toBeInstanceOf(Date);
  });

  it("does not fetch while disabled", () => {
    const fetcher = vi.fn(async () => 1);
    const { result } = renderHook(() => useApiQuery(fetcher, [], { enabled: false }));
    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
  });

  it("never shows data of previous deps and drops stale responses", async () => {
    const resolvers: Record<string, (v: string) => void> = {};
    const { result, rerender } = renderHook(({ id }) => useApiQuery(() => new Promise<string>((r) => (resolvers[id] = r)), [id]), {
      initialProps: { id: "a" },
    });
    rerender({ id: "b" });
    await act(async () => resolvers.a("A"));
    expect(result.current.data).toBeNull();
    await act(async () => resolvers.b("B"));
    expect(result.current.data).toBe("B");
  });

  it("keeps last good data when a refresh fails", async () => {
    let fail = false;
    const { result } = renderHook(() => useApiQuery(async () => { if (fail) throw new Error("x"); return "ok"; }, []));
    await waitFor(() => expect(result.current.data).toBe("ok"));
    fail = true;
    await act(() => result.current.refresh());
    expect(result.current.data).toBe("ok");
    expect(result.current.error).toBeInstanceOf(Error);
  });

  it("polls at the given interval", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(async () => Date.now());
    renderHook(() => useApiQuery(fetcher, [], { pollMs: 1000 }));
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});
