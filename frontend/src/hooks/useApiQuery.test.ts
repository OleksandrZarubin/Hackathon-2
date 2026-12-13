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
    expect(result.current.isStale).toBe(false);
    expect(result.current.updatedAt).toBeInstanceOf(Date);
  });

  it("does not fetch while disabled", () => {
    const fetcher = vi.fn(async () => 1);
    const { result } = renderHook(() => useApiQuery(fetcher, [], { enabled: false }));
    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
  });

  it("never shows data of previous deps and drops stale responses on object change", async () => {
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

  it("keeps the last good data on failure and flags it stale", async () => {
    let fail = false;
    const { result } = renderHook(() =>
      useApiQuery(async () => {
        if (fail) throw new Error("x");
        return "ok";
      }, []),
    );
    await waitFor(() => expect(result.current.data).toBe("ok"));
    fail = true;
    await act(() => result.current.refresh());
    expect(result.current.data).toBe("ok");
    expect(result.current.isStale).toBe(true);
    fail = false;
    await act(() => result.current.refresh());
    expect(result.current.isStale).toBe(false);
  });

  it("polls at the interval and stops on unmount", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(async () => 1);
    const { unmount } = renderHook(() => useApiQuery(fetcher, [], { pollMs: 1000 }));
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(fetcher).toHaveBeenCalledTimes(4);
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it("skips poll ticks while a request is still pending (no pile-up)", async () => {
    vi.useFakeTimers();
    let resolve: (v: number) => void = () => {};
    const fetcher = vi.fn(() => new Promise<number>((r) => (resolve = r)));
    renderHook(() => useApiQuery(fetcher, [], { pollMs: 1000 }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => resolve(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("refresh forces a new request and an older response cannot overwrite it", async () => {
    const pending: Array<(v: string) => void> = [];
    const { result } = renderHook(() => useApiQuery(() => new Promise<string>((r) => pending.push(r)), []));
    let p!: Promise<void>;
    act(() => {
      p = result.current.refresh();
    });
    expect(pending).toHaveLength(2);
    await act(async () => {
      pending[1]("new");
      await p;
    });
    await act(async () => pending[0]("old"));
    expect(result.current.data).toBe("new");
  });
});
