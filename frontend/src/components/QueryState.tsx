import type { ReactNode } from "react";
import { EmptyState, ErrorState, LoadingState } from "./states";

interface Props {
  loading: boolean;
  error: unknown;
  hasData: boolean;
  /** Data loaded but has nothing to show. */
  isEmpty?: boolean;
  emptyTitle?: string;
  onRetry?: () => void;
  children: ReactNode;
}

/**
 * Loading → error → empty → content. With stale data and a failed refresh,
 * the content stays visible (last good state) under an inline error.
 */
export default function QueryState({ loading, error, hasData, isEmpty, emptyTitle, onRetry, children }: Props) {
  if (!hasData) {
    if (error) return <ErrorState error={error} onRetry={onRetry} />;
    if (loading) return <LoadingState />;
  }
  if (hasData && isEmpty) return <EmptyState title={emptyTitle} />;
  return (
    <>
      {error ? <ErrorState error={error} onRetry={onRetry} inline /> : null}
      {children}
    </>
  );
}
