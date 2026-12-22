import type { ReactNode } from "react";

import { useT } from "../i18n";
import { IconButton } from "../ui/icon-button";
import { DraftDialog } from "./draft-dialog";
import type { Answered, IdeaWords } from "./draft-dialog";
import type { DraftTask, DraftTexts } from "./task";
import { createTextTask } from "./text-task";
import type { DraftBrief } from "./text-task";
import { useDraft } from "./use-draft";

export interface DraftWandProps {
  /** The field the draft is for: its id, what it is called, and what is in it. */
  fieldId: string;
  field: string;
  value: string;
  max: number;
  onChange: (text: string) => void;
  /** What the draft is written from, asked for each one, so it has what is in the form at that moment. */
  getBrief: () => DraftBrief;
  /** The model to write with, or none for the one the next new story starts with. */
  modelId?: string;
  /** The dialog's title, when the field's name is not one. */
  title?: string;
  /** What the button that accepts a draft says. */
  use?: string;
  /** What the draft answers, shown above it. */
  answered?: Answered;
  /** Names what the draft answers. A draft for something else is not brought back. */
  about?: string;
  /** Whether the button is a wand alone, where a word would crowd what it is beside. */
  isIcon?: boolean;
  isDisabled?: boolean;
}

/**
 * Drafts the text of a field, beside which it goes: an empty one from what is known, and one with something in it
 * from what is there. The field changes only when the author accepts a draft.
 */
export function DraftWand({
  fieldId,
  field,
  value,
  max,
  onChange,
  getBrief,
  modelId,
  title = field,
  use,
  answered,
  about,
  isIcon = false,
  isDisabled = false,
}: DraftWandProps): ReactNode {
  const t = useT();
  const draft = useDraft({
    value,
    getTask: () => createTextTask(getBrief(), max),
    about,
    modelId,
    onUse: ({ text }) => {
      onChange(text ?? "");
    },
  });
  const act = draft.isWaiting ? "back" : value.trim() ? "improve" : "draft";
  const word = t(`drafting.${act}.word`);
  const label = t(`drafting.${act}.label`, { field });
  const busy = draft.writing !== undefined && !draft.isOpen;

  return (
    <>
      {isIcon ? (
        <IconButton
          icon="ic-phosphor-magic-wand"
          className="draft-icon"
          label={label}
          tip={word}
          data-act={act}
          aria-busy={busy}
          disabled={isDisabled}
          onClick={draft.open}
        />
      ) : (
        <button
          type="button"
          className="draft-btn"
          aria-label={label}
          data-act={act}
          aria-busy={busy}
          disabled={isDisabled}
          onClick={draft.open}
        >
          <i className="ic-phosphor-magic-wand" aria-hidden="true" />
          {word}
        </button>
      )}
      <DraftDialog draft={draft} title={title} use={use ?? t("drafting.use")} answered={answered} fieldId={fieldId} />
    </>
  );
}

/**
 * Drafts several fields at once from an idea, which it asks for first.
 *
 * @param props - The task of writing the fields still empty, asked for each draft. With none left, there is nothing
 * to press. `onUse` gets what was written, by part.
 */
export function DraftFromIdea<K extends string>({
  fieldId,
  title,
  use,
  idea,
  getTask,
  modelId,
  className = "draft-btn",
  isDisabled = false,
  children,
  onUse,
}: {
  /** The field that gets the focus once a draft is used. */
  fieldId: string;
  title: string;
  use: string;
  idea: IdeaWords;
  getTask: () => DraftTask<K>;
  modelId?: string;
  className?: string;
  isDisabled?: boolean;
  /** What the button says. */
  children: ReactNode;
  onUse: (texts: DraftTexts<K>) => void;
}): ReactNode {
  const t = useT();
  const draft = useDraft<K>({ value: undefined, getTask, modelId, onUse });

  return (
    <>
      <button
        type="button"
        className={className}
        aria-busy={draft.writing !== undefined && !draft.isOpen}
        disabled={isDisabled || getTask().parts.length === 0}
        onClick={draft.open}
      >
        <i className="ic-phosphor-magic-wand" aria-hidden="true" />
        {draft.isWaiting ? t("drafting.back.word") : children}
      </button>
      <DraftDialog draft={draft} title={title} use={use} idea={idea} fieldId={fieldId} />
    </>
  );
}
