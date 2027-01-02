import type { MemoryEntry, MemoryEntryOf, MemoryVersion } from "./schema";

/*
 * What the user marked as never to be forgotten, as docs/specs/pinned-memories.md describes. The pin is part of the
 * entry, so pinning, editing, and unpinning are versions of it like any other.
 */

/** How many a character can have in a branch: each goes with every reply they give, and is paid for with it. */
export const PINS_MAX = 20;

/** The kinds of entry that can be pinned. */
export type PinnableEntry = MemoryEntryOf<"episode" | "fact">;

export function isPinnable(entry: MemoryEntry): entry is PinnableEntry {
  return entry.kind === "episode" || entry.kind === "fact";
}

export function isPinned(entry: MemoryEntry): entry is PinnableEntry {
  return isPinnable(entry) && entry.isPinned === true;
}

/** Whether the version pins its entry, rather than deleting one that was pinned. */
export function isPinInForce({ entry, isDeleted }: MemoryVersion): boolean {
  return isPinned(entry) && !isDeleted;
}

/** The entry, pinned or not, with everything else as it was. */
export function withPin<T extends PinnableEntry>(entry: T, pinned: boolean): T {
  if (pinned) {
    return { ...entry, isPinned: true };
  }
  const unpinned = { ...entry };
  delete unpinned.isPinned;
  return unpinned;
}
