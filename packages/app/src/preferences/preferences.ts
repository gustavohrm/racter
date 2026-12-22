import { createStore, StoreError } from "@codenhub/store";
import type { StoreDriver } from "@codenhub/store";
import { boolean, string } from "@codenhub/validation";

const NEXT_MODEL_KEY = "nextModelId";
const ModelIdSchema = string({ min: 1, max: 200 });
const STORAGE_NOTICE_KEY = "storageNoticeDismissed";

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
   * Whether the user dismissed the notice a first story shows about where it is stored.
   *
   * @returns False until it is dismissed, and also when what is stored is not a yes.
   */
  isStorageNoticeDismissed(): Promise<boolean>;
  /** Remembers that the user dismissed the storage notice. Rejects with a `StoreError` when the browser refuses it. */
  dismissStorageNotice(): Promise<void>;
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
  const flags = createStore({ driver, prefix: "racter:preferences:", schema: boolean() });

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
    async isStorageNoticeDismissed() {
      try {
        return (await flags.get(STORAGE_NOTICE_KEY)) === true;
      } catch (error) {
        if (error instanceof StoreError) {
          return false;
        }
        throw error;
      }
    },
    async dismissStorageNotice() {
      await flags.set(STORAGE_NOTICE_KEY, true);
    },
  };
}
