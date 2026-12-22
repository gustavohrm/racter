import { useId } from "react";

import { useT } from "../i18n";
import { LONG_TEXT_MAX, NAME_MAX } from "../stories/schema";
import type { Persona } from "../stories/schema";
import { Avatar } from "../ui/avatar";
import { TextArea } from "../ui/text-area";

/** What the first story asks a player who has no persona yet. */
export interface NewPersona {
  name: string;
  description: string;
}

/**
 * Who the player is: their personas side by side, or, before there is one, a name and a line about them, which
 * become the first persona when the story starts.
 */
export function PersonaChoice({
  personas,
  value,
  onChange,
  created,
  onCreate,
}: {
  personas: readonly Persona[];
  value: string;
  onChange: (personaId: string) => void;
  created: NewPersona;
  onCreate: (persona: NewPersona) => void;
}) {
  const t = useT();
  const name = useId();

  if (personas.length === 0) {
    return (
      <fieldset className="stack tight">
        <legend className="label">{t("newStory.persona")}</legend>
        <div className="field">
          <label className="label" htmlFor={`${name}-name`}>
            {t("newStory.firstPersona.name")}
          </label>
          <input
            id={`${name}-name`}
            className="ipt"
            value={created.name}
            maxLength={NAME_MAX}
            autoComplete="off"
            onChange={(event) => {
              onCreate({ ...created, name: event.target.value });
            }}
          />
        </div>
        <TextArea
          id={`${name}-description`}
          label={t("newStory.firstPersona.about")}
          hint={t("personas.descriptionHint")}
          value={created.description}
          max={LONG_TEXT_MAX}
          onChange={(description) => {
            onCreate({ ...created, description });
          }}
        />
      </fieldset>
    );
  }

  return (
    <fieldset>
      <legend className="label">{t("newStory.persona")}</legend>
      <div className="chips">
        {personas.map((persona) => (
          <label key={persona.id} className="chip">
            <input
              type="radio"
              className="cover-input"
              name={name}
              value={persona.id}
              checked={persona.id === value}
              onChange={() => {
                onChange(persona.id);
              }}
            />
            <Avatar picture={persona.picture} name={persona.name} size="xs" />
            <span className="wrap-anywhere">{persona.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
