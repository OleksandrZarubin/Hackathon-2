/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" → in-browser Mock API; anything else → real backend. */
  readonly VITE_USE_MOCK?: string;
  /** Backend base URL; empty = same origin (Vite dev proxy). */
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
