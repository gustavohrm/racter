import { useId } from "react";

import { useT } from "../i18n";
import { chooseTheme, useThemeChoice } from "./theme";
import type { ThemeChoice } from "./theme";

const CHOICES: readonly { value: ThemeChoice; icon: string }[] = [
  { value: "system", icon: "ic-phosphor-desktop" },
  { value: "light", icon: "ic-phosphor-sun" },
  { value: "dark", icon: "ic-phosphor-moon" },
];

/** Light, dark, or following the operating system: three choices side by side, applied as soon as one is picked. */
export function ThemeSwitch() {
  const t = useT();
  const name = useId();
  const choice = useThemeChoice();

  return (
    <fieldset className="segments">
      <legend className="visually-hidden">{t("theme.label")}</legend>
      {CHOICES.map(({ value, icon }) => (
        <label key={value} className="segment">
          <input
            type="radio"
            className="cover-input"
            name={name}
            value={value}
            checked={choice === value}
            onChange={() => {
              chooseTheme(value);
            }}
          />
          <i className={icon} aria-hidden="true" />
          {t(`theme.${value}`)}
        </label>
      ))}
    </fieldset>
  );
}
