import { useId } from "react";

import { useT } from "../i18n";
import { chooseTheme, useThemeChoice } from "./theme";
import type { ThemeChoice } from "./theme";

const CHOICES: readonly ThemeChoice[] = ["system", "light", "dark"];

/** Light, dark, or following the operating system: each drawn as the app looks in it, and applied once picked. */
export function ThemeSwitch() {
  const t = useT();
  const name = useId();
  const choice = useThemeChoice();

  return (
    <fieldset className="looks">
      <legend className="visually-hidden">{t("theme.label")}</legend>
      {CHOICES.map((value) => (
        <label key={value} className="look">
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
          <span className="look-view" aria-hidden="true">
            {value === "system" ? (
              <>
                <LookPreview theme="light" />
                <LookPreview theme="dark" />
              </>
            ) : (
              <LookPreview theme={value} />
            )}
          </span>
          <span className="look-name">{t(`theme.${value}`)}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** The app in miniature: its sidebar, a message, an answer, and the box to write in. */
function LookPreview({ theme }: { theme: "light" | "dark" }) {
  return (
    <span className="look-app" data-look={theme}>
      <span className="look-side">
        <i />
        <i />
        <i />
      </span>
      <span className="look-pane">
        <i />
        <i />
        <b />
        <i />
        <u />
      </span>
    </span>
  );
}
