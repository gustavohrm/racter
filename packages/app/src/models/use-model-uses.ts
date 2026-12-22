import { useCallback } from "react";

import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import type { Resource } from "../services/use-resource";
import type { ModelUse } from "../stories/schema";

/** Everything the models did for this player, as `countUses` adds it up, and a function that reads it again. */
export function useModelUses(): [Resource<ModelUse[]>, () => void] {
  const { storage } = useServices();
  const load = useCallback(() => storage.uses.list(), [storage]);
  return useResource(load);
}
