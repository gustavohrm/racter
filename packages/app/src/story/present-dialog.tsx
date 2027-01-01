import { useState } from "react";

import { useT } from "../i18n";
import type { Person } from "../stories/people";
import { Avatar } from "../ui/avatar";
import { Modal } from "../ui/modal";

/** Asks who was there already at the point a branch starts from, for a story that does not say. */
export function PresentDialog({
  people,
  onChoose,
  onClose,
}: {
  /** The ones nothing says it of. */
  people: readonly Person[];
  onChoose: (present: string[]) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [chosen, setChosen] = useState<readonly string[]>([]);
  return (
    <Modal title={t("story.branches.present.title")} closeLabel={t("common.cancel")} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          onChoose([...chosen]);
        }}
      >
        <fieldset>
          <legend>{t("story.branches.present.body")}</legend>
          <div className="chips">
            {people.map(({ id, name, picture, hue }) => (
              <label key={id} className="chip">
                <input
                  type="checkbox"
                  className="cover-input"
                  checked={chosen.includes(id)}
                  onChange={(event) => {
                    setChosen(event.target.checked ? [...chosen, id] : chosen.filter((known) => known !== id));
                  }}
                />
                <Avatar picture={picture} hue={hue} name={name} size="xs" />
                <span className="wrap-anywhere">{name}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="cluster">
          <button type="submit" className="btn primary">
            {t("story.branches.present.confirm")}
          </button>
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("common.cancel")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
