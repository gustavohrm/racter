/*
 * The engine's state for each story in play: kept while anything holds it, such as an operation, a waiting lock,
 * a background reflection, or a listener, and dropped once the last lets go, so a session that opens many stories
 * keeps only those in use. Everything that uses a story holds it for as long as it does, so two holders always
 * share one state, and with it one lock.
 */

export interface StoryStates<T> {
  /** The story's state, created when it has none; the caller holds it until it calls `leave` once. */
  enter(storyId: string): T;
  /** Lets go of one hold; the state is dropped when it was the last. */
  leave(storyId: string): void;
  /** The story's state, if anything holds it, without holding it. */
  peek(storyId: string): T | undefined;
  /** How many stories have a state. */
  readonly size: number;
}

export function createStoryStates<T>(create: (storyId: string) => T): StoryStates<T> {
  const held = new Map<string, { state: T; holders: number }>();
  return {
    enter(storyId) {
      let entry = held.get(storyId);
      if (!entry) {
        entry = { state: create(storyId), holders: 0 };
        held.set(storyId, entry);
      }
      entry.holders++;
      return entry.state;
    },
    leave(storyId) {
      const entry = held.get(storyId);
      if (!entry) {
        return;
      }
      entry.holders--;
      if (entry.holders <= 0) {
        held.delete(storyId);
      }
    },
    peek(storyId) {
      return held.get(storyId)?.state;
    },
    get size() {
      return held.size;
    },
  };
}
