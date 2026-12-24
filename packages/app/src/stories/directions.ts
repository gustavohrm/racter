import { DIRECTION_EARLIER_MAX, DIRECTIONS_ENDED_MAX, type Direction, type EarlierDirection } from "./schema";

/*
 * How a story's directions change, as docs/specs/stories.md#directions sets it: a new text replaces the old one,
 * unless the user keeps the old one as no longer true, and one that is removed goes, or is kept the same way.
 */

/** A direction that says something now, rather than only what it said before. */
export type DirectionInForce = Direction & { text: string };

export function isInForce(direction: Direction): direction is DirectionInForce {
  return direction.text !== undefined;
}

/** The directions a character plays by, those that are over among them. */
export function listDirectionsFor(directions: readonly Direction[] | undefined, characterId: string): Direction[] {
  return (directions ?? []).filter((direction) => (direction.characterId ?? characterId) === characterId);
}

export function addDirection(directions: readonly Direction[] | undefined, added: DirectionInForce): Direction[] {
  return [...(directions ?? []), { ...added, text: added.text.trim() }];
}

/** A direction's earlier versions with what it says now among them, as true until `keptAt`. */
function keepText({ text, earlier = [] }: Direction, keptAt: number): EarlierDirection[] {
  return text === undefined ? earlier : [...earlier, { text, until: keptAt }].slice(-DIRECTION_EARLIER_MAX);
}

/** Gives a direction a new text and new people; with `keptAt`, the time now, it keeps the old text as it was. */
export function changeDirection(
  directions: readonly Direction[] | undefined,
  change: { id: string; text: string; characterId: string | undefined; keptAt?: number },
): Direction[] {
  const text = change.text.trim();
  return (directions ?? []).map((direction) => {
    if (direction.id !== change.id) {
      return direction;
    }
    const { id, isOnce, earlier } = direction;
    const { characterId, keptAt } = change;
    const before = keptAt === undefined || text === direction.text ? earlier : keepText(direction, keptAt);
    return {
      id,
      text,
      ...(characterId === undefined ? {} : { characterId }),
      ...(isOnce === undefined ? {} : { isOnce }),
      ...(before === undefined ? {} : { earlier: before }),
    };
  });
}

function endedAt({ earlier }: Direction): number {
  return earlier?.at(-1)?.until ?? 0;
}

/** Removes a direction; with `keptAt`, the time now, what it said stays as no longer true. */
export function removeDirection(
  directions: readonly Direction[] | undefined,
  { id, keptAt }: { id: string; keptAt?: number },
): Direction[] {
  if (keptAt === undefined) {
    return (directions ?? []).filter((direction) => direction.id !== id);
  }
  const next = (directions ?? []).map((direction) => {
    if (direction.id !== id) {
      return direction;
    }
    const { characterId } = direction;
    return { id, ...(characterId === undefined ? {} : { characterId }), earlier: keepText(direction, keptAt) };
  });
  const dropped = next
    .filter((direction) => !isInForce(direction))
    .sort((a, b) => endedAt(b) - endedAt(a))
    .slice(DIRECTIONS_ENDED_MAX);
  return next.filter((direction) => !dropped.includes(direction));
}

/** Deletes an earlier version of a direction, and the direction with it when it is over and that was all of it. */
export function deleteEarlier(
  directions: readonly Direction[] | undefined,
  { id, version }: { id: string; version: EarlierDirection },
): Direction[] {
  return (directions ?? []).flatMap((direction) => {
    if (direction.id !== id) {
      return [direction];
    }
    const { earlier = [], ...rest } = direction;
    const left = earlier.filter(({ text, until }) => text !== version.text || until !== version.until);
    return left.length ? [{ ...rest, earlier: left }] : isInForce(rest) ? [rest] : [];
  });
}
