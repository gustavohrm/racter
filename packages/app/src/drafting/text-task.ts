import type { DraftFact, DraftKind } from "./draft-prompts";
import type { DraftTask } from "./task";
import { writeDraft } from "./write-draft";

/** What a field's draft is written from. */
export interface DraftBrief {
  kind: DraftKind;
  /** What is known beside what is in the field, in the order that matters. */
  facts: readonly DraftFact[];
}

/** The task of writing one text, which shows as it arrives. `max` is the most characters its field takes. */
export function createTextTask(brief: DraftBrief, max: number): DraftTask<"text"> {
  return {
    parts: [{ id: "text" }],
    async write({ notes, previous }, tools, onTexts) {
      const { text, isFiltered } = await writeDraft({
        ...tools,
        request: {
          ...brief,
          notes,
          previous: previous && { text: previous.texts.text ?? "", change: previous.change },
        },
        max,
        onText: (arrived) => {
          onTexts({ text: arrived });
        },
      });
      return { texts: { text }, isFiltered };
    },
  };
}
