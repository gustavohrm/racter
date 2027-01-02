import { describe, expect, it, vi } from "vitest";

import type { MemoryEntry } from "../memory/schema";
import { lastBranch, type BranchRef, type Message } from "../stories/schema";
import type { ReplyEvent, StoryEngine } from "./engine";
import {
  appraisal,
  collect,
  createPlayground,
  lastEvent,
  mara,
  reflection,
  STORY,
  STORY_ID,
  turn,
  type Playground,
  type PlaygroundOptions,
} from "./fixtures";

/*
 * The versions of a reply, as docs/specs/branches.md#versions-of-a-reply sets them: each kept beside the others
 * with the memory written from it, and one of them on show.
 */

type RegenerateOptions = Parameters<StoryEngine["regenerate"]>[2];

const remembering = (text: string) => reflection({ episodes: [{ text, importance: 3, intensity: 3 }] });

const saved = (events: readonly ReplyEvent[]): Message[] =>
  events.flatMap((event) => (event.type === "done" && event.message ? [event.message] : []));

async function play({ engine }: Playground, said: Parameters<StoryEngine["send"]>[1]) {
  const events = await collect(engine.send(STORY, said));
  await engine.whenIdle(STORY);
  return saved(events);
}

async function writeAgain({ engine }: Playground, options?: RegenerateOptions, ref: BranchRef = STORY) {
  const events = await collect(engine.regenerate(ref, undefined, options));
  await engine.whenIdle(ref);
  return saved(events);
}

async function showVersion({ engine }: Playground, messageId: string, ref: BranchRef = STORY) {
  await engine.showVersion(ref, messageId);
  await engine.whenIdle(ref);
}

const textsOf = async ({ storage }: Playground, ref: BranchRef = STORY) =>
  (await storage.messages.list(ref)).map(({ text }) => text);

const memoryOf = ({ storage }: Playground, ref: BranchRef = STORY) => storage.memory.list(ref);

const factsOf = async ({ engine }: Playground, ref: BranchRef = STORY) =>
  (await engine.readMemory(ref, "C")).facts.map(({ entry }) => entry.text);

const reflectionsOf = ({ provider }: Playground) => provider.names().filter((name) => name === "reflection").length;

/** A story whose one reply has two versions, the second on show, each remembered as its text says. */
async function createTwo(settings: PlaygroundOptions = {}) {
  const playground = await createPlayground(settings);
  playground.provider.stream({ chunks: ["First."] }, { chunks: ["Second."] });
  playground.provider.answer("reflection", remembering("The first."), remembering("The second."));
  const [one] = await play(playground, "Hello.");
  const [two] = await writeAgain(playground);
  return { playground, one: one!, two: two! };
}

describe("writing a reply again", () => {
  it("keeps the old one beside it, each with its own memory", async () => {
    const { playground, one, two } = await createTwo();

    expect(two).toMatchObject({ versionOf: one.id, parentId: one.parentId });
    expect(two.id > one.id).toBe(true);
    expect(await textsOf(playground)).toEqual(["Hello.", "Second."]);
    expect((await playground.storage.messages.listAll(STORY_ID)).map(({ text }) => text)).toEqual([
      "Hello.",
      "First.",
      "Second.",
    ]);
    const { episodes } = await playground.engine.readMemory(STORY, "C");
    expect(episodes.map(({ entry }) => entry.text)).toEqual(["The second."]);
  });

  it("names the first version on each later one", async () => {
    const { playground, one } = await createTwo();

    const [three] = await writeAgain(playground);

    expect(three!.versionOf).toBe(one.id);
  });

  it("goes back to one and on again with the memory it had, and sends nothing", async () => {
    const { playground, one, two } = await createTwo();
    const second = await memoryOf(playground);
    const count = playground.provider.requests.length;

    await showVersion(playground, one.id);
    const first = await memoryOf(playground);
    await showVersion(playground, two.id);
    expect(await memoryOf(playground)).toStrictEqual(second);
    await showVersion(playground, one.id);

    expect(await memoryOf(playground)).toStrictEqual(first);
    expect((await playground.engine.readMemory(STORY, "C")).episodes.map(({ entry }) => entry.text)).toEqual([
      "The first.",
    ]);
    expect(await textsOf(playground)).toEqual(["Hello.", "First."]);
    expect(playground.provider.requests).toHaveLength(count);
  });

  it("plays on from the one on show", async () => {
    const { playground, one } = await createTwo();
    await showVersion(playground, one.id);
    playground.provider.stream({ chunks: ["Third."] });

    await play(playground, "Go on.");

    expect(await textsOf(playground)).toEqual(["Hello.", "First.", "Go on.", "Third."]);
    const spoken = playground.provider.requests.findLast(({ name }) => name === "speak")!;
    expect(spoken.messages.map(({ content }) => content).join("\n")).not.toContain("Second.");
  });

  it("does not wait for the old one to be remembered, which it still is", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["First."] }, { chunks: ["Second."] });
    playground.provider.answer("reflection", remembering("The first."), remembering("The second."));
    const held = playground.provider.hold("reflection");
    const [one] = saved(await collect(playground.engine.send(STORY, "Hello.")));
    await held.reached;

    const again = saved(await collect(playground.engine.regenerate(STORY)));
    expect(again).toMatchObject([{ text: "Second." }]);
    held.release();
    await playground.engine.whenIdle(STORY);

    expect(reflectionsOf(playground)).toBe(2);
    await showVersion(playground, one!.id);
    expect(reflectionsOf(playground)).toBe(2);
    expect((await playground.engine.readMemory(STORY, "C")).episodes.map(({ entry }) => entry.text)).toEqual([
      "The first.",
    ]);
  });

  it("waits for what came before it to be remembered, rather than doing it twice", async () => {
    const playground = await createPlayground();
    await play(playground, "Hello.");
    await play(playground, "Go on.");
    const count = reflectionsOf(playground);
    const held = playground.provider.hold("reflection");
    const [hello] = await playground.storage.messages.list(STORY);
    await playground.engine.editMessage(STORY, hello!.id, "Good evening.");
    await held.reached;

    const again = writeAgain(playground);
    // Long enough for the version to reach the lock, were there nothing to wait for.
    await new Promise((resolve) => void setTimeout(resolve, 20));
    held.release();
    await again;

    // The two replies there were, and the new version.
    expect(reflectionsOf(playground)).toBe(count + 3);
  });

  it("remembers the one moved to when that was never done", async () => {
    const playground = await createPlayground();
    playground.provider.answer("reflection", { raw: "not an answer" });
    const [one] = await play(playground, "Hello.");
    await writeAgain(playground);
    const count = reflectionsOf(playground);

    await showVersion(playground, one!.id);

    expect(reflectionsOf(playground)).toBe(count + 1);
    expect((await playground.engine.getStatus(STORY)).unreflectedReplies).toBe(0);
  });
});

describe("writing an earlier reply of the round again", () => {
  const createRound = async () => {
    const playground = await createPlayground({ others: [mara()] });
    playground.provider.stream({ chunks: ["Mara's."] }, { chunks: ["Keeper's."] });
    playground.provider.answer("turn", turn({ next: "Mara" }), turn({ next: "Keeper" }), turn());
    const [maras, keepers] = await play(playground, "Evening.");
    return { playground, maras: maras!, keepers: keepers! };
  };

  it("leaves those who answered it with the one they answered, and goes on from the new one", async () => {
    const { playground, maras } = await createRound();
    playground.provider.stream({ chunks: ["Mara's other."] }, { chunks: ["Keeper's other."] });
    playground.provider.answer("turn", turn({ next: "Keeper" }), turn());

    const replies = await writeAgain(playground, { messageId: maras.id });

    expect(replies.map(({ author, text }) => [author, text])).toEqual([
      ["M", "Mara's other."],
      ["C", "Keeper's other."],
    ]);
    expect(replies[1]!.parentId).toBe(replies[0]!.id);
    await showVersion(playground, maras.id);
    expect(await textsOf(playground)).toEqual(["Evening.", "Mara's.", "Keeper's."]);
  });

  it("ends with the new one when nobody had answered", async () => {
    const { playground, keepers } = await createRound();
    playground.provider.stream({ chunks: ["Keeper's other."] });
    playground.provider.answer("turn", turn({ next: "Mara" }));

    expect(await writeAgain(playground, { messageId: keepers.id })).toMatchObject([{ author: "C" }]);
  });

  it("goes on no longer than the story lets them talk", async () => {
    const { playground, maras } = await createRound();
    await playground.engine.updateStory(STORY, () => ({ talk: "once" }));
    playground.provider.answer("turn", turn({ next: "Keeper" }));

    expect(await writeAgain(playground, { messageId: maras.id })).toMatchObject([{ author: "M" }]);
  });

  it("has its speaker remember it while the next one answers", async () => {
    const { playground, maras } = await createRound();
    const count = reflectionsOf(playground);
    playground.provider.answer("turn", turn({ next: "Keeper" }), turn());
    let reached: Promise<void> | undefined;
    let release = () => {};
    for await (const event of playground.engine.regenerate(STORY, undefined, { messageId: maras.id })) {
      if (event.type === "done" && event.message?.author === "M") {
        ({ reached, release } = playground.provider.hold("appraisal"));
      }
      if (reached && event.type === "thinking" && event.characterId === "C") {
        // oxlint-disable-next-line no-await-in-loop
        await vi.waitUntil(() => reflectionsOf(playground) === count + 1);
        release();
      }
    }
    await playground.engine.whenIdle(STORY);

    expect(reached).toBeDefined();
  });

  it("refuses one from before the player's last message", async () => {
    const { playground, maras } = await createRound();
    playground.provider.answer("turn", turn({ next: "Mara" }), turn());
    await play(playground, "Go on.");

    const events = await collect(playground.engine.regenerate(STORY, undefined, { messageId: maras.id }));

    expect(lastEvent(events)).toMatchObject({ type: "failed", error: { code: "simulation.nothing-to-regenerate" } });
  });
});

describe("a version while another tab plays", () => {
  it("is kept beside a reply the player has answered meanwhile, and hides nothing they said", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["First."] }, { chunks: ["Second."] });
    await play(playground, "Hello.");
    const held = playground.provider.hold("appraisal");
    const again = collect(playground.engine.regenerate(STORY));
    await held.reached;
    const tab = playground.openTab();
    const controller = new AbortController();
    for await (const event of tab.engine.send(STORY, "Wait.", controller.signal)) {
      if (event.type === "sent") {
        controller.abort();
      }
    }
    held.release();
    await again;

    expect(await textsOf(playground)).toEqual(["Hello.", "First.", "Wait."]);
    expect((await playground.storage.messages.listAll(STORY_ID)).map(({ text }) => text)).toContain("Second.");
  });

  it("is not moved to once the player wrote again", async () => {
    const { playground, one } = await createTwo();
    await play(playground, "Go on.");

    await expect(playground.engine.showVersion(STORY, one.id)).rejects.toMatchObject({ code: "simulation.not-found" });
    expect((await textsOf(playground)).slice(0, 3)).toEqual(["Hello.", "Second.", "Go on."]);
  });
});

describe("deleting a version", () => {
  it("removes it and its memory, and never the one on show", async () => {
    const { playground, one, two } = await createTwo();

    expect(await playground.engine.deleteVersion(STORY, two.id)).toBe(false);
    expect(await playground.engine.deleteVersion(STORY, one.id)).toBe(true);

    expect((await playground.storage.messages.listAll(STORY_ID)).map(({ id }) => id)).not.toContain(one.id);
    const places = (await playground.storage.memory.listAll(STORY_ID)).map(({ afterMessageId }) => afterMessageId);
    expect(new Set(places)).toEqual(new Set([two.id]));
  });
});

describe("correcting what a reply's versions know", () => {
  const fact = (text: string) => ({ kind: "fact", text }) as const;
  const addFact = ({ engine }: Playground, text: string, ref: BranchRef = STORY) =>
    engine.correctMemory(ref, { characterId: "C", entry: fact(text) });

  /** A story that knows one fact before its second reply, which has two versions. */
  async function createKnowing() {
    const playground = await createPlayground();
    await play(playground, "Hello.");
    const { entryId } = await addFact(playground, "The lamp is lit.");
    playground.provider.stream({ chunks: ["First."] }, { chunks: ["Second."] });
    const [one] = await play(playground, "Go on.");
    const [two] = await writeAgain(playground);
    return { playground, entryId, one: one!, two: two! };
  }

  it("holds for every version when it was known before the reply", async () => {
    const { playground, entryId, one } = await createKnowing();

    await playground.engine.correctMemory(STORY, { characterId: "C", entryId, entry: fact("The lamp is out.") });

    expect(await factsOf(playground)).toEqual(["The lamp is out."]);
    await showVersion(playground, one.id);
    expect(await factsOf(playground)).toEqual(["The lamp is out."]);
    await playground.engine.correctMemory(STORY, { characterId: "C", entryId, isDeleted: true });
    await writeAgain(playground);
    expect(await factsOf(playground)).toEqual([]);
  });

  it("holds for the one on show alone when that version added it", async () => {
    const playground = await createPlayground();
    const learning = reflection({ facts: [{ ref: "", text: "The boat is red." }] });
    playground.provider.answer("reflection", learning, reflection());
    const [one] = await play(playground, "Hello.");
    const [learned] = (await playground.engine.readMemory(STORY, "C")).facts;
    await playground.engine.correctMemory(STORY, {
      characterId: "C",
      entryId: learned!.entryId,
      entry: fact("The boat is blue."),
    });
    await writeAgain(playground);

    expect(await factsOf(playground)).toEqual([]);
    await showVersion(playground, one!.id);
    expect(await factsOf(playground)).toEqual(["The boat is blue."]);
  });

  it("stands over a reflection still to come of the reply on show", async () => {
    const playground = await createPlayground();
    playground.provider.answer("reflection", reflection(), { raw: "not an answer" });
    await play(playground, "Hello.");
    const [one] = await play(playground, "Go on.");

    const entry: MemoryEntry = { kind: "emotions", mood: "Furious", relationships: [] };
    const written = await playground.engine.correctMemory(STORY, { characterId: "C", entry });

    expect(written.afterMessageId).toBe(one!.id);
  });

  it("holds for a branch's own version of a reply it shares, and for no other branch", async () => {
    const { playground, entryId, two } = await createKnowing();
    const settings = (await playground.storage.branches.getStory(STORY))!;
    const ref = { storyId: STORY_ID, branchId: playground.ids() };
    const start = { id: ref.branchId, name: "", splitId: two.id, settings, createdAt: 1 };
    await playground.storage.branches.split(STORY, start);

    await playground.engine.correctMemory(ref, { characterId: "C", entryId, entry: fact("The lamp is out.") });
    playground.provider.stream({ chunks: ["Third."] });
    await writeAgain(playground, undefined, ref);

    expect(await factsOf(playground, ref)).toEqual(["The lamp is out."]);
    expect((await textsOf(playground, ref)).at(-1)).toBe("Third.");
    expect(await factsOf(playground)).toEqual(["The lamp is lit."]);
    expect((await textsOf(playground)).at(-1)).toBe("Second.");
    expect(lastBranch((await playground.storage.stories.get(STORY_ID))!)).toEqual(ref);
  });
});

describe("what a version changed in how its speaker feels", () => {
  it("is told from the levels before and after it", async () => {
    const playground = await createPlayground();
    playground.provider.answer(
      "appraisal",
      appraisal({ relationshipChange: { trust: -1, affection: 0, tension: 0 } }),
      appraisal(),
    );
    const [one] = await play(playground, "Hello.");
    const [two] = await writeAgain(playground);

    expect(await playground.engine.readFeelingsChange(STORY, two!.id)).toEqual({ trust: 0, affection: 0, tension: 0 });
    await showVersion(playground, one!.id);
    expect(await playground.engine.readFeelingsChange(STORY, one!.id)).toEqual({ trust: -1, affection: 0, tension: 0 });
  });

  it("leaves out what the player corrected after it", async () => {
    const playground = await createPlayground();
    const [one] = await play(playground, "Hello.");
    const { emotions } = await playground.engine.readMemory(STORY, "C");
    const [feelings] = emotions!.entry.relationships;
    const levels = { trust: -3, affection: -3, tension: 3 };

    const entry: MemoryEntry = { ...emotions!.entry, relationships: [{ ...feelings!, levels }] };
    await playground.engine.correctMemory(STORY, { characterId: "C", entry });

    expect(await playground.engine.readFeelingsChange(STORY, one!.id)).toEqual({ trust: 0, affection: 0, tension: 0 });
  });

  it("is not known until the version is remembered", async () => {
    const playground = await createPlayground();
    playground.provider.answer("reflection", { raw: "not an answer" });
    const [one] = await play(playground, "Hello.");

    expect(await playground.engine.readFeelingsChange(STORY, one!.id)).toBeUndefined();
  });
});
