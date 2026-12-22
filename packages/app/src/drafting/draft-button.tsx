import { useT } from "../i18n";
import { IconButton } from "../ui/icon-button";
import type { Draft } from "./use-draft";

/**
 * Starts a draft, ends the one being written, and asks for another when one is done.
 *
 * @remarks
 * It is one button for the whole of it, so whoever pressed it stays on it and can stop what they started. An empty
 * field is drafted, and one with something in it is improved: written out from what is there.
 *
 * @param props - `field` names what is drafted, for the button's accessible name. `isIcon` leaves out the word,
 * where one would crowd what it is beside.
 */
export function DraftButton({
  draft,
  field,
  isEmpty,
  isIcon = false,
  isDisabled = false,
}: {
  draft: Draft;
  field: string;
  isEmpty: boolean;
  isIcon?: boolean;
  isDisabled?: boolean;
}) {
  const t = useT();
  const act =
    draft.status === "writing"
      ? ({ name: "stop", icon: "ic-phosphor-stop", run: draft.stop } as const)
      : draft.status === "done"
        ? ({
            name: "again",
            icon: "ic-phosphor-arrows-clockwise",
            run: () => {
              draft.revise("");
            },
          } as const)
        : ({
            name: isEmpty ? "draft" : "improve",
            icon: "ic-phosphor-magic-wand",
            run: () => {
              draft.start();
            },
          } as const);
  const word = t(`drafting.${act.name}.word`);
  const label = t(`drafting.${act.name}.label`, { field });

  return isIcon ? (
    <IconButton
      icon={act.icon}
      className="draft-icon"
      label={label}
      tip={word}
      data-act={act.name}
      disabled={isDisabled}
      onClick={act.run}
    />
  ) : (
    <button
      type="button"
      className="draft-btn"
      aria-label={label}
      data-act={act.name}
      disabled={isDisabled}
      onClick={act.run}
    >
      <i className={act.icon} aria-hidden="true" />
      {word}
    </button>
  );
}
