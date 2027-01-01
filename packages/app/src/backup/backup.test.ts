import { memoryDriver } from "@codenhub/store";
import { describe, expect, it } from "vitest";

import { createPreferences } from "../preferences";
import { createStoreStorage } from "../storage";
import { branch, character, message, modelUse, persona, savedKey, scene, story, version } from "../storage/fixtures";
import { FORMAT_VERSION } from "../storage/schema";
import { USER, firstBranch } from "../stories/schema";
import { exportEverything, exportStory } from "./export-backup";
import type { Backup } from "./format";
import { importBackup } from "./import-backup";
import { readBackup } from "./read-backup";

const PICTURE = "data:image/jpeg;base64,/9j/4AAQ";

/** A browser of its own: where Racter keeps things, and the raw records under it. */
function createBrowser(name = "new") {
  const driver = memoryDriver();
  let counter = 0;
  return {
    driver,
    storage: createStoreStorage({ driver }),
    preferences: createPreferences({ driver: memoryDriver() }),
    ids: () => `${name}-${String(++counter).padStart(3, "0")}`,
  };
}
type Browser = ReturnType<typeof createBrowser>;

/** One story of two characters, with memory that names people everywhere it can, and one of everything else. */
async function populate({ storage, preferences }: Browser) {
  await storage.characters.put(character({ picture: PICTURE }));
  await storage.characters.put(character({ id: "D", name: "Diver" }));
  await storage.personas.put(persona({ isDefault: true }));
  await storage.stories.put(
    story({
      cast: [{ characterId: "C" }, { characterId: "D", isSetAside: true }],
      directions: [{ id: "R", text: "Rain.", characterId: "D" }],
    }),
  );
  await storage.messages.put(message({ id: "01", author: USER, heardBy: ["C", "D"], text: "Hello." }));
  await storage.messages.put(
    message({ heardBy: ["D"], useId: "U2", usedDirections: [{ id: "Q", text: "Hurry.", characterId: "C" }] }),
  );
  const counts = { trust: 0, affection: 0, tension: 0 };
  await storage.memory.add([
    scene({ id: "V1" }),
    version(),
    version({ id: "V3", entryId: "plan", entry: { kind: "intention", text: "Dive.", holder: "D", status: "open" } }),
    version({
      id: "V4",
      characterId: "D",
      entryId: "wrong",
      entry: {
        kind: "grudge",
        person: "C",
        text: "Lied.",
        episodeIds: [],
        depth: "slight",
        mends: "Truth",
        status: "open",
      },
    }),
    version({
      id: "V5",
      characterId: "D",
      entryId: "emotions",
      entry: {
        kind: "emotions",
        mood: "Cold",
        relationships: [
          { person: "C", levels: counts, quietReplies: counts, pushes: counts },
          { person: USER, levels: counts, quietReplies: counts, pushes: counts },
        ],
      },
    }),
  ]);
  await storage.uses.put(modelUse());
  await preferences.setNextModelId("test/next");
  await preferences.setFavoriteModelIds(["test/one", "test/two"]);
}

async function readAll({ storage, preferences }: Browser) {
  const stories = await storage.stories.list();
  return {
    stories: await Promise.all(
      stories.map(async (one) => ({
        story: one,
        branches: await storage.branches.list(one.id),
        messages: await storage.messages.listAll(one.id),
        memory: (await storage.memory.listAll(one.id)).map(({ embedding: _, ...rest }) => rest),
      })),
    ),
    characters: await storage.characters.list(),
    personas: await storage.personas.list(),
    uses: await storage.uses.list(),
    nextModelId: await preferences.getNextModelId(),
    favoriteModelIds: await preferences.getFavoriteModelIds(),
  };
}

async function readRaw({ driver }: Browser) {
  const keys = [...(await driver.keys(""))].sort();
  return Promise.all(keys.map(async (key) => [key, await driver.get(key)]));
}

function fileOf(value: unknown) {
  return new Blob([JSON.stringify(value)]);
}

/** A file as it is written, header and all. */
type ExportedFile = Backup & { app: string; version: number };

async function parse(blob: Blob) {
  return JSON.parse(await blob.text()) as ExportedFile;
}

describe("exporting", () => {
  it("brings everything to an empty browser as it was, but for the vectors", async () => {
    const from = createBrowser();
    const to = createBrowser();
    await populate(from);

    const { file, leftOut } = await exportEverything(from);
    const result = await importBackup(to, await readBackup(file));

    expect(leftOut).toBe(0);
    expect(result).toEqual({ stories: 1, characters: 2, personas: 1, copies: 0, skipped: 0 });
    expect(await readAll(to)).toEqual(await readAll(from));
    expect(await file.text()).not.toContain("embedding");
  });

  it("holds only the story, its cast, and its persona when it is of one story", async () => {
    const from = createBrowser();
    const to = createBrowser();
    await populate(from);
    await from.storage.characters.put(character({ id: "E", name: "Elsewhere" }));
    await from.storage.personas.put(persona({ id: "Q", name: "Other" }));
    await from.storage.stories.put(story({ id: "B", cast: [{ characterId: "E" }], personaId: "Q" }));

    const { file } = await exportStory(from.storage, "A");
    await importBackup(to, await readBackup(file));

    const [all, arrived] = await Promise.all([readAll(from), readAll(to)]);
    expect(arrived).toEqual({
      stories: all.stories.filter(({ story: { id } }) => id === "A"),
      characters: all.characters.filter(({ id }) => id !== "E"),
      personas: all.personas.filter(({ id }) => id !== "Q"),
      uses: [],
      nextModelId: undefined,
      favoriteModelIds: [],
    });
  });

  it("never holds the key", async () => {
    const from = createBrowser();
    await populate(from);
    const saved = savedKey();
    await from.storage.keys.put(saved);

    const files = [await exportEverything(from), await exportStory(from.storage, "A")];

    for (const { file } of files) {
      // Compared here, so that a failure never prints the key.
      // oxlint-disable-next-line no-await-in-loop
      expect((await file.text()).includes(saved.key)).toBe(false);
    }
  });

  it("leaves out what cannot be read, and counts it", async () => {
    const from = createBrowser();
    await populate(from);
    const broken = ["character:X", "persona:X", "story:X", "model-use:X", "message:A:X", "memory:A:X"];
    await Promise.all(broken.map((key) => from.driver.set(key, "{}")));

    const all = await exportEverything(from);
    const one = await exportStory(from.storage, "A");

    expect(all.leftOut).toBe(6);
    expect((await readBackup(all.file)).stories).toHaveLength(1);
    expect(one.leftOut).toBe(2);
  });

  it("still exports a story whose character and persona cannot be read", async () => {
    const from = createBrowser();
    await populate(from);
    await Promise.all(["character:C", "persona:P"].map((key) => from.driver.set(key, "{}")));

    const { file, leftOut } = await exportStory(from.storage, "A");

    expect(leftOut).toBe(2);
    expect(await readBackup(file)).toMatchObject({
      stories: [{ story: { id: "A" } }],
      characters: [{ id: "D" }],
      personas: [],
    });
  });

  it("refuses to write a file larger than an import reads", async () => {
    const from = createBrowser();
    await populate(from);
    const { size } = (await exportEverything(from)).file;

    await expect(exportEverything(from, size)).resolves.toMatchObject({ leftOut: 0 });
    await expect(exportEverything(from, size - 1)).rejects.toMatchObject({ code: "backup.export-too-large" });
  });

  it("says when the story is gone", async () => {
    await expect(exportStory(createBrowser().storage, "A")).rejects.toMatchObject({
      code: "simulation.story-missing",
    });
  });
});

describe("reading a file", () => {
  async function exported() {
    const from = createBrowser();
    await populate(from);
    return parse((await exportEverything(from)).file);
  }

  it("accepts a file of exactly the limit and refuses one byte more", async () => {
    const text = JSON.stringify(await exported());
    const { size } = new Blob([text]);

    await expect(readBackup(new Blob([text]), size)).resolves.toBeDefined();
    await expect(readBackup(new Blob([text, " "]), size)).rejects.toMatchObject({ code: "backup.too-large" });
  });

  it("refuses a file from a newer Racter, whatever else is in it", async () => {
    await expect(readBackup(fileOf({ app: "racter", version: FORMAT_VERSION + 1, sagas: [] }))).rejects.toMatchObject({
      code: "backup.newer-format",
    });
  });

  it.each<[string, (file: ExportedFile) => unknown]>([
    ["another app's file", (file) => ({ ...file, app: "other" })],
    ["a list", () => []],
    ["no version", ({ version: _, ...rest }) => rest],
    ["a missing part", ({ personas: _, ...rest }) => rest],
    ["a story that does not fit", (file) => ((file.stories[0]!.story.title = "x".repeat(201)), file)],
    ["a message of another story", (file) => ((file.stories[0]!.messages[0]!.storyId = "B"), file)],
    ["memory of another story", (file) => ((file.stories[0]!.memory[0]!.storyId = "B"), file)],
    ["an id storage refuses", (file) => ((file.characters[0]!.id = "a:b"), file)],
    ["an id storage refuses, inside memory", (file) => ((file.stories[0]!.memory[0]!.entryId = "a:b"), file)],
    ["an id storage refuses, inside a message", (file) => ((file.stories[0]!.messages[0]!.author = "a:b"), file)],
    ["two characters with one id", (file) => (file.characters.push(file.characters[0]!), file)],
    ["two messages with one id", (file) => (file.stories[0]!.messages.push(file.stories[0]!.messages[0]!), file)],
    ["a branch of another story", (file) => ((file.stories[0]!.branches = [branch({ storyId: "B" })]), file)],
    ["two branches with one id", (file) => ((file.stories[0]!.branches = [branch(), branch()]), file)],
    ["an id storage refuses, inside a branch", (file) => ((file.stories[0]!.branches = [branch({ id: "a:b" })]), file)],
    ["a message that follows itself", (file) => ((file.stories[0]!.messages[1]!.parentId = "02"), file)],
    ["a message before the one it follows", (file) => ((file.stories[0]!.messages[0]!.parentId = "02"), file)],
    ["a branch before its split point", (file) => ((file.stories[0]!.branches = [branch({ splitId: "04" })]), file)],
    ["a picture at an address", (file) => ((file.characters[0]!.picture = "https://example.com/a.png"), file)],
    [
      "a drawing, which can hold code",
      (file) => ((file.personas[0]!.picture = "data:image/svg+xml;base64,AAAA"), file),
    ],
  ])("refuses %s", async (_, change) => {
    await expect(readBackup(fileOf(change(await exported())))).rejects.toMatchObject({ code: "backup.unreadable" });
  });

  it.each([
    ["nothing", new Blob([])],
    ["half a file", new Blob(['{"app":"racter","version":1,"stor'])],
    ["what is not text", new Blob([new Uint8Array([0xff, 0xfe, 0x00])])],
  ])("refuses %s", async (_, file) => {
    await expect(readBackup(file)).rejects.toMatchObject({ code: "backup.unreadable" });
  });

  it("refuses a file with a damaged letter, rather than changing the text in silence", async () => {
    const bytes = new TextEncoder().encode(JSON.stringify(await exported()));
    bytes[new TextDecoder().decode(bytes).indexOf("Hello.")] = 0xff;

    await expect(readBackup(new Blob([bytes]))).rejects.toMatchObject({ code: "backup.unreadable" });
  });

  it("drops what a file adds, such as vectors and a key", async () => {
    const file = { ...(await exported()), keys: [{ provider: "openrouter" }] };
    file.stories[0]!.memory[1]!.embedding = { model: "test/embedding", vector: [1] };

    const text = JSON.stringify(await readBackup(fileOf(file)));

    expect(text).not.toContain("embedding");
    expect(text).not.toContain("openrouter");
  });
});

describe("importing beside what is there", () => {
  async function backupOf(browser: Browser) {
    return readBackup((await exportEverything(browser)).file);
  }

  it("adds nothing when everything is there already", async () => {
    const browser = createBrowser();
    await populate(browser);
    const before = await readRaw(browser);

    const result = await importBackup(browser, await backupOf(browser));

    expect(result).toEqual({ stories: 0, characters: 0, personas: 0, copies: 0, skipped: 4 });
    expect(await readRaw(browser)).toEqual(before);
  });

  describe("with branches", () => {
    /** The story of `populate`, which from its first message on also goes another way, with the diver alone. */
    async function addBranch({ storage }: Browser) {
      const settings = {
        ...(await storage.stories.get("A"))!,
        cast: [{ characterId: "D" }],
        directions: [{ id: "S", text: "Snow.", characterId: "D" }],
        updatedAt: 8,
      };
      await storage.branches.split(firstBranch("A"), {
        id: "03",
        name: "Alone",
        splitId: "01",
        settings,
        createdAt: 7,
      });
      const reply = message({ id: "04", parentId: "01", branchId: "03", author: "D", text: "Only me." });
      await storage.messages.put(reply);
      await storage.memory.add([version({ id: "V6", characterId: "D", afterMessageId: "04" })]);
    }

    it("brings every branch to another browser, with what each remembers and how it is played", async () => {
      const from = createBrowser();
      const to = createBrowser();
      await populate(from);
      await addBranch(from);

      await importBackup(to, await backupOf(from));

      expect(await readAll(to)).toEqual(await readAll(from));
      const read = async ({ storage }: Browser, branchId: string) => {
        const ref = { storyId: "A", branchId };
        const [messages, memory] = await Promise.all([storage.messages.list(ref), storage.memory.list(ref)]);
        return { messages, memory: memory.map(({ id }) => id) };
      };
      expect(await read(to, "first")).toEqual(await read(from, "first"));
      expect(await read(to, "03")).toEqual(await read(from, "03"));
    });

    it("holds who plays in any branch when it is of one story", async () => {
      const browser = createBrowser();
      await populate(browser);
      await addBranch(browser);
      await browser.storage.characters.put(character({ id: "E", name: "Newcomer" }));
      await browser.storage.characters.put(character({ id: "F", name: "Stranger" }));
      const [, alone] = await browser.storage.branches.list("A");
      await browser.storage.branches.put({ ...alone!, cast: [{ characterId: "D" }, { characterId: "E" }] });

      const { file } = await exportStory(browser.storage, "A");

      expect((await readBackup(file)).characters.map(({ id }) => id).sort()).toEqual(["C", "D", "E"]);
    });

    it("skips one that is there already, and brings in beside it one whose branch went further", async () => {
      const browser = createBrowser();
      await populate(browser);
      await addBranch(browser);
      const backup = await backupOf(browser);

      await expect(importBackup(browser, backup)).resolves.toMatchObject({ stories: 0, copies: 0 });
      await browser.storage.branches.put({ ...(await browser.storage.branches.list("A"))[1]!, name: "Gone" });
      await expect(importBackup(browser, backup)).resolves.toMatchObject({ stories: 1, copies: 1 });
      expect(await browser.storage.branches.list("new-001")).toEqual(
        backup.stories[0]!.branches!.map((one) => ({ ...one, storyId: "new-001" })),
      );
    });

    it("points each branch at the copies of its cast", async () => {
      const from = createBrowser();
      const to = createBrowser();
      await populate(from);
      await addBranch(from);
      await to.storage.characters.put(character({ id: "D", name: "Somebody else" }));

      await importBackup(to, await backupOf(from));

      const [, alone] = await to.storage.branches.list("A");
      expect(alone).toMatchObject({
        cast: [{ characterId: "new-001" }],
        directions: [{ id: "S", text: "Snow.", characterId: "new-001" }],
      });
    });

    it("leaves out a branch and a message that cannot be read, and is still accepted", async () => {
      const browser = createBrowser();
      await populate(browser);
      await addBranch(browser);
      await browser.driver.set("branch:A:03", "{}");
      await browser.driver.set("message:A:01", "{}");

      const { file, leftOut } = await exportStory(browser.storage, "A");
      const to = createBrowser();
      await importBackup(to, await readBackup(file));

      expect(leftOut).toBe(2);
      expect((await to.storage.messages.list(firstBranch("A"))).map(({ id }) => id)).toEqual(["02"]);
    });
  });

  it("reads a file from before branches existed", async () => {
    const from = createBrowser();
    const to = createBrowser();
    await populate(from);
    const file = await parse((await exportEverything(from)).file);
    delete file.stories[0]!.branches;

    await importBackup(to, await readBackup(fileOf({ ...file, version: 1 })));

    expect(await readAll(to)).toEqual(await readAll(from));
  });

  it("adds nothing when the story only had its vectors computed again since", async () => {
    const from = createBrowser();
    const to = createBrowser();
    await populate(from);
    const backup = await backupOf(from);
    await importBackup(to, backup);
    await to.storage.memory.add([version({ id: "W1", createdAt: 99 })]);

    await expect(importBackup(to, backup)).resolves.toMatchObject({ stories: 0, copies: 0 });
    // The same the other way round, for a file exported since.
    await expect(importBackup(from, await backupOf(to))).resolves.toMatchObject({ stories: 0, copies: 0 });
  });

  it("brings an older copy of a story in beside the one played further, on the same cast", async () => {
    const browser = createBrowser();
    await populate(browser);
    const backup = await backupOf(browser);
    await browser.storage.messages.put(message({ id: "03", author: USER, text: "And then?" }));
    await browser.storage.stories.put({ ...(await browser.storage.stories.get("A"))!, updatedAt: 9 });
    const before = await readAll(browser);

    const result = await importBackup(browser, backup);

    expect(result).toEqual({ stories: 1, characters: 0, personas: 0, copies: 1, skipped: 3 });
    const after = await readAll(browser);
    expect(after.stories).toHaveLength(2);
    expect(after.stories[0]).toEqual(before.stories[0]);
    expect(after.stories[1]).toEqual({
      story: { ...backup.stories[0]!.story, id: "new-001" },
      branches: [],
      messages: backup.stories[0]!.messages.map((one) => ({ ...one, storyId: "new-001" })),
      memory: backup.stories[0]!.memory.map((one) => ({ ...one, storyId: "new-001" })),
    });
    // What a model did happened once, however many copies of the story there are.
    expect(after.uses).toEqual(before.uses);

    const again = await importBackup(browser, backup);
    expect(again).toMatchObject({ stories: 0, copies: 0 });
  });

  it("points a story at the copies of its cast and persona, everywhere it names them", async () => {
    const browser = createBrowser();
    await populate(browser);
    const backup = await backupOf(browser);
    await browser.storage.characters.put(character({ name: "Keeper, older" }));
    await browser.storage.characters.put(character({ id: "D", name: "Diver, older" }));
    await browser.storage.personas.put(persona({ name: "Captain", isDefault: true }));
    await browser.storage.stories.put(story({ title: "Changed" }));

    await importBackup(browser, backup);

    const characters = await browser.storage.characters.list();
    const keeper = characters.find(({ name }) => name === "Keeper")!.id;
    const diver = characters.find(({ name }) => name === "Diver")!.id;
    const sailor = (await browser.storage.personas.list()).find(({ name }) => name === "Sailor")!.id;
    expect(new Set([keeper, diver, "C", "D"]).size).toBe(4);
    const copy = (await readAll(browser)).stories.find(({ story: one }) => one.id !== "A")!;
    // Every place a person is named reads the same once the copies are given their first ids back.
    const text = JSON.stringify(copy)
      .replaceAll(JSON.stringify(copy.story.id), '"A"')
      .replaceAll(JSON.stringify(keeper), '"C"')
      .replaceAll(JSON.stringify(diver), '"D"')
      .replaceAll(JSON.stringify(sailor), '"P"');
    expect(JSON.parse(text)).toEqual(backup.stories[0]);
    expect(JSON.stringify(copy)).not.toMatch(/"[CDP]"/);

    await expect(importBackup(browser, backup)).resolves.toMatchObject({ copies: 0, skipped: 4 });
  });

  it("leaves a story alone when only its character was edited since", async () => {
    const browser = createBrowser();
    await populate(browser);
    const backup = await backupOf(browser);
    await browser.storage.characters.put(character({ description: "Left the lighthouse." }));

    const result = await importBackup(browser, backup);

    expect(result).toEqual({ stories: 0, characters: 1, personas: 0, copies: 1, skipped: 3 });
    expect(await browser.storage.characters.get("C")).toMatchObject({ description: "Left the lighthouse." });
  });

  it("never writes over a record that cannot be read", async () => {
    const from = createBrowser();
    await populate(from);
    const to = createBrowser();
    const broken = ["character:C", "persona:P", "story:A", "model-use:U2"];
    await Promise.all(broken.map((key) => to.driver.set(key, '{"id":"damaged"}')));

    await importBackup(to, await backupOf(from));

    expect(await Promise.all(broken.map((key) => to.driver.get(key)))).toEqual(broken.map(() => '{"id":"damaged"}'));
    expect(await to.storage.stories.list()).toHaveLength(1);
  });

  it("keeps what a deleted story left behind out of the one that returns", async () => {
    const from = createBrowser();
    await populate(from);
    const to = createBrowser();
    await to.storage.messages.put(message({ id: "09", text: "Left behind." }));

    await importBackup(to, await backupOf(from));

    expect((await to.storage.messages.listAll("A")).map(({ id }) => id)).toEqual(["01", "02"]);
  });

  it("keeps the preferences and the default persona already chosen", async () => {
    const from = createBrowser();
    await populate(from);
    const to = createBrowser();
    await to.storage.personas.put(persona({ id: "Q", name: "Mine", isDefault: true }));
    await to.preferences.setNextModelId("test/mine");
    await to.preferences.setFavoriteModelIds(["test/mine"]);
    const backup = await backupOf(from);

    await importBackup(to, backup);

    expect((await to.storage.personas.list()).filter(({ isDefault }) => isDefault).map(({ id }) => id)).toEqual(["Q"]);
    expect(await to.preferences.getNextModelId()).toBe("test/mine");
    expect(await to.preferences.getFavoriteModelIds()).toEqual(["test/mine"]);
    // Losing the default to that is not a difference.
    await expect(importBackup(to, backup)).resolves.toMatchObject({ personas: 0, copies: 0 });
  });

  it("leaves no story in part when the browser stops writing, and finishes on the next try", async () => {
    const from = createBrowser();
    await populate(from);
    const backup = await backupOf(from);
    const driver = memoryDriver();
    let isFull = true;
    const to = {
      ...createBrowser(),
      driver,
      storage: createStoreStorage({
        driver: {
          ...driver,
          async set(key, value, options) {
            if (isFull && key.startsWith("memory:")) {
              throw new DOMException("full", "QuotaExceededError");
            }
            await driver.set(key, value, options);
          },
        },
      }),
    };

    await expect(importBackup(to, backup)).rejects.toMatchObject({ code: "store.quota_exceeded" });
    expect((await driver.keys("")).filter((key) => /^(story|message|memory):/.test(key))).toEqual([]);

    isFull = false;
    await expect(importBackup(to, backup)).resolves.toMatchObject({ stories: 1, characters: 0, copies: 0 });
    expect((await readAll(to)).stories).toEqual((await readAll(from)).stories);
  });
});
