import { StoreError } from "@codenhub/store";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ProviderError, type ModelInfo } from "../ai/types";
import { createFakeEmbedder } from "../memory/fake";
import type { MemoryVersion } from "../memory/schema";
import type { Embedder } from "../memory/types";
import { StorageError } from "../storage/errors";
import { story } from "../storage/fixtures";
import type { StoryStatus } from "./engine";
import {
  STORY_ID,
  TEST_MODEL,
  collect,
  createPlayground,
  lastEvent,
  reflection,
  type Playground,
  type RecordedRequest,
} from "./fixtures";

const FAILED_ANSWER = { raw: "not an answer" };

afterEach(() => {
  vi.restoreAllMocks();
});

async function play(playground: Playground, text: string) {
  const events = await collect(playground.engine.send(STORY_ID, text));
  await playground.engine.whenIdle(STORY_ID);
  return events;
}

function requestsNamed(playground: Playground, name: RecordedRequest["name"]): RecordedRequest[] {
  return playground.provider.requests.filter((request) => request.name === name);
}

async function texts(playground: Playground): Promise<string[]> {
  return (await playground.storage.messages.list(STORY_ID)).map(({ text }) => text);
}

/** Every argument a console method was called with, to check none is an error object. */
function loggedValues(spy: { mock: { calls: unknown[][] } }): unknown[] {
  return spy.mock.calls.flat();
}

describe("sending", () => {
  it("saves nothing when the signal is already aborted", async () => {
    const playground = await createPlayground();
    const controller = new AbortController();
    controller.abort();

    const events = await collect(playground.engine.send(STORY_ID, "Hello.", controller.signal));

    expect(events).toEqual([{ type: "done", message: undefined, isMemoryBehind: false }]);
    expect(await playground.storage.messages.list(STORY_ID)).toEqual([]);
  });

  it("answers each of two messages sent at once before the next is saved", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["First reply."] }, { chunks: ["Second reply."] });
    const held = playground.provider.hold("appraisal");
    const first = collect(playground.engine.send(STORY_ID, "One."));
    await held.reached;

    const second = collect(playground.engine.send(STORY_ID, "Two."));
    await new Promise((resolve) => setTimeout(resolve, 10));
    held.release();
    await Promise.all([first, second]);

    expect(await texts(playground)).toEqual(["One.", "First reply.", "Two.", "Second reply."]);
  });

  it("does not recreate a story deleted while it replied", async () => {
    const playground = await createPlayground();
    const held = playground.provider.hold("appraisal");
    const reply = collect(playground.engine.send(STORY_ID, "Hello."));
    await held.reached;

    await playground.storage.stories.delete(STORY_ID);
    held.release();
    await reply;

    expect(await playground.storage.stories.get(STORY_ID)).toBeUndefined();
  });

  it("fails without a reply when a newer Racter wrote what is stored, and is still usable after", async () => {
    const playground = await createPlayground();
    const { messages } = playground.storage;
    const list = messages.list.bind(messages);
    const refuse = async () => Promise.reject(new StorageError("storage.newer-format"));
    messages.list = refuse;

    const events = await collect(playground.engine.send(STORY_ID, "Hello."));
    await playground.engine.catchUp(STORY_ID).catch(() => undefined);
    await playground.engine.whenIdle(STORY_ID);

    expect(lastEvent(events)).toMatchObject({ type: "failed", error: { code: "storage.newer-format" } });
    messages.list = list;
    expect(lastEvent(await collect(playground.engine.retry(STORY_ID)))).toMatchObject({ type: "done" });
  });

  it("reports the saved reply when only the story's time could not be written, logging a code alone", async () => {
    const playground = await createPlayground();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { stories } = playground.storage;
    const put = stories.put.bind(stories);
    let calls = 0;
    stories.put = async (value) => {
      calls++;
      // The first write is the user's message's; the second, the reply's.
      if (calls === 2) {
        throw new StoreError("store.write_failed");
      }
      return put(value);
    };

    const done = lastEvent(await collect(playground.engine.send(STORY_ID, "Hello.")));

    expect(done).toMatchObject({ type: "done", message: { author: "C" } });
    expect(loggedValues(warn)).toContain("store.write_failed");
    expect(loggedValues(warn).some((value) => value instanceof Error)).toBe(false);
  });

  it("reads the model list once for everyone, so one caller's stop does not fail another", async () => {
    const playground = await createPlayground();
    await playground.storage.stories.put(story({ id: "B" }));
    let open!: () => void;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    playground.provider.listModels = async (signal?: AbortSignal): Promise<ModelInfo[]> => {
      await new Promise<void>((resolve, reject) => {
        void gate.then(resolve);
        signal?.addEventListener("abort", () => reject(new ProviderError({ provider: "openrouter", kind: "aborted" })));
      });
      return [TEST_MODEL];
    };
    playground.provider.stream({ chunks: ["Hm."] });
    const controller = new AbortController();
    const stopped = collect(playground.engine.send(STORY_ID, "Hello.", controller.signal));
    const other = collect(playground.engine.send("B", "Hello."));
    await new Promise((resolve) => setTimeout(resolve, 10));

    controller.abort();
    await stopped;
    open();

    expect(lastEvent(await other)).toMatchObject({ type: "done", message: { author: "C" } });
  });
});

describe("regenerating", () => {
  it("keeps the old reply and its memory when the new one fails", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["First."] });
    playground.provider.answer(
      "reflection",
      reflection({ episodes: [{ text: "The keeper lit the lamp.", importance: 3, intensity: 3 }] }),
    );
    await play(playground, "Hello.");
    playground.provider.answer("appraisal", FAILED_ANSWER);

    const failed = lastEvent(await collect(playground.engine.regenerate(STORY_ID)));
    await playground.engine.whenIdle(STORY_ID);

    expect(failed.type).toBe("failed");
    expect(await texts(playground)).toEqual(["Hello.", "First."]);
    const memory = await playground.engine.readMemory(STORY_ID, "C");
    expect(memory.episodes.map(({ entry }) => entry.text)).toEqual(["The keeper lit the lamp."]);
  });

  it("keeps the old reply when stopped before the new one writes a word", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["First."] });
    await play(playground, "Hello.");
    const held = playground.provider.hold("appraisal");
    const controller = new AbortController();

    const reply = collect(playground.engine.regenerate(STORY_ID, controller.signal));
    await held.reached;
    controller.abort();
    await reply;

    expect(await texts(playground)).toEqual(["Hello.", "First."]);
  });

  it("writes the new reply without the old one in view", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["First."] }, { chunks: ["Second."] });
    await play(playground, "Hello.");

    await collect(playground.engine.regenerate(STORY_ID));

    const speak = requestsNamed(playground, "speak").at(-1)!;
    expect(speak.messages.some(({ content }) => content.includes("First."))).toBe(false);
    expect(await texts(playground)).toEqual(["Hello.", "Second."]);
  });

  it("does not cancel the reflection that is running when its signal is already aborted", async () => {
    const playground = await createPlayground();
    const held = playground.provider.hold("reflection");
    await collect(playground.engine.send(STORY_ID, "Hello."));
    await held.reached;
    const controller = new AbortController();
    controller.abort();

    await collect(playground.engine.regenerate(STORY_ID, controller.signal));
    held.release();
    await playground.engine.whenIdle(STORY_ID);

    expect(requestsNamed(playground, "reflection")).toHaveLength(1);
    expect((await playground.engine.getStatus(STORY_ID)).unreflectedReplies).toBe(0);
  });
});

describe("editing", () => {
  it("changes nothing when stopped while it reads the story", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["First."] });
    await play(playground, "Hello.");
    const before = await playground.storage.memory.list(STORY_ID);
    const [message] = await playground.storage.messages.list(STORY_ID);
    const controller = new AbortController();
    const { messages } = playground.storage;
    const list = messages.list.bind(messages);
    messages.list = async (storyId) => {
      const read = await list(storyId);
      controller.abort();
      return read;
    };

    await expect(
      playground.engine.editMessage(STORY_ID, message!.id, "Goodbye.", controller.signal),
    ).rejects.toBeDefined();
    messages.list = list;
    await playground.engine.whenIdle(STORY_ID);

    expect(await texts(playground)).toEqual(["Hello.", "First."]);
    expect(await playground.storage.memory.list(STORY_ID)).toEqual(before);
  });
});

describe("deleting", () => {
  it("deletes nothing, and leaves the reflection running, when its signal is already aborted", async () => {
    const playground = await createPlayground();
    const held = playground.provider.hold("reflection");
    await collect(playground.engine.send(STORY_ID, "Hello."));
    await held.reached;
    const [message] = await playground.storage.messages.list(STORY_ID);
    const controller = new AbortController();
    controller.abort();

    await expect(playground.engine.deleteMessage(STORY_ID, message!.id, controller.signal)).rejects.toBeDefined();
    held.release();
    await playground.engine.whenIdle(STORY_ID);

    expect(await texts(playground)).toHaveLength(2);
    expect(requestsNamed(playground, "reflection")).toHaveLength(1);
    expect((await playground.engine.getStatus(STORY_ID)).unreflectedReplies).toBe(0);
  });
});

describe("correcting memory", () => {
  it("writes nothing when stopped while it reads the story", async () => {
    const playground = await createPlayground();
    await play(playground, "Hello.");
    expect((await playground.engine.readMemory(STORY_ID, "C")).scene).toBeDefined();
    const before = await playground.storage.memory.list(STORY_ID);
    const controller = new AbortController();
    const { messages } = playground.storage;
    const list = messages.list.bind(messages);
    messages.list = async (storyId) => {
      const read = await list(storyId);
      controller.abort();
      return read;
    };

    await expect(
      playground.engine.correctMemory(
        STORY_ID,
        { characterId: "C", entryId: "scene", isDeleted: true },
        controller.signal,
      ),
    ).rejects.toBeDefined();
    messages.list = list;

    expect(await playground.storage.memory.list(STORY_ID)).toEqual(before);
  });
});

describe("listeners and background work", () => {
  it("keeps replying when a status listener throws, logging a code alone", async () => {
    const playground = await createPlayground();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    playground.engine.subscribe(STORY_ID, () => {
      throw new Error("A listener's own bug.");
    });

    const events = await play(playground, "Hello.");

    expect(lastEvent(events)).toMatchObject({ type: "done", message: { author: "C" } });
    expect(error).toHaveBeenCalled();
    expect(loggedValues(error).some((value) => value instanceof Error)).toBe(false);
  });

  it("settles once a reflection fails unexpectedly, logging a code alone", async () => {
    const playground = await createPlayground();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const held = playground.provider.hold("reflection");
    await collect(playground.engine.send(STORY_ID, "Hello."));
    await held.reached;
    playground.storage.memory.list = async () => {
      throw new TypeError("A defect.");
    };

    held.release();
    await playground.engine.whenIdle(STORY_ID);

    expect(loggedValues(error)).toContain("TypeError");
    expect(loggedValues(error).some((value) => value instanceof Error)).toBe(false);
  });

  it("still says the embedder is failing once the story has gone quiet", async () => {
    const playground = await createPlayground({ embedder: createFakeEmbedder({ failToLoad: true }) });
    playground.provider.answer(
      "reflection",
      reflection({ episodes: [{ text: "The sailor arrived.", importance: 3, intensity: 3 }] }),
    );
    await play(playground, "Hello.");

    const status = await new Promise<StoryStatus>((resolve) => {
      const stop = playground.engine.subscribe(STORY_ID, (next) => {
        stop();
        resolve(next);
      });
    });

    expect(status.isEmbedderFailing).toBe(true);
  });

  it("makes work on a story wait for the reply in progress, even after a listener comes and goes", async () => {
    const playground = await createPlayground();
    const held = playground.provider.hold("appraisal");
    const reply = collect(playground.engine.send(STORY_ID, "Hello."));
    await held.reached;
    const stop = playground.engine.subscribe(STORY_ID, () => {});
    await new Promise((resolve) => setTimeout(resolve, 10));
    stop();

    const correction = playground.engine.correctMemory(STORY_ID, {
      characterId: "C",
      entry: { kind: "fact", text: "They met." },
    });
    held.release();
    const done = lastEvent(await reply);

    expect((await correction).afterMessageId).toBe(done.type === "done" ? done.message?.id : "");
  });
});

describe("re-embedding", () => {
  it("does not bring back an entry deleted while its vector was computed", async () => {
    const fake = createFakeEmbedder();
    let duringEmbed = async () => {};
    const embedder: Embedder = {
      model: fake.model,
      dimensions: fake.dimensions,
      async embed(input, signal) {
        await duringEmbed();
        return fake.embed(input, signal);
      },
    };
    const playground = await createPlayground({ embedder });
    const [reply] = await playground.seed(["Reply."], "character");
    const fact: MemoryVersion = {
      id: playground.ids(),
      storyId: STORY_ID,
      characterId: "C",
      entryId: "f1",
      afterMessageId: reply!.id,
      source: "reflect",
      createdAt: 1,
      entry: { kind: "fact", text: "The lamp is lit." },
    };
    await playground.seedMemory([fact]);
    duringEmbed = async () => {
      // Another tab deletes the fact while this one computes its vector.
      await playground.storage.memory.add([
        { ...fact, id: playground.ids(), source: "user", createdAt: 2, isDeleted: true },
      ]);
    };

    await expect(playground.engine.reembed(STORY_ID)).resolves.toBe(0);

    expect((await playground.engine.readMemory(STORY_ID, "C")).facts).toEqual([]);
  });

  it("writes no vector when stopped while it reads memory again before writing", async () => {
    const playground = await createPlayground();
    const [reply] = await playground.seed(["Reply."], "character");
    await playground.seedMemory([
      {
        id: playground.ids(),
        storyId: STORY_ID,
        characterId: "C",
        entryId: "f1",
        afterMessageId: reply!.id,
        source: "reflect",
        createdAt: 1,
        entry: { kind: "fact", text: "The lamp is lit." },
      },
    ]);
    const before = await playground.storage.memory.list(STORY_ID);
    const controller = new AbortController();
    const { memory } = playground.storage;
    const list = memory.list.bind(memory);
    let reads = 0;
    memory.list = async (storyId) => {
      const read = await list(storyId);
      // The first read finds what needs a vector; the second, made just before writing, is stopped.
      if (++reads === 2) {
        controller.abort();
      }
      return read;
    };

    await expect(playground.engine.reembed(STORY_ID, controller.signal)).rejects.toBeDefined();
    memory.list = list;

    expect(await playground.storage.memory.list(STORY_ID)).toEqual(before);
  });
});
