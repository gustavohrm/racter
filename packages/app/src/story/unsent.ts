import type { Storage } from "../storage";

/*
 * What was typed in each story and not sent. The sidebar makes leaving a story one press, and coming back should
 * not cost the words. It lives as long as the page, beside the storage its stories are in: nothing typed and
 * unsent is stored.
 */
const drafts = new WeakMap<Storage, Map<string, string>>();

/** What was left unsent in a story, or nothing. */
export function readUnsent(storage: Storage, storyId: string): string {
  return drafts.get(storage)?.get(storyId) ?? "";
}

/** Keeps what is typed in a story and not sent yet. */
export function keepUnsent(storage: Storage, storyId: string, text: string): void {
  const kept = drafts.get(storage) ?? new Map<string, string>();
  drafts.set(storage, kept);
  if (text) {
    kept.set(storyId, text);
  } else {
    kept.delete(storyId);
  }
}
