/*
 * The engine's state for each story, or branch of one, in play: kept while anything holds it, such as an operation, a waiting lock,
 * a background reflection, or a listener, and dropped once the last lets go, so a session that opens many stories
 * keeps only those in use. Everything that uses a story holds it for as long as it does, so two holders always
 * share one state, and with it one lock.
 */

export interface StoryStates<TSubject, T> {
  /** The subject's state, created when it has none; the caller holds it until it calls `leave` once. */
  enter(subject: TSubject): T;
  /** Lets go of one hold; the state is dropped when it was the last. */
  leave(subject: TSubject): void;
  /** The subject's state, if anything holds it, without holding it. */
  peek(subject: TSubject): T | undefined;
  /** How many have a state. */
  readonly size: number;
}

/** @param keyOf - Tells one story, or branch, from another. */
export function createStoryStates<TSubject, T>(
  create: (subject: TSubject) => T,
  keyOf: (subject: TSubject) => string,
): StoryStates<TSubject, T> {
  const held = new Map<string, { state: T; holders: number }>();
  return {
    enter(subject) {
      const key = keyOf(subject);
      let entry = held.get(key);
      if (!entry) {
        entry = { state: create(subject), holders: 0 };
        held.set(key, entry);
      }
      entry.holders++;
      return entry.state;
    },
    leave(subject) {
      const key = keyOf(subject);
      const entry = held.get(key);
      if (!entry) {
        return;
      }
      entry.holders--;
      if (entry.holders <= 0) {
        held.delete(key);
      }
    },
    peek(subject) {
      return held.get(keyOf(subject))?.state;
    },
    get size() {
      return held.size;
    },
  };
}
