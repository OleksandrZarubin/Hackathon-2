/**
 * Public vs operator UI mode.
 *
 * Public mode (e.g. a resident kiosk) hides operator-only screens such as the
 * Demo Control Panel. THIS IS NOT ACCESS CONTROL: hiding a route in the SPA
 * does not protect the API — the backend must enforce authorization.
 *
 * Resolution: `VITE_PUBLIC_MODE=true` forces public mode (cannot be undone
 * from the browser). Otherwise `?public=1|0` toggles it and is remembered.
 */
export type AppMode = "public" | "operator";
export const APP_MODE_STORAGE_KEY = "seac-app-mode";

export function resolveAppMode(env: { VITE_PUBLIC_MODE?: string } = import.meta.env): AppMode {
  if (env.VITE_PUBLIC_MODE === "true") return "public";
  try {
    const p = new URLSearchParams(globalThis.location?.search ?? "").get("public");
    if (p === "1" || p === "0") {
      const mode: AppMode = p === "1" ? "public" : "operator";
      globalThis.localStorage?.setItem(APP_MODE_STORAGE_KEY, mode);
      return mode;
    }
    return globalThis.localStorage?.getItem(APP_MODE_STORAGE_KEY) === "public" ? "public" : "operator";
  } catch {
    return "operator";
  }
}
