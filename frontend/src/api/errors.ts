/**
 * Uniform error raised by every API adapter, so pages handle mock and
 * real-backend failures identically.
 */
export type ApiErrorKind = "network" | "timeout" | "not_found" | "http" | "parse";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  readonly path: string;

  constructor(kind: ApiErrorKind, path: string, status: number | null = null, message?: string) {
    super(message ?? `${kind}${status !== null ? ` ${status}` : ""}: ${path}`);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
    this.path = path;
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

/** Maps any thrown value to an i18n key + params for display. */
export function errorMessageKey(e: unknown): {
  key: "errors.network" | "errors.timeout" | "errors.notFound" | "errors.http" | "errors.unknown";
  params?: { status: number };
} {
  if (!isApiError(e)) return { key: "errors.unknown" };
  switch (e.kind) {
    case "network":
      return { key: "errors.network" };
    case "timeout":
      return { key: "errors.timeout" };
    case "not_found":
      return { key: "errors.notFound" };
    case "http":
      return { key: "errors.http", params: { status: e.status ?? 0 } };
    default:
      return { key: "errors.unknown" };
  }
}
