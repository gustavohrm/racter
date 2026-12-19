import { useCallback, useEffect, useRef, useState } from "react";

import { toAppError } from "../errors";
import { useServices } from "../services";
import type { ReplyEvent, StoryStatus, ThinkingStep } from "../simulation";
import type { Message } from "../stories/schema";

/** A reply on its way: the step the character is in before the first word, then the words so far. */
export interface ReplyInProgress {
  step: ThinkingStep | undefined;
  text: string;
}

export interface StorySession {
  /** The story's messages, oldest first, as storage holds them. */
  messages: Message[];
  /** Set while a reply is on its way, and only then. */
  reply: ReplyInProgress | undefined;
  /** The registered message for the reply that failed last, until the next reply starts. */
  failure: string | undefined;
  /** The registered code of that failure, such as `provider.invalid-request`, for what the screen offers. */
  failureCode: string | undefined;
  status: StoryStatus | undefined;
  /** Replies to a new message. `onUnsent` runs when the message could not even be saved, to give its text back. */
  send(text: string, onUnsent: () => void): Promise<void>;
  /** Replies again to the user's latest message. */
  retry(): Promise<void>;
  /** Replaces the latest reply with a new one. */
  regenerate(): Promise<void>;
  /** Stops the reply on its way, keeping the text it has. */
  stop(): void;
  /** Reads the messages from storage again, after a change made outside a reply. */
  reload(): Promise<void>;
}

function describe(caught: unknown) {
  const { message, code } = toAppError(caught);
  return { message, code };
}

/**
 * Plays one story through the engine: sends messages, streams replies, and keeps what the screen shows, the
 * messages, the reply on its way, the failure, and the memory status, in step with storage.
 *
 * @remarks
 * Storage is the truth about the messages: when a reply ends, in any way, they are read again, so what the
 * screen shows is what a reload would show. Leaving the screen stops a reply on its way, as the stop button
 * would, rather than billing the user for text nobody is reading.
 *
 * @param storyId - The story to play.
 * @param initialMessages - The messages read when the story opened.
 */
export function useStorySession(storyId: string, initialMessages: Message[]): StorySession {
  const { engine, storage } = useServices();
  const [messages, setMessages] = useState(initialMessages);
  const [reply, setReply] = useState<ReplyInProgress | undefined>(undefined);
  const [failed, setFailed] = useState<{ message: string; code: string | null } | undefined>(undefined);
  const [status, setStatus] = useState<StoryStatus | undefined>(undefined);
  const controller = useRef<AbortController | undefined>(undefined);

  useEffect(() => engine.subscribe(storyId, setStatus), [engine, storyId]);

  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );

  const reload = useCallback(async () => {
    setMessages(await storage.messages.list(storyId));
  }, [storage, storyId]);

  const play = useCallback(
    async (start: (signal: AbortSignal) => AsyncIterable<ReplyEvent>, onUnsent?: () => void) => {
      const own = new AbortController();
      controller.current = own;
      setFailed(undefined);
      setReply({ step: undefined, text: "" });
      let isSent = false;
      let text = "";
      try {
        for await (const event of start(own.signal)) {
          switch (event.type) {
            case "sent":
              isSent = true;
              setMessages((current) => [...current, event.message]);
              break;
            case "thinking":
              setReply({ step: event.step, text: "" });
              break;
            case "text":
              text += event.text;
              setReply({ step: undefined, text });
              break;
            case "failed":
              setFailed(describe(event.error));
              if (!isSent) {
                onUnsent?.();
              }
              break;
            case "done":
              break;
          }
        }
      } catch (error) {
        setFailed(describe(error));
      } finally {
        if (controller.current === own) {
          controller.current = undefined;
        }
        try {
          // The messages and the end of the reply change in one render, so the reply never shows twice.
          const saved = await storage.messages.list(storyId);
          setMessages(saved);
        } catch (error) {
          setFailed(describe(error));
        }
        setReply(undefined);
      }
    },
    [storage, storyId],
  );

  return {
    messages,
    reply,
    failure: failed?.message,
    failureCode: failed?.code ?? undefined,
    status,
    send: (text, onUnsent) => play((signal) => engine.send(storyId, text, signal), onUnsent),
    retry: () => play((signal) => engine.retry(storyId, signal)),
    regenerate: () => {
      // The engine deletes the reply first, so the screen stops showing it now; storage settles it at the end.
      setMessages((current) => current.slice(0, -1));
      return play((signal) => engine.regenerate(storyId, signal));
    },
    stop() {
      controller.current?.abort();
    },
    reload,
  };
}
