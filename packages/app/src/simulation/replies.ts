import { SINGLE_ENTRY_IDS, type MemoryVersion } from "../memory/schema";
import { hasHeard, USER, type Message } from "../stories/schema";
import { foldMemory } from "./fold";

/*
 * Which messages are a character's replies, and which of them that character's memory has caught up with.
 *
 * Each character lives their own story: the messages they heard or said, and the memory they keep of them. A
 * reply is a message of theirs with somebody else's before it in that story; the opening they wrote is not one,
 * and its content reaches memory through their first reply's reflection. Every reflection writes the emotional
 * state after its reply, and writes it last, once everything else it wrote is stored, so the latest message a
 * reflection wrote the emotional state after is how far memory reaches, with nothing else to keep in step. A
 * reflection cut short, such as by a full disk, wrote no emotional state, so it counts as not done; doing it
 * again replaces what it had written, as ./reflection-writes.ts describes.
 */

/** The messages a character knows: those they heard or said. */
export function listHeard(messages: readonly Message[], characterId: string): Message[] {
  return messages.filter((message) => hasHeard(message, characterId));
}

/** What a character's steps read: their own memory. */
export function listOwnVersions(versions: readonly MemoryVersion[], characterId: string): MemoryVersion[] {
  return versions.filter((version) => version.characterId === characterId);
}

/** The characters who said something in the story, in the order they first did. */
export function listSpeakers(messages: readonly Message[]): string[] {
  return [...new Set(messages.map(({ author }) => author))].filter((author) => author !== USER);
}

/** A character's replies, oldest first. */
export function listReplies(messages: readonly Message[], characterId: string): Message[] {
  const heard = listHeard(messages, characterId);
  const firstOfOthers = heard.findIndex(({ author }) => author !== characterId);
  return firstOfOthers < 0 ? [] : heard.slice(firstOfOthers + 1).filter(({ author }) => author === characterId);
}

/** The latest message a reflection finished after, or `undefined` when none has; the versions are one character's. */
export function findReflectedThrough(versions: readonly MemoryVersion[]): string | undefined {
  let latest: string | undefined;
  for (const version of versions) {
    if (
      version.source === "reflect" &&
      version.entryId === SINGLE_ENTRY_IDS.emotions &&
      version.entry.kind === "emotions" &&
      (latest === undefined || version.afterMessageId > latest)
    ) {
      latest = version.afterMessageId;
    }
  }
  return latest;
}

/**
 * The latest message a character's scene accounts for, as the user or a reflection left it, or "" with none: a
 * reflection that finds the scene unchanged does not write it again.
 */
export function findSceneThrough(versions: readonly MemoryVersion[]): string {
  const written = foldMemory(versions).scene?.version.afterMessageId ?? "";
  const reflected = findReflectedThrough(versions) ?? "";
  return written > reflected ? written : reflected;
}

/** A character's replies no reflection has caught up with, oldest first, the order they must be reflected in. */
export function listUnreflectedReplies(
  messages: readonly Message[],
  versions: readonly MemoryVersion[],
  characterId: string,
): Message[] {
  const through = findReflectedThrough(listOwnVersions(versions, characterId));
  return listReplies(messages, characterId).filter(({ id }) => through === undefined || id > through);
}

/**
 * The messages a reflection reads as its exchange: of those a character heard, up to and with the last given,
 * everything after what they last reflected on, or after their reply before it.
 */
export function listExchange(
  heard: readonly Message[],
  characterId: string,
  reflectedThrough: string | undefined,
): Message[] {
  const last = heard.at(-1);
  const previousReply = listReplies(heard, characterId).findLast(({ id }) => id !== last?.id)?.id;
  const since = [previousReply, reflectedThrough].reduce((a, b) => (a === undefined || (b && b > a) ? b : a));
  return since === undefined ? [...heard] : heard.filter(({ id }) => id > since);
}
