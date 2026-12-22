import { SINGLE_ENTRY_IDS, type MemoryEntryOf, type MemoryKind, type MemoryVersion } from "../memory/schema";

/** One entry as it stands now: its latest version, and when it was first written. */
export interface CurrentEntry<TKind extends MemoryKind = MemoryKind> {
  entryId: string;
  entry: MemoryEntryOf<TKind>;
  /** The latest version, which a step reads. */
  version: MemoryVersion;
  /** The message the entry's first version was written after, which places it in the story. */
  firstAfterMessageId: string;
}

/** A story's memory as every step reads it: the latest version of each entry, with deleted entries left out. */
export interface CurrentMemory {
  scene: CurrentEntry<"scene"> | undefined;
  summary: CurrentEntry<"summary"> | undefined;
  emotions: CurrentEntry<"emotions"> | undefined;
  /** Each list is in the order its entries were first written. */
  episodes: CurrentEntry<"episode">[];
  facts: CurrentEntry<"fact">[];
  beliefs: CurrentEntry<"belief">[];
  intentions: CurrentEntry<"intention">[];
}

type SingleKind = keyof typeof SINGLE_ENTRY_IDS;

function isSingleKind(kind: MemoryKind): kind is SingleKind {
  return kind in SINGLE_ENTRY_IDS;
}

const SINGLE_IDS = new Set<string>(Object.values(SINGLE_ENTRY_IDS));

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Turns a story's memory versions into its current memory.
 *
 * @remarks
 * Each entry is read from its latest version, by version id, which sorts in the order versions were written.
 * A latest version marked `isDeleted` removes its entry. A scene, summary, or emotional state counts only under
 * its fixed id in `SINGLE_ENTRY_IDS`, and no other kind may use one of those ids, so a version written by
 * something else cannot stand in for one. The versions given are not changed.
 *
 * @param versions - The story's versions, in any order.
 */
export function foldMemory(versions: readonly MemoryVersion[]): CurrentMemory {
  const sorted = [...versions].sort((a, b) => compareIds(a.id, b.id));
  const latest = new Map<string, MemoryVersion>();
  const first = new Map<string, MemoryVersion>();
  for (const version of sorted) {
    const { kind } = version.entry;
    const isFixedId = SINGLE_IDS.has(version.entryId);
    if (isSingleKind(kind) ? version.entryId !== SINGLE_ENTRY_IDS[kind] : isFixedId) {
      continue;
    }
    latest.set(version.entryId, version);
    if (!first.has(version.entryId)) {
      first.set(version.entryId, version);
    }
  }

  const memory: CurrentMemory = {
    scene: undefined,
    summary: undefined,
    emotions: undefined,
    episodes: [],
    facts: [],
    beliefs: [],
    intentions: [],
  };
  const byFirstVersion = [...latest.entries()].sort(([a], [b]) => compareIds(first.get(a)!.id, first.get(b)!.id));
  for (const [entryId, version] of byFirstVersion) {
    if (version.isDeleted) {
      continue;
    }
    const current = { entryId, version, firstAfterMessageId: first.get(entryId)!.afterMessageId };
    const { entry } = version;
    switch (entry.kind) {
      case "scene":
        memory.scene = { ...current, entry };
        break;
      case "summary":
        memory.summary = { ...current, entry };
        break;
      case "emotions":
        memory.emotions = { ...current, entry };
        break;
      case "episode":
        memory.episodes.push({ ...current, entry });
        break;
      case "fact":
        memory.facts.push({ ...current, entry });
        break;
      case "belief":
        memory.beliefs.push({ ...current, entry });
        break;
      case "intention":
        memory.intentions.push({ ...current, entry });
        break;
    }
  }
  return memory;
}

/** The entries Recall searches: episodes, facts, and beliefs. */
export type SearchableEntry = CurrentEntry<"episode"> | CurrentEntry<"fact"> | CurrentEntry<"belief">;

/** Every entry Recall searches: the episodes, then the facts, then the beliefs. */
export function listSearchableEntries(memory: CurrentMemory): SearchableEntry[] {
  return [...memory.episodes, ...memory.facts, ...memory.beliefs];
}
