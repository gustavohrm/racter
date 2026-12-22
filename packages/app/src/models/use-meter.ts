import { StoreError } from "@codenhub/store";

import type { TextProvider } from "../ai/types";
import type { IdSource } from "../ids";
import type { Storage } from "../storage/types";
import type { ModelUse, ModelUseKind } from "../stories/schema";

export interface UseMeterDependencies {
  provider: TextProvider;
  storage: Storage;
  ids: IdSource;
  now: () => number;
}

/** Adds up what a piece of work costs, and records it once. */
export interface UseMeter {
  /** The provider to do the work with: the same one, with every request counted. */
  provider: TextProvider;
  /** Records the work as done, with what it cost so far. */
  record(use: Pick<ModelUse, "id" | "kind" | "refusal">): Promise<void>;
  /** Records work that came to nothing, or whose result nobody counts, if it was charged for and not recorded yet. */
  settle(kind: ModelUseKind): Promise<void>;
}

/**
 * Meters one piece of work with a model. The record is a tally beside the work: one that cannot be written is
 * logged, by its code alone, and never fails what the player asked for.
 */
export function createUseMeter(
  { provider, storage, ids, now }: UseMeterDependencies,
  about: Pick<ModelUse, "modelId" | "storyId">,
): UseMeter {
  let cost: number | undefined;
  let isRecorded = false;
  const onCost = (dollars: number) => {
    cost = (cost ?? 0) + dollars;
  };
  const record: UseMeter["record"] = async (use) => {
    isRecorded = true;
    try {
      await storage.uses.put({ ...about, ...use, at: now(), ...(cost === undefined ? {} : { cost }) });
    } catch (error) {
      if (!(error instanceof StoreError)) {
        throw error;
      }
      console.warn("What the model did was not recorded", error.code);
    }
  };
  return {
    provider: {
      id: provider.id,
      checkKey: (key, signal) => provider.checkKey(key, signal),
      listModels: (signal) => provider.listModels(signal),
      streamText: (request) => provider.streamText({ ...request, onCost }),
      generateObject: (request) => provider.generateObject({ ...request, onCost }),
    },
    record,
    async settle(kind) {
      if (cost && !isRecorded) {
        await record({ id: ids(), kind });
      }
    },
  };
}
