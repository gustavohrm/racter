import { describe, expect, it } from "vitest";

import { USER, type Message } from "../stories/schema";
import type { ReplyEvent } from "./engine";
import {
  STORY_ID,
  collect,
  createPlayground,
  jo,
  lastEvent,
  mara,
  reflection,
  turn,
  type Playground,
  type PlaygroundOptions,
  type RecordedRequest,
} from "./fixtures";

/*
 * Several characters in one story, as docs/specs/simulation.md describes: rounds, who heard what, and a memory
 * each. The Keeper is `C`, Mara `M`, and Jo `J`; the user plays the Sailor.
 */

const FAILED_ANSWER = { raw: "not an answer" };

const createCast = (options: PlaygroundOptions = {}) => createPlayground({ others: [mara()], ...options });

/** Who spoke, and who heard them, in order. */
async function told({ storage }: Playground) {
  return (await storage.messages.list(STORY_ID)).map(({ author, heardBy }) => [author, heardBy.join("")]);
}

function requestsNamed({ provider }: Playground, name: RecordedRequest["name"]) {
  return provider.requests.filter((request) => request.name === name);
}

const types = (events: readonly ReplyEvent[]) => events.map(({ type }) => type);

const saved = (events: readonly ReplyEvent[]): Message[] =>
  events.flatMap((event) => (event.type === "done" && event.message ? [event.message] : []));

async function play(playground: Playground, text: string) {
  const events = await collect(playground.engine.send(STORY_ID, text));
  await playground.engine.whenIdle(STORY_ID);
  return events;
}

/** Everything a request held. */
const textOf = ({ instructions, messages }: RecordedRequest) =>
  [instructions, ...messages.map(({ content }) => content)].join("\n");

describe("a round", () => {
  it("has characters answer each other until it is the user's turn", async () => {
    const playground = await createCast();
    playground.provider.answer(
      "turn",
      turn({ next: "Mara" }),
      turn({ next: "Keeper", isCuttingIn: true }),
      turn({ next: "Sailor" }),
    );
    playground.provider.stream({ chunks: ["Who let him in?"] }, { chunks: ["I did."] });

    const events = await play(playground, "Evening.");

    expect(types(events)).toEqual([
      "sent",
      "turn",
      "thinking",
      "thinking",
      "thinking",
      "text",
      "done",
      "turn",
      "thinking",
      "thinking",
      "thinking",
      "text",
      "done",
      "turn",
    ]);
    expect(await told(playground)).toEqual([
      [USER, "CM"],
      ["M", "C"],
      ["C", "M"],
    ]);
    const [mars, keepers] = requestsNamed(playground, "speak");
    expect(mars!.messages.at(-2)).toMatchObject({ role: "user", content: "Sailor: Evening." });
    expect(mars!.instructions).toContain("You play Mara");
    expect(keepers!.messages.at(-1)!.content).toContain("cutting in on Mara's latest message");
    expect(textOf(requestsNamed(playground, "appraisal")[1]!)).toContain("They are interrupting");
  });

  it("stops at the story's limit, and only settles who heard the last message", async () => {
    const playground = await createCast();
    playground.provider.answer("turn", ...["Mara", "Keeper", "Mara"].map((next) => turn({ next })), { heard: [] });

    const events = await play(playground, "Evening.");

    expect(saved(events).map(({ author }) => author)).toEqual(["M", "C", "M"]);
    expect(textOf(requestsNamed(playground, "turn").at(-1)!)).not.toContain('"next"');
    expect((await told(playground)).at(-1)).toEqual(["M", ""]);
  });

  it.each([
    ["once", 1],
    ["lot", 6],
  ] as const)("talks as much as the story is set to: %s", async (talk, limit) => {
    const playground = await createCast({ story: { talk } });
    playground.provider.answer(
      "turn",
      ...Array.from({ length: limit }, (_, index) => turn({ next: index % 2 ? "Keeper" : "Mara" })),
    );

    expect(saved(await play(playground, "Evening."))).toHaveLength(limit);
  });

  it("asks nothing in a story of one, or with everybody else set aside", async () => {
    const alone = await createPlayground();
    const setAside = await createCast({
      story: { cast: [{ characterId: "C" }, { characterId: "M", isSetAside: true }] },
    });

    for (const playground of [alone, setAside]) {
      // oxlint-disable-next-line no-await-in-loop
      const events = await play(playground, "Evening.");
      expect(saved(events).map(({ author }) => author)).toEqual(["C"]);
      expect(requestsNamed(playground, "turn")).toEqual([]);
    }
  });

  it("starts with the character the user picked, who heard them", async () => {
    const playground = await createCast();
    playground.provider.answer("turn", { heard: [] });

    const events = await collect(playground.engine.send(STORY_ID, { text: "Mara?", answerFrom: "M" }));

    expect(saved(events).map(({ author }) => author)).toEqual(["M"]);
    expect(textOf(requestsNamed(playground, "turn")[0]!)).not.toContain('"next"');
    expect((await told(playground))[0]).toEqual([USER, "M"]);
    expect(events.find(({ type }) => type === "heard")).toMatchObject({ message: { heardBy: ["M"] } });
  });

  it("goes on without the user writing, and never with whoever spoke last unless picked", async () => {
    const playground = await createCast();
    await playground.seed(["Evening.", "Evening to you."]);

    const events = await collect(playground.engine.carryOn(STORY_ID));
    expect(saved(events).map(({ author }) => author)).toEqual(["M"]);

    const picked = await collect(playground.engine.carryOn(STORY_ID, undefined, "M"));
    expect(saved(picked).map(({ author }) => author)).toEqual(["M"]);
    expect(requestsNamed(playground, "speak").at(-1)!.messages.at(-1)!.content).toContain(
      "going on from their own latest message",
    );
  });

  it("opens a story nobody has written in, and hands it to the user", async () => {
    const playground = await createCast();

    const events = await collect(playground.engine.carryOn(STORY_ID, undefined, "M"));

    expect(saved(events).map(({ author }) => author)).toEqual(["M"]);
    expect(requestsNamed(playground, "speak")[0]!.messages.at(-1)!.content).toContain(
      "Write the message Mara opens the story with",
    );
  });

  it("has Recall search for the place and the people when nobody has written yet", async () => {
    const playground = await createCast();

    await collect(playground.engine.carryOn(STORY_ID, undefined, "M"));

    const task = textOf(requestsNamed(playground, "recall")[0]!);
    expect(task).toContain("The first is for the place they are in and the people there");
    expect(task).not.toContain("latest message");
  });

  it("goes on in a story of one", async () => {
    const playground = await createPlayground();
    await playground.seed(["Evening.", "Evening to you."]);

    expect(saved(await collect(playground.engine.carryOn(STORY_ID)))).toHaveLength(1);
  });

  it("ends when the user stops it, keeping what was written", async () => {
    const playground = await createCast();
    playground.provider.answer("turn", turn({ next: "Mara" }), turn({ next: "Keeper" }));
    playground.provider.stream({ chunks: ["Who let", " him in?"] });
    const controller = new AbortController();
    const events: ReplyEvent[] = [];

    for await (const event of playground.engine.send(STORY_ID, "Evening.", controller.signal)) {
      events.push(event);
      if (event.type === "text") {
        controller.abort();
      }
    }

    expect(saved(events)).toMatchObject([{ author: "M", isStopped: true }]);
    expect(requestsNamed(playground, "speak")).toHaveLength(1);
  });

  it("is over once the user writes in another tab", async () => {
    const playground = await createCast();
    playground.provider.answer("turn", turn({ next: "Mara" }), turn({ next: "Keeper" }));

    for await (const event of playground.engine.send(STORY_ID, "Evening.")) {
      if (event.type === "done") {
        await playground.seed(["From the other tab."]);
      }
    }

    expect((await told(playground)).map(([author]) => author)).toEqual([USER, "M", USER]);
  });
});

describe("a turn that fails", () => {
  it("has whoever the message names answer, and then hands back", async () => {
    const playground = await createCast({ others: [mara(), jo()] });
    playground.provider.answer("turn", FAILED_ANSWER, turn({ next: "Mara" }));

    const events = await play(playground, "What do you say, Jo?");

    expect(saved(events).map(({ author }) => author)).toEqual(["J"]);
    expect(requestsNamed(playground, "turn")).toHaveLength(1);
    expect(events.some(({ type }) => type === "failed")).toBe(false);
  });

  it("hands back in the middle of a round, everybody who heard the message before having heard", async () => {
    const playground = await createCast({ others: [mara(), jo()] });
    playground.provider.answer("turn", turn({ heard: ["Mara", "Keeper"], next: "Mara" }), FAILED_ANSWER);

    expect(types(await play(playground, "Psst.")).at(-1)).toBe("turn");
    expect(await told(playground)).toEqual([
      [USER, "CM"],
      ["M", "C"],
    ]);
  });
});

describe("a reply that fails", () => {
  it("ends the round, and retrying takes it up with the same character", async () => {
    const playground = await createCast();
    playground.provider.answer("turn", turn({ next: "Mara" }), turn({ next: "Keeper" }), turn({ next: "Mara" }));
    playground.provider.stream(
      { chunks: ["Who let him in?"] },
      { chunks: [], failureKind: "rate-limit" },
      { chunks: ["I did."] },
      { chunks: ["Of course."] },
    );

    const events = await play(playground, "Evening.");
    expect(lastEvent(events)).toMatchObject({ type: "failed", characterId: "C" });
    const before = requestsNamed(playground, "turn").length;

    const retried = await collect(playground.engine.retry(STORY_ID));

    expect(retried[0]).toMatchObject({ type: "thinking", characterId: "C" });
    // The Keeper's was the second of the round, and Mara's the third and last.
    expect(saved(retried).map(({ author }) => author)).toEqual(["C", "M"]);
    expect(requestsNamed(playground, "turn")).toHaveLength(before + 2);
  });

  it("cannot be taken up once the story went on", async () => {
    const playground = await createCast();
    playground.provider.answer("turn", turn({ next: "Mara" }));
    playground.provider.stream({ chunks: [], failureKind: "rate-limit" });
    await play(playground, "Evening.");
    await playground.seed(["Said since."], "character");

    expect(lastEvent(await collect(playground.engine.retry(STORY_ID)))).toMatchObject({
      type: "failed",
      error: { code: "simulation.nothing-to-retry" },
    });
  });
});

describe("side characters", () => {
  const TOM = "Tom, the barman, hears everything.";

  it("are known to everyone, voiced by whoever speaks, and never picked to speak", async () => {
    const playground = await createCast({ story: { sideCharacters: ` ${TOM} ` } });
    playground.provider.answer("turn", turn({ next: "Mara" }), turn({ next: "Keeper" }), turn());

    await play(playground, "Tom, a beer.");

    const speaks = requestsNamed(playground, "speak");
    expect(speaks.map(({ instructions }) => /You play (\w+)/.exec(instructions)![1])).toEqual(["Mara", "Keeper"]);
    for (const { instructions } of speaks) {
      expect(instructions).toMatch(new RegExp(`# Side characters\n.*you voice them.*\n${TOM}`));
    }
    expect(requestsNamed(playground, "turn")[0]!.instructions).toMatch(
      new RegExp(`# Side characters\n.*none of them can be picked.*\n${TOM}`),
    );
  });

  it("are voiced by the only character there is too", async () => {
    const playground = await createPlayground({ story: { sideCharacters: TOM } });

    await play(playground, "Tom, a beer.");

    expect(requestsNamed(playground, "speak")[0]!.instructions).toContain(TOM);
  });

  it("are not mentioned in a story without any", async () => {
    const playground = await createCast({ story: { sideCharacters: " " } });

    await play(playground, "Hello.");

    expect(playground.provider.requests.map(textOf).join()).not.toContain("Side characters");
  });
});

describe("what a character knows", () => {
  it("is only what they heard, and never another's appraisal or description", async () => {
    const playground = await createCast({
      others: [{ ...mara(), description: "She stole the lamp oil." }],
      story: { relations: "Mara works for the Keeper." },
    });
    playground.provider.answer("turn", turn({ heard: ["Mara"], next: "Mara" }), turn({ heard: [], next: "Sailor" }));
    playground.provider.stream({ chunks: ["Not a word to him."] });
    await play(playground, "Whisper: the oil is gone.");

    const events = await collect(playground.engine.send(STORY_ID, { text: "Keeper!", answerFrom: "C" }));
    await playground.engine.whenIdle(STORY_ID);

    expect(saved(events).map(({ author }) => author)).toEqual(["C"]);
    const keepers = playground.provider.requests.filter(({ instructions }) => instructions.includes("You play Keeper"));
    expect(keepers.length).toBeGreaterThan(0);
    for (const request of keepers) {
      const text = textOf(request);
      expect(text).toContain("Mara works for the Keeper.");
      expect(text).not.toContain("the oil is gone");
      expect(text).not.toContain("Not a word to him");
      expect(text).not.toContain("stole the lamp oil");
    }
  });

  // Asked for the change "toward the Sailor", models put the three numbers one level down, under that name.
  it("takes their change toward the user as three numbers directly in one object", async () => {
    const playground = await createCast();
    playground.provider.answer("turn", turn({ next: "Keeper" }), turn({ next: "Sailor" }));

    await play(playground, "Evening.");

    for (const name of ["appraisal", "reflection"] as const) {
      const text = textOf(requestsNamed(playground, name)[0]!);
      expect(text).toContain('"relationshipChange", an object with exactly "trust", "affection", and "tension"');
      expect(text).not.toContain('"relationshipChange", toward');
    }
  });

  it("goes to a memory of their own", async () => {
    const playground = await createCast();
    playground.provider.answer("turn", turn({ next: "Mara" }), turn({ next: "Keeper" }), turn());
    playground.provider.answer(
      "reflection",
      {
        ...reflection({ mood: "Cross" }),
        facts: [{ ref: "", text: "The Sailor is late." }],
        others: [{ name: "Keeper", relationshipChange: { trust: -1, affection: 0, tension: 1 } }],
      },
      { ...reflection({ mood: "Merry" }), others: [] },
    );

    await play(playground, "Evening.");

    const [mars, keepers] = await Promise.all([
      playground.engine.readMemory(STORY_ID, "M"),
      playground.engine.readMemory(STORY_ID, "C"),
    ]);
    expect(mars.facts).toHaveLength(1);
    expect(keepers.facts).toEqual([]);
    expect(mars.scene?.version.characterId).toBe("M");
    expect(keepers.scene?.version.characterId).toBe("C");
    const messages = await playground.storage.messages.list(STORY_ID);
    expect(mars.throughMessageId).toBe(messages[1]!.id);
    expect(keepers.throughMessageId).toBe(messages[2]!.id);
  });

  // In a real run, what one character whispered reached the others through a scene they all shared.
  it("keeps a secret from whoever did not hear it, down to the scene", async () => {
    const playground = await createCast();
    const tellMara = "The map is behind the clock.";
    playground.provider.answer(
      "turn",
      turn({ heard: ["Mara"], next: "Mara" }),
      turn({ heard: [], next: "Sailor" }),
      turn({ heard: ["Keeper"], next: "Keeper" }),
      turn({ heard: [] }),
    );
    const scene = { place: "The hall", present: ["Mara"], time: "Dusk", situation: tellMara };
    playground.provider.answer("reflection", { ...reflection({ scene }), others: [] });

    await play(playground, tellMara);
    await play(playground, "Keeper?");

    expect((await playground.engine.readMemory(STORY_ID, "M")).scene?.entry).toMatchObject(scene);
    const keepers = playground.provider.requests.filter(({ instructions }) => instructions.includes("You play Keeper"));
    expect(keepers.map(({ name }) => name)).toEqual(expect.arrayContaining(["speak", "reflection"]));
    expect(keepers.filter((request) => textOf(request).includes(tellMara))).toEqual([]);
  });

  it("says how old their scene is once more than the latest message came after it", async () => {
    const playground = await createCast();
    await playground.seed(["Evening.", "Evening to you."]);
    await playground.engine.catchUp(STORY_ID);
    playground.provider.answer(
      "turn",
      turn({ next: "Mara" }),
      turn({ next: "Keeper" }),
      turn(),
      turn({ next: "Keeper" }),
      turn(),
    );

    await play(playground, "To the pier, both of you.");
    await play(playground, "Here we are.");

    const [, afterMara, atOnce] = requestsNamed(playground, "speak").map(textOf);
    expect(afterMara).toContain("## Scene, as it stood 2 messages ago\n");
    expect(atOnce).toContain("## Scene\n");
  });

  it("is rebuilt when the user corrects who heard a message", async () => {
    const playground = await createCast();
    playground.provider.answer("turn", turn({ next: "Mara" }), turn({ next: "Keeper" }), turn());
    await play(playground, "Evening.");
    const [first] = await playground.storage.messages.list(STORY_ID);
    const before = requestsNamed(playground, "reflection").length;

    expect(await playground.engine.countReflectionsAfter(STORY_ID, { kind: "heard", messageId: first!.id })).toBe(2);
    await playground.engine.correctHeard(STORY_ID, first!.id, ["M"]);
    await playground.engine.whenIdle(STORY_ID);

    expect((await told(playground))[0]).toEqual([USER, "M"]);
    expect(requestsNamed(playground, "reflection").length).toBe(before + 2);
    const last = requestsNamed(playground, "reflection").find(
      (request, index) => index >= before && request.instructions.includes("You play Keeper"),
    );
    expect(textOf(last!)).not.toContain("Sailor: Evening.");
  });

  it("changes nothing when who heard is as it was, and refuses somebody who could not have", async () => {
    const playground = await createCast();
    await playground.seed(["Evening.", "Evening to you."]);
    await playground.engine.catchUp(STORY_ID);
    const [first, reply] = await playground.storage.messages.list(STORY_ID);
    const before = playground.provider.requests.length;

    await playground.engine.correctHeard(STORY_ID, first!.id, ["M", "C"]);
    await playground.engine.whenIdle(STORY_ID);
    expect(playground.provider.requests).toHaveLength(before);

    for (const [id, heardBy] of [
      [reply!.id, ["C"]],
      [first!.id, ["X"]],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(playground.engine.correctHeard(STORY_ID, id, heardBy)).rejects.toMatchObject({
        code: "simulation.invalid-input",
      });
    }
    await expect(playground.engine.correctHeard(STORY_ID, "none", [])).rejects.toMatchObject({
      code: "simulation.not-found",
    });
  });

  it("takes corrections one character at a time", async () => {
    const playground = await createCast();
    const entry = { kind: "fact", text: "The Sailor lies." } as const;

    await playground.engine.correctMemory(STORY_ID, { characterId: "M", entry });

    expect((await playground.engine.readMemory(STORY_ID, "M")).facts).toHaveLength(1);
    expect((await playground.engine.readMemory(STORY_ID, "C")).facts).toEqual([]);
    await expect(playground.engine.correctMemory(STORY_ID, { characterId: "X", entry })).rejects.toMatchObject({
      code: "simulation.not-found",
    });
  });
});

describe("a character who was quiet", () => {
  const values = { maxQuietMessages: 4 };
  const LONG = ["One.", "Two.", "Three.", "Four.", "Five."];

  it("reflects once on what they heard before they answer", async () => {
    const playground = await createCast({ options: { values } });
    await playground.seed(LONG, "character");
    await playground.engine.catchUp(STORY_ID);
    playground.provider.answer("turn", { heard: ["Mara", "Keeper"] });
    const before = requestsNamed(playground, "reflection").length;

    const events = await collect(playground.engine.send(STORY_ID, { text: "Mara?", answerFrom: "M" }));

    expect(events.find(({ type }) => type === "thinking")).toMatchObject({ characterId: "M", step: "catch-up" });
    expect(requestsNamed(playground, "reflection")).toHaveLength(before + 1);
    const quiet = requestsNamed(playground, "reflection").at(-1)!;
    expect(textOf(quiet)).toContain("Five.");
    // What they answer now is their reply's to reflect on.
    expect(textOf(quiet)).not.toContain("Mara?");
    await playground.engine.whenIdle(STORY_ID);
    expect(requestsNamed(playground, "reflection")).toHaveLength(before + 2);
    // Each keeps the scene as they last knew it.
    for (const characterId of ["C", "M"]) {
      // oxlint-disable-next-line no-await-in-loop
      expect((await playground.engine.readMemory(STORY_ID, characterId)).scene?.version).toMatchObject({ characterId });
    }
  });

  it("answers at once after no more than that", async () => {
    const playground = await createCast({ options: { values } });
    await playground.seed(LONG.slice(1), "character");

    const events = await collect(playground.engine.send(STORY_ID, { text: "Mara?", answerFrom: "M" }));

    expect(events.some((event) => event.type === "thinking" && event.step === "catch-up")).toBe(false);
  });

  it("answers all the same when that reflection fails", async () => {
    const playground = await createCast({ options: { values } });
    await playground.seed(LONG, "character");
    await playground.engine.catchUp(STORY_ID);
    playground.provider.answer("reflection", FAILED_ANSWER);

    const events = await collect(playground.engine.send(STORY_ID, { text: "Mara?", answerFrom: "M" }));

    expect(saved(events).map(({ author }) => author)).toEqual(["M"]);
  });
});

describe("regenerating in a cast", () => {
  it("replaces the last reply alone, by the same character, heard by the same", async () => {
    const playground = await createCast();
    playground.provider.answer("turn", turn({ next: "Mara" }), turn({ heard: [], next: "Sailor" }));
    const [mars] = saved(await play(playground, "Evening."));
    playground.provider.stream({ chunks: ["Again."] });
    const turns = requestsNamed(playground, "turn").length;

    const events = await collect(playground.engine.regenerate(STORY_ID));

    expect(saved(events)).toMatchObject([{ id: mars!.id, author: "M", text: "Again.", heardBy: [] }]);
    expect(requestsNamed(playground, "turn")).toHaveLength(turns);
  });

  it("can hand it to another character, with memory rebuilt for whom it was and is", async () => {
    const playground = await createCast({ others: [mara(), jo()] });
    playground.provider.answer("turn", turn({ next: "Mara" }), turn({ heard: ["Keeper"], next: "Sailor" }));
    const [mars] = saved(await play(playground, "Evening."));
    playground.provider.stream({ chunks: ["Mine."] });

    const events = await collect(playground.engine.regenerate(STORY_ID, undefined, "C"));
    await playground.engine.whenIdle(STORY_ID);

    expect(saved(events)).toMatchObject([{ id: mars!.id, author: "C", heardBy: ["M"] }]);
    expect((await playground.engine.readMemory(STORY_ID, "M")).throughMessageId).toBeUndefined();
    expect((await playground.engine.readMemory(STORY_ID, "C")).throughMessageId).toBe(mars!.id);
  });

  it("can replace an opening the model wrote, never one the user did", async () => {
    const playground = await createCast();
    await collect(playground.engine.carryOn(STORY_ID, undefined, "M"));
    expect(saved(await collect(playground.engine.regenerate(STORY_ID)))).toHaveLength(1);

    const written = await createCast();
    await written.seed(["The user's own opening."], "character");
    expect(lastEvent(await collect(written.engine.regenerate(STORY_ID)))).toMatchObject({
      type: "failed",
      error: { code: "simulation.nothing-to-regenerate" },
    });
  });
});

describe("the locks of a cast", () => {
  it("let a reply go ahead while another character reflects", async () => {
    const playground = await createCast();
    playground.provider.answer("turn", turn({ next: "Mara" }), turn({ next: "Keeper" }), turn());
    const hold = playground.provider.hold("reflection");

    const events = await collect(playground.engine.send(STORY_ID, "Evening."));

    await hold.reached;
    expect(saved(events).map(({ author }) => author)).toEqual(["M", "C"]);
    expect((await playground.engine.getStatus(STORY_ID)).activity).toBe("reflecting");
    hold.release();
    await playground.engine.whenIdle(STORY_ID);
    expect(await playground.engine.getStatus(STORY_ID)).toMatchObject({ activity: "idle", unreflectedReplies: 0 });
  });

  it("keep the reflection of one character when another's fails", async () => {
    const playground = await createCast();
    await playground.seed(["Evening.", "Evening to you."]);
    await collect(playground.engine.carryOn(STORY_ID, undefined, "M"));
    await playground.engine.whenIdle(STORY_ID);
    const [first] = await playground.storage.messages.list(STORY_ID);
    playground.provider.answer("reflection", FAILED_ANSWER);

    await playground.engine.editMessage(STORY_ID, first!.id, "Morning.");
    await playground.engine.whenIdle(STORY_ID);

    expect(await playground.engine.getStatus(STORY_ID)).toMatchObject({ isMemoryBehind: true, unreflectedReplies: 1 });
  });
});

describe("changing the story's cast", () => {
  it("applies from the next message, and leaves when it was played alone", async () => {
    const playground = await createCast();
    const before = (await playground.storage.stories.get(STORY_ID))!;

    const changed = await playground.engine.updateStory(STORY_ID, ({ cast }) => ({
      cast: cast.map((member) => (member.characterId === "M" ? { ...member, isSetAside: true } : member)),
      talk: "lot",
    }));

    expect(changed).toMatchObject({ talk: "lot", updatedAt: before.updatedAt });
    expect(await playground.storage.stories.get(STORY_ID)).toEqual(changed);
    expect(saved(await play(playground, "Evening.")).map(({ author }) => author)).toEqual(["C"]);
  });

  it("refuses a cast storage would not keep", async () => {
    const playground = await createCast();

    await expect(playground.engine.updateStory(STORY_ID, () => ({ cast: [] }))).rejects.toMatchObject({
      code: "simulation.invalid-input",
    });
    await playground.storage.stories.delete(STORY_ID);
    await expect(playground.engine.updateStory(STORY_ID, () => ({}))).rejects.toMatchObject({
      code: "simulation.story-missing",
    });
  });
});

describe("what a cast costs", () => {
  it("counts each reply with the turn that chose it, and the last turn as memory", async () => {
    const playground = await createCast();
    const costly = (value: unknown) => ({ value, cost: 0.01 });
    playground.provider.answer("turn", costly(turn({ next: "Mara" })), costly(turn()));

    await play(playground, "Evening.");

    const uses = await playground.storage.uses.list();
    expect(uses.map(({ kind, cost }) => [kind, cost]).sort()).toEqual([
      ["memory", 0.01],
      ["reply", 0.01],
    ]);
  });
});
