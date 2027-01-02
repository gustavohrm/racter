import { useT } from "../i18n";
import { Link } from "./link";

/** What else a failure's message tells the user to do: a button, given itself when pressed, or a link to the screen. */
export type ErrorAction =
  | { label: string; onClick: (button: HTMLButtonElement) => void }
  | { label: string; to: string };

/** Shows a failure's safe message where it happened, announced at once, with a way to try again when one fits. */
export function ErrorAlert({
  message,
  onRetry,
  actions = [],
}: {
  /** From `toAppError`. */
  message: string;
  onRetry?: () => void;
  actions?: readonly ErrorAction[];
}) {
  const t = useT();

  return (
    <div role="alert" className="alert destructive stack tight">
      <p>{message}</p>
      {onRetry || actions.length > 0 ? (
        <div className="cluster">
          {onRetry ? (
            <button type="button" className="btn sm" onClick={onRetry}>
              {t("failure.retry")}
            </button>
          ) : null}
          {actions.map((action) =>
            "to" in action ? (
              <Link key={action.label} className="btn sm" to={action.to}>
                {action.label}
              </Link>
            ) : (
              <button
                key={action.label}
                type="button"
                className="btn sm"
                onClick={(event) => {
                  action.onClick(event.currentTarget);
                }}
              >
                {action.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
