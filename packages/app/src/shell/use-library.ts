import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useLocation } from "react-router";

import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import type { Character, Story } from "../stories/schema";

let version = 0;
const listeners = new Set<() => void>();

/** Tells the sidebar that a story or a character changed without the address changing, such as after a delete. */
export function noteLibraryChange(): void {
  version += 1;
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface Library {
  stories: Story[];
  characters: Character[];
}

/**
 * The stories, most recently played first, and the characters, for the parts of the frame that list them.
 *
 * @returns `undefined` until they are read. A read that fails also leaves it so: the screens say what failed.
 *
 * @remarks They are read again when the address changes, not while a story plays, so the list never reorders
 * under the pointer.
 */
export function useLibrary(): Library | undefined {
  const { storage } = useServices();
  const { pathname } = useLocation();
  const seen = useSyncExternalStore(subscribe, () => version);
  const load = useCallback(async (): Promise<Library> => {
    const [stories, characters] = await Promise.all([storage.stories.list(), storage.characters.list()]);
    return { stories, characters };
  }, [storage]);
  const [library, reload] = useResource(load);

  useEffect(reload, [pathname, seen, reload]);

  return library.status === "ready" ? library.value : undefined;
}
