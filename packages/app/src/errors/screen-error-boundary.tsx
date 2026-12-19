import { AppErrorBoundary } from "@codenhub/error/react";
import type { ReactNode } from "react";

import { ErrorFallback } from "./error-fallback";
import { appErrorOptions } from "./to-app-error";

interface ScreenErrorBoundaryProps {
  children: ReactNode;
  /** Values that clear the failure when one changes, such as the address, so leaving a broken screen recovers. */
  resetKeys?: readonly unknown[];
}

/**
 * Shows a message that is safe to show when what it wraps throws while rendering.
 *
 * @remarks The package calls `fallback` as a function, not as a component, so the arrow function gives
 * {@link ErrorFallback} its own place in the tree, where its hooks work.
 */
export function ScreenErrorBoundary({ children, resetKeys }: ScreenErrorBoundaryProps) {
  return (
    <AppErrorBoundary
      fallback={(props) => <ErrorFallback {...props} />}
      options={appErrorOptions()}
      resetKeys={resetKeys}
    >
      {children}
    </AppErrorBoundary>
  );
}
