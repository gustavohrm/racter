import { useId } from "react";

import type { Person } from "../stories/people";
import { Avatar } from "../ui/avatar";

/** One of the cast at a time, whose side of the story a panel shows. */
export function CastPicker({
  label,
  isLabelHidden = false,
  people,
  value,
  onChange,
}: {
  label: string;
  isLabelHidden?: boolean;
  people: readonly Person[];
  value: string;
  onChange: (id: string) => void;
}) {
  const name = useId();
  return (
    <fieldset className="cast-picker">
      <legend className={isLabelHidden ? "visually-hidden" : "details-title"}>{label}</legend>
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
