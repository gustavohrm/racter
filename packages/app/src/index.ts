export { App } from "./app";
export type { AppServices } from "./services";

// What a host builds the app's services from, as docs/architecture.md#boundaries describes. Each is imported
// from its own file: the folders' entrypoints also export the conformance suites, which need the test runner.
export { createOpenRouterProvider } from "./ai/openrouter";
export { createSystemIdSource } from "./ids";
export { createWorkerEmbedder } from "./memory/worker";
export { createModelCatalog } from "./models/model-catalog";
export { createModelResolver } from "./models/resolve-model";
export { createPreferences } from "./preferences";
export { createStoryEngine } from "./simulation/engine";
export { createStoreStorage } from "./storage/store";
// The drivers the host chooses between, re-exported so a host adds no dependency of its own for them.
export { indexedDbDriver, webStorageDriver } from "@codenhub/store";
