import { createI18n } from "@codenhub/i18n";
import type { I18n, TranslationKey } from "@codenhub/i18n";

import { en } from "./en";

/** The manager for the interface's language. */
export const i18n: I18n<"en", TranslationKey<typeof en>, typeof en> = createI18n({
  locales: ["en"] as const,
  defaultLocale: "en",
  loadLocale: () => en,
});

/**
 * Translates a key of the dictionary, which the compiler checks.
 *
 * @throws An `I18nError` until `i18n.init()` has finished, which `startApp` does before the first render.
 */
export const t: typeof i18n.t = i18n.t;
