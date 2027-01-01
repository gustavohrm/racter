import { describe, expect, it } from "vitest";

import type { MemoryVersion } from "../memory/schema";
import { FIRST_BRANCH_ID, type BranchRef, type Story } from "../stories/schema";
import {
  STORY,
  STORY_ID,
  collect,
  createPlayground,
  lastEvent,
  mara,
  reflection,
  type Playground,
  type PlaygroundOptions,
  type RecordedRequest,
} from "./fixtures";

/*
 * A story with two branches: each is played as its own story from the split on, and what they share is shared.
 * The seeded story is "One." by the user and "Reply one." by the Keeper, which both branches hold.
 */

const textOf = ({ instructions, messages }: RecordedRequest) =>
  [instructions, ...messages.map(({ content }) => content)].join("\n");

const remembering = (text: string) => reflection({ episodes: [{ text, importance: 3, intensity: 3 }] });

async function branchOff(playground: Playground, splitId: string, changes: Partial<Story> = {}): Promise<BranchRef> {
  const { branches } = playground.storage;
  const settings = { ...(await branches.getStory(STORY))!, ...changes };
  const id = playground.ids();
  await branches.split(STORY, { id, name: "Other", splitId, settings, createdAt: 1 });
  return { storyId: STORY_ID, branchId: id };
}

async function createBranched(settings: PlaygroundOptions = {}) {
  const playground = await createPlayground(settings);
  const shared = await playground.seed(["One.", "Reply one."]);
  return { playground, shared, other: await branchOff(playground, shared[1]!.id) };
}

async function play(playground: Playground, ref: BranchRef, text: string) {
  const done = lastEvent(await collect(playground.engine.send(ref, text)));
  await playground.engine.whenIdle(ref);
  return done;
}

async function episodesOf(playground: Playground, ref: BranchRef) {
  return (await playground.engine.readMemory(ref, "C")).episodes.map(({ entry }) => entry.text);
}

describe("playing one branch", () => {
  it("sends and remembers nothing of the other", async () => {
    const { playground, other } = await createBranched();
    playground.provider.answer("reflection", remembering("They met."), remembering("They took the boat."));
    playground.provider.stream({ chunks: ["To the boat, then."] }, { chunks: ["Home it is."] });
    await play(playground, other, "Take the boat.");
    const count = playground.provider.requests.length;
    playground.provider.answer("reflection", remembering("They walked home."));

    await play(playground, STORY, "Walk home.");

    const sent = playground.provider.requests.slice(count).map(textOf).join("\n");
    expect(sent).toContain("Walk home.");
    expect(sent).not.toMatch(/boat/);
    expect(await episodesOf(playground, STORY)).toEqual(["They met.", "They walked home."]);
    expect(await episodesOf(playground, other)).toEqual(["They met.", "They took the boat."]);
  });

  it("saves each message after the one before it, on its own branch", async () => {
    const { playground, shared, other } = await createBranched();

    await play(playground, other, "Take the boat.");
    await play(playground, STORY, "Walk home.");

    const [, , ...own] = await playground.storage.messages.list(other);
    expect(own.map(({ branchId }) => branchId)).toEqual([other.branchId, other.branchId]);
    expect(own.map(({ parentId }) => parentId)).toEqual([shared[1]!.id, own[0]!.id]);
    const [, , ...first] = await playground.storage.messages.list(STORY);
    expect(first.map(({ branchId }) => branchId)).toEqual([undefined, undefined]);
    expect(first.map(({ parentId }) => parentId)).toEqual([shared[1]!.id, first[0]!.id]);
  });

  it("saves a message after one a clock ahead of this one wrote", async () => {
    const { playground, shared, other } = await createBranched();
    const ahead = { id: "900000", parentId: shared[1]!.id, branchId: other.branchId, text: "Ahead." };
    await playground.storage.messages.put({ ...shared[1]!, ...ahead });

    await play(playground, other, "Take the boat.");

    const line = await playground.storage.messages.list(other);
    expect(line.map(({ text }) => text)).toEqual(["One.", "Reply one.", "Ahead.", "Take the boat.", "Hm."]);
    expect(line.at(-2)!.id > ahead.id).toBe(true);
  });

  it("writes a reply again on its branch, after the same message", async () => {
    const { playground, other } = await createBranched();
    await play(playground, other, "Take the boat.");
    const before = await playground.storage.messages.list(other);
    playground.provider.stream({ chunks: ["Again."] });

    await collect(playground.engine.regenerate(other));
    await playground.engine.whenIdle(other);

    const { id, parentId, branchId } = before.at(-1)!;
    const after = await playground.storage.messages.list(other);
    expect(after).toHaveLength(before.length);
    expect(after.at(-1)).toMatchObject({ versionOf: id, parentId, branchId, text: "Again." });
  });

  it("changes its model, its cast, and its time there alone", async () => {
    const { playground, other } = await createBranched({ others: [mara()] });
    const before = await playground.storage.branches.getStory(STORY);

    await playground.engine.switchModel(other, "test/other");
    await playground.engine.updateStory(other, () => ({
      cast: [{ characterId: "C" }, { characterId: "M", isSetAside: true }],
    }));

    expect(await playground.storage.branches.getStory(other)).toMatchObject({
      modelId: "test/other",
      cast: [{ characterId: "C" }, { characterId: "M", isSetAside: true }],
    });
    expect(await playground.storage.branches.getStory(STORY)).toMatchObject({
      modelId: before!.modelId,
      cast: before!.cast,
    });
  });
});

describe("what branches share", () => {
  const fact = { kind: "fact" as const, text: "The lamp is broken." };

  it("is corrected in one of them alone, before it has a message of its own", async () => {
    const { playground, other } = await createBranched();
    await playground.engine.catchUp(STORY);

    const { afterMessageId } = await playground.engine.correctMemory(other, { characterId: "C", entry: fact });

    expect(afterMessageId).toBe(other.branchId);
    expect((await playground.engine.readMemory(other, "C")).facts).toHaveLength(1);
    expect((await playground.engine.readMemory(STORY, "C")).facts).toEqual([]);
  });

  it("is never reflected on with what one of them corrected after they split", async () => {
    const { playground, other } = await createBranched();
    await playground.engine.correctMemory(STORY, { characterId: "C", entry: fact });
    expect((await playground.engine.readMemory(STORY, "C")).facts).toHaveLength(1);
    playground.provider.answer("reflection", remembering("They met."));

    await playground.engine.catchUp(STORY);

    const [request, ...rest] = playground.provider.requests.filter(({ name }) => name === "reflection");
    expect(rest).toEqual([]);
    expect(textOf(request!)).not.toContain(fact.text);
    expect((await playground.engine.readMemory(STORY, "C")).facts).toHaveLength(1);
    expect((await playground.engine.readMemory(other, "C")).facts).toEqual([]);
    expect(await episodesOf(playground, other)).toEqual(["They met."]);
  });

  it("is reflected on once, whichever of them was open", async () => {
    const { playground, other } = await createBranched();

    await playground.engine.catchUp(other);
    await playground.engine.catchUp(STORY);

    expect(playground.provider.names()).toEqual(["reflection"]);
  });

  it("is forgotten by both when it is edited, and remembered again by each as it is opened", async () => {
    const { playground, shared, other } = await createBranched();
    await play(playground, other, "Take the boat.");
    await play(playground, STORY, "Walk home.");

    await playground.engine.editMessage(STORY, shared[0]!.id, "Uno.");
    await playground.engine.whenIdle(STORY);

    expect((await playground.storage.messages.list(other))[0]!.text).toBe("Uno.");
    const own = (versions: readonly MemoryVersion[]) => versions.filter(({ entry }) => entry.kind === "emotions");
    // The shared reply's, which the first branch has rebuilt, and nothing yet of the other's own.
    expect(own(await playground.storage.memory.list(other))).toHaveLength(1);
    await playground.engine.catchUp(other);
    expect(own(await playground.storage.memory.list(other))).toHaveLength(2);
  });

  it("is made something of by someone quiet in the one being played alone", async () => {
    const playground = await createPlayground({ others: [mara()], options: { values: { maxQuietMessages: 1 } } });
    const shared = await playground.seed(["One.", "Two.", "Three."], "character");
    const other = await branchOff(playground, shared.at(-1)!.id);
    await playground.engine.catchUp(STORY);
    playground.provider.answer("reflection", { ...remembering("They kept to themselves."), others: [] });

    await collect(playground.engine.send(other, { text: "Mara?", answerFrom: "M" }));
    await playground.engine.whenIdle(other);

    const ofMara = async (ref: BranchRef) =>
      (await playground.engine.readMemory(ref, "M")).episodes.map(({ entry }) => entry.text);
    expect(await ofMara(other)).toContain("They kept to themselves.");
    expect(await ofMara(STORY)).toEqual([]);
  });
});

describe("two tabs writing at once", () => {
  it("leave one line with every message in it", async () => {
    const playground = await createPlayground();
    await playground.seed(["One.", "Reply one."]);
    const tab = playground.openTab();

    await Promise.all([
      collect(playground.engine.send(STORY, "From here.")),
      collect(tab.engine.send(STORY, "From there.")),
    ]);
    await Promise.all([playground.engine.whenIdle(STORY), tab.engine.whenIdle(STORY)]);

    const all = await playground.storage.messages.listAll(STORY_ID);
    const line = await playground.storage.messages.list(STORY);
    expect(all).toHaveLength(6);
    expect(line.map(({ id }) => id)).toEqual(all.map(({ id }) => id));
    expect(line.slice(2).map(({ parentId }) => parentId)).toEqual(line.slice(1, -1).map(({ id }) => id));
  });

  it("play two branches without either taking the other's place", async () => {
    const { playground, other } = await createBranched();
    const tab = playground.openTab();

    await Promise.all([
      collect(playground.engine.send(STORY, "Walk home.")),
      collect(tab.engine.send(other, "Take the boat.")),
    ]);
    await Promise.all([playground.engine.whenIdle(STORY), tab.engine.whenIdle(other)]);

    const said = async (ref: BranchRef) =>
      (await playground.storage.messages.list(ref)).filter(({ author }) => author === "user").map(({ text }) => text);
    expect(await said(STORY)).toEqual(["One.", "Walk home."]);
    expect(await said(other)).toEqual(["One.", "Take the boat."]);
    expect((await playground.storage.branches.list(STORY_ID)).map(({ id }) => id)).toEqual([
      FIRST_BRANCH_ID,
      other.branchId,
    ]);
  });

  it("is made something of by someone quiet who did not hear the branch's own version of the last reply", async () => {
    const playground = await createPlayground({ others: [mara()], options: { values: { maxQuietMessages: 1 } } });
    const shared = await playground.seed(["One.", "Two.", "Three."], "character");
    const other = await branchOff(playground, shared.at(-1)!.id);
    await playground.engine.catchUp(STORY);
    await collect(playground.engine.regenerate(other));
    const version = (await playground.storage.messages.list(other)).at(-1)!;
    await playground.engine.correctHeard(other, version.id, []);
    await playground.engine.whenIdle(other);
    playground.provider.answer("reflection", { ...remembering("They kept to themselves."), others: [] });

    await collect(playground.engine.send(other, { text: "Mara?", answerFrom: "M" }));
    await playground.engine.whenIdle(other);

    const { episodes } = await playground.engine.readMemory(other, "M");
    expect(episodes.map(({ entry }) => entry.text)).toContain("They kept to themselves.");
  });

  it("is not reflected on for another version of a shared reply, which would not keep it", async () => {
    const playground = await createPlayground({ others: [mara()], options: { values: { maxQuietMessages: 1 } } });
    const [first] = await playground.seed(["One.", "Two.", "Three."], "character");
    await collect(playground.engine.send(STORY, { text: "Mara?", answerFrom: "M" }));
    await playground.engine.whenIdle(STORY);
    const maras = (await playground.storage.messages.list(STORY)).at(-1)!;
    await playground.storage.memory.discardFrom(STORY_ID, first!.id);
    const other = await branchOff(playground, maras.id);
    const count = playground.provider.names().length;

    await collect(playground.engine.regenerate(other));

    const names = playground.provider.names().slice(count);
    expect(names.slice(0, names.indexOf("speak"))).not.toContain("reflection");
    await playground.engine.whenIdle(other);
  });
});
