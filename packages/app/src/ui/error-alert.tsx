import { useT } from "../i18n";

/**
 * Shows a failure's safe message where it happened, announced at once, with a way to try again when one fits.
 *
 * @param props - The message, from `toAppError`, and what retrying does.
 */
export function ErrorAlert({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useT();

  return (
    <div role="alert" className="alert destructive stack tight">
      <p>{message}</p>
      {onRetry ? (
        <div>
          <button type="button" className="btn sm" onClick={onRetry}>
            {t("failure.retry")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
