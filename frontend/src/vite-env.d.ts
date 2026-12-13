/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" → in-browser Mock API; anything else → real backend. */
  readonly VITE_USE_MOCK?: string;
  /** Backend base URL; empty = same origin (Vite dev proxy). */
  readonly VITE_API_BASE?: string;
  /** "true" → public kiosk mode (operator screens hidden; NOT access control). */
  readonly VITE_PUBLIC_MODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
