import type { AppErrorBoundaryFallbackProps } from "@codenhub/error/react";

import { useT } from "../i18n";

/** What the error boundary shows in place of a screen that threw: the safe message, and a way to try again. */
export function ErrorFallback({ error, reset }: AppErrorBoundaryFallbackProps) {
  const t = useT();

  return (
    <div role="alert" className="alert destructive stack">
      <h2 className="text-title-sm">{t("failure.title")}</h2>
      <p>{error.message}</p>
      <div>
        <button type="button" className="btn" onClick={reset}>
          {t("failure.retry")}
        </button>
      </div>
    </div>
  );
}
