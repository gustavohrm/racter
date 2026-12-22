import { createStore, StoreError } from "@codenhub/store";
import type { StoreDriver } from "@codenhub/store";
import { array, string } from "@codenhub/validation";

const NEXT_MODEL_KEY = "nextModelId";
const ModelIdSchema = string({ min: 1, max: 200 });
const FAVORITES_KEY = "favoriteModelIds";
/** More favorites than anybody keeps, and few enough to read at once. */
export const FAVORITES_MAX = 200;
const FavoritesSchema = array(ModelIdSchema, { max: FAVORITES_MAX });

/** What Racter remembers between visits that is not a story: docs/specs/stories.md#what-is-stored lists it. */
export interface Preferences {
  /**
   * The model the next new story starts with: the one the last story was created or switched to.
   *
   * @returns The model id, or `undefined` when none was chosen yet, or when what is stored is not a model id.
   */
  getNextModelId(): Promise<string | undefined>;
  /** Remembers the model the next new story starts with. Rejects with a `StoreError` when the browser refuses it. */
  setNextModelId(modelId: string): Promise<void>;
  /**
   * The models the user marked as favorites, which the model picker shows first.
   *
   * @returns Their ids in the order they were marked. Empty when none is, and when what is stored is not a list of ids.
   */
  getFavoriteModelIds(): Promise<string[]>;
  /** Replaces the favorites. Rejects with a `StoreError` when the browser refuses it, or there are too many. */
  setFavoriteModelIds(modelIds: readonly string[]): Promise<void>;
}

/**
 * Keeps the preferences on a driver, under `racter:preferences:`, with every value checked on read.
 *
 * @remarks
 * A preference is never worth stopping for: a value that fails its check, or a storage that cannot be read,
 * reads as not chosen yet, and the next write replaces it.
 */
export function createPreferences({ driver }: { driver: StoreDriver }): Preferences {
  const store = createStore({ driver, prefix: "racter:preferences:", schema: ModelIdSchema });
  const lists = createStore({ driver, prefix: "racter:preferences:", schema: FavoritesSchema });

  return {
    async getNextModelId() {
      try {
        return await store.get(NEXT_MODEL_KEY);
      } catch (error) {
        if (error instanceof StoreError) {
          return undefined;
        }
        throw error;
      }
    },
    async setNextModelId(modelId) {
      await store.set(NEXT_MODEL_KEY, modelId);
    },
    async getFavoriteModelIds() {
      try {
        return (await lists.get(FAVORITES_KEY)) ?? [];
      } catch (error) {
        if (error instanceof StoreError) {
          return [];
        }
        throw error;
      }
    },
    async setFavoriteModelIds(modelIds) {
      await lists.set(FAVORITES_KEY, [...modelIds]);
    },
  };
}
