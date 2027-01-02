import type { KeyboardEvent } from "react";

import type { Person } from "../stories/people";
import { Avatar } from "../ui/avatar";

/** Several people to choose any of, which a fieldset around it says what for. */
export function PeopleChips({
  people,
  chosen,
  disabledIds = [],
  onChange,
  onKeyDown,
}: {
  people: readonly Person[];
  chosen: readonly string[];
  disabledIds?: readonly string[];
  /** Given who is chosen now, in the order of `people`. */
  onChange: (chosen: string[]) => void;
  onKeyDown?: (event: KeyboardEvent) => void;
}) {
  return (
    <div className="chips">
      {people.map(({ id, name, picture, hue }) => (
        <label key={id} className="chip">
          <input
            type="checkbox"
            className="cover-input"
            checked={chosen.includes(id)}
            disabled={disabledIds.includes(id)}
            onKeyDown={onKeyDown}
            onChange={(event) => {
              const isChosen = event.target.checked;
              onChange(
                people.map((person) => person.id).filter((known) => (known === id ? isChosen : chosen.includes(known))),
              );
            }}
          />
          <Avatar picture={picture} hue={hue} name={name} size="xs" />
          <span className="wrap-anywhere">{name}</span>
          <i className={chosen.includes(id) ? "ic-phosphor-check" : "ic-phosphor-plus"} aria-hidden="true" />
        </label>
      ))}
    </div>
  );
}
