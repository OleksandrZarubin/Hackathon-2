import { afterEach, describe, expect, it } from "vitest";
import { API_MODE_STORAGE_KEY, api, getApiMode, getCommunityStatus, resolveApiMode, setApiAdapter } from "./client";
import { createMockAdapter } from "./adapters/mockAdapter";

describe("api client", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("selects the data source from env, storage and URL in that priority", () => {
    expect(resolveApiMode({ VITE_USE_MOCK: "true" })).toBe("mock");
    expect(resolveApiMode({ VITE_USE_MOCK: "false" })).toBe("http");
    expect(resolveApiMode({})).toBe("http");

    localStorage.setItem(API_MODE_STORAGE_KEY, "mock");
    expect(resolveApiMode({ VITE_USE_MOCK: "false" })).toBe("mock");

    window.history.replaceState(null, "", "/?api=http");
    expect(resolveApiMode({ VITE_USE_MOCK: "true" })).toBe("http");
    expect(localStorage.getItem(API_MODE_STORAGE_KEY)).toBe("http");
  });

  it("delegates to the injected adapter", async () => {
    setApiAdapter(createMockAdapter());
    expect(getApiMode()).toBe("mock");
    expect((await api.listObjects()).length).toBeGreaterThan(0);
  });

  it("derives community status counts", async () => {
    setApiAdapter(createMockAdapter());
    const s = await getCommunityStatus();
    expect(s.critical_count).toBe(s.objects.filter((o) => o.status === "critical").length);
    expect(s.degraded_count).toBe(s.objects.filter((o) => o.status === "degraded").length);
    expect(s.total_alerts).toBe(s.objects.reduce((n, o) => n + o.alerts, 0));
  });
});

describe("request sharing", () => {
  it("identical concurrent GETs share one adapter call; mutations do not", async () => {
    const base = createMockAdapter();
    let calls = 0;
    setApiAdapter({ ...base, listObjects: async () => (calls++, base.listObjects()) });
    await Promise.all([api.listObjects(), api.listObjects(), api.listObjects()]);
    expect(calls).toBe(1);
    await api.listObjects();
    expect(calls).toBe(2);
  });

  it("does not forward object scope when the adapter lacks the capability", async () => {
    const base = createMockAdapter();
    const seen: unknown[] = [];
    setApiAdapter({ ...base, capabilities: { ...base.capabilities, objectScopedSimulation: false }, startSimulation: async (id, opts) => (seen.push(opts), base.startSimulation(id)) });
    await api.startSimulation("normal-day", { objectId: "school-a1" });
    expect(seen).toEqual([undefined]);
  });
});
