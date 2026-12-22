import { memoryDriver, StoreError, type StoreDriver } from "@codenhub/store";
import { describe, expect, it } from "vitest";

import { describeStorageContract } from "./contract";
import { character, message, modelUse, persona, savedKey, story, version } from "./fixtures";
import { createStoreStorage } from "./store";
import type { Storage } from "./types";

describeStorageContract("memory", async () => ({ storage: createStoreStorage({ driver: memoryDriver() }) }));

async function populate(storage: Storage) {
  await Promise.all([
    storage.characters.put(character()),
    storage.personas.put(persona()),
    storage.stories.put(story()),
    storage.messages.put(message()),
    storage.memory.add([version()]),
    storage.keys.put(savedKey()),
    storage.uses.put(modelUse()),
  ]);
}

it("uses the persisted keys for every record type", async () => {
  const driver = memoryDriver();
  await populate(createStoreStorage({ driver }));
  expect([...(await driver.keys(""))].sort()).toStrictEqual([
    "character:C",
    "key:openrouter",
    "memory:A:V2",
    "message:A:02",
    "model-use:U2",
    "persona:P",
    "story:A",
  ]);
});

it("skips invalid records in lists and leaves their original text untouched", async () => {
  const driver = memoryDriver();
  const storage = createStoreStorage({ driver });
  await populate(storage);
  const keys = ["character:X", "persona:X", "story:X", "message:A:X", "memory:A:X", "model-use:X"];
  const invalid = JSON.stringify({ id: "X" });
  await Promise.all(keys.map((key) => driver.set(key, invalid)));
  expect(await storage.characters.list()).toStrictEqual([character()]);
  expect(await storage.personas.list()).toStrictEqual([persona()]);
  expect(await storage.stories.list()).toStrictEqual([story()]);
  expect(await storage.messages.list("A")).toStrictEqual([message()]);
  expect(await storage.memory.list("A")).toStrictEqual([version()]);
  expect(await storage.uses.list()).toStrictEqual([modelUse()]);
  expect(await Promise.all(keys.map((key) => driver.get(key)))).toStrictEqual(keys.map(() => invalid));
});

it("ignores records filed under the wrong story or id when listing and cascading", async () => {
  const driver = memoryDriver();
  const storage = createStoreStorage({ driver });
  const other = story({ id: "B", characterId: "D" });
  await Promise.all([
    storage.stories.put(other),
    driver.set("story:A", JSON.stringify(story({ id: "B" }))),
    driver.set("message:A:02", JSON.stringify(message({ storyId: "B" }))),
    driver.set("memory:A:V2", JSON.stringify(version({ storyId: "B" }))),
  ]);
  expect(await storage.messages.list("A")).toStrictEqual([]);
  expect(await storage.memory.list("A")).toStrictEqual([]);
  await storage.characters.delete("C");
  expect(await storage.stories.list()).toStrictEqual([other]);
});

it.each([
  ["characters", "character:X"],
  ["personas", "persona:X"],
  ["stories", "story:X"],
  ["uses", "model-use:X"],
] as const)("rejects invalid %s on get", async (collection, key) => {
  const driver = memoryDriver();
  const storage = createStoreStorage({ driver });
  await driver.set(key, "{}");
  await expect(storage[collection].get("X")).rejects.toBeInstanceOf(StoreError);
});

it("rejects a story filed under the wrong id on get", async () => {
  const driver = memoryDriver();
  const storage = createStoreStorage({ driver });
  await driver.set("story:B", JSON.stringify(story()));
  await expect(storage.stories.get("B")).rejects.toMatchObject({ code: "store.invalid_value" });
});

it("keeps the previous default when saving its replacement fails", async () => {
  const driver = memoryDriver();
  const previous = persona({ isDefault: true });
  await driver.set("persona:P", JSON.stringify(previous));
  const storage = createStoreStorage({
    driver: {
      ...driver,
      set(key, value) {
        if (key === "persona:Q") {
          throw new Error("Interrupted write");
        }
        return driver.set(key, value);
      },
    },
  });
  await expect(storage.personas.put(persona({ id: "Q", isDefault: true }))).rejects.toBeInstanceOf(StoreError);
  expect(await storage.personas.list()).toStrictEqual([previous]);
});

it("preserves edits made between listing old defaults and clearing their flags", async () => {
  const driver = memoryDriver();
  const previous = persona({ isDefault: true });
  await driver.set("persona:P", JSON.stringify(previous));
  const edited = { ...previous, name: "Pilot" };
  const storage = createStoreStorage({
    driver: {
      ...driver,
      async entries(prefix) {
        const records = await Promise.all(
          (await driver.keys(prefix)).map(async (key) => [key, (await driver.get(key)) ?? ""] as const),
        );
        await driver.set("persona:P", JSON.stringify(edited));
        return records;
      },
    },
  });
  await storage.personas.put(persona({ id: "Q", isDefault: true }));
  expect(await storage.personas.get("P")).toStrictEqual({ ...edited, isDefault: false });
});

it("clears all earlier defaults without overwriting an invalid persona", async () => {
  const driver = memoryDriver();
  const storage = createStoreStorage({ driver });
  const invalid = JSON.stringify({ isDefault: true });
  await Promise.all([
    driver.set("persona:P", JSON.stringify(persona({ isDefault: true }))),
    driver.set("persona:Q", JSON.stringify(persona({ id: "Q", isDefault: true }))),
    driver.set("persona:X", invalid),
  ]);
  const replacement = persona({ id: "R", isDefault: true });
  await storage.personas.put(replacement);
  expect(await storage.personas.list()).toStrictEqual([persona(), persona({ id: "Q" }), replacement]);
  expect(await driver.get("persona:X")).toBe(invalid);
});

it("accepts a saved key at its length limit", async () => {
  const storage = createStoreStorage({ driver: memoryDriver() });
  const key = "x".repeat(4096);
  await storage.keys.put({ ...savedKey(), key });
  expect((await storage.keys.get("openrouter"))?.key === key).toBe(true);
});

it.each([
  { field: "empty key", invalid: { key: "" } },
  { field: "oversized key", invalid: { key: "x".repeat(4097) } },
  { field: "provider", invalid: { provider: "unknown" } },
  { field: "negative timestamp", invalid: { addedAt: -1 } },
  { field: "fractional timestamp", invalid: { addedAt: 0.1 } },
])("rejects a stored key with an invalid $field", async ({ invalid }) => {
  const driver = memoryDriver();
  const storage = createStoreStorage({ driver });
  await driver.set("key:openrouter", JSON.stringify({ ...savedKey(), ...invalid }));
  const result = await storage.keys.get("openrouter").then(
    () => false,
    (error: unknown) => error instanceof StoreError,
  );
  expect(result).toBe(true);
});

describe("key boundaries", () => {
  const invalidId = "A:B";
  const cases: [string, (storage: Storage) => Promise<unknown>][] = [
    ["a character id", (storage) => storage.characters.put(character({ id: invalidId }))],
    ["a persona id", (storage) => storage.personas.put(persona({ id: invalidId, isDefault: true }))],
    ["a story id", (storage) => storage.stories.put(story({ id: invalidId }))],
    ["a story's character id", (storage) => storage.stories.put(story({ characterId: invalidId }))],
    ["a story's persona id", (storage) => storage.stories.put(story({ personaId: invalidId }))],
    ["a message id", (storage) => storage.messages.put(message({ id: invalidId }))],
    ["a message's story id", (storage) => storage.messages.put(message({ storyId: invalidId }))],
    ["a version id", (storage) => storage.memory.add([version(), version({ id: invalidId })])],
    ["a version's story id", (storage) => storage.memory.add([version({ storyId: invalidId })])],
    ["a version's message id", (storage) => storage.memory.add([version({ afterMessageId: invalidId })])],
    ["a version's entry id", (storage) => storage.memory.add([version({ entryId: invalidId })])],
    [
      "a summary's message id",
      (storage) => storage.memory.add([version({ entry: { kind: "summary", text: "", throughMessageId: invalidId } })]),
    ],
    [
      "an episode's message ids",
      (storage) =>
        storage.memory.add([
          version({ entry: { kind: "episode", text: "", messageIds: [invalidId], importance: 1, intensity: 1 } }),
        ]),
    ],
    [
      "a belief's episode ids",
      (storage) => storage.memory.add([version({ entry: { kind: "belief", text: "", episodeIds: [invalidId] } })]),
    ],
    ["a message listing", (storage) => storage.messages.list(invalidId)],
    ["a memory listing", (storage) => storage.memory.list(invalidId)],
    ["a character lookup", (storage) => storage.characters.get(invalidId)],
    ["a persona lookup", (storage) => storage.personas.get(invalidId)],
    ["a story lookup", (storage) => storage.stories.get(invalidId)],
    ["a character deletion", (storage) => storage.characters.delete(invalidId)],
    ["a persona deletion", (storage) => storage.personas.delete(invalidId)],
    ["a story deletion", (storage) => storage.stories.delete(invalidId)],
    ["a message deletion", (storage) => storage.messages.delete("A", invalidId)],
    ["a memory cutoff", (storage) => storage.memory.discardFrom("A", invalidId)],
  ];

  it.each(cases)("rejects a colon in %s before writing", async (_, run) => {
    const driver = memoryDriver();
    await expect(run(createStoreStorage({ driver }))).rejects.toBeInstanceOf(TypeError);
    expect(await driver.keys("")).toStrictEqual([]);
  });
});

function failDelete(number: number): StoreDriver {
  const driver = memoryDriver();
  let count = 0;
  return {
    ...driver,
    delete(key) {
      count++;
      if (count === number) {
        throw new Error("Interrupted delete");
      }
      return driver.delete(key);
    },
  };
}

// Memory behind the messages is what the next reply's catch-up repairs; memory of a deleted message is not.
it("leaves memory behind the messages when deleting a message fails", async () => {
  const driver = memoryDriver();
  const storage = createStoreStorage({
    driver: {
      ...driver,
      delete(key) {
        if (key === "message:A:02") {
          throw new Error("Interrupted delete");
        }
        return driver.delete(key);
      },
    },
  });
  await populate(storage);
  await expect(storage.messages.delete("A", "02")).rejects.toBeInstanceOf(StoreError);
  expect(await storage.messages.list("A")).toStrictEqual([message()]);
  expect(await storage.memory.list("A")).toStrictEqual([]);
});

it("leaves a story intact when removing its record fails", async () => {
  const storage = createStoreStorage({ driver: failDelete(1) });
  await populate(storage);
  await expect(storage.stories.delete("A")).rejects.toBeInstanceOf(StoreError);
  expect(await storage.stories.get("A")).toStrictEqual(story());
  expect(await storage.messages.list("A")).toStrictEqual([message()]);
  expect(await storage.memory.list("A")).toStrictEqual([version()]);
});

it("leaves only orphans if cleanup fails and removes them on retry", async () => {
  const storage = createStoreStorage({ driver: failDelete(2) });
  await populate(storage);
  await expect(storage.stories.delete("A")).rejects.toBeInstanceOf(StoreError);
  expect(await storage.stories.get("A")).toBeUndefined();
  const [messages, versions] = await Promise.all([storage.messages.list("A"), storage.memory.list("A")]);
  expect(messages.length + versions.length).toBeGreaterThan(0);
  await storage.stories.delete("A");
  expect(await storage.messages.list("A")).toStrictEqual([]);
  expect(await storage.memory.list("A")).toStrictEqual([]);
});

it("keeps a character until all its stories are gone and finishes on retry", async () => {
  const storage = createStoreStorage({ driver: failDelete(2) });
  await Promise.all([
    storage.characters.put(character()),
    storage.stories.put(story()),
    storage.stories.put(story({ id: "B" })),
  ]);
  await expect(storage.characters.delete("C")).rejects.toBeInstanceOf(StoreError);
  expect(await storage.characters.get("C")).toStrictEqual(character());
  expect(await storage.stories.list()).toHaveLength(1);
  await storage.characters.delete("C");
  expect(await storage.characters.get("C")).toBeUndefined();
  expect(await storage.stories.list()).toStrictEqual([]);
});
