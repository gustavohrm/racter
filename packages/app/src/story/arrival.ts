import type { Storage } from "../storage";
import type { BranchRef } from "../stories/schema";
import type { PastSearch } from "./past-panel";
import type { Place, WayBack } from "./reading-place";

/** What a branch does as it opens, which the screen that sent the player there asked for. */
export interface Arrival {
  /** Has the characters answer the player's message it ends on. */
  isAnswerDue?: boolean;
  /** Keeps the list of branches in view, for somebody looking from one to the next. */
  isListOpen?: boolean;
  /** What was being looked for in the past, and whether that stays in view. */
  past?: PastSearch;
  isPastOpen?: boolean;
  /** A message to take the reader to. */
  messageId?: string;
  /** Where the reader had been reading in this branch. */
  place?: Place;
  /** Where they came from, to go back to. */
  wayBack?: WayBack;
}

/*
 * Kept in the page and not in the address, whose state outlives a reload: opening the page again would then send a
 * request nobody asked for.
 */
const arrivals = new WeakMap<Storage, Map<string, Arrival>>();

const keyOf = ({ storyId, branchId }: BranchRef) => `${storyId}:${branchId}`;

export function leaveArrival(storage: Storage, branch: BranchRef, arrival: Arrival): void {
  const waiting = arrivals.get(storage) ?? new Map<string, Arrival>();
  arrivals.set(storage, waiting);
  waiting.set(keyOf(branch), arrival);
}

export function readArrival(storage: Storage, branch: BranchRef): Arrival {
  return arrivals.get(storage)?.get(keyOf(branch)) ?? {};
}

export function clearArrival(storage: Storage, branch: BranchRef): void {
  arrivals.get(storage)?.delete(keyOf(branch));
}
