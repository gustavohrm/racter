import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { toAppError } from "../errors";
import { useServices } from "../services";
import type { ReplyEvent, StoryStatus, ThinkingStep } from "../simulation";
import type { Storage } from "../storage/types";
import { replyOf, type BranchRef, type Message } from "../stories/schema";

/** What is happening before the words come: nothing yet, who speaks being worked out, or a character thinking. */
export type ReplyStep = "start" | "turn" | ThinkingStep;

/** A round on its way: who is speaking, the step before their first word, then the words so far. */
export interface ReplyInProgress {
  /** Who is speaking, once that is known. */
  characterId: string | undefined;
  /** Left out while the words arrive, and between one reply and the next. */
  step: ReplyStep | undefined;
  text: string;
}

export interface StorySession {
  /** The story's messages, oldest first, as storage holds them. */
  messages: Message[];
  /** Every message of the story, those of other branches and the versions no branch shows among them. */
  all: readonly Message[];
  /** Every version of each reply, oldest first, under what `replyOf` names it. */
  versions: ReadonlyMap<string, readonly Message[]>;
  /** Set while a round is on its way, and only then: from the first request to the user's turn. */
  reply: ReplyInProgress | undefined;
  /** The registered message for the reply that failed last, until the next reply starts. */
  failure: string | undefined;
  /** The registered code of that failure, such as `provider.invalid-request`, for what the screen offers. */
  failureCode: string | undefined;
  /** Whose reply failed, when somebody was already to speak. */
  failedCharacterId: string | undefined;
  /** Whether that failure cut a round short, which `retry` picks up. */
  isCutShort: boolean;
  status: StoryStatus | undefined;
  /**
   * Has the characters answer a new message, `answerFrom` first when it is given. A round on its way stops, and
   * keeps the text it has. `onUnsent` runs when the message was not saved, to give its text back.
   */
  send(said: { text: string; answerFrom?: string }, onUnsent: () => void): Promise<void>;
  /** Replies again to the user's latest message, or picks up the round a failure cut short. */
  retry(): Promise<void>;
  /** Has the characters go on without a message from the user, `answerFrom` first when it is given. */
  carryOn(answerFrom?: string): Promise<void>;
  /** Writes another version of a reply, by the same character or by `answerFrom`. */
  regenerate(message: Message, answerFrom?: string): Promise<void>;
  /** Stops the round on its way, keeping the text it has. */
  stop(): void;
  /** Reads the messages from storage again, after a change made outside a reply. */
  reload(): Promise<void>;
}

function describe(caught: unknown) {
  const { message, code } = toAppError(caught);
  return { message, code };
}

/** The messages with `message` in place of the one with its id, or at the end when there is none. */
function withMessage(messages: Message[], message: Message): Message[] {
  return messages.some(({ id }) => id === message.id)
    ? messages.map((current) => (current.id === message.id ? message : current))
    : [...messages, message];
}

/** What is stored of a story being played. */
export interface StoryMessages {
  /** The branch's messages, oldest first. */
  messages: Message[];
  /** Every message of the story, those of other branches and the versions no branch shows among them. */
  all: Message[];
}

export async function readMessages(storage: Storage, branch: BranchRef): Promise<StoryMessages> {
  const [messages, all] = await Promise.all([storage.messages.list(branch), storage.messages.listAll(branch.storyId)]);
  return { messages, all };
}

function groupVersions(all: readonly Message[]): ReadonlyMap<string, readonly Message[]> {
  const versions = new Map<string, Message[]>();
  for (const message of all) {
    const known = versions.get(replyOf(message));
    if (known) {
      known.push(message);
    } else {
      versions.set(replyOf(message), [message]);
    }
  }
  return versions;
}

/**
 * Plays one branch of a story through the engine: sends messages, streams replies, and keeps what the screen shows, the
 * messages, the round on its way, the failure, and the memory status, in step with storage.
 *
 * @remarks
 * Storage is the truth about the messages: when a round ends, in any way, they are read again, so what the
 * screen shows is what a reload would show. Leaving the screen stops a round on its way, as the stop button
 * would, rather than billing the user for text nobody is reading.
 *
 * @param branch - The branch to play, the same object for as long as it is.
 * @param initial - What was read when the story opened.
 */
export function useStorySession(branch: BranchRef, initial: StoryMessages): StorySession {
  const { engine, storage } = useServices();
  const [{ messages, all }, setStored] = useState(initial);
  const versions = useMemo(() => groupVersions(all), [all]);
  const [reply, setReply] = useState<ReplyInProgress | undefined>(undefined);
  const [failed, setFailed] = useState<
    { message: string; code: string | null; characterId: string | undefined } | undefined
  >(undefined);
  const [isCutShort, setIsCutShort] = useState(false);
  const [status, setStatus] = useState<StoryStatus | undefined>(undefined);
  const controller = useRef<AbortController | undefined>(undefined);

  useEffect(() => engine.subscribe(branch, setStatus), [engine, branch]);

  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );

  const reload = useCallback(async () => {
    setStored(await readMessages(storage, branch));
  }, [storage, branch]);

  const play = useCallback(
    async (
      start: (signal: AbortSignal) => AsyncIterable<ReplyEvent>,
      options: { characterId?: string; onUnsent?: () => void; canRetry?: boolean } = {},
    ) => {
      // What the user starts cuts in on what is on its way. The engine starts the new round once the old one has
      // kept its text, and from here on only the new one says what is on its way.
      controller.current?.abort();
      const own = new AbortController();
      controller.current = own;
      const isCurrent = () => controller.current === own;
      const show = (next: ReplyInProgress) => {
        if (isCurrent()) {
          setReply(next);
        }
      };
      const fail = (error: unknown, characterId?: string) => {
        if (isCurrent()) {
          setFailed({ ...describe(error), characterId });
        }
      };
      setFailed(undefined);
      setIsCutShort(false);
      setReply({ characterId: options.characterId, step: "start", text: "" });
      const add = (message: Message) => {
        setStored((current) => ({
          messages: withMessage(current.messages, message),
          all: withMessage(current.all, message),
        }));
      };
      let isSent = false;
      let text = "";
      try {
        for await (const event of start(own.signal)) {
          switch (event.type) {
            case "sent":
              isSent = true;
              add(event.message);
              break;
            case "turn":
              show({ characterId: undefined, step: "turn", text: "" });
              break;
            case "heard":
              add(event.message);
              break;
            case "thinking":
              show({ characterId: event.characterId, step: event.step, text: "" });
              break;
            case "text":
              text += event.text;
              show({ characterId: event.characterId, step: undefined, text });
              break;
            case "failed":
              fail(event.error, event.characterId);
              if (isCurrent()) {
                setIsCutShort(options.canRetry !== false);
              }
              break;
            case "done": {
              const { message } = event;
              text = "";
              if (message) {
                add(message);
              }
              show({ characterId: undefined, step: undefined, text: "" });
              break;
            }
          }
        }
      } catch (error) {
        fail(error);
      }
      if (!isSent) {
        options.onUnsent?.();
      }
      if (!isCurrent()) {
        return;
      }
      try {
        // The messages and the end of the round change in one render, so a reply never shows twice.
        const saved = await readMessages(storage, branch);
        if (isCurrent()) {
          setStored(saved);
        }
      } catch (error) {
        fail(error);
      }
      if (isCurrent()) {
        controller.current = undefined;
        setReply(undefined);
      }
    },
    [storage, branch],
  );

  return {
    messages,
    all,
    versions,
    reply,
    failure: failed?.message,
    failureCode: failed?.code ?? undefined,
    failedCharacterId: failed?.characterId,
    isCutShort,
    status,
    send: (said, onUnsent) =>
      play((signal) => engine.send(branch, said, signal), { characterId: said.answerFrom, onUnsent }),
    retry: () => play((signal) => engine.retry(branch, signal)),
    carryOn: (answerFrom) => play((signal) => engine.carryOn(branch, signal, answerFrom), { characterId: answerFrom }),
    regenerate: (message, answerFrom) => {
      const { id: messageId, author } = message;
      // What the new version goes on without is no longer shown from now; storage settles it at the end.
      setStored((current) => ({
        ...current,
        messages: current.messages.slice(
          0,
          current.messages.findIndex(({ id }) => id === messageId),
        ),
      }));
      return play((signal) => engine.regenerate(branch, signal, { messageId, answerFrom }), {
        characterId: answerFrom ?? author,
        canRetry: false,
      });
    },
    stop() {
      controller.current?.abort();
    },
    reload,
  };
}
