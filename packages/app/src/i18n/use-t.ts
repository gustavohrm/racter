import { useSyncExternalStore } from "react";

import { i18n, t } from "./i18n";

/**
 * Returns the translate function and re-renders the component when the interface's language changes.
 *
 * @remarks `@codenhub/i18n` has no React adapter, so this subscribes to its manager.
 */
export function useT(): typeof t {
  useSyncExternalStore(i18n.subscribe, () => i18n.locale);
  return t;
}
