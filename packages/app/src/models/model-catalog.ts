import type { ModelInfo, TextProvider } from "../ai/types";

/** The provider's models, loaded once per session. */
export interface ModelCatalog {
  /**
   * The provider's models.
   *
   * @remarks
   * The first call asks the provider and every later one answers from memory. A failed load is not kept, so
   * the next call asks again. Nothing is written to the browser: docs/specs/providers.md reads which
   * models exist and what they cost live, because a kept list would be wrong by next Tuesday.
   *
   * @throws The provider's `ProviderError`, as {@link TextProvider.listModels} does.
   */
  load(): Promise<ModelInfo[]>;
}

/** Wraps a provider's model list in a cache that lives as long as the page does. */
export function createModelCatalog(provider: TextProvider): ModelCatalog {
  let loading: Promise<ModelInfo[]> | undefined;

  async function ask(): Promise<ModelInfo[]> {
    const attempt = provider.listModels();
    loading = attempt;
    try {
      return await attempt;
    } catch (error) {
      // Only the attempt that failed is forgotten: a newer one that is already running stays.
      if (loading === attempt) {
        loading = undefined;
      }
      throw error;
    }
  }

  return {
    load() {
      return loading ?? ask();
    },
  };
}
