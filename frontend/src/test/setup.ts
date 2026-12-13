import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import i18n from "../i18n";

// Recharts' ResponsiveContainer needs ResizeObserver (absent in jsdom).
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

// Lazy route chunks (Recharts) can take >1 s to transform on a cold, parallel run.
configure({ asyncUtilTimeout: 5000 });

let consoleErrors: unknown[][] = [];

beforeEach(async () => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  await i18n.changeLanguage("uk");
  consoleErrors = [];
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    consoleErrors.push(args);
  });
});

afterEach(() => {
  cleanup();
  // "No errors in the console": any console.error during a test fails it.
  expect(consoleErrors, "console.error was called").toEqual([]);
});
