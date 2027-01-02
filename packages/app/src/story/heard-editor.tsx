import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { useT } from "../i18n";
import type { Person } from "../stories/people";
import { PeopleChips } from "./people-chips";

/** Corrects who heard a message: everybody else in the story, with those who heard it checked. */
export function HeardEditor({
  others,
  heardBy,
  onSave,
  onCancel,
}: {
  /** The cast without whoever said it. */
  others: readonly Person[];
  heardBy: readonly string[];
  /** Saves the change, and says whether it was kept, so one the user backed out of stays open. */
  onSave: (heardBy: string[]) => Promise<boolean>;
  onCancel: () => void;
}) {
  const t = useT();
  const [chosen, setChosen] = useState(heardBy);
  const [isSaving, setIsSaving] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    form.current?.querySelector("input")?.focus();
  }, []);

  async function save() {
    const next = others.map(({ id }) => id).filter((id) => chosen.includes(id));
    if (next.length === heardBy.length && next.every((id) => heardBy.includes(id))) {
      onCancel();
      return;
    }
    setIsSaving(true);
    let isKept = false;
    try {
      isKept = await onSave(next);
    } finally {
      setIsSaving(false);
    }
    if (isKept) {
      onCancel();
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
      ref={form}
      className="heard-editor"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <fieldset disabled={isSaving}>
        <legend className="label">{t("story.heard.label")}</legend>
        <PeopleChips people={others} chosen={chosen} onChange={setChosen} onKeyDown={cancelOnEscape} />
      </fieldset>
      <div className="cluster between">
        <p className="hint">{t("story.heard.hint")}</p>
        <div className="cluster tight">
          <button type="button" className="btn ghost sm" disabled={isSaving} onClick={onCancel}>
            {t("story.message.cancel")}
          </button>
          <button type="submit" className="btn primary sm" disabled={isSaving}>
            {t("story.message.save")}
          </button>
        </div>
      </div>
    </form>
  );
}
