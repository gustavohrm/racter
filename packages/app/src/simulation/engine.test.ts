import { describe, expect, it } from "vitest";

import { ProviderError } from "../ai/types";
import { createFakeEmbedder } from "../memory/fake";
import type { MemoryEntry, MemoryEntryOf, MemoryVersion } from "../memory/schema";
import { EmbedderError } from "../memory/types";
import { USER } from "../stories/schema";
import { PIPELINE_VERSIONS } from "./engine";
import { SimulationError } from "./errors";
import {
  STORY_ID,
  TEST_MODEL,
  appraisal,
  collect,
  createPlayground,
  lastEvent,
  reflection,
  verdict,
  type Playground,
  type RecordedRequest,
} from "./fixtures";
import { parseAppraisal } from "./pipeline";

const FAILED_ANSWER = { raw: "not an answer" };

async function play(playground: Playground, text: string) {
  const events = await collect(playground.engine.send(STORY_ID, text));
  await playground.engine.whenIdle(STORY_ID);
  return events;
}

async function reflectVersions(playground: Playground): Promise<MemoryVersion[]> {
  return (await playground.storage.memory.list(STORY_ID)).filter(({ source }) => source === "reflect");
}

function requestsNamed(playground: Playground, name: RecordedRequest["name"]): RecordedRequest[] {
  return playground.provider.requests.filter((request) => request.name === name);
}

function lastContent(request: RecordedRequest): string {
  return request.messages.at(-1)!.content;
}

describe("a reply", () => {
  it("saves the user's message, runs each step, and streams the reply it saves", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["Who", " goes there?"] });

    const events = await collect(playground.engine.send(STORY_ID, "Hello, keeper."));

    expect(events.map(({ type }) => type)).toEqual([
      "sent",
      "thinking",
      "thinking",
      "thinking",
      "text",
      "text",
      "done",
    ]);
    expect(events.filter((event) => event.type === "thinking").map((event) => event.step)).toEqual([
      "recall",
      "appraise",
      "check",
    ]);
    const messages = await playground.storage.messages.list(STORY_ID);
    expect(messages.map(({ author, heardBy, text }) => [author, heardBy, text])).toEqual([
      [USER, ["C"], "Hello, keeper."],
      ["C", [], "Who goes there?"],
    ]);
    expect(lastEvent(events)).toEqual({ type: "done", message: messages[1], isMemoryBehind: false });
  });

  it("keeps the appraisal and what was recalled in the reply's thoughts", async () => {
    const playground = await createPlayground();
    await play(playground, "Hello.");
    await playground.engine.correctMemory(STORY_ID, {
      characterId: "C",
      entry: { kind: "fact", text: "The lamp is broken." },
    });
    playground.provider.answer("recall", { queries: ["lamp"] });
    playground.provider.answer("appraisal", appraisal({ feeling: "Ashamed of the lamp." }));

    const events = await play(playground, "Is the lamp lit?");

    const done = lastEvent(events);
    expect(done.type === "done" && done.message?.thoughts?.recalled).toEqual(["The lamp is broken."]);
    expect(done.type === "done" && parseAppraisal(done.message?.thoughts)?.feeling).toBe("Ashamed of the lamp.");
  });

  it("recalls what the latest message asks, though no query the model wrote finds it", async () => {
    const playground = await createPlayground();
    await play(playground, "Hello.");
    await playground.engine.correctMemory(STORY_ID, {
      characterId: "C",
      entry: { kind: "fact", text: "The bell is named Saint Agnes." },
    });
    playground.provider.answer("recall", { queries: ["has this person lied to me?"] });

    const events = await play(playground, "That bell had a name?");

    const done = lastEvent(events);
    expect(done.type === "done" && done.message?.thoughts?.recalled).toEqual(["The bell is named Saint Agnes."]);
  });

  it("has Recall search first for what the latest message is about, then for the past that bears on it", async () => {
    const playground = await createPlayground();

    await play(playground, "So how much did he want?");

    const task = lastContent(requestsNamed(playground, "recall")[0]!);
    expect(task).toContain("The first is for what the latest message asks or brings up");
    expect(task).toContain("The others are for what has happened to");
    expect(task).toContain("never for what somebody thinks now or will do next");
  });

  it("fails when a step before Speak fails, keeping the user's message for a retry", async () => {
    const playground = await createPlayground();
    playground.provider.answer("appraisal", FAILED_ANSWER);

    const events = await collect(playground.engine.send(STORY_ID, "Hello."));

    const failed = lastEvent(events);
    expect(failed.type).toBe("failed");
    expect(failed.type === "failed" && failed.error).toBeInstanceOf(ProviderError);
    expect(failed.type === "failed" && (failed.error as ProviderError).kind).toBe("invalid-output");
    expect((await playground.storage.messages.list(STORY_ID)).map(({ text }) => text)).toEqual(["Hello."]);
    expect(playground.provider.names()).not.toContain("speak");
  });

  it("replies to the user's message again on retry", async () => {
    const playground = await createPlayground();
    playground.provider.answer("appraisal", FAILED_ANSWER);
    await collect(playground.engine.send(STORY_ID, "Hello."));
    playground.provider.stream({ chunks: ["Evening."] });

    const done = lastEvent(await collect(playground.engine.retry(STORY_ID)));

    expect(done.type).toBe("done");
    expect((await playground.storage.messages.list(STORY_ID)).map(({ text }) => text)).toEqual(["Hello.", "Evening."]);
  });

  it("refuses a retry when the latest message is not the user's", async () => {
    const playground = await createPlayground();
    await play(playground, "Hello.");

    const failed = lastEvent(await collect(playground.engine.retry(STORY_ID)));

    expect(failed.type === "failed" && failed.error).toEqual(new SimulationError("simulation.nothing-to-retry"));
  });

  it("saves what was written, marked stopped, when the user stops it", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["Wait", " for", " the tide."] });
    const controller = new AbortController();
    const events = [];

    for await (const event of playground.engine.send(STORY_ID, "Hello.", controller.signal)) {
      events.push(event);
      if (event.type === "text") {
        controller.abort();
      }
    }

    const done = lastEvent(events);
    expect(done.type === "done" && done.message).toMatchObject({ text: "Wait", isStopped: true });
    expect((await playground.storage.messages.list(STORY_ID)).at(-1)).toMatchObject({ isStopped: true });
  });

  it("saves nothing but the user's message when stopped before the reply starts", async () => {
    const playground = await createPlayground();
    const held = playground.provider.hold("appraisal");
    const controller = new AbortController();
    const reply = collect(playground.engine.send(STORY_ID, "Hello.", controller.signal));
    await held.reached;

    controller.abort();
    const done = lastEvent(await reply);

    expect(done).toEqual({ type: "done", message: undefined, isMemoryBehind: false });
    expect((await playground.storage.messages.list(STORY_ID)).map(({ author }) => author)).toEqual(["user"]);
  });

  it("saves a reply the provider's filter ended, marked filtered", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["Some"], finishReason: "content-filter" });

    const done = lastEvent(await collect(playground.engine.send(STORY_ID, "Hello.")));

    expect(done.type === "done" && done.message).toMatchObject({ text: "Some", isFiltered: true });
  });

  it("refuses a message longer than a story keeps, saving nothing", async () => {
    const playground = await createPlayground();

    const failed = lastEvent(await collect(playground.engine.send(STORY_ID, "x".repeat(100_001))));

    expect(failed.type === "failed" && failed.error).toEqual(new SimulationError("simulation.invalid-input"));
    expect(await playground.storage.messages.list(STORY_ID)).toEqual([]);
  });

  it("fails without story text in the error when the story no longer exists", async () => {
    const playground = await createPlayground();
    await playground.storage.stories.delete(STORY_ID);

    const failed = lastEvent(await collect(playground.engine.send("A", "A secret plan.")));

    expect(failed.type === "failed" && failed.error.message).not.toContain("secret");
    expect(failed.type === "failed" && failed.error).toEqual(new SimulationError("simulation.story-missing"));
  });
});

describe("Check", () => {
  it("sends a contradicting appraisal back once, and the second appraisal stands", async () => {
    const playground = await createPlayground();
    playground.provider.answer("check", verdict({ verdict: "contradiction", note: "The lamp is already broken." }));
    playground.provider.answer(
      "appraisal",
      appraisal({ action: "Lights the lamp." }),
      appraisal({ action: "Lights a candle." }),
    );

    const events = await play(playground, "Light the lamp.");

    expect(playground.provider.names()).toEqual(["recall", "appraisal", "check", "appraisal", "speak", "reflection"]);
    expect(lastContent(requestsNamed(playground, "appraisal")[1]!)).toContain("The lamp is already broken.");
    const done = lastEvent(events);
    expect(done.type === "done" && parseAppraisal(done.message?.thoughts)?.action).toBe("Lights a candle.");
    expect(lastContent(requestsNamed(playground, "speak")[0]!)).toContain("Lights a candle.");
  });
});

describe("Appraise", () => {
  it("is offered the tools that read the story when the model supports them", async () => {
    const playground = await createPlayground();

    await collect(playground.engine.send(STORY_ID, "Hello."));

    expect(requestsNamed(playground, "appraisal")[0]!.toolNames).toEqual([
      "search_messages",
      "read_messages",
      "find_episodes",
    ]);
  });

  it("is offered no tools when the run turns them off", async () => {
    const playground = await createPlayground({ options: PIPELINE_VERSIONS["without-tools"] });

    await collect(playground.engine.send(STORY_ID, "Hello."));

    expect(requestsNamed(playground, "appraisal")[0]!.toolNames).toEqual([]);
  });
});

describe("Speak", () => {
  it("repeats the character's voice and limits right before the reply", async () => {
    const playground = await createPlayground();

    await collect(playground.engine.send(STORY_ID, "Hello."));

    const task = lastContent(requestsNamed(playground, "speak")[0]!).split("## Task").at(-1)!;
    expect(task).toContain("Quiet");
    expect(task).toContain("Stays near the light");
  });

  it("does not repeat them when the run turns that off", async () => {
    const playground = await createPlayground({ options: PIPELINE_VERSIONS["without-repeated-voice"] });

    await collect(playground.engine.send(STORY_ID, "Hello."));

    const task = lastContent(requestsNamed(playground, "speak")[0]!).split("## Task").at(-1)!;
    expect(task).not.toContain("Stays near the light");
  });
});

describe("prompts", () => {
  it("start every request of a reply with the same instructions and messages", async () => {
    const playground = await createPlayground();
    await playground.seed(["Hi.", "Hello, sailor.", "Is the light on?", "Not tonight."]);
    playground.provider.answer("check", verdict({ verdict: "contradiction", note: "No." }));

    await play(playground, "Why not?");

    const { requests } = playground.provider;
    // The two seeded replies are caught up first.
    expect(requests.map(({ name }) => name)).toEqual([
      "reflection",
      "reflection",
      "recall",
      "appraisal",
      "check",
      "appraisal",
      "speak",
      "reflection",
    ]);
    const replyRequests = requests.slice(2, -1);
    const prefix = (request: RecordedRequest) => request.messages.slice(0, -1);
    for (const request of replyRequests) {
      expect(request.instructions).toBe(requests[0]!.instructions);
      expect(prefix(request)).toEqual(prefix(replyRequests[0]!));
    }
    // The reflection after the reply sends the same messages, then the reply, which it marks instead.
    const text = (request: RecordedRequest) => prefix(request).map(({ role, content }) => ({ role, content }));
    expect(text(requests.at(-1)!).slice(0, -1)).toEqual(text(replyRequests[0]!));
  });

  it("mark the last recent message, before the notes, as the cache breakpoint", async () => {
    const playground = await createPlayground();
    await playground.seed(["Hi.", "Hello, sailor."]);

    await play(playground, "Is the light on?");

    for (const request of playground.provider.requests) {
      const marked = request.messages.flatMap((message, index) => (message.isCacheBreakpoint ? [index] : []));
      expect(marked).toEqual([request.messages.length - 2]);
    }
  });

  it("set up the roleplay in the system message, and keep the persona as the user's", async () => {
    const playground = await createPlayground();

    await collect(playground.engine.send(STORY_ID, "Hello."));

    const { instructions } = playground.provider.requests[0]!;
    expect(instructions).toMatch(/^This is a roleplay\. You play Keeper\. The user plays Sailor\./);
    expect(instructions).not.toContain("## Task");
  });
});

describe("the baseline", () => {
  it("replies in one request with memory in the prompt", async () => {
    const playground = await createPlayground({ options: PIPELINE_VERSIONS.baseline });
    await playground.seed(["Welcome."], "character");
    await playground.engine.correctMemory(STORY_ID, {
      characterId: "C",
      entry: { kind: "fact", text: "The lamp is broken." },
    });

    await collect(playground.engine.send(STORY_ID, "Is the lamp lit?"));

    expect(playground.provider.names()).toEqual(["speak"]);
    expect(lastContent(playground.provider.requests[0]!)).toContain("The lamp is broken.");
  });

  async function remember(playground: Playground, entries: readonly MemoryEntry[]) {
    for (const entry of entries) {
      // Each correction is one version, written in order.
      // oxlint-disable-next-line no-await-in-loop
      await playground.engine.correctMemory(STORY_ID, { characterId: "C", entry });
    }
  }

  type TextEntry = MemoryEntryOf<"fact" | "belief" | "intention" | "episode">;
  const fact = (text: string): TextEntry => ({ kind: "fact", text });
  const belief = (text: string): TextEntry => ({ kind: "belief", text, episodeIds: [] });
  const intention = (text: string): TextEntry => ({ kind: "intention", text, holder: USER, status: "open" });
  const episode = (text: string): TextEntry => ({ kind: "episode", text, messageIds: [], importance: 3, intensity: 3 });
  const scene: MemoryEntry = { kind: "scene", place: "The lighthouse", present: [], time: "Dusk", situation: "Fog" };

  // The baseline's one request, with its notes' budget set to `budget` characters through the model's window:
  // a quarter of the window, at four characters per token, is the window's length in characters.
  async function baselineNotes(budget: number, entries: readonly MemoryEntry[]): Promise<string> {
    const playground = await createPlayground({
      options: PIPELINE_VERSIONS.baseline,
      model: { ...TEST_MODEL, contextLength: budget },
    });
    await playground.seed(["Welcome."], "character");
    await remember(playground, entries);
    await collect(playground.engine.send(STORY_ID, "Is the lamp lit?"));
    return lastContent(playground.provider.requests[0]!);
  }

  it("counts the grudges, which always go, against the notes' budget", async () => {
    const grudge: MemoryEntry = {
      kind: "grudge",
      person: USER,
      text: "g".repeat(800),
      episodeIds: [],
      depth: "hurt",
      mends: "m".repeat(600),
      status: "open",
    };
    const text = "f".repeat(200);

    expect(await baselineNotes(1_500, [fact(text)])).toContain(text);
    const notes = await baselineNotes(1_500, [fact(text), grudge]);
    expect(notes).toContain(grudge.text);
    expect(notes).not.toContain(text);
  });

  it("puts every episode and fact in the notes when they fit, not only the latest", async () => {
    const episodes = Array.from({ length: 13 }, (_, index) => episode(`Episode ${index + 1}.`));
    const facts = Array.from({ length: 41 }, (_, index) => fact(`Fact ${index + 1}.`));

    const notes = await baselineNotes(16_000, [...episodes, ...facts]);

    for (const { text } of [...episodes, ...facts]) {
      expect(notes).toContain(text);
    }
  });

  it("drops the oldest episodes first when the budget is full", async () => {
    const older = "An older storm".padEnd(1_600, ".");
    const newer = "A newer storm".padEnd(1_500, ".");

    const notes = await baselineNotes(3_000, [episode(older), episode(newer)]);

    expect(notes).toContain(newer);
    expect(notes).not.toContain("An older storm");
  });

  // Nearly fills a budget of 1,500 characters beside the mood, leaving less room than any short entry needs.
  const filling = (text: string) => text.padEnd(1_480, ".");

  it.each([
    {
      case: "beliefs before episodes",
      kept: belief(filling("They lie about money")),
      dropped: episode("They paid the ferryman."),
    },
    {
      case: "facts before beliefs",
      kept: fact(filling("The ferry is Kestrel")),
      dropped: belief("They keep their word, always."),
    },
    {
      case: "facts before open intentions",
      kept: fact(filling("The ferry is Kestrel")),
      dropped: intention("Mend the lamp by morning."),
    },
    {
      case: "open intentions before beliefs",
      kept: intention(filling("Find the lost ferry")),
      dropped: belief("They keep their word, always."),
    },
  ])("fills the budget in order: $case", async ({ kept, dropped }) => {
    // Written last, the dropped entry is the newest, so only the order of kinds can leave it out.
    const notes = await baselineNotes(1_500, [kept, dropped]);

    expect(notes).toContain(kept.text);
    expect(notes).not.toContain(dropped.text);
  });

  it("stops at the first entry that does not fit, rather than putting a later, shorter one in its place", async () => {
    const notes = await baselineNotes(1_500, [
      episode("They paid the ferryman."),
      belief("Too long".padEnd(1_600, ".")),
    ]);

    expect(notes).not.toContain("They paid the ferryman.");
  });

  it("keeps the scene and the emotional state when they alone fill the budget", async () => {
    const notes = await baselineNotes(10, [scene, fact("The lamp is broken.")]);

    expect(notes).toContain("Place: The lighthouse");
    expect(notes).toContain("Mood: Calm");
    expect(notes).not.toContain("The lamp is broken.");
  });
});

describe("Reflect", () => {
  it("writes the scene, episodes, and emotions after each reply, every version after the reply", async () => {
    const playground = await createPlayground();
    playground.provider.answer(
      "reflection",
      reflection({ episodes: [{ text: "The sailor arrived at dusk.", importance: 4, intensity: 2 }] }),
    );

    const events = await play(playground, "Hello.");

    const done = lastEvent(events);
    const replyId = done.type === "done" ? done.message?.id : undefined;
    const versions = await reflectVersions(playground);
    expect(versions.map(({ entry }) => entry.kind).sort()).toEqual(["emotions", "episode", "scene"]);
    expect(versions.every(({ afterMessageId }) => afterMessageId === replyId)).toBe(true);
    const memory = await playground.engine.readMemory(STORY_ID, "C");
    expect(memory.episodes[0]!.entry).toMatchObject({ importance: 4, intensity: 2 });
    expect(memory.episodes[0]!.entry.messageIds).toHaveLength(2);
  });

  it("stores each episode's vector with the embedding model's name", async () => {
    const playground = await createPlayground();
    playground.provider.answer(
      "reflection",
      reflection({ episodes: [{ text: "The sailor arrived at dusk.", importance: 4, intensity: 2 }] }),
    );

    await play(playground, "Hello.");

    const [episode] = (await playground.engine.readMemory(STORY_ID, "C")).episodes;
    expect(episode!.version.embedding?.model).toBe(playground.embedder.model);
    expect(episode!.version.embedding?.vector).toHaveLength(playground.embedder.dimensions);
  });

  it("writes a changed fact as a new version of the same entry", async () => {
    const playground = await createPlayground();
    playground.provider.answer("reflection", reflection({ facts: [{ ref: "", text: "The lamp is broken." }] }));
    await play(playground, "Hello.");
    playground.provider.answer("reflection", reflection({ facts: [{ ref: "F1", text: "The lamp is mended." }] }));

    await play(playground, "I mended it.");

    const facts = (await reflectVersions(playground)).filter(({ entry }) => entry.kind === "fact");
    expect(facts).toHaveLength(2);
    expect(new Set(facts.map(({ entryId }) => entryId)).size).toBe(1);
    expect((await playground.engine.readMemory(STORY_ID, "C")).facts.map(({ entry }) => entry.text)).toEqual([
      "The lamp is mended.",
    ]);
  });

  it("moves the relationship at most one step, however much the reflection proposes without an appraisal", async () => {
    const playground = await createPlayground({ options: PIPELINE_VERSIONS["without-appraise"] });
    playground.provider.answer(
      "reflection",
      reflection({ relationshipChange: { trust: -3, affection: 2, tension: 0 }, mood: "Hurt" }),
    );

    await play(playground, "I lied to you.");

    // The character's temperament is trust 1, affection 0, tension -1.
    expect((await playground.engine.readMemory(STORY_ID, "C")).emotions?.entry).toMatchObject({
      mood: "Hurt",
      relationships: [{ person: USER, levels: { trust: 0, affection: 1, tension: -1 } }],
    });
  });

  it("revises beliefs every fifth reply, citing the episodes since the last revision", async () => {
    const playground = await createPlayground();
    for (let reply = 1; reply <= 5; reply++) {
      playground.provider.answer(
        "reflection",
        reflection({ episodes: [{ text: `Episode ${reply}.`, importance: 3, intensity: 3 }] }),
      );
    }
    playground.provider.answer("beliefs", {
      beliefs: [{ ref: "", text: "The sailor keeps coming back.", episodeRefs: ["E1", "E5"] }],
    });

    for (let reply = 1; reply <= 5; reply++) {
      // Each reply reads the memory the one before it wrote.
      // oxlint-disable-next-line no-await-in-loop
      await play(playground, `Message ${reply}.`);
      expect(requestsNamed(playground, "beliefs")).toHaveLength(reply < 5 ? 0 : 1);
    }

    const memory = await playground.engine.readMemory(STORY_ID, "C");
    const cited = memory.beliefs[0]!.entry.episodeIds;
    expect(cited).toEqual([memory.episodes[0]!.entryId, memory.episodes[4]!.entryId]);
  });

  it("summarises the oldest messages once they are about to leave the recent window", async () => {
    const playground = await createPlayground();
    const seeded = await playground.seed(Array.from({ length: 13 }, (_, index) => `${index} ${"x".repeat(1000)}`));

    await play(playground, "And then?");

    expect(requestsNamed(playground, "summary")).toHaveLength(1);
    const { summary } = await playground.engine.readMemory(STORY_ID, "C");
    // Half the budget holds the latest two short messages and seven long ones, so six go to the summary.
    expect(summary?.entry.throughMessageId).toBe(seeded[5]!.id);
  });

  it("keeps the reflection when the summary fails, and asks for the summary again five replies later", async () => {
    const playground = await createPlayground();
    await playground.seed(Array.from({ length: 13 }, (_, index) => `${index} ${"x".repeat(1000)}`));
    playground.provider.answer("summary", FAILED_ANSWER);
    playground.provider.answer("reflection", ...Array.from({ length: 6 }, () => reflection()));
    playground.provider.answer(
      "reflection",
      reflection({ episodes: [{ text: "Asked what came next.", importance: 3, intensity: 3 }] }),
    );

    await play(playground, "And then?");

    expect(requestsNamed(playground, "summary")).toHaveLength(1);
    expect(await playground.engine.getStatus(STORY_ID)).toMatchObject({
      unreflectedReplies: 0,
      isMemoryBehind: false,
      isSummaryFailing: true,
    });
    const memory = await playground.engine.readMemory(STORY_ID, "C");
    expect(memory.summary).toBeUndefined();
    expect(memory.episodes.map(({ entry }) => entry.text)).toContain("Asked what came next.");

    for (let reply = 1; reply <= 4; reply++) {
      // oxlint-disable-next-line no-await-in-loop
      await play(playground, `Message ${reply}.`);
    }
    expect(requestsNamed(playground, "summary")).toHaveLength(1);

    await play(playground, "Message 5.");

    expect(requestsNamed(playground, "summary")).toHaveLength(2);
    expect((await playground.engine.readMemory(STORY_ID, "C")).summary).toBeDefined();
    expect((await playground.engine.getStatus(STORY_ID)).isSummaryFailing).toBe(false);
  });

  it("writes nothing when the story changed while it ran", async () => {
    const playground = await createPlayground();
    const held = playground.provider.hold("reflection");
    const events = await collect(playground.engine.send(STORY_ID, "Hello."));
    await held.reached;
    const done = lastEvent(events);
    const reply = done.type === "done" ? done.message! : undefined;

    await playground.storage.messages.put({ ...reply!, text: "Changed elsewhere." });
    held.release();
    await playground.engine.whenIdle(STORY_ID);

    expect(await reflectVersions(playground)).toEqual([]);
  });
});

describe("the queue", () => {
  it("makes a reply wait for the reflection that is running", async () => {
    const playground = await createPlayground();
    const held = playground.provider.hold("reflection");
    await collect(playground.engine.send(STORY_ID, "Hello."));
    await held.reached;

    const second = collect(playground.engine.send(STORY_ID, "Again."));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(playground.provider.names().filter((name) => name === "recall")).toHaveLength(1);
    held.release();
    await second;

    expect(playground.provider.names().slice(0, 6)).toEqual([
      "recall",
      "appraisal",
      "check",
      "speak",
      "reflection",
      "recall",
    ]);
  });

  it("catches up missed reflections in order before a reply", async () => {
    const playground = await createPlayground();
    const seeded = await playground.seed(["One.", "Reply one.", "Two.", "Reply two.", "Three.", "Reply three."]);

    await play(playground, "Four.");

    const reflections = requestsNamed(playground, "reflection");
    expect(playground.provider.names().slice(0, 4)).toEqual(["reflection", "reflection", "reflection", "recall"]);
    expect(reflections.slice(0, 3).map((request) => request.messages.at(-2)!.content)).toEqual([
      "Reply one.",
      "Reply two.",
      "Reply three.",
    ]);
    const emotions = (await reflectVersions(playground)).filter(({ entry }) => entry.kind === "emotions");
    expect(emotions.map(({ afterMessageId }) => afterMessageId).slice(0, 3)).toEqual([
      seeded[1]!.id,
      seeded[3]!.id,
      seeded[5]!.id,
    ]);
  });

  it("replies anyway when catching up fails, and says memory is behind", async () => {
    const playground = await createPlayground();
    playground.provider.answer("reflection", FAILED_ANSWER);
    await play(playground, "Hello.");
    expect(await playground.engine.getStatus(STORY_ID)).toMatchObject({ unreflectedReplies: 1, isMemoryBehind: true });
    playground.provider.answer("reflection", FAILED_ANSWER);

    const events = await collect(playground.engine.send(STORY_ID, "Again."));

    expect(events.some((event) => event.type === "thinking" && event.step === "catch-up")).toBe(true);
    const done = lastEvent(events);
    expect(done.type === "done" && done.message?.text).toBeTruthy();
    expect(done.type === "done" && done.isMemoryBehind).toBe(true);
  });

  it("tells subscribers when memory falls behind and when it catches up", async () => {
    const playground = await createPlayground();
    const statuses: boolean[] = [];
    playground.engine.subscribe(STORY_ID, ({ isMemoryBehind }) => statuses.push(isMemoryBehind));
    playground.provider.answer("reflection", FAILED_ANSWER);
    await play(playground, "Hello.");

    await playground.engine.catchUp(STORY_ID);

    expect(statuses).toContain(true);
    expect(statuses.at(-1)).toBe(false);
  });
});

describe("changing the story", () => {
  async function twoReplies(playground: Playground) {
    await play(playground, "One.");
    await play(playground, "Two.");
    return playground.storage.messages.list(STORY_ID);
  }

  it("counts the replies an edit would reflect again", async () => {
    const playground = await createPlayground();
    const [, firstReply, secondMessage] = await twoReplies(playground);

    await expect(
      playground.engine.countReflectionsAfter(STORY_ID, { kind: "edit", messageId: firstReply!.id }),
    ).resolves.toBe(2);
    await expect(
      playground.engine.countReflectionsAfter(STORY_ID, { kind: "delete", messageId: secondMessage!.id }),
    ).resolves.toBe(1);
  });

  it("discards memory from an edited message on, and reflects again over the replies from it", async () => {
    const playground = await createPlayground();
    const [, firstReply] = await twoReplies(playground);
    const before = requestsNamed(playground, "reflection").length;

    await playground.engine.editMessage(STORY_ID, firstReply!.id, "Edited reply.");
    await playground.engine.whenIdle(STORY_ID);

    const reflections = requestsNamed(playground, "reflection").slice(before);
    expect(reflections).toHaveLength(2);
    expect(reflections[0]!.messages.at(-2)!.content).toBe("Edited reply.");
    const versions = await reflectVersions(playground);
    expect(versions.filter(({ entry }) => entry.kind === "emotions")).toHaveLength(2);
    expect((await playground.engine.getStatus(STORY_ID)).unreflectedReplies).toBe(0);
  });

  it("discards memory from a deleted message on, and reflects again over the replies after it", async () => {
    const playground = await createPlayground();
    const [, , secondMessage] = await twoReplies(playground);
    const before = requestsNamed(playground, "reflection").length;

    await playground.engine.deleteMessage(STORY_ID, secondMessage!.id);
    await playground.engine.whenIdle(STORY_ID);

    expect(requestsNamed(playground, "reflection").length - before).toBe(1);
    expect((await reflectVersions(playground)).filter(({ entry }) => entry.kind === "emotions")).toHaveLength(2);
  });

  it("cancels the reflection that is running when a message is edited", async () => {
    const playground = await createPlayground();
    const held = playground.provider.hold("reflection");
    const events = await collect(playground.engine.send(STORY_ID, "Hello."));
    await held.reached;
    const done = lastEvent(events);

    await playground.engine.editMessage(STORY_ID, done.type === "done" ? done.message!.id : "", "Edited.");
    await playground.engine.whenIdle(STORY_ID);

    const reflections = requestsNamed(playground, "reflection");
    expect(reflections).toHaveLength(2);
    expect(reflections[1]!.messages.at(-2)!.content).toBe("Edited.");
    expect((await reflectVersions(playground)).filter(({ entry }) => entry.kind === "emotions")).toHaveLength(1);
  });

  it("replaces the latest reply on regenerate, with memory written from the new one only", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["First."] }, { chunks: ["Second."] });
    await play(playground, "Hello.");

    const done = lastEvent(await collect(playground.engine.regenerate(STORY_ID)));
    await playground.engine.whenIdle(STORY_ID);

    const messages = await playground.storage.messages.list(STORY_ID);
    expect(messages.map(({ text }) => text)).toEqual(["Hello.", "Second."]);
    expect(done.type === "done" && done.message?.id).toBe(messages[1]!.id);
    const versions = await reflectVersions(playground);
    expect(versions.every(({ afterMessageId }) => afterMessageId === messages[1]!.id)).toBe(true);
  });

  it("fails an edit of a message the story does not have", async () => {
    const playground = await createPlayground();

    await expect(playground.engine.editMessage(STORY_ID, "missing", "Text.")).rejects.toEqual(
      new SimulationError("simulation.not-found"),
    );
  });
});

describe("corrections and vectors", () => {
  it("writes a user's correction as a version from the user, after the latest message", async () => {
    const playground = await createPlayground();
    await play(playground, "Hello.");
    const latest = (await playground.storage.messages.list(STORY_ID)).at(-1)!;

    const written = await playground.engine.correctMemory(STORY_ID, {
      characterId: "C",
      entry: { kind: "fact", text: "The keeper has a sister." },
    });

    expect(written).toMatchObject({ source: "user", afterMessageId: latest.id });
    expect(written.embedding?.model).toBe(playground.embedder.model);
    expect((await playground.engine.readMemory(STORY_ID, "C")).facts.map(({ entry }) => entry.text)).toContain(
      "The keeper has a sister.",
    );
  });

  it("removes an entry the user deletes", async () => {
    const playground = await createPlayground();
    await play(playground, "Hello.");
    const { entryId } = await playground.engine.correctMemory(STORY_ID, {
      characterId: "C",
      entry: { kind: "fact", text: "The keeper has a sister." },
    });

    await playground.engine.correctMemory(STORY_ID, { characterId: "C", entryId, isDeleted: true });

    expect((await playground.engine.readMemory(STORY_ID, "C")).facts).toEqual([]);
  });

  it("refuses a correction storage would not keep, naming the field but not the value", async () => {
    const playground = await createPlayground();
    await play(playground, "Hello.");

    let refused: unknown;
    try {
      await playground.engine.correctMemory(STORY_ID, {
        characterId: "C",
        entry: { kind: "fact", text: "x".repeat(2001) },
      });
    } catch (error) {
      refused = error;
    }

    expect(refused).toMatchObject({ code: "simulation.invalid-input", field: "text" });
    expect((refused as Error).message).not.toContain("xxx");
  });

  it("keeps replying and reflecting without vectors when the embedder fails", async () => {
    const playground = await createPlayground({ embedder: createFakeEmbedder({ failToLoad: true }) });
    playground.provider.answer(
      "reflection",
      reflection({ episodes: [{ text: "The sailor arrived.", importance: 3, intensity: 3 }] }),
    );

    await play(playground, "Hello.");
    playground.provider.answer("recall", { queries: ["sailor"] });
    const events = await play(playground, "Remember me?");

    expect(lastEvent(events).type).toBe("done");
    expect((await playground.engine.readMemory(STORY_ID, "C")).episodes[0]!.version.embedding).toBeUndefined();
    expect((await playground.engine.getStatus(STORY_ID)).isEmbedderFailing).toBe(true);
    await expect(playground.engine.reembed(STORY_ID)).rejects.toBeInstanceOf(EmbedderError);
  });

  it("computes missing vectors on re-embed as new versions of the same entries", async () => {
    const playground = await createPlayground();
    const [reply] = await playground.seed(["Reply."], "character");
    await playground.seedMemory([
      {
        id: playground.ids(),
        storyId: STORY_ID,
        characterId: "C",
        entryId: "e1",
        afterMessageId: reply!.id,
        source: "reflect",
        createdAt: 1,
        entry: { kind: "episode", text: "They met.", messageIds: [reply!.id], importance: 3, intensity: 3 },
        embedding: { model: "an-older-model", vector: [1] },
      },
    ]);

    await expect(playground.engine.reembed(STORY_ID)).resolves.toBe(1);

    const versions = await playground.storage.memory.list(STORY_ID);
    expect(versions).toHaveLength(2);
    expect(versions[1]).toMatchObject({ entryId: "e1", afterMessageId: reply!.id, source: "reflect" });
    expect(versions[1]!.embedding?.model).toBe(playground.embedder.model);
    await expect(playground.engine.reembed(STORY_ID)).resolves.toBe(0);
  });
});
