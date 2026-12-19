import {
  App,
  createModelCatalog,
  createModelResolver,
  createOpenRouterProvider,
  createPreferences,
  createStoreStorage,
  createStoryEngine,
  createSystemIdSource,
  createWorkerEmbedder,
  indexedDbDriver,
  webStorageDriver,
} from "@racter/app";
import type { AppServices } from "@racter/app";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./style.css";

const root = document.querySelector<HTMLElement>("#root");

if (!root) {
  throw new Error("Racter's root element was not found in index.html");
}

// The browser host's choices: stories and the key in IndexedDB, preferences in localStorage, and the
// embedding model in a worker, served from this origin as apps/web/vite/embeddings.ts lays it out.
const storage = createStoreStorage({ driver: indexedDbDriver({ database: "racter" }) });
const provider = createOpenRouterProvider({
  getKey: async () => (await storage.keys.get("openrouter"))?.key,
  appUrl: location.origin,
});
const embedder = createWorkerEmbedder({ modelPath: "/models/", wasmPath: "/ort/" });
const ids = createSystemIdSource();
// The engine plays on the model list the model picker already loaded, so the provider is asked for it once.
const models = createModelCatalog(provider);
const services: AppServices = {
  storage,
  provider,
  ids,
  now: Date.now,
  preferences: createPreferences({ driver: webStorageDriver() }),
  embedder,
  models,
  engine: createStoryEngine({
    storage,
    provider,
    embedder,
    ids,
    now: Date.now,
    resolveModel: createModelResolver(models, provider.id),
  }),
};

createRoot(root).render(
  <StrictMode>
    <App services={services} />
  </StrictMode>,
);
