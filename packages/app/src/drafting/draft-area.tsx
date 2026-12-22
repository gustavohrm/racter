import type { ComponentProps } from "react";

import { TextArea } from "../ui/text-area";
import { DraftBar } from "./draft-bar";
import { DraftButton } from "./draft-button";
import { useDraft } from "./use-draft";
import type { DraftBrief } from "./use-draft";

type DraftAreaProps = Omit<ComponentProps<typeof TextArea>, "action" | "foot" | "isBusy"> & {
  /** What the draft is written from, asked when one starts, so it has what is in the form at that moment. */
  getBrief: () => DraftBrief;
  /** Whether the button is a wand alone, for a field among many. */
  isIcon?: boolean;
  /** The model to write with, or none for the one the next new story starts with. */
  modelId?: string;
};

/** A box to write in that the model can write in too, from what is in it or, when it is empty, from the rest. */
export function DraftArea({ getBrief, isIcon, modelId, ...area }: DraftAreaProps) {
  const draft = useDraft({ value: area.value, onChange: area.onChange, max: area.max, getBrief, modelId });

  return (
    <TextArea
      {...area}
      isBusy={draft.status === "writing"}
      action={<DraftButton draft={draft} field={area.label} isEmpty={!area.value.trim()} isIcon={isIcon} />}
      foot={<DraftBar draft={draft} fieldId={area.id} />}
    />
  );
}
