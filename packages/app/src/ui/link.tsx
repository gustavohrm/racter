import type { MouseEvent } from "react";
import { Link as RouterLink, useNavigate } from "react-router";
import type { LinkProps } from "react-router";

import { changeScreen } from "./go";

/**
 * A link to another screen, which arrives as `ui/go.ts` describes. A click meant for the browser, such as one
 * that opens a new tab, stays the browser's.
 */
export function Link({ to, replace, state, onClick, ...rest }: LinkProps) {
  const navigate = useNavigate();

  function follow(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    const isPlain =
      event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && !rest.target;
    if (event.defaultPrevented || !isPlain) {
      return;
    }
    event.preventDefault();
    const pressed = event.currentTarget.querySelector<HTMLElement>("[data-portrait]");
    changeScreen(() => void navigate(to, { replace, state }), pressed);
  }

  return <RouterLink to={to} replace={replace} state={state} onClick={follow} {...rest} />;
}
