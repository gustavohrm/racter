import { isPinInForce } from "./pins";
import type { MemoryVersion } from "./schema";

/*
 * The order memory versions count in: by where in the story each belongs, which is the message it was written
 * after, and not by when it was written. At one message, what a reflection worked out comes before what the user
 * corrected, and only between equals does the order they were written in decide.
 *
 * What the user pinned is theirs alone to change, so a reflection's version that would replace it does not count.
 *
 * When each was written says something else once a story has branches: playing one branch can have a reply that
 * another shares reflected on long after the other went on, and that must not undo what happened there since.
 */

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Tells an entry from every other in the story. */
export function entryKey({ characterId, entryId }: MemoryVersion): string {
  return `${characterId}:${entryId}`;
}

/**
 * Where each version belongs.
 *
 * Before branches, versions counted in the order they were written, and a value was brought back by writing it
 * again after the same message. So a version that only repeats an earlier one of its entry belongs as late as
 * the latest written before it.
 */
function findPlaces(versions: readonly MemoryVersion[]): Map<MemoryVersion, string> {
  const places = new Map<MemoryVersion, string>();
  const latest = new Map<string, string>();
  const seen = new Map<string, MemoryVersion[]>();
  for (const version of versions) {
    const { afterMessageId, source } = version;
    const entry = entryKey(version);
    const origin = `${entry}:${afterMessageId}:${source}`;
    const earlier = seen.get(origin) ?? [];
    const soFar = latest.get(entry) ?? "";
    const isRepeat = earlier.some((other) => JSON.stringify(other.entry) === JSON.stringify(version.entry));
    const place = isRepeat && soFar > afterMessageId ? soFar : afterMessageId;
    places.set(version, place);
    latest.set(entry, place > soFar ? place : soFar);
    seen.set(origin, [...earlier, version]);
  }
  return places;
}

/** Leaves out the reflections' versions that come after one the user pinned, until they unpin or delete it. */
function withoutOverruled(ordered: readonly MemoryVersion[]): MemoryVersion[] {
  const pinned = new Set<string>();
  return ordered.filter((version) => {
    const entry = entryKey(version);
    if (version.source === "reflect" && pinned.has(entry)) {
      return false;
    }
    if (isPinInForce(version)) {
      pinned.add(entry);
    } else {
      pinned.delete(entry);
    }
    return true;
  });
}

/** The versions that count, in order, the last of an entry being how it stands. Those given are not changed. */
export function orderVersions(versions: readonly MemoryVersion[]): MemoryVersion[] {
  const written = [...versions].sort((a, b) => compare(a.id, b.id));
  const places = findPlaces(written);
  // The sort keeps the order written between versions it finds equal.
  const ordered = written.sort(
    (a, b) => compare(places.get(a)!, places.get(b)!) || Number(a.source === "user") - Number(b.source === "user"),
  );
  return withoutOverruled(ordered);
}

/** How each entry stands: its latest version, which may be the one that deletes it. */
export function listLatest(versions: readonly MemoryVersion[]): MemoryVersion[] {
  return [...new Map(orderVersions(versions).map((version) => [entryKey(version), version])).values()];
}
