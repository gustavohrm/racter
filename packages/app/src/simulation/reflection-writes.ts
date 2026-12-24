import type { IdSource } from "../ids";
import { SINGLE_ENTRY_IDS, type MemoryVersion } from "../memory/schema";

/*
 * What a reflection reads and how its versions are written, as docs/specs/simulation.md#memory describes, with
 * storage that adds versions and has no transactions.
 *
 * - A reflection reads memory as it stood at its reply: the versions written before it, and the user's
 *   corrections written after it. A correction made after a later message belongs to that later point, so a
 *   catch-up that reflects an older reply never reads it.
 * - A correction the user made after the reply outlasts the reflection: the reflection writes nothing for an
 *   entry the user corrected since, and a corrected emotional state is written again after the reflection's
 *   own, which it must write to mark the reply reflected.
 * - What an earlier attempt at the same reflection wrote before it was cut short is replaced: an entry the new
 *   attempt does not write again is returned to what it was without that attempt, or deleted when it had not
 *   existed.
 * - The scene is the story's, so two characters' reflections write it. One of a later reply knows how things
 *   stand now, so a reflection that finishes after it leaves the scene as it is.
 * - The emotional state goes in a write of its own, after the rest: it marks the reply reflected, as
 *   ./replies.ts reads it, so it is stored only once the rest is.
 */

/** The versions a reflection of the reply reads: memory as it stood at that reply. */
export function memoryAtReply(versions: readonly MemoryVersion[], replyId: string): MemoryVersion[] {
  return versions.filter(
    ({ afterMessageId, source }) => afterMessageId < replyId || (afterMessageId === replyId && source === "user"),
  );
}

export interface ReflectionWritesInput {
  /** The character's own versions and the scene's, as they stand now. */
  versions: readonly MemoryVersion[];
  replyId: string;
  /** What the reflection worked out, the emotional state among them. */
  written: readonly MemoryVersion[];
  ids: IdSource;
  now: () => number;
}

function latestByEntry(
  versions: readonly MemoryVersion[],
  include: (version: MemoryVersion) => boolean,
): Map<string, MemoryVersion> {
  const latest = new Map<string, MemoryVersion>();
  for (const version of versions) {
    const previous = latest.get(version.entryId);
    if (include(version) && (!previous || version.id > previous.id)) {
      latest.set(version.entryId, version);
    }
  }
  return latest;
}

/** The writes a reflection makes, in order; each is one call to storage. */
export function planReflectionWrites({
  versions,
  replyId,
  written,
  ids,
  now,
}: ReflectionWritesInput): MemoryVersion[][] {
  const isEarlierAttempt = ({ source, entryId, afterMessageId }: MemoryVersion) =>
    source === "reflect" &&
    (entryId === SINGLE_ENTRY_IDS.scene ? afterMessageId === replyId : afterMessageId >= replyId);
  const isSceneNewer = versions.some(
    ({ source, entryId, afterMessageId }) =>
      source === "reflect" && entryId === SINGLE_ENTRY_IDS.scene && afterMessageId > replyId,
  );
  const corrected = latestByEntry(
    versions,
    (version) => version.source === "user" && version.afterMessageId >= replyId,
  );
  const withoutEarlierAttempts = latestByEntry(versions, (version) => !isEarlierAttempt(version));
  const current = latestByEntry(versions, () => true);
  const copy = (version: MemoryVersion): MemoryVersion => ({ ...version, id: ids(), createdAt: now() });

  const marker = written.filter(({ entryId }) => entryId === SINGLE_ENTRY_IDS.emotions);
  const rest = written.filter(
    ({ entryId }) =>
      entryId !== SINGLE_ENTRY_IDS.emotions &&
      !corrected.has(entryId) &&
      !(isSceneNewer && entryId === SINGLE_ENTRY_IDS.scene),
  );
  const rewritten = new Set([...marker, ...rest].map(({ entryId }) => entryId));
  const replaced: MemoryVersion[] = [];
  for (const [entryId, latest] of current) {
    if (!isEarlierAttempt(latest) || rewritten.has(entryId)) {
      continue;
    }
    const before = withoutEarlierAttempts.get(entryId);
    if (before) {
      replaced.push(copy(before));
    } else {
      const deleted: MemoryVersion = { ...copy(latest), isDeleted: true };
      delete deleted.embedding;
      replaced.push(deleted);
    }
  }
  const correctedEmotions = corrected.get(SINGLE_ENTRY_IDS.emotions);
  return [[...rest, ...replaced], marker, correctedEmotions ? [copy(correctedEmotions)] : []].filter(
    (batch) => batch.length > 0,
  );
}
