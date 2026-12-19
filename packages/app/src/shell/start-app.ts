import { registerErrors } from "../errors";
import { i18n } from "../i18n";
import { theme } from "./theme";

let started: Promise<void> | undefined;

/**
 * Starts what every screen relies on, once: the interface's language, which `t` throws without, then the
 * error codes, whose messages come from the dictionary, then the theme.
 *
 * @returns The same promise on every call, which settles when the app can render.
 */
export function startApp(): Promise<void> {
  started ??= (async () => {
    await i18n.init({ locale: "en" });
    registerErrors();
    theme.init();
  })();
  return started;
}
