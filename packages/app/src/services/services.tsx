import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";

import type { TextProvider } from "../ai/types";
import type { IdSource } from "../ids";
import type { Embedder } from "../memory/types";
import { createModelCatalog } from "../models/model-catalog";
import type { ModelCatalog } from "../models/model-catalog";
import type { Preferences } from "../preferences";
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
  /** Computes the vectors a story's memory is searched with. Absent until the story screen needs it. */
  embedder?: Embedder;
}

interface ServicesValue {
  services: AppServices;
  models: ModelCatalog;
}

const ServicesContext = createContext<ServicesValue | undefined>(undefined);

/** Gives every screen under it the services, and one model catalog per provider. */
export function ServicesProvider({ services, children }: { services: AppServices; children: ReactNode }) {
  const { provider } = services;
  const models = useMemo(() => createModelCatalog(provider), [provider]);
  const value = useMemo(() => ({ services, models }), [services, models]);

  return <ServicesContext.Provider value={value}>{children}</ServicesContext.Provider>;
}

function useServicesValue(): ServicesValue {
  const value = useContext(ServicesContext);
  if (!value) {
    throw new Error("useServices needs the app's ServicesProvider above it");
  }
  return value;
}

/** The host's services. Throws outside {@link ServicesProvider}, which `App` renders. */
export function useServices(): AppServices {
  return useServicesValue().services;
}

/** The provider's model list, loaded once per session. Throws outside {@link ServicesProvider}. */
export function useModelCatalog(): ModelCatalog {
  return useServicesValue().models;
}
