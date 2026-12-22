import { createTheme } from "@codenhub/theme";
import { useSyncExternalStore } from "react";

import { themeOptions } from "./theme-options";

/** The page's one theme manager. `startApp` starts it, which applies the saved choice or the system's. */
export const theme = createTheme(themeOptions);

/** What the theme menu offers: the two themes, or following the operating system. */
export type ThemeChoice = "system" | "light" | "dark";

function readChoice(): ThemeChoice {
  return theme.preference ?? "system";
}

/** Returns the user's theme choice, and re-renders when it changes, in this tab or another. */
export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(theme.subscribe, readChoice);
}

/** Saves a choice: a theme by name, or `system` to follow the operating system again. */
export function chooseTheme(choice: ThemeChoice): void {
  if (choice === "system") {
    theme.clearPreference();
  } else {
    theme.set(choice);
  }
}
