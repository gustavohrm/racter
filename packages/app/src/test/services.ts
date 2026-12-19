import { memoryDriver } from "@codenhub/store";

import { createScriptedProvider } from "../ai/scripted";
import { createFakeEmbedder } from "../memory/fake";
import { createModelCatalog } from "../models/model-catalog";
import { createModelResolver } from "../models/resolve-model";
import { createPreferences } from "../preferences";
import { ServicesProvider } from "../services";
import type { AppServices } from "../services";
import { createStoryEngine } from "../simulation";
import { createStoreStorage } from "../storage";

/** The moment every test starts at, in milliseconds since the epoch. */
export const TEST_NOW = 1_700_000_000_000;

/**
 * Services for a test: storage and preferences on the store's memory driver, the scripted provider, the fake
 * embedder, ids that count up, a clock that stays where it is, and a story engine built from them. Pass any of
 * them to replace it; the model list and the engine follow a replaced provider, storage, or embedder unless
 * they are replaced too.
 */
export function createTestServices(overrides: Partial<AppServices> = {}): AppServices {
  let counter = 0;
  const storage = overrides.storage ?? createStoreStorage({ driver: memoryDriver() });
  const provider = overrides.provider ?? createScriptedProvider();
  const embedder = overrides.embedder ?? createFakeEmbedder();
  const ids = overrides.ids ?? (() => `id-${String(++counter).padStart(4, "0")}`);
  const now = overrides.now ?? (() => TEST_NOW);
  const models = overrides.models ?? createModelCatalog(provider);
  return {
    preferences: createPreferences({ driver: memoryDriver() }),
    engine: createStoryEngine({
      storage,
      provider,
      embedder,
      ids,
      now,
      resolveModel: createModelResolver(models, provider.id),
    }),
    ...overrides,
    storage,
    provider,
    embedder,
    ids,
    now,
    models,
  };
}

export { ServicesProvider };
