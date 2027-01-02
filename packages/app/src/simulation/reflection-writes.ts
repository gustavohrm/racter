import type { IdSource } from "../ids";
import { orderVersions } from "../memory/order";
import { SINGLE_ENTRY_IDS, type MemoryVersion } from "../memory/schema";
import { foldMemory, listPins, type Pin } from "./fold";

/*
 * What a reflection reads and how its versions are written, as docs/specs/simulation.md#memory describes, with
 * storage that adds versions and has no transactions.
 *
 * - A reflection reads memory as it stood at its reply: the versions written before it, and the user's
 *   corrections written after it. A correction made after a later message belongs to that later point, so a
 *   catch-up that reflects an older reply never reads it.
 * - A correction the user made after the reply outlasts the reflection with nothing done about it: memory counts
 *   by the message it was written after, as ../memory/order.ts describes, and a correction there comes last.
 * - What an earlier attempt at the same reflection wrote before it was cut short is replaced: an entry the new
 *   attempt does not write again is returned to what it was without that attempt, or deleted when it had not
 *   existed, by a version written after the reply.
 * - The emotional state goes in a write of its own, after the rest: it marks the reply reflected, as
 *   ./replies.ts reads it, so it is stored only once the rest is.
 */

/**
 * The versions a reflection of the reply reads: memory as it stood at that reply, without what the user corrected
 * right after it once `sharedSince`, a branch that shares it, had split off.
 */
export function memoryAtReply(
  versions: readonly MemoryVersion[],
  replyId: string,
  sharedSince?: string,
): MemoryVersion[] {
  return versions.filter(
    ({ id, afterMessageId, source }) =>
      afterMessageId < replyId ||
      (afterMessageId === replyId && source === "user" && (sharedSince === undefined || id < sharedSince)),
  );
}

/**
 * What a reflection of the reply must not write again: what the user has pinned since they knew it then, which is
 * from the place of the pin or from that of a message it came from. Memory done again after a change to an earlier
 * message would otherwise hold a second copy of it. `sharedSince` is as for {@link memoryAtReply}.
 */
export function pinsAtReply(versions: readonly MemoryVersion[], replyId: string, sharedSince?: string): Pin[] {
  const own = versions.filter(
    ({ id, afterMessageId }) => sharedSince === undefined || id < sharedSince || afterMessageId < replyId,
  );
  return listPins(foldMemory(own)).filter(
    ({ entry, version }) => version.afterMessageId <= replyId || entry.messageIds?.some((id) => id <= replyId),
  );
}

export interface ReflectionWritesInput {
  /** The character's own versions, as they stand now. */
  versions: readonly MemoryVersion[];
  replyId: string;
  /** What the reflection worked out, the emotional state among them. */
  written: readonly MemoryVersion[];
  ids: IdSource;
  now: () => number;
}

function latestByEntry(versions: readonly MemoryVersion[]): Map<string, MemoryVersion> {
  return new Map(orderVersions(versions).map((version) => [version.entryId, version]));
}

/** The writes a reflection makes, in order; each is one call to storage. */
export function planReflectionWrites({
  versions,
  replyId,
  written,
  ids,
  now,
}: ReflectionWritesInput): MemoryVersion[][] {
  const isEarlierAttempt = ({ source, afterMessageId }: MemoryVersion) =>
    source === "reflect" && afterMessageId >= replyId;
  const withoutEarlierAttempts = latestByEntry(versions.filter((version) => !isEarlierAttempt(version)));

  const marker = written.filter(({ entryId }) => entryId === SINGLE_ENTRY_IDS.emotions);
  const rest = written.filter(({ entryId }) => entryId !== SINGLE_ENTRY_IDS.emotions);
  const rewritten = new Set(written.map(({ entryId }) => entryId));
  const replaced: MemoryVersion[] = [];
  for (const [entryId, latest] of latestByEntry(versions)) {
    if (!isEarlierAttempt(latest) || rewritten.has(entryId)) {
      continue;
    }
    const before = withoutEarlierAttempts.get(entryId);
    const restored: MemoryVersion = {
      ...(before ?? { ...latest, isDeleted: true }),
      id: ids(),
      afterMessageId: replyId,
      source: "reflect",
      createdAt: now(),
    };
    if (!before) {
      delete restored.embedding;
    }
    replaced.push(restored);
  }
  return [[...rest, ...replaced], marker].filter((batch) => batch.length > 0);
}
