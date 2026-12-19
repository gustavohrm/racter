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
