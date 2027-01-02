import { listActive } from "../stories/cast";
import { isInForce } from "../stories/directions";
import { DIRECTIONS_MAX, hasHeard, type CastMember, type Direction, type Message, type Story } from "../stories/schema";

/*
 * What a new branch starts with, as docs/specs/branches.md#branches sets it: its parent's settings as they are
 * now, without who joined after the split, and with the Notes for one reply that were used up after it.
 */

/** Where a branch splits off. */
export interface SplitLines {
  /** The line of the branch it is made from. */
  from: readonly Message[];
  /** What the new branch shares, up to its split. */
  shared: readonly Message[];
  /** Whoever says the first thing in it, when that is known already, and so is there. */
  author?: string | undefined;
}

/** Whether a member was in the story at the split, or `undefined` when nothing stored says so. */
function wasPresent({ characterId, joinedAfterId }: CastMember, lines: SplitLines): boolean | undefined {
  const { from, shared, author } = lines;
  const split = shared.at(-1);
  if (characterId === author || split?.id === from.at(-1)?.id) {
    return true;
  }
  if (joinedAfterId !== undefined) {
    return joinedAfterId === null || joinedAfterId <= (split?.id ?? "");
  }
  return shared.some((message) => hasHeard(message, characterId)) || undefined;
}

/** The members nobody can tell were there at the split, for the player to say, when it is not plain. */
export function listUnsure(cast: readonly CastMember[], lines: SplitLines): string[] {
  return cast.length === 1
    ? []
    : cast.filter((member) => wasPresent(member, lines) === undefined).map(({ characterId }) => characterId);
}

/** The cast at the split. It keeps somebody who answers, and everyone when nobody at all would be left. */
function castAtSplit(cast: readonly CastMember[], isThere: (member: CastMember) => boolean): CastMember[] {
  const there = cast.filter(isThere);
  if (there.length === 0) {
    return [...cast];
  }
  return listActive(there).length > 0 ? there : there.map(({ isSetAside: _, ...member }) => member);
}

/** The Notes for one reply that what the branch leaves behind used up, without those what it keeps used as well. */
function listUsedAfter({ from, shared }: SplitLines): Direction[] {
  const kept = new Set(shared.map(({ id }) => id));
  const usedIn = (messages: readonly Message[]) => messages.flatMap(({ usedDirections = [] }) => usedDirections);
  const before = new Set(usedIn(shared).map(({ id }) => id));
  return usedIn(from.filter(({ id }) => !kept.has(id))).filter(({ id }) => !before.has(id));
}

/**
 * The story as a new branch tells it at its split.
 *
 * @param present - Of the members {@link listUnsure} names, those who were there, and whoever else surely was.
 */
export function settingsAtSplit(story: Story, lines: SplitLines, present: readonly string[]): Story {
  const cast = castAtSplit(
    story.cast,
    (member) => wasPresent(member, lines) ?? (story.cast.length === 1 || present.includes(member.characterId)),
  );
  const isForCast = ({ characterId }: Direction) =>
    characterId === undefined || cast.some((member) => member.characterId === characterId);
  const own = (story.directions ?? []).filter(isForCast);
  const room = DIRECTIONS_MAX - own.filter(isInForce).length;
  const again = new Map(
    listUsedAfter(lines)
      .filter((used) => isForCast(used) && own.every(({ id }) => id !== used.id))
      .map((used) => [used.id, used]),
  );
  const directions = [...own, ...[...again.values()].slice(0, room)];
  const settings: Story = { ...story, cast, directions };
  if (directions.length === 0) {
    delete settings.directions;
  }
  return settings;
}
