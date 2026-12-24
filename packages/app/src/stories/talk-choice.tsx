import { useId } from "react";

import { useT } from "../i18n";
import { TALK_LEVELS, type TalkLevel } from "./schema";

/** How much the characters of a story talk among themselves before the player is up. */
export function TalkChoice({
  value,
  isDisabled = false,
  onChange,
}: {
  value: TalkLevel;
  isDisabled?: boolean;
  onChange: (talk: TalkLevel) => void;
}) {
  const t = useT();
  const id = useId();
  return (
    <fieldset disabled={isDisabled} aria-describedby={`${id}-hint`}>
      <legend className="label">{t("cast.talk.label")}</legend>
      <div className="chips">
        {TALK_LEVELS.map((level) => (
          <label key={level} className="chip is-plain">
            <input
              type="radio"
              className="cover-input"
              name={id}
              value={level}
              checked={level === value}
              onChange={() => {
                onChange(level);
              }}
            />
            {t(`cast.talk.${level}`)}
          </label>
        ))}
      </div>
      <p id={`${id}-hint`} className="hint">
        {t("cast.talk.hint")}
      </p>
    </fieldset>
  );
}
