import type { MemoryVersion } from "../memory/schema";
import type { Message } from "../stories/schema";

/*
 * Which messages are replies, and which replies memory has caught up with.
 *
 * A reply is a character's message with a user's message somewhere before it; an opening message is not one,
 * and its content reaches memory through the first reply's reflection. Every reflection writes at least the
 * emotional state, after its reply, so the latest message a reflection wrote after is how far memory reaches,
 * with nothing else to keep in step.
 */

/** The story's replies, oldest first. */
export function listReplies(messages: readonly Message[]): Message[] {
  const firstUser = messages.findIndex(({ author }) => author === "user");
  return firstUser < 0 ? [] : messages.slice(firstUser + 1).filter(({ author }) => author === "character");
}

/** The latest message a reflection wrote after, or `undefined` when none has run. */
export function findReflectedThrough(versions: readonly MemoryVersion[]): string | undefined {
  let latest: string | undefined;
  for (const version of versions) {
    if (version.source === "reflect" && (latest === undefined || version.afterMessageId > latest)) {
      latest = version.afterMessageId;
    }
  }
  return latest;
}

/** The replies no reflection has caught up with, oldest first, which is the order they must be reflected in. */
export function listUnreflectedReplies(messages: readonly Message[], versions: readonly MemoryVersion[]): Message[] {
  const through = findReflectedThrough(versions);
  return listReplies(messages).filter(({ id }) => through === undefined || id > through);
}

/** The messages a reply's reflection reads as its exchange: everything after the reply before it. */
export function listExchange(messages: readonly Message[], replyIndex: number): Message[] {
  const replyIds = new Set(listReplies(messages).map(({ id }) => id));
  let start = replyIndex;
  while (start > 0 && !replyIds.has(messages[start - 1]!.id)) {
    start--;
  }
  return messages.slice(start, replyIndex + 1);
}
