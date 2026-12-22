import { createContext, useContext } from "react";
import type { ReactNode } from "react";

import type { TextProvider } from "../ai/types";
import type { IdSource } from "../ids";
import type { Embedder } from "../memory/types";
import type { ModelCatalog } from "../models/model-catalog";
import type { Preferences } from "../preferences";
import type { StoryEngine } from "../simulation";
import type { Storage } from "../storage";

/**
 * What the host gives the app, as docs/architecture.md#boundaries describes: each contract's implementation,
 * and the clock and the ids, which a test controls.
 */
export interface AppServices {
  storage: Storage;
  provider: TextProvider;
  /** Makes the ids of new records. */
  ids: IdSource;
  /** Milliseconds since the epoch. */
  now: () => number;
  preferences: Preferences;
  /** Computes the vectors a story's memory is searched with. */
  embedder: Embedder;
  /**
   * The provider's model list, loaded once per session. The host shares it with `engine`, so the model picker
   * and the engine's replies ask the provider for the list once between them.
   */
  models: ModelCatalog;
  /** Plays stories: the reply pipeline and the memory it keeps. */
  engine: StoryEngine;
}

const ServicesContext = createContext<AppServices | undefined>(undefined);

/** Gives every screen under it the services. */
export function ServicesProvider({ services, children }: { services: AppServices; children: ReactNode }) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

/** The host's services. Throws outside {@link ServicesProvider}, which `App` renders. */
export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) {
    throw new Error("useServices needs the app's ServicesProvider above it");
  }
  return services;
}

/** The provider's model list, loaded once per session. Throws outside {@link ServicesProvider}. */
export function useModelCatalog(): ModelCatalog {
  return useServices().models;
}
