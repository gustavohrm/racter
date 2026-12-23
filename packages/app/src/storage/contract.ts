import { assert, beforeEach, describe, expect, it } from "vitest";

import type { Story } from "../stories/schema";
import { character, message, modelUse, persona, savedKey, scene, story, version } from "./fixtures";
import type { SavedKey, Storage } from "./types";

interface StorageHarness {
  storage: Storage;
  cleanup?: () => Promise<void>;
}

// Never include the stored value in an assertion diff.
function expectKey(actual: SavedKey | undefined, expected: SavedKey) {
  expect(actual?.provider).toBe(expected.provider);
  expect(actual?.addedAt).toBe(expected.addedAt);
  expect(actual?.key === expected.key).toBe(true);
}

/**
 * Registers the tests every storage implementation must pass.
 *
 * @param name - The implementation shown in the test report.
 * @param createHarness - Opens fresh, empty storage for each test. Its cleanup runs even on failure.
 */
export function describeStorageContract(name: string, createHarness: () => Promise<StorageHarness>): void {
  describe(`${name} storage`, () => {
    let storage: Storage;
    beforeEach(async () => {
      const harness = await createHarness();
      storage = harness.storage;
      return harness.cleanup;
    });

    it("returns a copy of a character on each get and list", async () => {
      await storage.characters.put(character());
      const found = await storage.characters.get("C");
      expect(found).toStrictEqual(character());
      assert(found);
      found.personality.temperament.relationship.trust = -3;
      const [listed] = await storage.characters.list();
      expect(listed).toStrictEqual(character());
      assert(listed);
      listed.personality.voice = "Loud";
      expect(await storage.characters.get("C")).toStrictEqual(character());
    });

    it("replaces a character with the same id, including removal of optional fields", async () => {
      const replacement = character({ name: "Guide" });
      delete replacement.openingMessage;
      await storage.characters.put(character());
      await storage.characters.put(replacement);
      expect(await storage.characters.list()).toStrictEqual([replacement]);
    });

    it("lists characters by name then id", async () => {
      const first = character({ id: "B", name: "Z" });
      const second = character({ id: "C", name: "Z" });
      const last = character({ id: "A", name: "a" });
      await Promise.all([last, second, first].map((record) => storage.characters.put(record)));
      expect(await storage.characters.list()).toStrictEqual([first, second, last]);
    });

    it("returns a copy of a persona on each get and list", async () => {
      await storage.personas.put(persona());
      const found = await storage.personas.get("P");
      expect(found).toStrictEqual(persona());
      assert(found);
      found.description = "Changed";
      const [listed] = await storage.personas.list();
      expect(listed).toStrictEqual(persona());
      assert(listed);
      listed.name = "Changed";
      expect(await storage.personas.get("P")).toStrictEqual(persona());
    });

    it("lists personas by name then id", async () => {
      const first = persona({ id: "B", name: "Z" });
      const second = persona({ id: "C", name: "Z" });
      const last = persona({ id: "A", name: "a" });
      await Promise.all([last, second, first].map((record) => storage.personas.put(record)));
      expect(await storage.personas.list()).toStrictEqual([first, second, last]);
    });

    it("clears the previous default when replacing a persona with the new default", async () => {
      await storage.personas.put(persona({ isDefault: true }));
      await storage.personas.put(persona({ id: "Q" }));
      expect((await storage.personas.get("P"))?.isDefault).toBe(true);
      const replacement = persona({ id: "Q", isDefault: true, description: "A pilot" });
      await storage.personas.put(replacement);
      expect(await storage.personas.list()).toStrictEqual([persona(), replacement]);
    });

    it("refuses to delete a persona and names only its stories in id order", async () => {
      const stories = [story({ id: "B", updatedAt: 5 }), story(), story({ id: "C", personaId: "Q" })];
      await Promise.all([storage.personas.put(persona()), ...stories.map((record) => storage.stories.put(record))]);
      expect(await storage.personas.delete("P")).toStrictEqual({ status: "in-use", storyIds: ["A", "B"] });
      expect(await storage.personas.get("P")).toStrictEqual(persona());
      expect(await storage.stories.list()).toStrictEqual(stories);
    });

    it("deletes an unused persona even when other personas have stories", async () => {
      await Promise.all([storage.personas.put(persona()), storage.stories.put(story({ personaId: "Q" }))]);
      expect(await storage.personas.delete("P")).toStrictEqual({ status: "deleted" });
      expect(await storage.personas.get("P")).toBeUndefined();
      expect(await storage.personas.delete("P")).toStrictEqual({ status: "deleted" });
    });

    it("returns a copy of a story on each get and list", async () => {
      await storage.stories.put(story());
      const found = await storage.stories.get("A");
      expect(found).toStrictEqual(story());
      assert(found);
      found.title = "Changed";
      const [listed] = await storage.stories.list();
      expect(listed).toStrictEqual(story());
      assert(listed);
      listed.scenario = "Changed";
      expect(await storage.stories.get("A")).toStrictEqual(story());
    });

    it("replaces a story with the same id without losing its contents", async () => {
      await putStory(story());
      const replacement = story({ title: "High tide" });
      await storage.stories.put(replacement);
      expect(await storage.stories.list()).toStrictEqual([replacement]);
      await expectContents("A");
    });

    it("lists stories by most recent activity then id", async () => {
      const first = story({ id: "B", updatedAt: 6 });
      const second = story({ id: "C", updatedAt: 6 });
      const last = story({ id: "A", createdAt: 4, updatedAt: 5 });
      await Promise.all([last, second, first].map((record) => storage.stories.put(record)));
      expect(await storage.stories.list()).toStrictEqual([first, second, last]);
    });

    it("lists copies of messages including their thoughts", async () => {
      await storage.messages.put(message());
      const [found] = await storage.messages.list("A");
      expect(found).toStrictEqual(message());
      assert(found?.thoughts);
      found.thoughts.recalled.push("Changed");
      expect(await storage.messages.list("A")).toStrictEqual([message()]);
    });

    it("lists only the story's messages, oldest first with ties by id", async () => {
      const first = message({ id: "01", createdAt: 3 });
      const last = message({ id: "03" });
      await Promise.all(
        [last, message(), first, message({ storyId: "AB" })].map((record) => storage.messages.put(record)),
      );
      expect(await storage.messages.list("A")).toStrictEqual([first, message(), last]);
      expect(await storage.messages.list("AB")).toStrictEqual([message({ storyId: "AB" })]);
    });

    it("replaces a message with the same id in the same story", async () => {
      const replacement = message({ text: "The light is back." });
      await storage.messages.put(message());
      await storage.messages.put(replacement);
      expect(await storage.messages.list("A")).toStrictEqual([replacement]);
    });

    it("lists copies of memory versions including their embeddings", async () => {
      await storage.memory.add([version()]);
      const [found] = await storage.memory.list("A");
      expect(found).toStrictEqual(version());
      assert(found?.embedding);
      found.embedding.vector[0] = 0;
      expect(await storage.memory.list("A")).toStrictEqual([version()]);
    });

    it("keeps earlier versions of the same entry in id order across mixed-story batches", async () => {
      const first = version({ id: "V1", createdAt: 4 });
      const last = version({ id: "V3", isDeleted: true });
      const other = version({ storyId: "AB" });
      await storage.memory.add([first]);
      await storage.memory.add([last, other, version()]);
      expect(await storage.memory.list("A")).toStrictEqual([first, version(), last]);
      expect(await storage.memory.list("AB")).toStrictEqual([other]);
    });

    async function putStory(record: Story) {
      await storage.stories.put(record);
      await Promise.all([
        storage.messages.put(message({ storyId: record.id })),
        storage.memory.add([version({ storyId: record.id })]),
      ]);
    }

    async function expectContents(storyId: string) {
      const [messages, versions] = await Promise.all([storage.messages.list(storyId), storage.memory.list(storyId)]);
      expect(messages).toStrictEqual([message({ storyId })]);
      expect(versions).toStrictEqual([version({ storyId })]);
    }

    async function expectDeleted(storyId: string) {
      const [record, messages, versions] = await Promise.all([
        storage.stories.get(storyId),
        storage.messages.list(storyId),
        storage.memory.list(storyId),
      ]);
      expect(record).toBeUndefined();
      expect(messages).toStrictEqual([]);
      expect(versions).toStrictEqual([]);
    }

    it("deletes only the chosen story and its messages and memory, even on retry", async () => {
      const other = story({ id: "AB" });
      await Promise.all([putStory(story()), putStory(other)]);
      await storage.stories.delete("A");
      await expectDeleted("A");
      await storage.stories.delete("A");
      expect(await storage.stories.list()).toStrictEqual([other]);
      await expectContents("AB");
    });

    it("deletes a character and all its stories and their contents, even on retry", async () => {
      const other = story({ id: "AB", cast: [{ characterId: "D" }] });
      await Promise.all([storage.characters.put(character()), storage.characters.put(character({ id: "D" }))]);
      await Promise.all([putStory(story()), putStory(story({ id: "B" })), putStory(other)]);
      expect(await storage.characters.delete("C")).toStrictEqual({ status: "deleted" });
      expect(await storage.characters.get("C")).toBeUndefined();
      await Promise.all([expectDeleted("A"), expectDeleted("B")]);
      expect(await storage.characters.delete("C")).toStrictEqual({ status: "deleted" });
      expect(await storage.characters.list()).toStrictEqual([character({ id: "D" })]);
      expect(await storage.stories.list()).toStrictEqual([other]);
      await expectContents("AB");
    });

    it("refuses to delete a character who shares a story, naming those stories in id order", async () => {
      const shared = [{ characterId: "D" }, { characterId: "C", isSetAside: true }];
      const alone = story({ id: "A" });
      await Promise.all([storage.characters.put(character()), storage.characters.put(character({ id: "D" }))]);
      await Promise.all([
        putStory(story({ id: "B2", cast: shared })),
        putStory(story({ id: "B1", cast: shared })),
        putStory(alone),
      ]);
      expect(await storage.characters.delete("C")).toStrictEqual({ status: "in-use", storyIds: ["B1", "B2"] });
      expect(await storage.characters.get("C")).toStrictEqual(character());
      expect(await storage.stories.get("A")).toStrictEqual(alone);
      await expectContents("A");
    });

    it("lists one character's memory with what belongs to the story, and without the others'", async () => {
      const hers = version({ id: "V1" });
      const his = version({ id: "V2", characterId: "D" });
      const shared = scene({ id: "V3" });
      await storage.memory.add([shared, his, hers]);
      expect(await storage.memory.list("A", "C")).toStrictEqual([hers, shared]);
      expect(await storage.memory.list("A", "D")).toStrictEqual([his, shared]);
      expect(await storage.memory.list("A")).toStrictEqual([hers, his, shared]);
    });

    it("reports nothing unreadable among records it wrote itself", async () => {
      await Promise.all([
        storage.characters.put(character()),
        storage.personas.put(persona()),
        putStory(story()),
        storage.uses.put(modelUse()),
      ]);
      expect(await storage.characters.listUnreadable()).toStrictEqual([]);
      expect(await storage.personas.listUnreadable()).toStrictEqual([]);
      expect(await storage.stories.listUnreadable()).toStrictEqual([]);
      expect(await storage.messages.listUnreadable("A")).toStrictEqual([]);
      expect(await storage.memory.listUnreadable("A")).toStrictEqual([]);
      expect(await storage.uses.listUnreadable()).toStrictEqual([]);
    });

    describe("discarding memory", () => {
      const before = message({ id: "01" });
      const after = message({ id: "03" });
      const kept = version({ id: "V3", afterMessageId: "01" });

      beforeEach(async () => {
        await Promise.all([
          storage.messages.put(before),
          storage.messages.put(message()),
          storage.messages.put(after),
          storage.memory.add([version({ id: "V1", afterMessageId: "03" }), version(), kept]),
          putStory(story({ id: "AB" })),
        ]);
      });

      it("deletes just the selected message and discards memory from that message on", async () => {
        await storage.messages.delete("A", "02");
        expect(await storage.messages.list("A")).toStrictEqual([before, after]);
        expect(await storage.memory.list("A")).toStrictEqual([kept]);
        await storage.messages.delete("A", "02");
        await expectContents("AB");
      });

      it("discards memory from the boundary inclusive without touching any message", async () => {
        await storage.memory.discardFrom("A", "02");
        expect(await storage.memory.list("A")).toStrictEqual([kept]);
        expect(await storage.messages.list("A")).toStrictEqual([before, message(), after]);
        await expectContents("AB");
      });
    });

    it("lists what models did, oldest first with ties by id, and gives a copy of one", async () => {
      const first = modelUse({ id: "U3", at: 5 });
      const last = modelUse({ id: "U4" });
      await Promise.all([last, modelUse(), first].map((record) => storage.uses.put(record)));
      expect(await storage.uses.list()).toStrictEqual([first, modelUse(), last]);
      const found = await storage.uses.get("U2");
      expect(found).toStrictEqual(modelUse());
      assert(found);
      found.cost = 9;
      expect(await storage.uses.get("U2")).toStrictEqual(modelUse());
      expect(await storage.uses.get("U9")).toBeUndefined();
    });

    it("replaces what a model did, including removal of a refusal taken back", async () => {
      const replacement = modelUse();
      delete replacement.refusal;
      await storage.uses.put(modelUse());
      await storage.uses.put(replacement);
      expect(await storage.uses.list()).toStrictEqual([replacement]);
    });

    it("keeps what models did in a story that is deleted, or whose character is", async () => {
      const other = modelUse({ id: "U3", storyId: "B" });
      await Promise.all([
        storage.characters.put(character()),
        putStory(story()),
        putStory(story({ id: "B" })),
        storage.uses.put(modelUse()),
        storage.uses.put(other),
      ]);
      await storage.stories.delete("A");
      await storage.characters.delete("C");
      expect(await storage.uses.list()).toStrictEqual([modelUse(), other]);
    });

    it("returns a copy of the saved key", async () => {
      const original = savedKey();
      await storage.keys.put({ ...original });
      const found = await storage.keys.get(original.provider);
      expectKey(found, original);
      assert(found);
      found.addedAt = 2;
      expectKey(await storage.keys.get(original.provider), original);
    });

    it("replaces the saved key for the same provider", async () => {
      const replacement = savedKey(2);
      await storage.keys.put(savedKey());
      await storage.keys.put(replacement);
      const found = await storage.keys.get(replacement.provider);
      expect(found?.addedAt).toBe(replacement.addedAt);
      expect(found?.key === replacement.key).toBe(true);
    });

    it("removes a saved key and accepts a repeated deletion", async () => {
      const original = savedKey();
      await storage.keys.put(original);
      expectKey(await storage.keys.get(original.provider), original);
      await storage.keys.delete("openrouter");
      expect((await storage.keys.get("openrouter")) === undefined).toBe(true);
      await storage.keys.delete("openrouter");
    });
  });
}
