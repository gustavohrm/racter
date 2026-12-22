import { useEffect, useRef, useState } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { useServices } from "../services";
import type { DraftFact, DraftKind } from "./draft-prompts";
import { useWriter } from "./use-writer";
import type { MissingWriter } from "./use-writer";
import { writeDraft } from "./write-draft";

/** What a field's draft is written from. */
export interface DraftBrief {
  kind: DraftKind;
  /** What is known beside what is in the field, in the order that matters. */
  facts: readonly DraftFact[];
}

export interface Draft {
  /** `done` from the end of a draft until the text is changed by hand, undone, or the draft is dismissed. */
  status: "idle" | "writing" | "done";
  /** What went wrong with the last one, in words for the user. The text is back as it was. */
  problem: string | undefined;
  missing: MissingWriter | undefined;
  /** Writes the field from what is in it, or from the rest when it is empty. */
  start: (modelId?: string) => void;
  /** Writes the draft again with a change, or a different take when `change` is empty. */
  revise: (change: string) => void;
  /** Ends the writing and keeps what has come. */
  stop: () => void;
  /** Puts back what was in the field before the first draft. */
  undo: () => void;
  dismiss: () => void;
}

/**
 * Drafts the text of one field in place.
 *
 * @param options - What is in the field and what changes it, the most it takes, what the draft is written from,
 * asked when it starts, and the model to write with, or none for the one the next new story starts with.
 */
export function useDraft({
  value,
  onChange,
  max,
  getBrief,
  modelId,
}: {
  value: string;
  onChange: (text: string) => void;
  max: number;
  getBrief: () => DraftBrief;
  modelId?: string;
}): Draft {
  const t = useT();
  const { provider } = useServices();
  const findWriter = useWriter();
  const [isWriting, setIsWriting] = useState(false);
  /** What the author had before the first draft, and the draft in the field now. */
  const [draft, setDraft] = useState<{ notes: string; text: string } | undefined>(undefined);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [missing, setMissing] = useState<MissingWriter | undefined>(undefined);
  const own = useRef<AbortController | undefined>(undefined);
  /** The model picked because the one asked for could not be used, for as long as that one is asked for. */
  const chosen = useRef<{ instead: string | undefined; id: string } | undefined>(undefined);
  /** Text arrives over many renders, and the form around the field can change meanwhile. */
  const change = useRef(onChange);
  // A draft edited by hand is the author's text again, so there is nothing left to undo into.
  const current = draft?.text === value ? draft : undefined;

  useEffect(() => {
    change.current = onChange;
  }, [onChange]);

  useEffect(
    () => () => {
      own.current?.abort();
    },
    [],
  );

  async function write(notes: string, revision: string | undefined) {
    if (isWriting) {
      return;
    }
    const controller = new AbortController();
    own.current = controller;
    const before = value;
    let arrived = "";
    setProblem(undefined);
    setMissing(undefined);
    setIsWriting(true);
    try {
      const writer = await findWriter(
        chosen.current && chosen.current.instead === modelId ? chosen.current.id : modelId,
      );
      if (typeof writer === "string") {
        setMissing(writer);
        return;
      }
      const { text, isFiltered } = await writeDraft({
        provider,
        model: writer,
        request: {
          ...getBrief(),
          notes,
          previous: revision === undefined ? undefined : { text: before, change: revision },
        },
        max,
        signal: controller.signal,
        onText: (next) => {
          arrived = next;
          change.current(next);
        },
      });
      if (!text) {
        change.current(before);
        setProblem(isFiltered ? t("drafting.filtered") : t("drafting.empty"));
        return;
      }
      change.current(text);
      setDraft({ notes, text });
      if (isFiltered) {
        setProblem(t("drafting.cut"));
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        change.current(before);
        setProblem(t("drafting.failed", { message: toAppError(error).message }));
      } else if (arrived) {
        setDraft({ notes, text: arrived });
      }
    } finally {
      setIsWriting(false);
    }
  }

  return {
    status: isWriting ? "writing" : current ? "done" : "idle",
    problem,
    missing,
    start(writerId) {
      if (writerId) {
        chosen.current = { instead: modelId, id: writerId };
      }
      void write(value, undefined);
    },
    revise(revision) {
      if (current) {
        void write(current.notes, revision);
      }
    },
    stop() {
      own.current?.abort();
    },
    undo() {
      if (current) {
        change.current(current.notes);
        setDraft(undefined);
      }
    },
    dismiss() {
      setDraft(undefined);
      setProblem(undefined);
    },
  };
}
