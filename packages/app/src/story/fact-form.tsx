import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { SHORT_TEXT_MAX } from "../memory/schema";
import type { Person } from "../stories/people";
import { ErrorAlert } from "../ui/error-alert";
import { PeopleChips } from "./people-chips";

/** Adds a fact in the player's words, for whoever of the cast is to know it. */
export function FactForm({
  cast,
  characterId,
  onAdd,
  onCancel,
}: {
  cast: readonly Person[];
  /** Whose memory is open, who knows it unless the player says otherwise. */
  characterId: string;
  /** Saves it. One it refuses stays open, with the reason. */
  onAdd: (text: string, characterIds: readonly string[]) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useT();
  const id = useId();
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<readonly string[]>([characterId]);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    box.current?.focus();
  }, []);

  async function save() {
    setIsSaving(true);
    setProblem(undefined);
    try {
      await onAdd(text.trim(), chosen);
    } catch (error) {
      setProblem(toAppError(error).message);
    } finally {
      setIsSaving(false);
    }
  }

  function cancelOnEscape(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onCancel();
    }
  }

  return (
    <form
      className="fact-form"
      aria-label={t("story.details.addFact")}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {problem ? <ErrorAlert message={problem} /> : null}
      <div className="field">
        <label className="label" htmlFor={id}>
          {t("story.details.fact")}
        </label>
        <textarea
          ref={box}
          id={id}
          className="textarea"
          rows={3}
          maxLength={SHORT_TEXT_MAX}
          disabled={isSaving}
          value={text}
          onKeyDown={cancelOnEscape}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
      </div>
      {cast.length > 1 ? (
        <fieldset disabled={isSaving}>
          <legend className="label">{t("story.details.whoKnows")}</legend>
          <PeopleChips people={cast} chosen={chosen} onChange={setChosen} onKeyDown={cancelOnEscape} />
        </fieldset>
      ) : null}
      <p className="hint">{t("story.details.addFactHint")}</p>
      <div className="cluster">
        <button type="submit" className="btn primary sm" disabled={isSaving || !text.trim() || chosen.length === 0}>
          {t("story.details.addFactConfirm")}
        </button>
        <button type="button" className="btn sm" disabled={isSaving} onClick={onCancel}>
          {t("story.details.cancel")}
        </button>
      </div>
    </form>
  );
}
