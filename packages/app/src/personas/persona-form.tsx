import { useState } from "react";
import type { FormEvent } from "react";

import { DraftArea } from "../drafting";
import { toAppError } from "../errors";
import { useT } from "../i18n";
import { PicturePicker } from "../pictures";
import { useServices } from "../services";
import { LONG_TEXT_MAX, NAME_MAX } from "../stories/schema";
import type { Persona } from "../stories/schema";
import { PersonaIdea } from "./persona-idea";

/** The form for one persona, new or saved. */
export function PersonaForm({
  persona,
  isFirst,
  onDone,
  onCancel,
}: {
  persona: Persona | undefined;
  /** Whether there is no other persona, which makes this one the default. */
  isFirst: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  const { storage, ids, now } = useServices();
  // The id is made once, so saving twice overwrites the same record instead of making a second persona.
  const [newId] = useState(() => ids());
  const [name, setName] = useState(persona?.name ?? "");
  const [description, setDescription] = useState(persona?.description ?? "");
  const [picture, setPicture] = useState(persona?.picture);
  const [hue, setHue] = useState(persona?.hue);
  // The first persona is the default, because a story needs one and nobody has chosen yet.
  const [isDefault, setIsDefault] = useState(persona?.isDefault ?? isFirst);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setProblem(t("personas.nameRequired"));
      return;
    }
    setBusy(true);
    setProblem(undefined);
    try {
      const moment = now();
      await storage.personas.put({
        id: persona?.id ?? newId,
        name: trimmed,
        description,
        picture,
        hue,
        isDefault,
        createdAt: persona?.createdAt ?? moment,
        updatedAt: moment,
      });
      onDone();
    } catch (error) {
      setProblem(toAppError(error).message);
      setBusy(false);
    }
  }

  return (
    <form
      className="person-form"
      noValidate
      aria-labelledby="persona-form-title"
      onSubmit={(event) => void submit(event)}
    >
      <PicturePicker value={picture} hue={hue} name={name} onChange={setPicture} onHueChange={setHue} />
      <div className="stack">
        <div className="field-head">
          <h2 id="persona-form-title" className="section-title">
            {persona ? t("personas.editTitle", { name: persona.name }) : t("personas.newTitle")}
          </h2>
          {persona ? null : (
            <PersonaIdea
              fieldId="persona-name"
              written={{ name, description }}
              onUse={(written) => {
                setName(written.name);
                setDescription(written.description);
              }}
            />
          )}
        </div>
        <div className="field">
          <label className="label" htmlFor="persona-name">
            {t("personas.nameLabel")}
          </label>
          <input
            id="persona-name"
            className="ipt"
            value={name}
            maxLength={NAME_MAX}
            autoComplete="off"
            aria-required="true"
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- the form opened because the user pressed a button.
            autoFocus
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </div>
        <DraftArea
          id="persona-description"
          label={t("personas.descriptionLabel")}
          hint={t("personas.descriptionHint")}
          value={description}
          rows={3}
          max={LONG_TEXT_MAX}
          placeholder={t("drafting.placeholder")}
          getBrief={() => ({ kind: "persona", facts: [{ label: "Name", text: name }] })}
          onChange={setDescription}
        />
        <label className="cluster tight">
          <input
            type="checkbox"
            className="switch"
            checked={isDefault}
            onChange={(event) => {
              setIsDefault(event.target.checked);
            }}
          />
          <span>{t("personas.defaultLabel")}</span>
        </label>
        {problem ? (
          <p role="alert" className="hint destructive">
            {problem}
          </p>
        ) : null}
        <div className="cluster">
          <button type="submit" className="btn primary" disabled={busy}>
            {t("personas.save")}
          </button>
          <button type="button" className="btn ghost" onClick={onCancel}>
            {t("common.cancel")}
          </button>
        </div>
      </div>
    </form>
  );
}
