/**
 * Uniform error raised by every API adapter, so pages handle mock and
 * real-backend failures identically.
 */
/**
 * unauthorized: 401 (operator token missing/invalid) · conflict: 409 (needs an
 * active simulation) · unsupported: the data source cannot provide it (mock).
 */
export type ApiErrorKind = "network" | "timeout" | "not_found" | "unauthorized" | "conflict" | "unsupported" | "http" | "parse";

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
  key: "errors.network" | "errors.timeout" | "errors.notFound" | "errors.unauthorized" | "errors.conflict" | "errors.unsupported" | "errors.http" | "errors.unknown";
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
    case "unauthorized":
      return { key: "errors.unauthorized" };
    case "conflict":
      return { key: "errors.conflict" };
    case "unsupported":
      return { key: "errors.unsupported" };
    case "http":
      return { key: "errors.http", params: { status: e.status ?? 0 } };
    default:
      return { key: "errors.unknown" };
  }
}
