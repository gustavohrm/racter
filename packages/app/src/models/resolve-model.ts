import { ProviderError } from "../ai/types";
import type { ModelInfo, ProviderId } from "../ai/types";
import type { ModelCatalog } from "./model-catalog";

/**
 * Finds the model a story plays on in the provider's cached model list, for the story engine, so the engine
 * and the model picker share one `listModels` request instead of asking twice.
 *
 * @param catalog - The session's model list.
 * @param provider - The provider the list comes from, named on the failure.
 * @returns A function that gives the model, or rejects with a {@link ProviderError} of kind `invalid-request`
 * when the provider lists no such model. A failed load rejects with the catalog's own error.
 */
export function createModelResolver(
  catalog: ModelCatalog,
  provider: ProviderId,
): (modelId: string, signal: AbortSignal | undefined) => Promise<ModelInfo> {
  return async (modelId, signal) => {
    signal?.throwIfAborted();
    const model = (await catalog.load()).find(({ id }) => id === modelId);
    if (!model) {
      throw new ProviderError({ provider, kind: "invalid-request" });
    }
    return model;
  };
}
