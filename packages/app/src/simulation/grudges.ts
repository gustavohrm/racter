import type { IdSource } from "../ids";
import { GRUDGE_DEPTHS, type MemoryEntryOf } from "../memory/schema";
import { FORGIVEN_GRUDGES_SHOWN, MAX_ENTRIES_SHOWN } from "./constants";
import { findPerson, isSameName, type StoryCast } from "./people";
import { cleanRef, grudgeRef } from "./refs";
import { GRUDGE_NEW_TEXT_MAX, type GrudgeChange, type GrudgeMove } from "./schemas";
import { clip } from "./tools";

export type { GrudgeMove } from "./schemas";

/*
 * How a grudge starts and moves, as docs/specs/simulation.md#grudges describes. A model proposes changes; the
 * rules here decide which of them happen, so what an appraisal says and what memory keeps never disagree.
 */

type Grudge = MemoryEntryOf<"grudge">;

/** A grudge as memory holds it. */
export interface HeldGrudge {
  entryId: string;
  entry: Grudge;
}

/** A known grudge's text, as a move of it repeats it for the details panel, is cut to this many characters. */
const MOVED_TEXT = 200;
const STORED_EPISODES = 200;

/** The grudges the character has not let go of, the latest ones, which go with every reply. */
export function listHeldGrudges({ grudges }: { grudges: readonly HeldGrudge[] }): HeldGrudge[] {
  return grudges.filter(({ entry }) => entry.status !== "forgiven").slice(-MAX_ENTRIES_SHOWN);
}

/** The held grudges, then the latest forgiven ones, for the steps that can open one again. */
export function listKnownGrudges(memory: { grudges: readonly HeldGrudge[] }): HeldGrudge[] {
  const forgiven = memory.grudges.filter(({ entry }) => entry.status === "forgiven");
  return [...listHeldGrudges(memory), ...forgiven.slice(-FORGIVEN_GRUDGES_SHOWN)];
}

/** Where a grudge goes when `asked` is asked for: one stage at most, or nowhere. */
function moveOne({ status, depth }: Grudge, asked: Grudge["status"]): Pick<Grudge, "status" | "depth"> | undefined {
  if (asked === status) {
    return undefined;
  }
  if (asked === "open") {
    const deeper = GRUDGE_DEPTHS[Math.min(GRUDGE_DEPTHS.indexOf(depth) + 1, GRUDGE_DEPTHS.length - 1)]!;
    return { status: "open", depth: status === "forgiven" ? deeper : depth };
  }
  if (status === "forgiven") {
    return undefined;
  }
  return { status: status === "open" ? "softened" : "forgiven", depth };
}

/**
 * Turns the changes a model proposes into the moves that happen.
 *
 * @remarks
 * A known grudge moves once, one stage at most, and keeps what it says. A change without a reference that tells
 * a known grudge again is that grudge, not a second one. A new grudge starts open, against somebody else in the
 * story; the first `limit` new ones are kept. A reference `known` does not have is dropped.
 */
export function resolveGrudges(
  cast: StoryCast,
  {
    known,
    changes,
    limit,
    ids,
  }: { known: readonly HeldGrudge[]; changes: readonly GrudgeChange[]; limit: number; ids: IdSource },
): GrudgeMove[] {
  const moves: GrudgeMove[] = [];
  let added = 0;
  for (const change of changes) {
    const ref = cleanRef(change.ref);
    const text = change.text.trim();
    const person = findPerson(cast, change.person);
    const existing = ref
      ? known.find((_, index) => grudgeRef(index) === ref)
      : known.find(({ entry }) => entry.person === person && isSameName(entry.text, text));
    if (existing) {
      const moved = moveOne(existing.entry, ref ? change.status : "open");
      if (moved && !moves.some(({ id }) => id === existing.entryId)) {
        const { entry } = existing;
        moves.push({
          id: existing.entryId,
          isNew: false,
          person: entry.person,
          text: clip(entry.text, MOVED_TEXT),
          mends: clip(entry.mends, MOVED_TEXT),
          ...moved,
        });
      }
      continue;
    }
    if (ref || !text || !person || person === cast.character.id || added >= limit) {
      continue;
    }
    added++;
    moves.push({
      id: ids(),
      isNew: true,
      person,
      text: clip(text, GRUDGE_NEW_TEXT_MAX),
      depth: change.depth,
      mends: clip(change.mends.trim(), GRUDGE_NEW_TEXT_MAX),
      status: "open",
    });
  }
  return moves;
}

/**
 * What a reply's moves change in memory: the grudges they start and move, and no other.
 *
 * @remarks
 * A move is worked out again from how the grudge stands now, which an edit earlier in the story may have
 * changed since the reply. `episodeId` goes behind a grudge that starts or opens again.
 *
 * @returns The changed grudges, or `undefined` when one that moves is not in `known`, and the moves therefore
 * say nothing about the story as it now is.
 */
export function applyGrudgeMoves(
  known: readonly HeldGrudge[],
  moves: readonly GrudgeMove[],
  episodeId: string | undefined,
): HeldGrudge[] | undefined {
  const behind = episodeId ? [episodeId] : [];
  const changed: HeldGrudge[] = [];
  for (const { id, isNew, person, text, depth, mends, status } of moves) {
    if (isNew) {
      changed.push({
        entryId: id,
        entry: { kind: "grudge", person, text, episodeIds: behind, depth, mends, status },
      });
      continue;
    }
    const entry = known.find(({ entryId }) => entryId === id)?.entry;
    if (!entry) {
      return undefined;
    }
    const moved = moveOne(entry, status);
    if (moved) {
      const episodeIds = moved.status === "open" ? [...entry.episodeIds, ...behind] : entry.episodeIds;
      changed.push({ entryId: id, entry: { ...entry, ...moved, episodeIds: episodeIds.slice(-STORED_EPISODES) } });
    }
  }
  return changed;
}
