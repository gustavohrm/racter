import type { MemoryVersion } from "./schema";

/*
 * The order memory versions count in: by where in the story each belongs, which is the message it was written
 * after, and not by when it was written. At one message, what a reflection worked out comes before what the user
 * corrected, and only between equals does the order they were written in decide.
 *
 * When each was written says something else once a story has branches: playing one branch can have a reply that
 * another shares reflected on long after the other went on, and that must not undo what happened there since.
 */

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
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
    const { characterId, entryId, afterMessageId, source } = version;
    const entry = `${characterId}:${entryId}`;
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

/** The versions in the order they count, the last of an entry being how it stands. Those given are not changed. */
export function orderVersions(versions: readonly MemoryVersion[]): MemoryVersion[] {
  const written = [...versions].sort((a, b) => compare(a.id, b.id));
  const places = findPlaces(written);
  // The sort keeps the order written between versions it finds equal.
  return written.sort(
    (a, b) => compare(places.get(a)!, places.get(b)!) || Number(a.source === "user") - Number(b.source === "user"),
  );
}
