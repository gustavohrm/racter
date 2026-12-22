import type { ModelInfo } from "../ai/types";

/** A model with the text a search looks in, lowered once instead of on every keystroke. */
export interface SearchableModel {
  model: ModelInfo;
  haystack: string;
}

/** Prepares a model list for {@link searchModels}. */
export function indexModels(models: readonly ModelInfo[]): SearchableModel[] {
  return models.map((model) => ({ model, haystack: `${model.name} ${model.id}`.toLowerCase() }));
}

/**
 * The models whose name or id contains every word of the query, in the order the provider listed them.
 *
 * @param indexed - What {@link indexModels} returned.
 * @param query - Words separated by spaces, in any case. Empty or blank matches every model.
 */
export function searchModels(indexed: readonly SearchableModel[], query: string): ModelInfo[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return indexed.filter(({ haystack }) => words.every((word) => haystack.includes(word))).map(({ model }) => model);
}
