import { useCallback } from "react";

import type { ModelInfo } from "../ai/types";
import { useServices } from "../services";

/** Why nothing can be written yet: no provider key, no model chosen, or one the provider no longer lists. */
export type MissingWriter = "key" | "model" | "gone";

/**
 * Finds the model that drafts: the one asked for, or the one the next new story starts with.
 *
 * @returns A function that gives the model or says what is missing. It rejects when the browser's storage or the
 * provider's model list cannot be read.
 */
export function useWriter(): (modelId?: string) => Promise<ModelInfo | MissingWriter> {
  const { storage, preferences, models } = useServices();
  return useCallback(
    async (modelId) => {
      if (!(await storage.keys.get("openrouter"))) {
        return "key";
      }
      const wanted = modelId ?? (await preferences.getNextModelId());
      if (!wanted) {
        return "model";
      }
      return (await models.load()).find(({ id }) => id === wanted) ?? "gone";
    },
    [storage, preferences, models],
  );
}
