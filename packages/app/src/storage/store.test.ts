import { memoryDriver, StoreError, type StoreDriver } from "@codenhub/store";
import { describe, expect, it } from "vitest";

import { firstBranch, lastBranch } from "../stories/schema";
import { describeStorageContract } from "./contract";
import { StorageError } from "./errors";
import { branch, character, message, modelUse, persona, savedKey, story, version } from "./fixtures";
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
    "meta:format",
    "model-use:U2",
    "persona:P",
    "story:A",
  ]);
});

it("reports invalid records, leaves them out of lists, and leaves their original text untouched", async () => {
  const driver = memoryDriver();
  const storage = createStoreStorage({ driver });
  await populate(storage);
  const keys = ["character:X", "persona:X", "story:X", "message:A:X", "memory:A:X", "model-use:X"];
  const invalid = JSON.stringify({ id: "X" });
  await Promise.all(keys.map((key) => driver.set(key, invalid)));
  expect(await storage.characters.list()).toStrictEqual([character()]);
  expect(await storage.personas.list()).toStrictEqual([persona()]);
  expect(await storage.stories.list()).toStrictEqual([story()]);
  expect(await storage.messages.list(firstBranch("A"))).toStrictEqual([message()]);
  expect(await storage.memory.list(firstBranch("A"))).toStrictEqual([version()]);
  expect(await storage.uses.list()).toStrictEqual([modelUse()]);
  expect(await storage.characters.listUnreadable()).toStrictEqual(["X"]);
  expect(await storage.personas.listUnreadable()).toStrictEqual(["X"]);
  expect(await storage.stories.listUnreadable()).toStrictEqual(["X"]);
  expect(await storage.messages.listUnreadable("A")).toStrictEqual(["X"]);
  expect(await storage.memory.listUnreadable("A")).toStrictEqual(["X"]);
  expect(await storage.uses.listUnreadable()).toStrictEqual(["X"]);
  expect(await Promise.all(keys.map((key) => driver.get(key)))).toStrictEqual(keys.map(() => invalid));
});

it("ignores records filed under the wrong story or id when listing and cascading", async () => {
  const driver = memoryDriver();
  const storage = createStoreStorage({ driver });
  const other = story({ id: "B", cast: [{ characterId: "D" }] });
  await Promise.all([
    storage.stories.put(other),
    driver.set("story:A", JSON.stringify(story({ id: "B" }))),
    driver.set("message:A:02", JSON.stringify(message({ storyId: "B" }))),
    driver.set("memory:A:V2", JSON.stringify(version({ storyId: "B" }))),
  ]);
  expect(await storage.messages.list(firstBranch("A"))).toStrictEqual([]);
  expect(await storage.memory.list(firstBranch("A"))).toStrictEqual([]);
  expect(await storage.stories.listUnreadable()).toStrictEqual(["A"]);
  expect(await storage.messages.listUnreadable("A")).toStrictEqual(["02"]);
  expect(await storage.memory.listUnreadable("A")).toStrictEqual(["V2"]);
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
    [
      "a story's character id",
      (storage) => storage.stories.put(story({ cast: [{ characterId: "C" }, { characterId: invalidId }] })),
    ],
    ["a story's persona id", (storage) => storage.stories.put(story({ personaId: invalidId }))],
    ["a message id", (storage) => storage.messages.put(message({ id: invalidId }))],
    ["a message's story id", (storage) => storage.messages.put(message({ storyId: invalidId }))],
    ["a version id", (storage) => storage.memory.add([version(), version({ id: invalidId })])],
    ["a version's story id", (storage) => storage.memory.add([version({ storyId: invalidId })])],
    ["a version's message id", (storage) => storage.memory.add([version({ afterMessageId: invalidId })])],
    ["a version's character id", (storage) => storage.memory.add([version({ characterId: invalidId })])],
    ["a message's author", (storage) => storage.messages.put(message({ author: invalidId }))],
    ["who heard a message", (storage) => storage.messages.put(message({ heardBy: [invalidId] }))],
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
    ["a message's parent id", (storage) => storage.messages.put(message({ parentId: invalidId }))],
    ["a message's branch id", (storage) => storage.messages.put(message({ branchId: invalidId }))],
    ["a message's first version", (storage) => storage.messages.put(message({ versionOf: invalidId }))],
    ["a story's last branch", (storage) => storage.stories.put(story({ lastBranchId: invalidId }))],
    ["a branch id", (storage) => storage.branches.put(branch({ id: invalidId }))],
    ["a branch's story id", (storage) => storage.branches.put(branch({ storyId: invalidId }))],
    ["a branch's latest message", (storage) => storage.branches.put(branch({ latestId: invalidId }))],
    ["a branch's split point", (storage) => storage.branches.put(branch({ splitId: invalidId }))],
    ["a branch's path", (storage) => storage.branches.put(branch({ through: [invalidId] }))],
    ["a branch's character id", (storage) => storage.branches.put(branch({ cast: [{ characterId: invalidId }] }))],
    ["a branch listing", (storage) => storage.branches.list(invalidId)],
    ["a listing of unreadable branches", (storage) => storage.branches.listUnreadable(invalidId)],
    ["a message listing", (storage) => storage.messages.list(firstBranch(invalidId))],
    ["a memory listing", (storage) => storage.memory.list(firstBranch(invalidId))],
    ["a character's memory listing", (storage) => storage.memory.list(firstBranch("A"), invalidId)],
    ["a listing of unreadable messages", (storage) => storage.messages.listUnreadable(invalidId)],
    ["a listing of unreadable memory", (storage) => storage.memory.listUnreadable(invalidId)],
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
  expect(await storage.messages.list(firstBranch("A"))).toStrictEqual([message()]);
  expect(await storage.memory.list(firstBranch("A"))).toStrictEqual([]);
});

it("leaves a story intact when removing its record fails", async () => {
  const storage = createStoreStorage({ driver: failDelete(1) });
  await populate(storage);
  await expect(storage.stories.delete("A")).rejects.toBeInstanceOf(StoreError);
  expect(await storage.stories.get("A")).toStrictEqual(story());
  expect(await storage.messages.list(firstBranch("A"))).toStrictEqual([message()]);
  expect(await storage.memory.list(firstBranch("A"))).toStrictEqual([version()]);
});

it("leaves only orphans if cleanup fails and removes them on retry", async () => {
  const storage = createStoreStorage({ driver: failDelete(2) });
  await populate(storage);
  await expect(storage.stories.delete("A")).rejects.toBeInstanceOf(StoreError);
  expect(await storage.stories.get("A")).toBeUndefined();
  const [messages, versions] = await Promise.all([
    storage.messages.list(firstBranch("A")),
    storage.memory.list(firstBranch("A")),
  ]);
  expect(messages.length + versions.length).toBeGreaterThan(0);
  await storage.stories.delete("A");
  expect(await storage.messages.list(firstBranch("A"))).toStrictEqual([]);
  expect(await storage.memory.list(firstBranch("A"))).toStrictEqual([]);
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

describe("a story with branches, when a write is cut short", () => {
  const FIRST = firstBranch("A");
  const BRANCH = { storyId: "A", branchId: "03" };
  const first = message({ id: "01", parentId: null });
  const shared = message({ id: "02", parentId: "01" });
  const later = message({ id: "04", parentId: "02" });
  const own = message({ id: "05", parentId: "02", branchId: "03" });
  const next = message({ id: "06", parentId: "05", branchId: "03" });
  const START = { id: "03", name: "", splitId: "02", settings: story(), createdAt: 9 };

  /** Runs the step once for each of its writes, with that write and those after it failing. */
  async function cutShort(run: (storage: Storage) => Promise<unknown>, check: (storage: Storage) => Promise<void>) {
    // Each round starts from a story of its own, and the first that is not cut short is the last.
    /* oxlint-disable no-await-in-loop */
    for (let allowed = 0; ; allowed += 1) {
      const driver = memoryDriver();
      const storage = createStoreStorage({ driver });
      await storage.stories.put(story());
      for (const record of [first, shared, later]) {
        await storage.messages.put(record);
      }
      await storage.branches.split(FIRST, START);
      await storage.messages.put(own);
      await storage.memory.add([version({ afterMessageId: "04" }), version({ id: "V3", afterMessageId: "05" })]);
      let left = allowed;
      const spend = () => {
        left -= 1;
        if (left < 0) {
          throw new Error("Interrupted write");
        }
      };
      const cut: StoreDriver = {
        ...driver,
        set(key, value) {
          spend();
          return driver.set(key, value);
        },
        delete(key) {
          spend();
          return driver.delete(key);
        },
      };
      const isDone = await run(createStoreStorage({ driver: cut })).then(
        () => true,
        () => false,
      );
      await check(createStoreStorage({ driver }));
      if (isDone) {
        return allowed;
      }
    }
    /* oxlint-enable no-await-in-loop */
  }

  const textOf = (messages: readonly { id: string }[]) => messages.map(({ id }) => id);

  it("keeps a message saved before its branch was told", async () => {
    const writes = await cutShort(
      (storage) => storage.messages.put(next),
      async (storage) => {
        const ids = textOf(await storage.messages.list(BRANCH));
        expect(["01,02,05", "01,02,05,06"]).toContain(ids.join());
        const isStored = (await storage.messages.listAll("A")).some(({ id }) => id === "06");
        expect(ids.includes("06")).toBe(isStored);
        expect(textOf(await storage.messages.list(FIRST))).toStrictEqual(["01", "02", "04"]);
      },
    );
    expect(writes).toBeGreaterThan(1);
  });

  const again = message({ id: "06", parentId: "02", versionOf: "04" });

  it("shows one version of a reply, the old or the new, when writing it again", async () => {
    await cutShort(
      async (storage) => {
        await storage.messages.put(again);
        await storage.branches.show(FIRST, "06");
      },
      async (storage) => {
        expect(["01,02,04", "01,02,06"]).toContain(textOf(await storage.messages.list(FIRST)).join());
        expect(textOf(await storage.messages.listAll("A"))).toContain("04");
      },
    );
  });

  it("shows the version on show still when deleting another, and finishes on retry", async () => {
    const writes = await cutShort(
      async (storage) => {
        await storage.messages.put(message({ id: "055", parentId: "04" }));
        await storage.messages.put(again);
        await storage.branches.show(FIRST, "06");
        await storage.messages.deleteVersion("A", "04");
      },
      async (storage) => {
        const line = textOf(await storage.messages.list(FIRST)).join();
        expect(["01,02,04", "01,02,04,055", "01,02,06"]).toContain(line);
        const finish = async () => {
          await storage.messages.deleteVersion("A", "04");
          return textOf(await storage.messages.listAll("A")).join();
        };
        expect([undefined, "01,02,05,06"]).toContain(line.endsWith("06") ? await finish() : undefined);
      },
    );
    expect(writes).toBeGreaterThan(5);
  });

  it("keeps every other message when deleting one", async () => {
    const writes = await cutShort(
      (storage) => storage.messages.delete("A", "02"),
      async (storage) => {
        const isLeft = (await storage.messages.listAll("A")).some(({ id }) => id === "02");
        const [firsts, others] = await Promise.all([storage.messages.list(FIRST), storage.messages.list(BRANCH)]);
        expect(textOf(firsts).filter((id) => id !== "02")).toStrictEqual(["01", "04"]);
        expect(textOf(others).filter((id) => id !== "02")).toStrictEqual(["01", "05"]);
        expect(isLeft || !textOf([...firsts, ...others]).includes("02")).toBe(true);
      },
    );
    expect(writes).toBeGreaterThan(3);
  });

  it.each([
    { name: "a branch", ref: BRANCH, other: FIRST, lines: ["01,02,04"] },
    { name: "the first branch", ref: FIRST, other: BRANCH, lines: ["01,02,05"] },
  ])("keeps the others whole when deleting $name, and finishes on retry", async ({ ref, other, lines }) => {
    const writes = await cutShort(
      (storage) => storage.branches.delete(ref),
      async (storage) => {
        expect(lines).toContain(textOf(await storage.messages.list(other)).join());
        expect(await storage.memory.list(other)).toHaveLength(1);
        const opened = await storage.stories.get("A");
        expect(opened && (await storage.branches.getStory(lastBranch(opened)))).toBeDefined();
        await storage.branches.delete(ref);
        expect(await storage.messages.listAll("A")).toHaveLength(3);
        expect(await storage.memory.listAll("A")).toHaveLength(1);
      },
    );
    expect(writes).toBeGreaterThan(2);
  });

  it("keeps the story as it was when making its first branch", async () => {
    const driver = memoryDriver();
    const sets: string[] = [];
    const storage = createStoreStorage({
      driver: {
        ...driver,
        set(key, value) {
          sets.push(key);
          if (key === "branch:A:03") {
            throw new Error("Interrupted write");
          }
          return driver.set(key, value);
        },
      },
    });
    await storage.stories.put(story());
    await storage.messages.put(message());
    await expect(storage.branches.split(FIRST, START)).rejects.toBeInstanceOf(StoreError);
    expect(sets.slice(-2)).toStrictEqual(["branch:A:first", "branch:A:03"]);
    expect(await storage.branches.getStory(FIRST)).toStrictEqual(story());
    await storage.messages.put(message({ id: "04", parentId: "02" }));
    expect(textOf(await storage.messages.list(FIRST))).toStrictEqual(["02", "04"]);
  });

  it("keeps a branch whose record cannot be read, and shows none of its messages on another", async () => {
    const driver = memoryDriver();
    const storage = createStoreStorage({ driver });
    await storage.stories.put(story());
    for (const record of [first, shared]) {
      // Saved in order, as a story is written.
      // oxlint-disable-next-line no-await-in-loop
      await storage.messages.put(record);
    }
    await storage.branches.split(FIRST, START);
    await storage.messages.put(own);
    await driver.set("branch:A:03", "{}");
    expect(await storage.branches.listUnreadable("A")).toStrictEqual(["03"]);
    expect(textOf(await storage.messages.list(FIRST))).toStrictEqual(["01", "02"]);
    await storage.branches.split(FIRST, { ...START, id: "06" });
    await storage.branches.delete({ storyId: "A", branchId: "06" });
    expect(textOf(await storage.messages.listAll("A"))).toStrictEqual(["01", "02", "05"]);
    expect(await driver.get("branch:A:03")).toBe("{}");
  });
});

describe("the version of the format", () => {
  const FORMAT = "meta:format";

  it("is written before the first record, and never again while it stands", async () => {
    const driver = memoryDriver();
    const written: string[] = [];
    const storage = createStoreStorage({
      driver: {
        ...driver,
        set(key, value) {
          written.push(key);
          return driver.set(key, value);
        },
      },
    });
    await storage.characters.list();
    expect(written).toStrictEqual([]);
    await storage.characters.put(character());
    await storage.personas.put(persona());
    expect(written).toStrictEqual([FORMAT, "character:C", "persona:P"]);
    expect(JSON.parse((await driver.get(FORMAT)) ?? "")).toStrictEqual({ version: 2 });
  });

  it("is raised before the first write to storage an older Racter wrote, which reads as it is", async () => {
    const driver = memoryDriver();
    await Promise.all([
      driver.set(FORMAT, JSON.stringify({ version: 1 })),
      driver.set("story:A", JSON.stringify(story())),
      driver.set("message:A:02", JSON.stringify(message())),
    ]);
    const storage = createStoreStorage({ driver });
    expect(await storage.messages.list(firstBranch("A"))).toStrictEqual([message()]);
    expect(JSON.parse((await driver.get(FORMAT)) ?? "")).toStrictEqual({ version: 1 });
    await storage.messages.put(message({ id: "03", parentId: "02" }));
    expect(JSON.parse((await driver.get(FORMAT)) ?? "")).toStrictEqual({ version: 2 });
  });

  it("is written again once the browser has cleared everything", async () => {
    const driver = memoryDriver();
    const storage = createStoreStorage({ driver });
    await storage.characters.put(character());
    await driver.clear("");
    await storage.characters.put(character());
    expect(await driver.get(FORMAT)).toBeDefined();
  });

  const operations: [string, (storage: Storage) => Promise<unknown>][] = [
    ["listing", (storage) => storage.stories.list()],
    ["getting", (storage) => storage.characters.get("C")],
    ["saving", (storage) => storage.personas.put(persona({ name: "Pilot" }))],
    ["adding memory", (storage) => storage.memory.add([version({ id: "V9" })])],
    ["deleting", (storage) => storage.stories.delete("A")],
    ["reading the key", (storage) => storage.keys.get("openrouter")],
  ];

  it.each(operations)("written by a newer Racter refuses %s and changes nothing", async (_, run) => {
    const driver = memoryDriver();
    const storage = createStoreStorage({ driver });
    await populate(storage);
    // The newer version arrives while this tab is open, as an upgrade in another tab does.
    await driver.set(FORMAT, JSON.stringify({ version: 3, upgradedFrom: 2 }));
    const read = async () => Promise.all((await driver.keys("")).map(async (key) => [key, await driver.get(key)]));
    const before = await read();
    const error: unknown = await run(storage).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(StorageError);
    expect(error).toMatchObject({ code: "storage.newer-format" });
    // Compared as one text, so a failure never prints the saved key.
    expect(JSON.stringify(await read()) === JSON.stringify(before)).toBe(true);
  });

  it("is not taken for written when writing it failed", async () => {
    const driver = memoryDriver();
    let isFull = true;
    const storage = createStoreStorage({
      driver: {
        ...driver,
        set(key, value) {
          if (isFull) {
            throw new Error("Interrupted write");
          }
          return driver.set(key, value);
        },
      },
    });
    await expect(storage.characters.put(character())).rejects.toBeInstanceOf(StoreError);
    isFull = false;
    await storage.characters.put(character());
    expect(await driver.get(FORMAT)).toBeDefined();
  });
});
