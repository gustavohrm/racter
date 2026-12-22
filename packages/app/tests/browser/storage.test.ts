import { indexedDbDriver } from "@codenhub/store";

import { createStoreStorage, describeStorageContract } from "../../src/storage";

describeStorageContract("IndexedDB", async () => {
  const database = `racter-test-${crypto.randomUUID()}`;
  return {
    storage: createStoreStorage({ driver: indexedDbDriver({ database }) }),
    cleanup: () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase(database);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error("The test database is still open."));
      }),
  };
});
