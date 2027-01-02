import { useState } from "react";

import { useT } from "../i18n";
import type { Person } from "../stories/people";
import { Modal } from "../ui/modal";
import { PeopleChips } from "./people-chips";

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
          <PeopleChips people={people} chosen={chosen} onChange={setChosen} />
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
