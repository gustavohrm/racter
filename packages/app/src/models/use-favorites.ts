import { useEffect, useState } from "react";

import { useServices } from "../services";

/**
 * The models marked as favorites.
 *
 * @returns Their ids, `undefined` until they are read, and a function that marks a model or takes the mark off.
 */
export function useFavorites(): [readonly string[] | undefined, (modelId: string) => void] {
  const { preferences } = useServices();
  const [ids, setIds] = useState<readonly string[] | undefined>(undefined);

  useEffect(() => {
    let isCurrent = true;
    void (async () => {
      const stored = await preferences.getFavoriteModelIds();
      if (isCurrent) {
        setIds(stored);
      }
    })();
    return () => {
      isCurrent = false;
    };
  }, [preferences]);

  function toggle(modelId: string) {
    const current = ids ?? [];
    const next = current.includes(modelId) ? current.filter((id) => id !== modelId) : [...current, modelId];
    setIds(next);
    void (async () => {
      try {
        await preferences.setFavoriteModelIds(next);
      } catch {
        // The mark stays for this visit. Losing it later is a nuisance, and nothing to stop a story for.
      }
    })();
  }

  return [ids, toggle];
}
