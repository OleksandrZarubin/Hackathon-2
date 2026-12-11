/**
 * Operator token for the backend's optional `X-Demo-Token` gate on mutating
 * /simulation/* endpoints (enforced only when the server sets
 * SEAC_DEMO_TOKEN). Entered at runtime on the Demo panel and kept in
 * sessionStorage for the tab — never baked into the bundle.
 */
const KEY = "seac-demo-token";

export function getDemoToken(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(KEY) || null;
  } catch {
    return null;
  }
}

export function setDemoToken(token: string): void {
  try {
    if (token) globalThis.sessionStorage?.setItem(KEY, token);
    else globalThis.sessionStorage?.removeItem(KEY);
  } catch {
    /* storage unavailable — token simply not kept */
  }
}
