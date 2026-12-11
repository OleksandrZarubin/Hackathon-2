/**
 * Selected object for screens that show one object.
 * Source of truth: `?object=` (shareable link) → last choice (localStorage)
 * → first object from the API. Never a hard-coded id.
 */
import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import type { ObjectSummary } from "../types/api";

export const SELECTED_OBJECT_KEY = "seac-object";

function stored(): string | null {
  try {
    return globalThis.localStorage?.getItem(SELECTED_OBJECT_KEY) ?? null;
  } catch {
    return null;
  }
}

export function rememberObject(id: string) {
  try {
    globalThis.localStorage?.setItem(SELECTED_OBJECT_KEY, id);
  } catch {
    /* ignore */
  }
}

export function useSelectedObject(objects: readonly ObjectSummary[] | null) {
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get("object");
  const known = (id: string | null) => !!id && (!objects || objects.some((o) => o.id === id));

  const selectedId = known(fromUrl) ? fromUrl : known(stored()) ? stored() : (objects?.[0]?.id ?? null);

  const select = useCallback(
    (id: string) => {
      rememberObject(id);
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          next.set("object", id);
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  return { selectedId, select, unknownRequested: !!fromUrl && !!objects && !known(fromUrl) };
}
