import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { useT } from "../i18n";
import type { Person } from "../stories/people";
import { Avatar } from "../ui/avatar";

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
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(heardBy));
  const [isSaving, setIsSaving] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    form.current?.querySelector("input")?.focus();
  }, []);

  async function save() {
    const next = others.map(({ id }) => id).filter((id) => chosen.has(id));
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
        <div className="chips">
          {others.map(({ id, name, picture, hue }) => (
            <label key={id} className="chip">
              <input
                type="checkbox"
                className="cover-input"
                checked={chosen.has(id)}
                onKeyDown={cancelOnEscape}
                onChange={() => {
                  setChosen((current) => {
                    const next = new Set(current);
                    if (!next.delete(id)) {
                      next.add(id);
                    }
                    return next;
                  });
                }}
              />
              <Avatar picture={picture} hue={hue} name={name} size="xs" />
              <span className="wrap-anywhere">{name}</span>
            </label>
          ))}
        </div>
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
