import { createTheme } from "@codenhub/theme";
import type { ThemeOptions } from "@codenhub/theme";

/*
 * This file imports nothing of the app's own, on purpose: a host's Vite config loads it straight through
 * Node.js, which resolves a relative import only with its extension.
 */

/**
 * The theme's options, in one module so the running theme and the pre-paint script, which a build writes
 * to `theme.js`, cannot disagree: with another `storageKey` they would hold different opinions about the
 * saved choice, and the flash of the wrong theme would come back.
 */
export const themeOptions = {
  themes: {
    light: { colorScheme: "light" },
    dark: { colorScheme: "dark" },
  },
  storageKey: "racter:theme",
} satisfies ThemeOptions;

/**
 * Returns the script that sets the theme on `<html>` before the first paint, built from {@link themeOptions}.
 *
 * @remarks A host serves it as a file of its own origin, which keeps `script-src` at `'self'` with no hash or
 * nonce to maintain; `apps/web` does it with a Vite plugin.
 */
export function getThemePrePaintScript(): string {
  return createTheme(themeOptions).getPrePaintScript();
}
