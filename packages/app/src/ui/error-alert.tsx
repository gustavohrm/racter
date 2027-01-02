import { useT } from "../i18n";
import { Link } from "./link";

/**
 * Shows a failure's safe message where it happened, announced at once, with a way to try again when one fits and
 * another button, or a link to the screen, for what else the message tells the user to do.
 *
 * @param props - The message, from `toAppError`, what retrying does, and an optional second action.
 */
export function ErrorAlert({
  message,
  onRetry,
  action,
}: {
  message: string;
  onRetry?: () => void;
  action?: { label: string; onClick: () => void } | { label: string; to: string };
}) {
  const t = useT();

  return (
    <div role="alert" className="alert destructive stack tight">
      <p>{message}</p>
      {onRetry || action ? (
        <div className="cluster">
          {onRetry ? (
            <button type="button" className="btn sm" onClick={onRetry}>
              {t("failure.retry")}
            </button>
          ) : null}
          {action && "to" in action ? (
            <Link className="btn sm" to={action.to}>
              {action.label}
            </Link>
          ) : null}
          {action && "onClick" in action ? (
            <button type="button" className="btn sm" onClick={action.onClick}>
              {action.label}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
