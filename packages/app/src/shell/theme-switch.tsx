import { useId } from "react";

import { useT } from "../i18n";
import { chooseTheme, useThemeChoice } from "./theme";
import type { ThemeChoice } from "./theme";

const CHOICES: readonly ThemeChoice[] = ["system", "light", "dark"];

/** A labelled menu for light, dark, or following the operating system. */
export function ThemeSwitch() {
  const t = useT();
  const id = useId();
  const choice = useThemeChoice();

  return (
    <div className="cluster tight">
      <label htmlFor={id} className="text-body">
        {t("theme.label")}
      </label>
      <select
        id={id}
        className="select sm"
        value={choice}
        onChange={(event) => chooseTheme(event.target.value as ThemeChoice)}
      >
        {CHOICES.map((value) => (
          <option key={value} value={value}>
            {t(`theme.${value}`)}
          </option>
        ))}
      </select>
    </div>
  );
}
