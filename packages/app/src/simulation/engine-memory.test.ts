import { StoreError } from "@codenhub/store";
import { describe, expect, it } from "vitest";

import type { MemoryVersion } from "../memory/schema";
import { USER, type Message } from "../stories/schema";
import { PIPELINE_VERSIONS } from "./engine";
import {
  STORY_ID,
  appraisal,
  collect,
  createPlayground,
  lastEvent,
  reflection,
  type Playground,
  type RecordedRequest,
} from "./fixtures";

/*
 * How Reflect's versions reach storage: written so that a reflection cut short is done again, built from memory
 * as it stood at its reply, and agreeing with what Speak was told.
 */

const FAILED_ANSWER = { raw: "not an answer" };

const CELLAR = { kind: "scene" as const, place: "The cellar", present: ["Keeper"], time: "Night", situation: "Hiding" };

async function play(playground: Playground, text: string) {
  const events = await collect(playground.engine.send(STORY_ID, text));
  await playground.engine.whenIdle(STORY_ID);
  return events;
}

function requestsNamed(playground: Playground, name: RecordedRequest["name"]): RecordedRequest[] {
  return playground.provider.requests.filter((request) => request.name === name);
}

function lastContent(request: RecordedRequest): string {
  return request.messages.at(-1)!.content;
}

/** Makes the next `count` memory writes fail as a full disk does, then lets writes through again. */
function failMemoryWrites(playground: Playground, count: number, skip = 0) {
  const { memory } = playground.storage;
  const add = memory.add.bind(memory);
  let calls = 0;
  memory.add = async (versions: readonly MemoryVersion[]) => {
    calls++;
    if (calls > skip && calls <= skip + count) {
      throw new StoreError("store.quota_exceeded");
    }
    return add(versions);
  };
}

describe("a reflection cut short", () => {
  it("is done again, and what it had written is replaced, not kept beside the new", async () => {
    const playground = await createPlayground();
    playground.provider.answer(
      "reflection",
      reflection({ episodes: [{ text: "The sailor arrived.", importance: 3, intensity: 3 }] }),
      reflection({ episodes: [{ text: "The sailor came ashore.", importance: 3, intensity: 3 }] }),
    );
    // The scene and the episode are written; the emotional state after them is not.
    failMemoryWrites(playground, 1, 1);

    await play(playground, "Hello.");

    expect(await playground.engine.getStatus(STORY_ID)).toMatchObject({ unreflectedReplies: 1, isMemoryBehind: true });
    await playground.engine.catchUp(STORY_ID);
    const memory = await playground.engine.readMemory(STORY_ID, "C");
    expect(memory.episodes.map(({ entry }) => entry.text)).toEqual(["The sailor came ashore."]);
    expect(memory.emotions).toBeDefined();
    expect((await playground.engine.getStatus(STORY_ID)).unreflectedReplies).toBe(0);
  });
});

describe("catching up", () => {
  async function twoUnreflectedReplies(playground: Playground) {
    // Every reflection of the first reply fails until the user's correction is in.
    playground.provider.answer("reflection", FAILED_ANSWER, FAILED_ANSWER, FAILED_ANSWER);
    await play(playground, "One.");
    await play(playground, "Two.");
    expect((await playground.engine.getStatus(STORY_ID)).unreflectedReplies).toBe(2);
  }

  it("reflects each reply from memory as it stood then, not from a correction made later", async () => {
    const playground = await createPlayground();
    await twoUnreflectedReplies(playground);
    await playground.engine.correctMemory(STORY_ID, { characterId: "C", entry: CELLAR });
    const before = requestsNamed(playground, "reflection").length;

    await playground.engine.catchUp(STORY_ID);

    const [first] = requestsNamed(playground, "reflection").slice(before);
    expect(lastContent(first!)).not.toContain("The cellar");
  });

  it("keeps a correction made after a later message over the replies it reflects again", async () => {
    const playground = await createPlayground();
    await twoUnreflectedReplies(playground);
    await playground.engine.correctMemory(STORY_ID, { characterId: "C", entry: CELLAR });

    await playground.engine.catchUp(STORY_ID);

    expect((await playground.engine.readMemory(STORY_ID, "C")).scene?.entry).toEqual(CELLAR);
    expect((await playground.engine.getStatus(STORY_ID)).unreflectedReplies).toBe(0);
  });

  it("reads the story's memory once, however many replies it reflects", async () => {
    const playground = await createPlayground();
    await playground.seed(["One.", "Reply one.", "Two.", "Reply two.", "Three.", "Reply three."]);
    const { memory } = playground.storage;
    const list = memory.list.bind(memory);
    let reads = 0;
    memory.list = async (storyId: string) => {
      reads++;
      return list(storyId);
    };

    await playground.engine.catchUp(STORY_ID);

    expect(requestsNamed(playground, "reflection")).toHaveLength(3);
    // One read to find what to reflect, and the status read afterwards.
    expect(reads).toBe(2);
  });
});

describe("emotions", () => {
  it("move as the appraisal Speak was told proposed, bounded before Speak reads it", async () => {
    const playground = await createPlayground();
    playground.provider.answer(
      "appraisal",
      appraisal({ relationshipChange: { trust: -3, affection: 0, tension: 2 }, mood: "Betrayed" }),
    );
    playground.provider.answer(
      "reflection",
      reflection({ relationshipChange: { trust: 2, affection: 2, tension: 0 }, mood: "Cheerful" }),
    );

    const events = await play(playground, "I lied to you.");

    const speak = requestsNamed(playground, "speak")[0]!;
    expect(lastContent(speak)).toContain("Relationship: trust -1, tension +1");
    const done = lastEvent(events);
    const kept = done.type === "done" ? JSON.parse(done.message!.thoughts!.appraisal) : undefined;
    expect(kept.relationshipChange).toEqual({ trust: -1, affection: 0, tension: 1 });
    // The character's temperament is trust 1, affection 0, tension -1.
    expect((await playground.engine.readMemory(STORY_ID, "C")).emotions?.entry).toMatchObject({
      mood: "Betrayed",
      relationships: [{ person: USER, levels: { trust: 0, affection: 0, tension: 0 } }],
    });
  });

  it("move as far as the appraisal proposed in the run without bounded emotions", async () => {
    const playground = await createPlayground({ options: PIPELINE_VERSIONS["without-bounded-emotions"] });
    playground.provider.answer("appraisal", appraisal({ relationshipChange: { trust: -3, affection: 0, tension: 0 } }));

    await play(playground, "I lied to you.");

    expect(lastContent(requestsNamed(playground, "speak")[0]!)).toContain("Relationship: trust -3");
    expect((await playground.engine.readMemory(STORY_ID, "C")).emotions?.entry.relationships[0]!.levels.trust).toBe(-2);
  });

  it("move as Reflect proposes for a reply the user edited, whose appraisal no longer fits it", async () => {
    const playground = await createPlayground();
    playground.provider.answer("appraisal", appraisal({ relationshipChange: { trust: -1, affection: 0, tension: 0 } }));
    await play(playground, "Hello.");
    const reply = (await playground.storage.messages.list(STORY_ID)).at(-1)!;
    playground.provider.answer(
      "reflection",
      reflection({ relationshipChange: { trust: 0, affection: 1, tension: 0 }, mood: "Warm" }),
    );

    await playground.engine.editMessage(STORY_ID, reply.id, "Welcome, friend.");
    await playground.engine.whenIdle(STORY_ID);

    expect((await playground.storage.messages.list(STORY_ID)).at(-1)!.thoughts).toBeUndefined();
    expect((await playground.engine.readMemory(STORY_ID, "C")).emotions?.entry).toMatchObject({
      mood: "Warm",
      relationships: [{ person: USER, levels: { trust: 1, affection: 1, tension: -1 } }],
    });
  });
});

describe("what Reflect may revise", () => {
  async function manyFacts(playground: Playground, count: number) {
    const [reply] = await playground.seed(["Hi.", "Hello."]);
    await play(playground, "Seeding.");
    const versions = Array.from({ length: count }, (_, index): MemoryVersion => ({
      id: playground.ids(),
      storyId: STORY_ID,
      characterId: "C",
      entryId: `fact-${index}`,
      afterMessageId: reply!.id,
      source: "user",
      createdAt: 1,
      entry: { kind: "fact", text: index === 0 ? "Ana keeps the harbour key." : `Ordinary fact number ${index}.` },
    }));
    await playground.seedMemory(versions);
  }

  function factRef(request: RecordedRequest, text: string): string | undefined {
    return new RegExp(`\\[(F\\d+)\\] ${text.replaceAll(".", "\\.")}`).exec(lastContent(request))?.[1];
  }

  it("is offered the oldest fact when the exchange is about it, and revises it in place", async () => {
    const playground = await createPlayground();
    await manyFacts(playground, 45);
    const before = requestsNamed(playground, "reflection").length;
    const held = playground.provider.hold("reflection");
    const reply = collect(playground.engine.send(STORY_ID, "Where does Ana keep the harbour key?"));
    await held.reached;
    const ref = factRef(requestsNamed(playground, "reflection")[before]!, "Ana keeps the harbour key.");
    expect(ref).toBeDefined();
    playground.provider.answer("reflection", reflection({ facts: [{ ref: ref!, text: "Ana lost the harbour key." }] }));
    held.release();
    await reply;
    await playground.engine.whenIdle(STORY_ID);

    const facts = (await playground.engine.readMemory(STORY_ID, "C")).facts;
    expect(facts).toHaveLength(45);
    expect(facts.find(({ entryId }) => entryId === "fact-0")?.entry.text).toBe("Ana lost the harbour key.");
  });

  it("is offered the most recently changed fact, wherever it was first written", async () => {
    const playground = await createPlayground();
    await manyFacts(playground, 45);
    await playground.engine.correctMemory(STORY_ID, {
      characterId: "C",
      entryId: "fact-3",
      entry: { kind: "fact", text: "Gulls nest." },
    });
    const before = requestsNamed(playground, "reflection").length;

    await play(playground, "Nothing in particular.");

    expect(factRef(requestsNamed(playground, "reflection")[before]!, "Gulls nest.")).toBeDefined();
  });

  it("writes nothing for a fact or intention whose reference it was never given", async () => {
    const playground = await createPlayground();
    playground.provider.answer(
      "reflection",
      reflection({
        facts: [{ ref: "F99", text: "The tide is out." }],
        intentions: [{ ref: "I7", text: "Mend the lamp.", holder: "character", status: "kept" }],
      }),
    );

    await play(playground, "Hello.");

    const memory = await playground.engine.readMemory(STORY_ID, "C");
    expect(memory.facts).toEqual([]);
    expect(memory.intentions).toEqual([]);
  });
});

describe("the scene", () => {
  // Models left it in the kitchen, "a few minutes later", after the story had moved to a mountain or a week on.
  it("is written only once the model has checked whether the story moved", async () => {
    const playground = await createPlayground();

    await play(playground, "*a week later, at the pier* You came.");

    expect(lastContent(requestsNamed(playground, "reflection")[0]!)).toContain(
      "first check whether the story has since moved to another place, or to a later hour or day",
    );
  });
});

describe("whose memory it is", () => {
  it("is the character's, the scene included, with each intention its person's", async () => {
    const playground = await createPlayground();
    playground.provider.answer(
      "reflection",
      reflection({
        facts: [{ ref: "", text: "The tide is out." }],
        intentions: [
          { ref: "", text: "Mend the lamp.", holder: "character", status: "open" },
          { ref: "", text: "Sail at dawn.", holder: "user", status: "open" },
        ],
      }),
    );

    await play(playground, "Hello.");
    await playground.engine.whenIdle(STORY_ID);
    await playground.engine.correctMemory(STORY_ID, {
      characterId: "C",
      entry: { kind: "fact", text: "The gull is lame." },
    });
    await playground.engine.correctMemory(STORY_ID, {
      characterId: "C",
      entry: { kind: "scene", place: "The gallery", present: [], time: "Dusk", situation: "Rain" },
    });

    const versions = await playground.storage.memory.list(STORY_ID);
    expect(versions.map(({ entry }) => entry.kind)).toEqual(
      expect.arrayContaining(["scene", "fact", "intention", "emotions"]),
    );
    expect(versions.every(({ characterId }) => characterId === "C")).toBe(true);
    const memory = await playground.engine.readMemory(STORY_ID, "C");
    expect(memory.intentions.map(({ entry }) => [entry.text, entry.holder])).toEqual([
      ["Mend the lamp.", "C"],
      ["Sail at dawn.", USER],
    ]);
  });

  it("does not write an open intention again when Reflect returns it unchanged", async () => {
    const playground = await createPlayground();
    const mend = { text: "Mend the lamp.", holder: "character" as const, status: "open" as const };
    playground.provider.answer(
      "reflection",
      reflection({ intentions: [{ ref: "", ...mend }] }),
      reflection({ intentions: [{ ref: "I1", ...mend }] }),
    );

    await play(playground, "Hello.");
    await play(playground, "Hello again.");
    await playground.engine.whenIdle(STORY_ID);

    const versions = await playground.storage.memory.list(STORY_ID);
    expect(versions.filter(({ entry }) => entry.kind === "intention")).toHaveLength(1);
  });
});

describe("what one reflection may add", () => {
  const episode = (text: string) => ({ text, importance: 3, intensity: 3 });
  const intention = (text: string, ref = "") => ({ ref, text, holder: "character" as const, status: "open" as const });

  /** Seeds known facts and open intentions, and returns the reference Reflect is given for each, by text. */
  async function known(playground: Playground, facts: readonly string[], intentions: readonly string[]) {
    const [reply] = await playground.seed(["Hi.", "Hello."]);
    await play(playground, "Seeding.");
    const entries = [
      ...facts.map((text) => ({ kind: "fact" as const, text })),
      ...intentions.map((text) => ({
        kind: "intention" as const,
        text,
        holder: "C",
        status: "open" as const,
      })),
    ];
    await playground.seedMemory(
      entries.map((entry, index): MemoryVersion => ({
        id: playground.ids(),
        storyId: STORY_ID,
        characterId: "C",
        entryId: `known-${index}`,
        afterMessageId: reply!.id,
        source: "user",
        createdAt: 1,
        entry,
      })),
    );
    const held = playground.provider.hold("reflection");
    const before = requestsNamed(playground, "reflection").length;
    const pending = collect(playground.engine.send(STORY_ID, "Tell me everything."));
    await held.reached;
    const content = lastContent(requestsNamed(playground, "reflection")[before]!);
    const refs = new Map([...content.matchAll(/\[([FI]\d+)\] (.+)/g)].map(([, ref, text]) => [text!, ref!]));
    return {
      refs,
      async finish() {
        held.release();
        await pending;
        await playground.engine.whenIdle(STORY_ID);
      },
    };
  }

  it("keeps the first episodes, facts, and intentions up to the limits, without asking again", async () => {
    const playground = await createPlayground();
    playground.provider.answer(
      "reflection",
      reflection({
        episodes: ["One.", " ", "Two.", "Three.", "Four."].map(episode),
        facts: ["A.", "B.", "C.", "D."].map((text) => ({ ref: "", text })),
        intentions: ["Go.", "Stay.", "Wait."].map((text) => intention(text)),
      }),
    );

    const events = await play(playground, "Hello.");

    expect(lastEvent(events)).toMatchObject({ type: "done" });
    expect(requestsNamed(playground, "reflection")).toHaveLength(1);
    const memory = await playground.engine.readMemory(STORY_ID, "C");
    expect(memory.episodes.map(({ entry }) => entry.text)).toEqual(["One.", "Two.", "Three."]);
    expect(memory.facts.map(({ entry }) => entry.text)).toEqual(["A.", "B.", "C."]);
    expect(memory.intentions.map(({ entry }) => entry.text)).toEqual(["Go.", "Stay."]);
  });

  it("tells Reflect the limits", async () => {
    const playground = await createPlayground();

    await play(playground, "Hello.");

    const task = lastContent(requestsNamed(playground, "reflection")[0]!);
    expect(task).toContain("at most 3 episodes");
    expect(task).toContain("at most 3 new facts");
    expect(task).toContain("at most 2 new intentions");
  });

  it("does not count revisions of known facts and intentions, or a fact memory already holds", async () => {
    const playground = await createPlayground();
    const facts = ["Fact one.", "Fact two.", "Fact three.", "Fact four."];
    const intentions = ["Plan one.", "Plan two.", "Plan three."];
    const { refs, finish } = await known(playground, facts, intentions);
    playground.provider.answer(
      "reflection",
      reflection({
        facts: [
          ...facts.map((text) => ({ ref: refs.get(text)!, text: `${text} Changed.` })),
          { ref: "", text: "Fact one." },
          ...["New A.", "New B.", "New C.", "New D."].map((text) => ({ ref: "", text })),
        ],
        intentions: [
          ...intentions.map((text) => ({ ...intention(text, refs.get(text)!), status: "kept" as const })),
          ...["New go.", "New stay.", "New wait."].map((text) => intention(text)),
        ],
      }),
    );

    await finish();

    const memory = await playground.engine.readMemory(STORY_ID, "C");
    expect(memory.facts.map(({ entry }) => entry.text)).toEqual([
      ...facts.map((text) => `${text} Changed.`),
      "New A.",
      "New B.",
      "New C.",
    ]);
    expect(memory.intentions.map(({ entry }) => [entry.text, entry.status])).toEqual([
      ...intentions.map((text) => [text, "kept"]),
      ["New go.", "open"],
      ["New stay.", "open"],
    ]);
  });

  it("follows a run's values", async () => {
    const playground = await createPlayground({
      options: { values: { maxNewEpisodes: 1, maxNewFacts: 2, maxNewIntentions: 1 } },
    });
    playground.provider.answer(
      "reflection",
      reflection({
        episodes: ["One.", "Two."].map(episode),
        facts: ["A.", "B.", "C."].map((text) => ({ ref: "", text })),
        intentions: ["Go.", "Stay."].map((text) => intention(text)),
      }),
    );

    await play(playground, "Hello.");

    const memory = await playground.engine.readMemory(STORY_ID, "C");
    expect(memory.episodes).toHaveLength(1);
    expect(memory.facts).toHaveLength(2);
    expect(memory.intentions).toHaveLength(1);
    const task = lastContent(requestsNamed(playground, "reflection")[0]!);
    expect(task).toContain("at most 1 episode,");
    expect(task).toContain("at most 1 new intention,");
  });
});

describe("beliefs", () => {
  async function fiveReplies(playground: Playground, beliefs: unknown) {
    for (let reply = 1; reply <= 5; reply++) {
      playground.provider.answer(
        "reflection",
        reflection({ episodes: [{ text: `Episode ${reply}.`, importance: 3, intensity: 3 }] }),
      );
    }
    playground.provider.answer("beliefs", beliefs);
    for (let reply = 1; reply <= 5; reply++) {
      // Each reply reads the memory the one before it wrote.
      // oxlint-disable-next-line no-await-in-loop
      await play(playground, `Message ${reply}.`);
    }
  }

  it("keeps no new belief that cites none of the episodes it was given", async () => {
    const playground = await createPlayground();

    await fiveReplies(playground, {
      beliefs: [
        { ref: "", text: "The sailor lies.", episodeRefs: ["E9", "X"] },
        { ref: "", text: "The sailor returns.", episodeRefs: ["E2", "E40"] },
      ],
    });

    const memory = await playground.engine.readMemory(STORY_ID, "C");
    expect(memory.beliefs.map(({ entry }) => [entry.text, entry.episodeIds])).toEqual([
      ["The sailor returns.", [memory.episodes[1]!.entryId]],
    ]);
  });

  it("keeps a revised belief's citations when the revision cites none it was given", async () => {
    const playground = await createPlayground({ options: { values: { beliefRevisionInterval: 1 } } });
    playground.provider.answer(
      "reflection",
      reflection({ episodes: [{ text: "Episode one.", importance: 3, intensity: 3 }] }),
      reflection({ episodes: [{ text: "Episode two.", importance: 3, intensity: 3 }] }),
    );
    playground.provider.answer(
      "beliefs",
      { beliefs: [{ ref: "", text: "The sailor returns.", episodeRefs: ["E1"] }] },
      { beliefs: [{ ref: "B1", text: "The sailor always returns.", episodeRefs: ["E9"] }] },
    );

    await play(playground, "One.");
    await play(playground, "Two.");

    const memory = await playground.engine.readMemory(STORY_ID, "C");
    expect(memory.beliefs.map(({ entry }) => [entry.text, entry.episodeIds])).toEqual([
      ["The sailor always returns.", [memory.episodes[0]!.entryId]],
    ]);
  });

  it("writes nothing for a belief whose reference it was never given", async () => {
    const playground = await createPlayground();

    await fiveReplies(playground, { beliefs: [{ ref: "B3", text: "The sailor lies.", episodeRefs: ["E1"] }] });

    expect((await playground.engine.readMemory(STORY_ID, "C")).beliefs).toEqual([]);
  });

  it("see the scene", async () => {
    const playground = await createPlayground();

    await fiveReplies(playground, { beliefs: [] });

    expect(lastContent(requestsNamed(playground, "beliefs")[0]!)).toContain("## Scene");
  });
});

describe("the summary", () => {
  it("sees the scene", async () => {
    const playground = await createPlayground();
    await play(playground, "Hello.");
    await playground.seed(Array.from({ length: 13 }, (_, index) => `${index} ${"x".repeat(1000)}`));

    await play(playground, "And then?");

    expect(lastContent(requestsNamed(playground, "summary")[0]!)).toContain("## Scene");
  });
});

describe("a fact's history", () => {
  it("travels with the recalled fact, saying how long ago each earlier value stopped being true", async () => {
    const playground = await createPlayground();
    const [first, , third] = await playground.seed(["Hi.", "Hello.", "The watch?", "Broken now."]);
    await play(playground, "Caught up.");
    const fact = (message: Message, text: string): MemoryVersion => ({
      id: playground.ids(),
      storyId: STORY_ID,
      characterId: "C",
      entryId: "watch",
      afterMessageId: message.id,
      source: "reflect",
      createdAt: 1,
      entry: { kind: "fact", text },
    });
    await playground.seedMemory([
      fact(first!, "The watch stopped at twenty past four."),
      fact(third!, "The watch is broken."),
    ]);
    playground.provider.answer("recall", { queries: ["watch"] });

    await play(playground, "When did it stop?");

    expect(lastContent(requestsNamed(playground, "appraisal").at(-1)!)).toContain(
      "- The watch is broken.\n  earlier, until 4 messages ago: The watch stopped at twenty past four.",
    );
  });
});
