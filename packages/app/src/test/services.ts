import { memoryDriver } from "@codenhub/store";

import { createScriptedProvider } from "../ai/scripted";
import { createPreferences } from "../preferences";
import { ServicesProvider } from "../services";
import type { AppServices } from "../services";
import { createStoreStorage } from "../storage";

/** The moment every test starts at, in milliseconds since the epoch. */
export const TEST_NOW = 1_700_000_000_000;

/**
 * Services for a test: storage and preferences on the store's memory driver, the scripted provider, ids that
 * count up, and a clock that stays where it is. Pass any of them to replace it.
 */
export function createTestServices(overrides: Partial<AppServices> = {}): AppServices {
  let counter = 0;
  return {
    storage: createStoreStorage({ driver: memoryDriver() }),
    provider: createScriptedProvider(),
    ids: () => `id-${String(++counter).padStart(4, "0")}`,
    now: () => TEST_NOW,
    preferences: createPreferences({ driver: memoryDriver() }),
    ...overrides,
  };
}

export { ServicesProvider };
