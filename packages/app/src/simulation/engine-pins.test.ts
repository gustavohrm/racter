import { describe, expect, it } from "vitest";

import { PINS_MAX, withPin } from "../memory/pins";
import type { MemoryEntryOf, MemoryVersion } from "../memory/schema";
import { version } from "../storage/fixtures";
import { FIRST_BRANCH_ID, type BranchRef } from "../stories/schema";
import { PIPELINE_VERSIONS } from "./engine";
import {
  STORY,
  STORY_ID,
  TEST_MODEL,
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
 * What the user pinned, as docs/specs/pinned-memories.md sets it: it reaches every reply once, nothing but the user
 * changes it, and it outlasts a change to what was said.
 */

const SCAR = "Ana has a scar on her left hand.";

const fact = (text: string, overrides: Partial<MemoryEntryOf<"fact">> = {}): MemoryEntryOf<"fact"> => ({
  kind: "fact",
  text,
  ...overrides,
});

const episode = (text: string, messageIds: string[]): MemoryEntryOf<"episode"> => ({
  kind: "episode",
  text,
  messageIds,
  importance: 2,
  intensity: 4,
});

/** With `others`, which only a story with several characters asks for. */
const learning = (...facts: { ref?: string; text: string }[]) => ({
  ...reflection({ facts: facts.map(({ ref = "", text }) => ({ ref, text })) }),
  others: [],
});

async function play(playground: Playground, text: string, ref: BranchRef = STORY) {
  const events = await collect(playground.engine.send(ref, text));
  await playground.engine.whenIdle(ref);
  return events;
}

const named = ({ provider }: Playground, name: RecordedRequest["name"]) =>
  provider.requests.filter((request) => request.name === name);

const notesOf = (request: RecordedRequest | undefined) => request!.messages.at(-1)!.content;

const count = (text: string, part: string) => text.split(part).length - 1;

async function pinsOf({ engine }: Playground, ref: BranchRef = STORY, characterId = "C") {
  const { facts, episodes } = await engine.readMemory(ref, characterId);
  return [...facts, ...episodes].filter(({ entry }) => entry.isPinned).map(({ entry }) => entry.text);
}

async function textsOf({ engine }: Playground, ref: BranchRef = STORY, characterId = "C") {
  const { facts, episodes } = await engine.readMemory(ref, characterId);
  return [...facts, ...episodes].map(({ entry }) => entry.text);
}

const pinFact = (playground: Playground, text = SCAR, ref: BranchRef = STORY) =>
  playground.engine.remember(ref, { memories: [{ characterId: "C", text }] });

/** One message and its reply, in which the Keeper learned a fact. */
async function createKnowing(text = SCAR, settings: PlaygroundOptions = {}) {
  const playground = await createPlayground(settings);
  playground.provider.answer("reflection", learning({ text }));
  await collect(playground.engine.send(STORY, { text: "Look at my hand.", answerFrom: "C" }));
  await playground.engine.whenIdle(STORY);
  const [known] = (await playground.engine.readMemory(STORY, "C")).facts;
  const [said, reply] = await playground.storage.messages.list(STORY);
  return { playground, known: known!, said: said!, reply: reply! };
}

async function branchOff(playground: Playground, splitId: string): Promise<BranchRef> {
  return playground.engine.startBranch(STORY, { messageId: splitId });
}

describe("a reply", () => {
  it("has each pin once, before every step that decides, and not in Recall", async () => {
    const playground = await createPlayground();
    await pinFact(playground);
    playground.provider.answer("recall", { queries: ["the scar on her left hand"] });

    await play(playground, "What do you know about my left hand and its scar?");

    for (const name of ["appraisal", "check", "speak"] as const) {
      expect([name, count(notesOf(named(playground, name)[0]), SCAR)]).toEqual([name, 1]);
    }
    expect(notesOf(named(playground, "recall")[0])).not.toContain(SCAR);
  });

  it("has a pin nothing in the message points to", async () => {
    const playground = await createPlayground();
    await pinFact(playground);
    await play(playground, "Rain again.");
    expect(notesOf(named(playground, "speak")[0])).toContain(SCAR);
  });

  it("has them when one request does it all", async () => {
    const playground = await createPlayground({ options: PIPELINE_VERSIONS.baseline });
    await pinFact(playground);
    await play(playground, "Rain again.");
    expect(count(notesOf(named(playground, "speak")[0]), SCAR)).toBe(1);
  });

  it.each(["without-appraise", "without-recall", "without-check"] as const)(
    "has them in the evaluation's version %s",
    async (name) => {
      const playground = await createPlayground({ options: PIPELINE_VERSIONS[name] });
      await pinFact(playground);
      await play(playground, "Rain again.");
      expect(count(notesOf(named(playground, "speak")[0]), SCAR)).toBe(1);
    },
  );

  it("has an entry only when it is relevant once it is unpinned", async () => {
    const playground = await createPlayground();
    await pinFact(playground);
    const [known] = (await playground.engine.readMemory(STORY, "C")).facts;
    await playground.engine.correctMemory(STORY, {
      characterId: "C",
      entryId: known!.entryId,
      entry: withPin(known!.entry, false),
    });
    playground.provider.answer("recall", { queries: [] });
    await play(playground, "Rain again.");
    expect(await textsOf(playground)).toContain(SCAR);
    expect(notesOf(named(playground, "check")[0])).toContain("## Facts");
    expect(notesOf(named(playground, "check")[0])).not.toContain("never forgets");
  });

  it("does not start when the pins do not fit the model, and keeps what the user said", async () => {
    const playground = await createPlayground({ model: { ...TEST_MODEL, contextLength: 4000 } });
    for (let index = 0; index < 8; index++) {
      // oxlint-disable-next-line no-await-in-loop
      await pinFact(playground, `${index} ${"long ".repeat(390)}`);
    }

    const events = await play(playground, "Hello.");

    expect(lastEvent(events)).toMatchObject({ type: "failed", error: { code: "simulation.pins-too-long" } });
    expect(playground.provider.requests).toEqual([]);
    expect((await playground.storage.messages.list(STORY)).map(({ text }) => text)).toEqual(["Hello."]);
  });

  it("is left to the provider when it would not fit without the pins either", async () => {
    const playground = await createPlayground({ model: { ...TEST_MODEL, contextLength: 100 } });
    await pinFact(playground);
    expect(lastEvent(await play(playground, "Hello."))).toMatchObject({ type: "done" });
  });
});

describe("Reflect", () => {
  it("cannot replace a pin, is told of it, and does not write it again", async () => {
    const { playground, known } = await createKnowing();
    await playground.engine.correctMemory(STORY, {
      characterId: "C",
      entryId: known.entryId,
      entry: withPin(known.entry, true),
    });
    playground.provider.answer("reflection", learning({ ref: "F1", text: "Ana has no scar." }, { text: SCAR }));

    await play(playground, "It was never there.");

    const asked = notesOf(named(playground, "reflection")[1]);
    expect(count(asked, SCAR)).toBe(1);
    expect(asked).not.toContain("[F1]");
    expect(await textsOf(playground)).toEqual([SCAR]);
  });

  it("writes no fact for a pinned episode, and no episode for a pinned fact", async () => {
    const playground = await createPlayground();
    const [said] = await playground.seed(["Teo drowned off the point."]);
    await pinFact(playground);
    const drowned = "Teo drowned.";
    await playground.engine.remember(STORY, { messageId: said!.id, memories: [{ characterId: "C", text: drowned }] });
    playground.provider.answer("reflection", {
      ...learning({ text: drowned }),
      episodes: [{ text: SCAR, importance: 3, intensity: 3 }],
    });

    await play(playground, "Look at my hand.");

    expect((await textsOf(playground)).toSorted()).toEqual([SCAR, drowned]);
  });

  it("can change the entry again once it is unpinned", async () => {
    const { playground, known } = await createKnowing();
    for (const pinned of [true, false]) {
      // oxlint-disable-next-line no-await-in-loop
      await playground.engine.correctMemory(STORY, {
        characterId: "C",
        entryId: known.entryId,
        entry: withPin(known.entry, pinned),
      });
    }
    playground.provider.answer("reflection", learning({ ref: "F1", text: "The scar has faded." }));
    await play(playground, "It has faded.");
    expect(await textsOf(playground)).toEqual(["The scar has faded."]);
  });
});

describe("remembering something", () => {
  it("pins the episode the message is in, for each character chosen, and makes one where there is none", async () => {
    const playground = await createPlayground({ others: [mara()] });
    const [said] = await playground.seed(["My brother drowned off the point.", "Reply."]);
    await playground.seedMemory([
      version({
        id: "000100",
        entryId: "lamp",
        afterMessageId: said!.id,
        entry: episode("They mended the lamp.", [said!.id]),
      }),
      version({
        id: "000101",
        entryId: "brother",
        afterMessageId: said!.id,
        entry: episode("Ana told of a brother who drowned.", [said!.id]),
      }),
    ]);

    const proposals = await playground.engine.proposeMemories(STORY, said!.id);
    expect(proposals).toEqual([
      { characterId: "C", text: "Ana told of a brother who drowned.", isPinned: false, isFull: false },
      { characterId: "M", text: "Sailor: My brother drowned off the point.", isPinned: false, isFull: false },
    ]);
    await playground.engine.remember(STORY, {
      messageId: said!.id,
      memories: [
        { characterId: "C", text: "Ana's brother drowned." },
        { characterId: "M", text: "Sailor lost a brother." },
      ],
    });

    const { episodes } = await playground.engine.readMemory(STORY, "C");
    expect(episodes.map(({ entryId, entry }) => [entryId, entry.text, entry.isPinned])).toEqual([
      ["lamp", "They mended the lamp.", undefined],
      ["brother", "Ana's brother drowned.", true],
    ]);
    expect(episodes[1]!.entry).toMatchObject({ importance: 2, intensity: 4 });
    const [made] = (await playground.engine.readMemory(STORY, "M")).episodes;
    expect(made!.entry).toMatchObject({ text: "Sailor lost a brother.", messageIds: [said!.id], isPinned: true });
  });

  it("proposes it to whoever heard the message and whoever said it, and says what is pinned already", async () => {
    const playground = await createPlayground({ others: [mara()] });
    const [, reply] = await playground.seed(["Hello.", "I am afraid of fog."]);
    await playground.storage.messages.put({ ...reply!, heardBy: [] });
    const proposed = async () => (await playground.engine.proposeMemories(STORY, reply!.id)).map((one) => ({ ...one }));
    expect((await proposed()).map(({ characterId }) => characterId)).toEqual(["C"]);

    await playground.engine.remember(STORY, {
      messageId: reply!.id,
      memories: [{ characterId: "C", text: "I told Ana I fear fog." }],
    });

    expect(await proposed()).toMatchObject([{ text: "I told Ana I fear fog.", isPinned: true }]);
  });

  it("refuses a character who did not hear the message", async () => {
    const playground = await createPlayground({ others: [mara()] });
    const [said] = await playground.seed(["Hello."]);
    await playground.storage.messages.put({ ...said!, heardBy: ["C"] });
    await expect(
      playground.engine.remember(STORY, { messageId: said!.id, memories: [{ characterId: "M", text: "Hello." }] }),
    ).rejects.toMatchObject({ code: "simulation.invalid-input" });
  });

  it.each(["", "   "])("refuses a text of %j", async (text) => {
    const playground = await createPlayground();
    await expect(pinFact(playground, text)).rejects.toMatchObject({ code: "simulation.invalid-input" });
  });

  it("adds a fact the user wrote for everyone chosen, whoever heard what", async () => {
    const playground = await createPlayground({ others: [mara()] });
    await playground.engine.remember(STORY, {
      memories: [
        { characterId: "C", text: SCAR },
        { characterId: "M", text: SCAR },
      ],
    });
    expect(await pinsOf(playground)).toEqual([SCAR]);
    expect(await pinsOf(playground, STORY, "M")).toEqual([SCAR]);
  });

  it("counts what is pinned together toward the limit", async () => {
    const playground = await createPlayground();
    const memories = Array.from({ length: PINS_MAX + 1 }, (_, at) => ({ characterId: "C", text: `Fact ${at}` }));
    await expect(playground.engine.remember(STORY, { memories })).rejects.toMatchObject({
      code: "simulation.too-many-pins",
    });
    expect(await pinsOf(playground)).toEqual([]);
    await playground.engine.remember(STORY, { memories: memories.slice(1) });
    expect(await pinsOf(playground)).toHaveLength(PINS_MAX);
  });

  it("pins a fact that is known word for word rather than adding it twice", async () => {
    const { playground } = await createKnowing();
    await pinFact(playground);
    expect(await textsOf(playground)).toEqual([SCAR]);
    expect(await pinsOf(playground)).toEqual([SCAR]);
  });

  it("knows what was pinned from a message when none of its words are left", async () => {
    const playground = await createPlayground();
    const [said] = await playground.seed(["Teo sails it."]);
    const pin = (text: string) =>
      playground.engine.remember(STORY, { messageId: said!.id, memories: [{ characterId: "C", text }] });
    await pin(SCAR);
    expect(await playground.engine.proposeMemories(STORY, said!.id)).toMatchObject([{ text: SCAR, isPinned: true }]);
    await pin("He drowned.");
    expect(await pinsOf(playground)).toEqual(["He drowned."]);
  });

  it("stops at the limit for one character, and then pins nothing for anyone", async () => {
    const playground = await createPlayground({ others: [mara()] });
    for (let index = 0; index < PINS_MAX; index++) {
      // oxlint-disable-next-line no-await-in-loop
      await pinFact(playground, `Fact ${index}`);
    }
    const both = {
      memories: [
        { characterId: "M", text: SCAR },
        { characterId: "C", text: SCAR },
      ],
    };
    await expect(playground.engine.remember(STORY, both)).rejects.toMatchObject({ code: "simulation.too-many-pins" });
    expect(await pinsOf(playground, STORY, "M")).toEqual([]);
    expect(await pinsOf(playground)).toHaveLength(PINS_MAX);

    const [first] = (await playground.engine.readMemory(STORY, "C")).facts;
    const entry = { ...first!.entry, text: "Fact 0, corrected" };
    await playground.engine.correctMemory(STORY, { characterId: "C", entryId: first!.entryId, entry });
    expect(await pinsOf(playground)).toContain("Fact 0, corrected");
    const [said] = await playground.seed(["Hello."]);
    expect(await playground.engine.proposeMemories(STORY, said!.id)).toMatchObject([
      { characterId: "C", isFull: true },
      { characterId: "M", isFull: false },
    ]);

    // What is pinned already can still be changed when there is no room for more.
    const pins = (await playground.engine.readMemory(STORY, "C")).facts;
    await playground.engine.correctMemory(STORY, {
      characterId: "C",
      entryId: pins[1]!.entryId,
      entry: withPin(pins[1]!.entry, false),
    });
    await playground.engine.remember(STORY, { messageId: said!.id, memories: [{ characterId: "C", text: "Hello." }] });
    expect(await pinsOf(playground)).toHaveLength(PINS_MAX);
    expect(await playground.engine.proposeMemories(STORY, said!.id)).toMatchObject([
      { characterId: "C", isPinned: true, isFull: false },
      { characterId: "M" },
    ]);
  });

  it("records the messages a fact came from when it is pinned, and none for one the user wrote", async () => {
    const { playground, known, said, reply } = await createKnowing();
    await playground.engine.correctMemory(STORY, {
      characterId: "C",
      entryId: known.entryId,
      entry: withPin(known.entry, true),
    });
    await pinFact(playground, "Ana fears the sea.");
    const { facts } = await playground.engine.readMemory(STORY, "C");
    expect(Object.fromEntries(facts.map(({ entry }) => [entry.text, entry.messageIds]))).toEqual({
      [SCAR]: [said.id, reply.id],
      "Ana fears the sea.": undefined,
    });
    for (const { id } of [said, reply]) {
      // oxlint-disable-next-line no-await-in-loop
      expect(await playground.engine.listPinsFrom(STORY, id)).toMatchObject([
        { characterId: "C", entryId: known.entryId, entry: { text: SCAR } },
      ]);
    }
  });
});

describe("a pin and a change to what was said", () => {
  async function createPinned(settings: PlaygroundOptions = {}) {
    const known = await createKnowing(SCAR, settings);
    await known.playground.engine.correctMemory(STORY, {
      characterId: "C",
      entryId: known.known.entryId,
      entry: withPin(known.known.entry, true),
    });
    return known;
  }

  it.each(["edit", "delete", "heard"] as const)("outlasts a change (%s) to the message behind it", async (kind) => {
    const { playground, said } = await createPinned(kind === "heard" ? { others: [mara()] } : {});
    playground.provider.answer("reflection", learning({ text: "Ana hides her hand." }));
    if (kind === "edit") {
      await playground.engine.editMessage(STORY, said.id, "Never mind.");
    } else if (kind === "delete") {
      await playground.engine.deleteMessage(STORY, said.id);
    } else {
      await playground.engine.correctHeard(STORY, said.id, ["C"]);
    }
    await playground.engine.whenIdle(STORY);

    expect(await pinsOf(playground)).toEqual([SCAR]);
    await play(playground, "Rain again.");
    expect(notesOf(named(playground, "speak").at(-1))).toContain(SCAR);
  });

  it("no longer names a message that was deleted", async () => {
    const { playground, said, reply } = await createPinned();
    await playground.engine.deleteMessage(STORY, said.id);
    await playground.engine.whenIdle(STORY);
    const [pinned] = (await playground.engine.readMemory(STORY, "C")).facts;
    expect(pinned!.entry.messageIds).toEqual([reply.id]);
  });

  it("outlasts the deletion of every message, one after the other", async () => {
    const { playground } = await createPinned();
    await play(playground, "And this one.");
    for (const { id } of await playground.storage.messages.list(STORY)) {
      // oxlint-disable-next-line no-await-in-loop
      await playground.engine.deleteMessage(STORY, id);
      // oxlint-disable-next-line no-await-in-loop
      await playground.engine.whenIdle(STORY);
      // oxlint-disable-next-line no-await-in-loop
      expect(await pinsOf(playground)).toEqual([SCAR]);
    }
    await play(playground, "From the top.");
    expect(notesOf(named(playground, "speak").at(-1))).toContain(SCAR);
  });

  it("is known to the reflections that are redone, which write no second one", async () => {
    const { playground, said } = await createPinned();
    playground.provider.answer("reflection", learning({ text: SCAR }));
    await playground.engine.editMessage(STORY, said.id, "See my hand?");
    await playground.engine.whenIdle(STORY);
    expect(await textsOf(playground)).toEqual([SCAR]);
  });

  it("stays unpinned, or removed, when what it was before is all that is left", async () => {
    const { playground } = await createPinned();
    await pinFact(playground, "Ana fears the sea.");
    await play(playground, "Later.");
    const [, , later] = await playground.storage.messages.list(STORY);
    const { facts } = await playground.engine.readMemory(STORY, "C");
    const scar = facts.find(({ entry }) => entry.text === SCAR)!;
    const sea = facts.find(({ entry }) => entry.text !== SCAR)!;
    await play(playground, "And later.");
    await playground.engine.correctMemory(STORY, {
      characterId: "C",
      entryId: scar.entryId,
      entry: withPin(scar.entry, false),
    });
    await playground.engine.correctMemory(STORY, { characterId: "C", entryId: sea.entryId, isDeleted: true });

    await playground.engine.editMessage(STORY, later!.id, "Later still.");
    await playground.engine.whenIdle(STORY);

    expect(await textsOf(playground)).toEqual([SCAR]);
    expect(await pinsOf(playground)).toEqual([]);
  });

  it("goes with memory nobody pinned", async () => {
    const { playground, said } = await createKnowing();
    await playground.engine.editMessage(STORY, said.id, "Never mind.");
    await playground.engine.whenIdle(STORY);
    expect(await textsOf(playground)).toEqual([]);
  });

  it("is not lost when discarding the memory fails halfway", async () => {
    const { playground, said } = await createPinned();
    const { memory } = playground.storage;
    const discard = memory.discardFrom.bind(memory);
    memory.discardFrom = async (...args) => {
      await discard(...args);
      throw new Error("Interrupted.");
    };
    await expect(playground.engine.editMessage(STORY, said.id, "Never mind.")).rejects.toThrow("Interrupted.");
    expect(await pinsOf(playground)).toEqual([SCAR]);
  });
});

describe("a pin and the versions of a reply", () => {
  it("holds for every version when it says something known before the reply", async () => {
    const playground = await createPlayground();
    await play(playground, "I have a scar.");
    const [said] = await playground.storage.messages.list(STORY);
    await pinFact(playground);
    await playground.engine.remember(STORY, {
      messageId: said!.id,
      memories: [{ characterId: "C", text: "Ana spoke of a scar." }],
    });

    await collect(playground.engine.regenerate(STORY));
    await playground.engine.whenIdle(STORY);

    expect(await pinsOf(playground)).toEqual([SCAR, "Ana spoke of a scar."]);
    expect(notesOf(named(playground, "speak").at(-1))).toContain(SCAR);
  });

  it("holds for another version of the opening", async () => {
    const playground = await createPlayground();
    await collect(playground.engine.carryOn(STORY));
    await playground.engine.whenIdle(STORY);
    await pinFact(playground);
    await collect(playground.engine.regenerate(STORY));
    await playground.engine.whenIdle(STORY);
    expect(await pinsOf(playground)).toEqual([SCAR]);
  });

  it("belongs to the version it came from", async () => {
    const playground = await createPlayground();
    await play(playground, "Hello.");
    const [, reply] = await playground.storage.messages.list(STORY);
    await playground.engine.remember(STORY, {
      messageId: reply!.id,
      memories: [{ characterId: "C", text: "I hummed." }],
    });
    await collect(playground.engine.regenerate(STORY));
    await playground.engine.whenIdle(STORY);
    expect(await pinsOf(playground)).toEqual([]);
    await playground.engine.showVersion(STORY, reply!.id);
    await playground.engine.whenIdle(STORY);
    expect(await pinsOf(playground)).toEqual(["I hummed."]);
  });
});

describe("a pin and branches", () => {
  async function createBranched() {
    const playground = await createPlayground();
    await play(playground, "One.");
    await pinFact(playground);
    await play(playground, "Two.");
    const line = await playground.storage.messages.list(STORY);
    const other = await branchOff(playground, line.at(-1)!.id);
    return { playground, line, other };
  }

  it("starts a branch with those in force, and then each is its own", async () => {
    const { playground, other } = await createBranched();
    expect(await pinsOf(playground, other)).toEqual([SCAR]);
    await pinFact(playground, "Only here.", other);
    const [known] = (await playground.engine.readMemory(STORY, "C")).facts;
    await playground.engine.correctMemory(STORY, {
      characterId: "C",
      entryId: known!.entryId,
      entry: withPin(known!.entry, false),
    });
    expect(await pinsOf(playground)).toEqual([]);
    expect(await pinsOf(playground, other)).toEqual([SCAR, "Only here."]);
  });

  it.each(["edit", "delete"] as const)(
    "keeps each branch's own through a change (%s) to a shared message",
    async (kind) => {
      const { playground, line, other } = await createBranched();
      await pinFact(playground, "Only there.", other);
      await pinFact(playground, "Only here.");
      for (const { id } of kind === "edit" ? line.slice(0, 1) : line.toReversed()) {
        // oxlint-disable-next-line no-await-in-loop
        await (kind === "edit"
          ? playground.engine.editMessage(STORY, id, "Changed.")
          : playground.engine.deleteMessage(STORY, id));
        // oxlint-disable-next-line no-await-in-loop
        await playground.engine.whenIdle(STORY);
        // oxlint-disable-next-line no-await-in-loop
        expect(await pinsOf(playground)).toEqual([SCAR, "Only here."]);
        // oxlint-disable-next-line no-await-in-loop
        expect(await pinsOf(playground, other)).toEqual([SCAR, "Only there."]);
      }
    },
  );

  it("holds on a branch whose first message is another version of the reply it split off at", async () => {
    const { playground, other } = await createBranched();
    await pinFact(playground, "Only there.", other);
    await collect(playground.engine.regenerate(other));
    await playground.engine.whenIdle(other);
    expect(await pinsOf(playground, other)).toEqual([SCAR, "Only there."]);
    expect(other.branchId).not.toBe(FIRST_BRANCH_ID);
  });
});

it("keeps a pin over an automatic version that comes after it", async () => {
  const playground = await createPlayground();
  await playground.seed(["One.", "Reply."]);
  await pinFact(playground);
  const [pinned] = await playground.storage.memory.listAll(STORY_ID);
  const later: MemoryVersion = {
    ...pinned!,
    id: "000900",
    afterMessageId: "000002",
    source: "reflect",
    entry: fact("No scar."),
  };
  await playground.seedMemory([later]);
  expect(await textsOf(playground)).toEqual([SCAR]);
});
