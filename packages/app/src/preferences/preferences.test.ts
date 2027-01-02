import { memoryDriver } from "@codenhub/store";
import { describe, expect, it } from "vitest";

import { createPreferences } from "./preferences";

const KEY = "racter:preferences:nextModelId";

describe("the model for the next new story", () => {
  it("is not chosen yet on a first visit", async () => {
    expect(await createPreferences({ driver: memoryDriver() }).getNextModelId()).toBeUndefined();
  });

  it("comes back as it was chosen, also for a new instance on the same driver", async () => {
    const driver = memoryDriver();
    await createPreferences({ driver }).setNextModelId("test/model");

    expect(await createPreferences({ driver }).getNextModelId()).toBe("test/model");
  });

  it("is stored as text under the preferences prefix", async () => {
    const driver = memoryDriver();
    await createPreferences({ driver }).setNextModelId("test/model");

    expect(await driver.keys("")).toEqual([KEY]);
  });

  it("reads as not chosen when what is stored is not a model id", async () => {
    const driver = memoryDriver();
    await driver.set(KEY, JSON.stringify({ not: "a model id" }));

    expect(await createPreferences({ driver }).getNextModelId()).toBeUndefined();
  });

  it("reads as not chosen when what is stored is not even JSON", async () => {
    const driver = memoryDriver();
    await driver.set(KEY, "{");

    expect(await createPreferences({ driver }).getNextModelId()).toBeUndefined();
  });

  it("is replaced by the next choice after a damaged value", async () => {
    const driver = memoryDriver();
    await driver.set(KEY, "{");
    const preferences = createPreferences({ driver });
    await preferences.setNextModelId("test/model");

    expect(await preferences.getNextModelId()).toBe("test/model");
  });
});

describe("the favorite models", () => {
  const FAVORITES_KEY = "racter:preferences:favoriteModelIds";

  it("are none on a first visit", async () => {
    expect(await createPreferences({ driver: memoryDriver() }).getFavoriteModelIds()).toEqual([]);
  });

  it("come back in the order they were marked, also for a new instance on the same driver", async () => {
    const driver = memoryDriver();
    await createPreferences({ driver }).setFavoriteModelIds(["test/b", "test/a"]);

    expect(await createPreferences({ driver }).getFavoriteModelIds()).toEqual(["test/b", "test/a"]);
  });

  it.each(['"test/a"', "{", '[""]', "[1]"])("read as none when what is stored is %s", async (stored) => {
    const driver = memoryDriver();
    await driver.set(FAVORITES_KEY, stored);

    expect(await createPreferences({ driver }).getFavoriteModelIds()).toEqual([]);
  });
});

describe("the backup reminder", () => {
  const PREFIX = "racter:preferences:";

  it("is weekly until chosen otherwise, with no backup made and nothing postponed", async () => {
    const preferences = createPreferences({ driver: memoryDriver() });

    expect(await preferences.getBackupReminder()).toBe("weekly");
    expect(await preferences.getLastBackupAt()).toBeUndefined();
    expect(await preferences.getBackupPostponedAt()).toBeUndefined();
  });

  it("comes back as it was left, also for a new instance on the same driver", async () => {
    const driver = memoryDriver();
    const first = createPreferences({ driver });
    await first.setBackupReminder("monthly");
    await first.setLastBackupAt(5);
    await first.setBackupPostponedAt(6);

    const second = createPreferences({ driver });
    expect(await second.getBackupReminder()).toBe("monthly");
    expect(await second.getLastBackupAt()).toBe(5);
    expect(await second.getBackupPostponedAt()).toBe(6);
  });

  it.each(["{", '"daily"', "-1", "1.5", "null"])("reads as never touched when what is stored is %s", async (stored) => {
    const driver = memoryDriver();
    await Promise.all(
      ["backupReminder", "lastBackupAt", "backupPostponedAt"].map((key) => driver.set(PREFIX + key, stored)),
    );
    const preferences = createPreferences({ driver });

    expect(await preferences.getBackupReminder()).toBe("weekly");
    expect(await preferences.getLastBackupAt()).toBeUndefined();
    expect(await preferences.getBackupPostponedAt()).toBeUndefined();
  });
});
