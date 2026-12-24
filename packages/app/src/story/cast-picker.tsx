import { useId } from "react";

import { useT } from "../i18n";
import type { Person } from "../stories/people";
import { Avatar } from "../ui/avatar";

/** Whose memory and thoughts the details show, one of the cast at a time. */
export function CastPicker({
  people,
  value,
  onChange,
}: {
  people: readonly Person[];
  value: string;
  onChange: (characterId: string) => void;
}) {
  const t = useT();
  const name = useId();
  return (
    <fieldset className="cast-picker">
      <legend className="visually-hidden">{t("story.details.whose")}</legend>
      <div className="chips">
        {people.map((person) => (
          <label key={person.id} className="chip">
            <input
              type="radio"
              className="cover-input"
              name={name}
              value={person.id}
              checked={person.id === value}
              onChange={() => {
                onChange(person.id);
              }}
            />
            <Avatar picture={person.picture} hue={person.hue} name={person.name} size="xs" />
            <span className="wrap-anywhere">{person.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
