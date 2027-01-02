import { assert, beforeEach, describe, expect, it } from "vitest";

import { listLatest } from "../memory/order";
import { isPinInForce } from "../memory/pins";
import type { MemoryVersion } from "../memory/schema";
import { firstBranch, type Story } from "../stories/schema";
import { character, message, modelUse, persona, savedKey, scene, story, version } from "./fixtures";
import type { BranchStart, SavedKey, Storage } from "./types";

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
      const [found] = await storage.messages.list(firstBranch("A"));
      expect(found).toStrictEqual(message());
      assert(found?.thoughts);
      found.thoughts.recalled.push("Changed");
      expect(await storage.messages.list(firstBranch("A"))).toStrictEqual([message()]);
    });

    it("lists only the story's messages, oldest first with ties by id", async () => {
      const first = message({ id: "01", createdAt: 3 });
      const last = message({ id: "03" });
      await Promise.all(
        [last, message(), first, message({ storyId: "AB" })].map((record) => storage.messages.put(record)),
      );
      expect(await storage.messages.list(firstBranch("A"))).toStrictEqual([first, message(), last]);
      expect(await storage.messages.list(firstBranch("AB"))).toStrictEqual([message({ storyId: "AB" })]);
    });

    it("replaces a message with the same id in the same story", async () => {
      const replacement = message({ text: "The light is back." });
      await storage.messages.put(message());
      await storage.messages.put(replacement);
      expect(await storage.messages.list(firstBranch("A"))).toStrictEqual([replacement]);
    });

    it("lists copies of memory versions including their embeddings", async () => {
      await storage.memory.add([version()]);
      const [found] = await storage.memory.list(firstBranch("A"));
      expect(found).toStrictEqual(version());
      assert(found?.embedding);
      found.embedding.vector[0] = 0;
      expect(await storage.memory.list(firstBranch("A"))).toStrictEqual([version()]);
    });

    it("keeps earlier versions of the same entry in id order across mixed-story batches", async () => {
      const first = version({ id: "V1", createdAt: 4 });
      const last = version({ id: "V3", isDeleted: true });
      const other = version({ storyId: "AB" });
      await storage.memory.add([first]);
      await storage.memory.add([last, other, version()]);
      expect(await storage.memory.list(firstBranch("A"))).toStrictEqual([first, version(), last]);
      expect(await storage.memory.list(firstBranch("AB"))).toStrictEqual([other]);
    });

    async function putStory(record: Story) {
      await storage.stories.put(record);
      await Promise.all([
        storage.messages.put(message({ storyId: record.id })),
        storage.memory.add([version({ storyId: record.id })]),
      ]);
    }

    async function expectContents(storyId: string) {
      const [messages, versions] = await Promise.all([
        storage.messages.list(firstBranch(storyId)),
        storage.memory.list(firstBranch(storyId)),
      ]);
      expect(messages).toStrictEqual([message({ storyId })]);
      expect(versions).toStrictEqual([version({ storyId })]);
    }

    async function expectDeleted(storyId: string) {
      const [record, messages, versions] = await Promise.all([
        storage.stories.get(storyId),
        storage.messages.list(firstBranch(storyId)),
        storage.memory.list(firstBranch(storyId)),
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

    it("lists one character's memory without the others', the scene included", async () => {
      const hers = version({ id: "V1" });
      const his = version({ id: "V2", characterId: "D" });
      const herScene = scene({ id: "V3" });
      await storage.memory.add([herScene, his, hers]);
      expect(await storage.memory.list(firstBranch("A"), "C")).toStrictEqual([hers, herScene]);
      expect(await storage.memory.list(firstBranch("A"), "D")).toStrictEqual([his]);
      expect(await storage.memory.list(firstBranch("A"))).toStrictEqual([hers, his, herScene]);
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
        expect(await storage.messages.list(firstBranch("A"))).toStrictEqual([before, after]);
        expect(await storage.memory.list(firstBranch("A"))).toStrictEqual([kept]);
        await storage.messages.delete("A", "02");
        await expectContents("AB");
      });

      const pinned = (id: string, overrides: Partial<MemoryVersion> = {}) =>
        version({
          id,
          entryId: "promise",
          source: "user",
          entry: { kind: "fact", text: "She promised.", isPinned: true, messageIds: ["02", "03"] },
          ...overrides,
        });
      const unpinned: MemoryVersion["entry"] = { kind: "fact", text: "She promised." };

      it("keeps what the user pinned, as they wrote it", async () => {
        const worked = version({ id: "V4", entryId: "promise", entry: unpinned });
        const edited = pinned("V6", { afterMessageId: "03" });
        await storage.memory.add([worked, pinned("V5"), edited]);
        await storage.memory.discardFrom("A", "02");
        expect(await storage.memory.listAll("A")).toStrictEqual([kept, pinned("V5"), edited]);
      });

      it("keeps what the user unpinned or deleted that way when it was pinned before, and else discards it", async () => {
        const from = pinned("V4", { afterMessageId: "01" });
        const freed = version({ ...pinned("V5"), entry: unpinned });
        const pinnedHere = pinned("V6", { entryId: "other" });
        const deleted = pinned("V7", { entryId: "other", isDeleted: true });
        await storage.memory.add([from, freed, pinnedHere, deleted]);
        await storage.memory.discardFrom("A", "02");
        expect(await storage.memory.listAll("A")).toStrictEqual([kept, from, freed]);
      });

      it("gives what was pinned at a deleted message the place before it, and no longer names the message", async () => {
        await storage.memory.add([pinned("V4"), pinned("V5", { entryId: "later", afterMessageId: "03" })]);
        await storage.messages.delete("A", "02");
        const without = (entry: MemoryVersion["entry"], messageIds: string[]) =>
          ({ ...entry, messageIds }) as MemoryVersion["entry"];
        expect(await storage.memory.listAll("A")).toStrictEqual([
          kept,
          { ...pinned("V4", { afterMessageId: "01" }), entry: without(pinned("V4").entry, ["03"]) },
          {
            ...pinned("V5", { entryId: "later", afterMessageId: "03" }),
            entry: without(pinned("V5").entry, ["03"]),
          },
        ]);
        await storage.messages.delete("A", "01");
        await storage.messages.delete("A", "03");
        const places = (await storage.memory.list(firstBranch("A"))).map(({ id, afterMessageId }) => [
          id,
          afterMessageId < "01",
        ]);
        expect(places).toEqual([
          ["V4", true],
          ["V5", true],
        ]);
      });

      it("discards memory from the boundary inclusive without touching any message", async () => {
        await storage.memory.discardFrom("A", "02");
        expect(await storage.memory.list(firstBranch("A"))).toStrictEqual([kept]);
        expect(await storage.messages.list(firstBranch("A"))).toStrictEqual([before, message(), after]);
        await expectContents("AB");
      });
    });

    describe("branches", () => {
      const FIRST = firstBranch("A");
      const BRANCH = { storyId: "A", branchId: "03" };
      const first = message({ id: "01", parentId: null });
      const shared = message({ id: "02", parentId: "01" });
      const later = message({ id: "04", parentId: "02" });
      const own = message({ id: "05", parentId: "02", branchId: "03" });
      const both = version({ id: "V1", afterMessageId: "01" });
      const hers = version({ id: "V4", afterMessageId: "04" });
      const other = version({ id: "V5", afterMessageId: "05" });
      const atSplit = version({ id: "035", afterMessageId: "03", source: "user" });

      const start = (overrides: Partial<BranchStart> = {}): BranchStart => ({
        id: "03",
        name: "The other way",
        splitId: "02",
        settings: story({ modelId: "test/other" }),
        createdAt: 9,
        ...overrides,
      });

      beforeEach(async () => {
        await storage.stories.put(story());
        await storage.messages.put(first);
        await storage.messages.put(shared);
        await storage.messages.put(later);
        await storage.memory.add([both, hers]);
      });

      async function branchOff() {
        const made = await storage.branches.split(FIRST, start());
        await storage.messages.put(own);
        await storage.memory.add([atSplit, other]);
        return made;
      }

      it("keeps none for a story that never branched, which plays as its own record says", async () => {
        expect(await storage.branches.list("A")).toStrictEqual([]);
        expect(await storage.branches.getStory(FIRST)).toStrictEqual(story());
        expect(await storage.branches.getStory(BRANCH)).toBeUndefined();
        expect(await storage.branches.getStory(firstBranch("AB"))).toBeUndefined();
      });

      it("splits one off that shares the messages and memory up to there, and nothing after", async () => {
        const made = await branchOff();
        expect(made).toMatchObject({ id: "03", name: "The other way", splitId: "02", through: [], createdAt: 9 });
        expect(await storage.messages.list(FIRST)).toStrictEqual([first, shared, later]);
        expect(await storage.messages.list(BRANCH)).toStrictEqual([first, shared, own]);
        expect(await storage.messages.listAll("A")).toStrictEqual([first, shared, later, own]);
        expect(await storage.memory.list(FIRST)).toStrictEqual([both, hers]);
        expect(await storage.memory.list(BRANCH)).toStrictEqual([atSplit, both, other]);
        expect(await storage.memory.list(BRANCH, "D")).toStrictEqual([]);
        expect(await storage.memory.listAll("A")).toStrictEqual([atSplit, both, hers, other]);
      });

      it("keeps the latest message of each as they are played", async () => {
        await branchOff();
        const latest = async () => (await storage.branches.list("A")).map(({ id, latestId }) => [id, latestId]);
        expect(await latest()).toStrictEqual([
          ["first", "04"],
          ["03", "05"],
        ]);
        await storage.messages.put(message({ id: "06", parentId: "04" }));
        await storage.messages.put({ ...shared, text: "Corrected" });
        expect(await latest()).toStrictEqual([
          ["first", "06"],
          ["03", "05"],
        ]);
      });

      it("splits nothing off at a message the branch does not hold, or from one that does not exist", async () => {
        expect(await storage.branches.split(FIRST, start({ splitId: "09" }))).toBeUndefined();
        expect(await storage.branches.split(BRANCH, start())).toBeUndefined();
        expect(await storage.branches.split(firstBranch("AB"), start())).toBeUndefined();
        expect(await storage.branches.list("A")).toStrictEqual([]);
      });

      it("splits one off before the first message, which shares nothing that was said", async () => {
        expect(await storage.branches.split(FIRST, start({ splitId: undefined }))).toMatchObject({ through: [] });
        expect(await storage.messages.list(BRANCH)).toStrictEqual([]);
        expect(await storage.memory.list(BRANCH)).toStrictEqual([]);
        await storage.messages.put({ ...own, parentId: null });
        expect(await storage.messages.list(BRANCH)).toStrictEqual([{ ...own, parentId: null }]);
        expect(await storage.messages.list(FIRST)).toStrictEqual([first, shared, later]);
      });

      it("says which branches a message is in, and which messages go with each", async () => {
        expect(await storage.branches.listThrough("A", "02")).toStrictEqual(["first"]);
        expect(await storage.branches.listOwn(FIRST)).toStrictEqual([]);
        await branchOff();
        expect(await storage.branches.listThrough("A", "02")).toStrictEqual(["03", "first"]);
        expect(await storage.branches.listThrough("A", "05")).toStrictEqual(["03"]);
        expect(await storage.branches.listOwn(FIRST)).toStrictEqual(["04"]);
        expect(await storage.branches.listOwn(BRANCH)).toStrictEqual(["05"]);
        expect(await storage.branches.listOwn({ storyId: "A", branchId: "09" })).toStrictEqual([]);
      });

      it("remembers which branches one runs through, and only those before its split", async () => {
        await branchOff();
        await storage.branches.split(BRANCH, start({ id: "07", splitId: "05" }));
        await storage.branches.split(BRANCH, start({ id: "08", splitId: "02" }));
        await storage.branches.split(BRANCH, start({ id: "09", splitId: "01" }));
        const through = (await storage.branches.list("A")).map((branch) => [branch.id, branch.through]);
        expect(through).toStrictEqual([
          ["first", []],
          ["03", []],
          ["07", ["03"]],
          ["08", ["03"]],
          ["09", []],
        ]);
        expect(await storage.memory.list({ storyId: "A", branchId: "07" })).toStrictEqual([atSplit, both, other]);
        expect(await storage.memory.list({ storyId: "A", branchId: "08" })).toStrictEqual([atSplit, both]);
        expect(await storage.memory.list({ storyId: "A", branchId: "09" })).toStrictEqual([both]);
      });

      it("keeps how each is played apart, and what belongs to the story in all", async () => {
        await branchOff();
        const played = story({ title: "Undertow", modelId: "test/new", sideCharacters: "A gull", updatedAt: 10 });
        await storage.branches.putStory(BRANCH, played);
        expect(await storage.branches.getStory(BRANCH)).toStrictEqual({ ...played, lastBranchId: "03" });
        expect(await storage.branches.getStory(FIRST)).toStrictEqual(
          story({ title: "Undertow", lastBranchId: "03", updatedAt: 10 }),
        );
        expect(await storage.stories.list()).toStrictEqual([{ ...played, lastBranchId: "03" }]);
      });

      it("forgets what is left out of how one is played, and that it was played only when it was", async () => {
        await branchOff();
        await storage.branches.putStory(BRANCH, story({ relations: "Sisters", updatedAt: 10 }));
        await storage.branches.putStory(BRANCH, story({ title: "Undertow", updatedAt: 10 }));
        await storage.branches.putStory(FIRST, story({ title: "Landfall", updatedAt: 10 }));
        const kept = await storage.branches.list("A");
        expect(kept.map(({ id, playedAt, relations }) => [id, playedAt, relations])).toStrictEqual([
          ["first", 3, undefined],
          ["03", 10, undefined],
        ]);
      });

      it("opens the story on its first branch again once that is the one played", async () => {
        await branchOff();
        await storage.branches.putStory(BRANCH, story({ updatedAt: 10 }));
        await storage.branches.putStory(FIRST, story({ updatedAt: 11 }));
        expect(await storage.stories.get("A")).toStrictEqual(story({ updatedAt: 11 }));
      });

      it("returns a copy of a branch, and replaces one with the same id", async () => {
        await branchOff();
        const [found] = await storage.branches.list("A");
        assert(found);
        await storage.branches.put({ ...found, name: "Renamed" });
        found.cast.pop();
        expect((await storage.branches.list("A"))[0]).toMatchObject({ name: "Renamed", cast: story().cast });
        expect(await storage.branches.listUnreadable("A")).toStrictEqual([]);
      });

      it("deletes a message from every branch that holds it, with the memory after it in each", async () => {
        await branchOff();
        await storage.messages.delete("A", "02");
        expect(await storage.messages.list(FIRST)).toStrictEqual([first, { ...later, parentId: "01" }]);
        expect(await storage.messages.list(BRANCH)).toStrictEqual([first, { ...own, parentId: "01" }]);
        expect(await storage.memory.listAll("A")).toStrictEqual([both]);
        expect((await storage.branches.list("A"))[1]?.splitId).toBe("01");
        await storage.messages.delete("A", "01");
        expect(await storage.messages.list(BRANCH)).toStrictEqual([{ ...own, parentId: null }]);
        await storage.messages.put(message({ id: "06", parentId: "05", branchId: "03" }));
        await storage.messages.delete("A", "06");
        expect((await storage.branches.list("A"))[1]?.latestId).toBe("05");
      });

      it("discards the memory after a message in the branches that hold it, and in no other", async () => {
        await branchOff();
        await storage.memory.discardFrom("A", "04");
        expect(await storage.memory.listAll("A")).toStrictEqual([atSplit, both, other]);
        await storage.memory.discardFrom("A", "02");
        expect(await storage.memory.listAll("A")).toStrictEqual([both]);
      });

      describe("with what the user pinned", () => {
        const pin = (id: string, afterMessageId: string, overrides: Partial<MemoryVersion> = {}) =>
          version({
            id,
            afterMessageId,
            entryId: "promise",
            source: "user",
            entry: { kind: "fact", text: "She promised.", isPinned: true },
            ...overrides,
          });
        const pinsIn = async (ref: typeof FIRST) =>
          listLatest(await storage.memory.list(ref))
            .filter(isPinInForce)
            .map(({ entry }) => "text" in entry && entry.text);

        it("keeps it in the branches that had it, and brings it to no other, when a message is deleted", async () => {
          await storage.memory.add([pin("025", "04")]);
          await branchOff();
          await storage.memory.add([
            pin("06", "05", { entryId: "other", entry: { kind: "fact", text: "She left.", isPinned: true } }),
          ]);
          await storage.messages.delete("A", "04");
          expect(await pinsIn(FIRST)).toEqual(["She promised."]);
          expect(await pinsIn(BRANCH)).toEqual(["She left."]);
          await storage.messages.delete("A", "05");
          expect(await pinsIn(BRANCH)).toEqual(["She left."]);
          await storage.messages.delete("A", "02");
          await storage.messages.delete("A", "01");
          expect(await pinsIn(FIRST)).toEqual(["She promised."]);
          expect(await pinsIn(BRANCH)).toEqual(["She left."]);
        });

        it("leaves a branch with the value it had when the one pinned after its split moves before it", async () => {
          const earlier = pin("015", "01", { entry: { kind: "fact", text: "She swore.", isPinned: true } });
          await storage.memory.add([earlier, pin("025", "04")]);
          await branchOff();
          await storage.messages.delete("A", "04");
          expect(await pinsIn(FIRST)).toEqual(["She promised."]);
          expect(await pinsIn(BRANCH)).toEqual(["She swore."]);
        });
      });

      it("renames a branch and nothing else, and only one that is kept", async () => {
        await branchOff();
        const [before, other] = await storage.branches.list("A");
        await storage.branches.rename(FIRST, "The first evening");
        expect(await storage.branches.list("A")).toStrictEqual([{ ...before, name: "The first evening" }, other]);
        await storage.branches.rename({ storyId: "A", branchId: "09" }, "Nowhere");
        expect(await storage.branches.list("A")).toHaveLength(2);
      });

      it("deletes a branch with only what no other uses", async () => {
        await branchOff();
        expect(await storage.branches.delete(BRANCH)).toBe(true);
        expect(await storage.branches.getStory(BRANCH)).toBeUndefined();
        expect(await storage.messages.listAll("A")).toStrictEqual([first, shared, later]);
        expect(await storage.memory.listAll("A")).toStrictEqual([both, hers]);
        expect(await storage.branches.delete(FIRST)).toBe(false);
        expect(await storage.messages.list(FIRST)).toStrictEqual([first, shared, later]);
      });

      it("deletes the first branch, and opens the story on the one played last of the others", async () => {
        await branchOff();
        await storage.branches.split(FIRST, start({ id: "06", createdAt: 8 }));
        expect(await storage.branches.delete(FIRST)).toBe(true);
        expect(await storage.messages.listAll("A")).toStrictEqual([first, shared, own]);
        expect(await storage.memory.list(BRANCH)).toStrictEqual([atSplit, both, other]);
        expect(await storage.stories.get("A")).toStrictEqual(story({ modelId: "test/other", lastBranchId: "03" }));
        expect(await storage.branches.getStory(FIRST)).toBeUndefined();
      });

      it("keeps what was remembered at a branch's split while one made from it is left", async () => {
        await branchOff();
        await storage.branches.split(BRANCH, start({ id: "07", splitId: "05" }));
        await storage.branches.delete(BRANCH);
        expect(await storage.memory.list({ storyId: "A", branchId: "07" })).toStrictEqual([atSplit, both, other]);
      });

      it("saves nothing for a branch deleted while it was played", async () => {
        await branchOff();
        await storage.branches.delete(BRANCH);
        await storage.branches.putStory(BRANCH, story({ title: "Undertow", updatedAt: 10 }));
        expect(await storage.stories.get("A")).toStrictEqual(story());
      });

      it("refuses to delete a character only one branch shares with others, and goes with one alone in all", async () => {
        const pair = [{ characterId: "C" }, { characterId: "D" }];
        await storage.branches.split(FIRST, start({ settings: story({ cast: pair }) }));
        await Promise.all([storage.characters.put(character()), storage.characters.put(character({ id: "D" }))]);
        expect(await storage.characters.delete("D")).toStrictEqual({ status: "in-use", storyIds: ["A"] });
        await storage.branches.delete(BRANCH);
        expect(await storage.characters.delete("D")).toStrictEqual({ status: "deleted" });
        expect(await storage.stories.get("A")).toStrictEqual(story());
      });

      describe("with versions of a reply", () => {
        // The reply 04 was answered with 05. Written again, it is 06, which nobody answered.
        const answer = message({ id: "05", parentId: "04" });
        const again = message({ id: "06", parentId: "02", versionOf: "04" });
        const line = async (ref = FIRST) => (await storage.messages.list(ref)).map(({ id }) => id).join();
        const left = async () => (await storage.messages.listAll("A")).map(({ id }) => id).join();

        beforeEach(async () => {
          await storage.messages.put(answer);
          await storage.messages.put(again);
          await storage.memory.add([
            version({ id: "V5", afterMessageId: "05" }),
            version({ id: "V6", afterMessageId: "06" }),
          ]);
        });

        it("shows the newest until another is chosen, each with its own memory and what followed it", async () => {
          expect(await line()).toBe("01,02,06");
          const remembered = async () => (await storage.memory.list(FIRST)).map(({ id }) => id).join();
          expect(await remembered()).toBe("V1,V6");
          expect(await storage.branches.show(FIRST, "04")).toBe(true);
          expect(await line()).toBe("01,02,04,05");
          expect(await remembered()).toBe("V1,V4,V5");
          await storage.messages.put(message({ id: "07", parentId: "05" }));
          expect(await line()).toBe("01,02,04,05,07");
          await storage.branches.show(FIRST, "06");
          expect(await line()).toBe("01,02,06");
        });

        it("keeps showing the one chosen when another is written beside it", async () => {
          await storage.branches.show(FIRST, "06");
          await storage.messages.put(message({ id: "07", parentId: "02", versionOf: "04" }));
          expect(await line()).toBe("01,02,06");
        });

        it("shows nothing else for a message that is gone, or in a branch that is", async () => {
          expect(await storage.branches.show(FIRST, "99")).toBe(false);
          expect(await storage.branches.show(BRANCH, "04")).toBe(false);
          expect(await line()).toBe("01,02,06");
          expect(await storage.branches.list("A")).toStrictEqual([]);
        });

        it("deletes one that is not on show, with what followed it and the memory of both", async () => {
          expect(await storage.messages.deleteVersion("A", "06")).toBe(false);
          expect(await storage.messages.deleteVersion("A", "04")).toBe(true);
          expect(await left()).toBe("01,02,06");
          expect((await storage.memory.listAll("A")).map(({ id }) => id)).toStrictEqual(["V1", "V6"]);
        });

        it("deletes none that another branch shows", async () => {
          await storage.branches.show(FIRST, "04");
          await storage.branches.split(FIRST, start({ id: "07", splitId: "04" }));
          await storage.branches.show(FIRST, "06");
          expect(await storage.messages.deleteVersion("A", "04")).toBe(false);
          expect(await left()).toBe("01,02,04,05,06");
        });

        it("splits one off at a version that is not on show, with the memory that version left", async () => {
          const made = await storage.branches.split(FIRST, start({ id: "07", splitId: "04" }));
          expect(made).toMatchObject({ splitId: "04", latestId: "04", through: [] });
          expect(await line()).toBe("01,02,06");
          expect(await line({ storyId: "A", branchId: "07" })).toBe("01,02,04");
          const remembered = await storage.memory.list({ storyId: "A", branchId: "07" });
          expect(remembered.map(({ id }) => id)).toStrictEqual(["V1", "V4"]);
        });

        it("keeps what was corrected on the way to a version that is not on show, and nothing after", async () => {
          const at = (branchId: string) => ({ storyId: "A", branchId });
          const correct = (id: string, afterMessageId: string) =>
            storage.memory.add([version({ id, afterMessageId, source: "user" })]);
          await storage.branches.split(FIRST, start({ id: "07", splitId: "02" }));
          await correct("071", "07");
          await storage.messages.put(message({ id: "08", parentId: "02", branchId: "07" }));
          await storage.messages.put(message({ id: "09", parentId: "02", branchId: "07", versionOf: "08" }));
          await storage.branches.split(at("07"), start({ id: "10", splitId: "09" }));
          await correct("101", "10");
          await storage.messages.put(message({ id: "11", parentId: "09", branchId: "10" }));
          const made = await storage.branches.split(at("10"), start({ id: "12", splitId: "08" }));
          expect(made?.through).toStrictEqual(["07", "10"]);
          const remembered = async (id: string) => (await storage.memory.list(at(id))).map((one) => one.id);
          expect(await remembered("12")).toContain("071");
          // This version of 02 leads to neither reply the later branch split off at.
          await storage.messages.put(message({ id: "13", parentId: "01", versionOf: "02" }));
          expect((await storage.branches.split(at("10"), start({ id: "14", splitId: "13" })))?.through).toStrictEqual([
            "07",
          ]);
        });

        it("deletes a reply with its other versions, but not one another branch shows", async () => {
          await storage.messages.delete("A", "06");
          expect(await left()).toBe("01,02");
          expect(await line()).toBe("01,02");
          await storage.messages.put(message({ id: "04", parentId: "02" }));
          await storage.branches.split(FIRST, start({ id: "05", splitId: "04" }));
          await storage.messages.put(again);
          await storage.messages.delete("A", "06");
          expect(await line({ storyId: "A", branchId: "05" })).toBe("01,02,04");
        });

        it("reads as it stood at one of its messages", async () => {
          expect(await storage.messages.list({ ...FIRST, upTo: "02" })).toStrictEqual([first, shared]);
          expect((await storage.memory.list({ ...FIRST, upTo: "02" })).map(({ id }) => id)).toStrictEqual(["V1"]);
        });
      });

      it("deletes the branches of a story with it", async () => {
        await branchOff();
        await storage.stories.delete("A");
        expect(await storage.branches.list("A")).toStrictEqual([]);
        await expectDeleted("A");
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
