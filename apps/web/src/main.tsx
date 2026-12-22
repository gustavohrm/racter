import {
  App,
  createOpenRouterProvider,
  createPreferences,
  createStoreStorage,
  createSystemIdSource,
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

// The browser host's choices: stories and the key in IndexedDB, preferences in localStorage.
const storage = createStoreStorage({ driver: indexedDbDriver({ database: "racter" }) });
const services: AppServices = {
  storage,
  provider: createOpenRouterProvider({
    getKey: async () => (await storage.keys.get("openrouter"))?.key,
    appUrl: location.origin,
  }),
  ids: createSystemIdSource(),
  now: Date.now,
  preferences: createPreferences({ driver: webStorageDriver() }),
};

createRoot(root).render(
  <StrictMode>
    <App services={services} />
  </StrictMode>,
);
