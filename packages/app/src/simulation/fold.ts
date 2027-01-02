import { orderVersions } from "../memory/order";
import { isPinned } from "../memory/pins";
import {
  SINGLE_ENTRY_IDS,
  type Embedding,
  type MemoryEntryOf,
  type MemoryKind,
  type MemoryVersion,
} from "../memory/schema";

/** One entry as it stands now: its latest version, and when it was first written. */
export interface CurrentEntry<TKind extends MemoryKind = MemoryKind> {
  entryId: string;
  entry: MemoryEntryOf<TKind>;
  /** The latest version, which a step reads. */
  version: MemoryVersion;
  /** The message the entry's first version was written after, which places it in the story. */
  firstAfterMessageId: string;
  /** Who wrote the first version: a reflection, or the user. */
  firstSource: MemoryVersion["source"];
}

/** A value a fact held before it changed. */
export interface EarlierValue {
  text: string;
  /** The message after which the next value replaced it. */
  untilMessageId: string;
  embedding: Embedding | undefined;
}

/**
 * A fact as it stands now, with the values it held before, oldest first: a value that a user's correction
 * replaced, or that a deletion removed, was never true and is not among them, nor is one equal to the current.
 */
export interface CurrentFact extends CurrentEntry<"fact"> {
  earlier: EarlierValue[];
}

/** A character's memory as every step reads it: the latest version of each entry, with deleted entries left out. */
export interface CurrentMemory {
  scene: CurrentEntry<"scene"> | undefined;
  summary: CurrentEntry<"summary"> | undefined;
  emotions: CurrentEntry<"emotions"> | undefined;
  /** Each list is in the order its entries were first written. */
  episodes: CurrentEntry<"episode">[];
  facts: CurrentFact[];
  beliefs: CurrentEntry<"belief">[];
  intentions: CurrentEntry<"intention">[];
  grudges: CurrentEntry<"grudge">[];
}

type SingleKind = keyof typeof SINGLE_ENTRY_IDS;

function isSingleKind(kind: MemoryKind): kind is SingleKind {
  return kind in SINGLE_ENTRY_IDS;
}

const SINGLE_IDS = new Set<string>(Object.values(SINGLE_ENTRY_IDS));

/**
 * Turns a character's memory versions into their current memory.
 *
 * @remarks
 * Each entry is read from its latest version, in the order ../memory/order.ts describes.
 * A latest version marked `isDeleted` removes its entry. A scene, summary, or emotional state counts only under
 * its fixed id in `SINGLE_ENTRY_IDS`, and no other kind may use one of those ids, so a version written by
 * something else cannot stand in for one. The versions given are not changed.
 *
 * @param versions - The character's versions, in any order.
 */
export function foldMemory(versions: readonly MemoryVersion[]): CurrentMemory {
  const latest = new Map<string, MemoryVersion>();
  const first = new Map<string, MemoryVersion>();
  const history = new Map<string, { value: Omit<EarlierValue, "untilMessageId">; earlier: EarlierValue[] }>();
  for (const version of orderVersions(versions)) {
    const { kind } = version.entry;
    const isFixedId = SINGLE_IDS.has(version.entryId);
    if (isSingleKind(kind) ? version.entryId !== SINGLE_ENTRY_IDS[kind] : isFixedId) {
      continue;
    }
    latest.set(version.entryId, version);
    trackFactHistory(history, version);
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
    grudges: [],
  };
  // A map keeps the order its keys were first set in, which is the order the entries were first written.
  for (const [entryId, version] of latest) {
    if (version.isDeleted) {
      continue;
    }
    const { afterMessageId: firstAfterMessageId, source: firstSource } = first.get(entryId)!;
    const current = { entryId, version, firstAfterMessageId, firstSource };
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
        memory.facts.push({
          ...current,
          entry,
          earlier: (history.get(entryId)?.earlier ?? []).filter(({ text }) => text !== entry.text),
        });
        break;
      case "belief":
        memory.beliefs.push({ ...current, entry });
        break;
      case "intention":
        memory.intentions.push({ ...current, entry });
        break;
      case "grudge":
        memory.grudges.push({ ...current, entry });
        break;
    }
  }
  return memory;
}

/** Records what a fact held before this version changed it, as `CurrentFact` describes. */
function trackFactHistory(
  history: Map<string, { value: Omit<EarlierValue, "untilMessageId">; earlier: EarlierValue[] }>,
  version: MemoryVersion,
): void {
  const { entryId, entry } = version;
  const known = history.get(entryId);
  if (version.isDeleted || entry.kind !== "fact") {
    history.delete(entryId);
    return;
  }
  if (!known) {
    history.set(entryId, { value: { text: entry.text, embedding: version.embedding }, earlier: [] });
    return;
  }
  if (known.value.text === entry.text) {
    known.value.embedding = version.embedding ?? known.value.embedding;
    return;
  }
  if (version.source !== "user") {
    known.earlier.push({ ...known.value, untilMessageId: version.afterMessageId });
  }
  known.value = { text: entry.text, embedding: version.embedding };
}

export type Pin = CurrentFact | CurrentEntry<"episode">;

/** What the user pinned, which goes with every reply: the facts, then the episodes. */
export function listPins(memory: CurrentMemory): Pin[] {
  return [...memory.facts, ...memory.episodes].filter(({ entry }) => isPinned(entry));
}

/** The entries Recall searches: episodes, facts, and beliefs. */
export type SearchableEntry = CurrentEntry<"episode"> | CurrentFact | CurrentEntry<"belief">;

/** Every entry Recall searches: the episodes, then the facts, then the beliefs. */
export function listSearchableEntries(memory: CurrentMemory): SearchableEntry[] {
  return [...memory.episodes, ...memory.facts, ...memory.beliefs];
}
