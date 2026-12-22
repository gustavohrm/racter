import { useEffect, useRef, useState } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { createUseMeter } from "../models/use-meter";
import type { UseMeter } from "../models/use-meter";
import { useServices } from "../services";
import type { DraftPart, DraftTask, DraftTexts } from "./task";
import { useWriter } from "./use-writer";
import type { MissingWriter } from "./use-writer";

/** One text, or set of texts, to choose from. */
export interface DraftVersion<K extends string> {
  parts: readonly DraftPart<K>[];
  texts: DraftTexts<K>;
  /** What it was asked for with, in the author's words, or empty when nothing was said. */
  asked: string;
  /** Whether it is what the author had in the field, and not a draft. */
  isOwn: boolean;
  /** Whether the provider's content filter ended it early. */
  isCut: boolean;
}

interface Request {
  /** What the dialog shows it was asked with. */
  asked: string;
  /** What the model is told to change about the version in view, or `undefined` for a first draft. */
  change: string | undefined;
}

/** Everything one draft and its follow-ups went through, kept while its field is on screen. */
interface Session<K extends string> {
  id: number;
  isOpen: boolean;
  /** What the author had written, or their idea. */
  notes: string;
  about: string | undefined;
  /** What was put in the field from it, once something was. */
  used: string | undefined;
  versions: readonly DraftVersion<K>[];
  /** The version in view. */
  at: number;
  writing: { asked: string; parts: readonly DraftPart<K>[]; texts: DraftTexts<K> } | undefined;
  last: Request | undefined;
  problem: string | undefined;
  missing: MissingWriter | undefined;
}

export interface Draft<K extends string> {
  isOpen: boolean;
  /** Whether there is a draft to come back to, or one on its way. */
  isWaiting: boolean;
  /** Whether it waits for an idea before anything can be written. */
  isAsking: boolean;
  /** Whether one of its versions is already in the field. */
  isUsed: boolean;
  idea: string;
  versions: readonly DraftVersion<K>[];
  at: number;
  writing: Session<K>["writing"];
  /** What went wrong with the last request, in words for the user. Every version is still there. */
  problem: string | undefined;
  missing: MissingWriter | undefined;
  /** Opens it where it was left, or starts over when what it was written for has changed. */
  open: () => void;
  /** Puts it aside. What is being written goes on, and opening it again finds it. */
  close: () => void;
  /** Forgets every version. */
  discard: () => void;
  setIdea: (idea: string) => void;
  /** Writes from the idea. */
  start: () => void;
  /** Writes the version in view again as a new one, with a change, or a different take when it is empty. */
  revise: (change: string, asked?: string) => void;
  retry: (modelId?: string) => void;
  /** Ends the writing and keeps what has come. */
  stop: () => void;
  show: (at: number) => void;
  /** Hands over the version in view and closes. */
  use: () => void;
}

/**
 * Drafts something with the model and keeps every version, until one is used or the field leaves the screen.
 *
 * @param options - `value` is what is in the field the draft is for, or `undefined` for a draft that starts from
 * an idea. `getTask` is asked before each request, so it has what is in the form at that moment. `about` names
 * what the draft answers: a draft about something else is not opened again. `modelId` is the model to write with,
 * or none for the one the next new story starts with. `onUse` gets the texts the author accepted.
 */
export function useDraft<K extends string>({
  value,
  getTask,
  about,
  modelId,
  onUse,
}: {
  value: string | undefined;
  getTask: () => DraftTask<K>;
  about?: string;
  modelId?: string;
  onUse: (texts: DraftTexts<K>) => void;
}): Draft<K> {
  const t = useT();
  const { provider, storage, ids, now } = useServices();
  const findWriter = useWriter();
  const [session, setSession] = useState<Session<K> | undefined>(undefined);
  const own = useRef<AbortController | undefined>(undefined);
  const nextId = useRef(0);
  /** The model picked because the one asked for could not be used, for as long as that one is asked for. */
  const chosen = useRef<{ instead: string | undefined; id: string } | undefined>(undefined);
  const isFromIdea = value === undefined;

  useEffect(
    () => () => {
      own.current?.abort();
    },
    [],
  );

  async function write(from: Session<K>, request: Request) {
    own.current?.abort();
    const controller = new AbortController();
    own.current = controller;
    const task = getTask();
    // A session that was discarded or replaced meanwhile takes nothing more.
    const update = (change: (current: Session<K>) => Session<K> | undefined) => {
      setSession((current) => (current?.id === from.id ? change(current) : current));
    };
    const add = (texts: DraftTexts<K>, isCut: boolean) => {
      const version = { parts: task.parts, texts, asked: request.asked, isOwn: false, isCut };
      update((current) => ({
        ...current,
        writing: undefined,
        versions: [...current.versions, version],
        at: current.versions.length,
      }));
    };
    const fail = (problem: string) => {
      update((current) => ({ ...current, writing: undefined, problem }));
    };
    const viewed = from.versions[from.at];
    let arrived: DraftTexts<K> | undefined;
    let meter: UseMeter | undefined;

    setSession({
      ...from,
      isOpen: true,
      last: request,
      problem: undefined,
      missing: undefined,
      writing: { asked: request.asked, parts: task.parts, texts: {} as DraftTexts<K> },
    });
    try {
      const model = await findWriter(
        chosen.current && chosen.current.instead === modelId ? chosen.current.id : modelId,
      );
      if (typeof model === "string") {
        update((current) => ({ ...current, writing: undefined, missing: model }));
        return;
      }
      meter = createUseMeter({ provider, storage, ids, now }, { modelId: model.id });
      const { texts, isFiltered } = await task.write(
        {
          notes: from.notes,
          previous:
            viewed && request.change !== undefined ? { texts: viewed.texts, change: request.change } : undefined,
        },
        { provider: meter.provider, model, signal: controller.signal },
        (next) => {
          arrived = next;
          update((current) => ({ ...current, writing: current.writing && { ...current.writing, texts: next } }));
        },
      );
      if (task.parts.some(({ id }) => texts[id])) {
        add(texts, isFiltered);
      } else {
        fail(isFiltered ? t("drafting.filtered") : t("drafting.empty"));
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        fail(t("drafting.failed", { message: toAppError(error).message }));
      } else if (arrived) {
        add(arrived, false);
      } else {
        // Stopped before anything came: with nothing to show, there is nothing to stay open for.
        update((current) =>
          current.versions.length === 0 && !isFromIdea ? undefined : { ...current, writing: undefined },
        );
      }
    } finally {
      await meter?.settle("draft");
    }
  }

  const hasDraft = session !== undefined && (session.writing !== undefined || session.versions.some((v) => !v.isOwn));
  const isCurrent =
    session !== undefined &&
    session.about === about &&
    (isFromIdea || value === session.notes || value === session.used);
  const isAsking = isFromIdea && session !== undefined && !session.writing && session.versions.length === 0;

  function patch(change: Partial<Session<K>>) {
    setSession((current) => current && { ...current, ...change });
  }

  return {
    isOpen: session?.isOpen ?? false,
    isWaiting: isCurrent && hasDraft,
    isAsking,
    isUsed: session?.used !== undefined,
    idea: session?.notes ?? "",
    versions: session?.versions ?? [],
    at: session?.at ?? 0,
    writing: session?.writing,
    problem: session?.problem,
    missing: session?.missing,
    open() {
      if (isCurrent && (hasDraft || isAsking)) {
        patch({ isOpen: true });
        return;
      }
      own.current?.abort();
      nextId.current += 1;
      const notes = value ?? "";
      const { parts } = getTask();
      const fresh: Session<K> = {
        id: nextId.current,
        isOpen: true,
        notes,
        about,
        used: undefined,
        // What the author wrote is a version too, so it can be compared with the drafts and put back.
        versions:
          notes.trim() && parts[0]
            ? [
                {
                  parts,
                  texts: { [parts[0].id]: notes } as DraftTexts<K>,
                  asked: "",
                  isOwn: true,
                  isCut: false,
                },
              ]
            : [],
        at: 0,
        writing: undefined,
        last: undefined,
        problem: undefined,
        missing: undefined,
      };
      if (isFromIdea) {
        setSession(fresh);
      } else {
        void write(fresh, { asked: "", change: undefined });
      }
    },
    close() {
      patch({ isOpen: false });
    },
    discard() {
      own.current?.abort();
      setSession(undefined);
    },
    setIdea(notes) {
      patch({ notes });
    },
    start() {
      if (session?.notes.trim()) {
        void write(session, { asked: session.notes.trim(), change: undefined });
      }
    },
    revise(change, asked = change) {
      const viewed = session?.versions[session.at];
      if (session && viewed) {
        // Another take on the author's own text is a first draft of it.
        void write(session, { asked, change: viewed.isOwn && !change.trim() ? undefined : change });
      }
    },
    retry(writerId) {
      if (writerId) {
        chosen.current = { instead: modelId, id: writerId };
      }
      if (session?.last) {
        void write(session, session.last);
      }
    },
    stop() {
      own.current?.abort();
    },
    show(at) {
      patch({ at, problem: undefined });
    },
    use() {
      const viewed = session?.versions[session.at];
      if (viewed) {
        onUse(viewed.texts);
        patch({ isOpen: false, used: viewed.parts[0] && viewed.texts[viewed.parts[0].id] });
      }
    },
  };
}
