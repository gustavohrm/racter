import { useCallback } from "react";

import type { ModelInfo } from "../ai/types";
import { useModelCatalog } from "../services";
import { useResource } from "../services/use-resource";
import type { Resource } from "../services/use-resource";

/**
 * The provider's models, loaded once per session.
 *
 * @returns The state of the load, and a function that loads again after a failure.
 */
export function useModels(): [Resource<ModelInfo[]>, () => void] {
  const catalog = useModelCatalog();
  const load = useCallback(() => catalog.load(), [catalog]);
  return useResource(load);
}
