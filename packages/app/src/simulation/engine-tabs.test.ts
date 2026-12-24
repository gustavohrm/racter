import { afterEach, describe, expect, it, vi } from "vitest";

import type { MemoryVersion } from "../memory/schema";
import type { Storage } from "../storage/types";
import type { ReplyEvent } from "./engine";
import {
  STORY_ID,
  collect,
  createFakeLockManager,
  createPlayground,
  lastEvent,
  reflection,
  type Playground,
} from "./fixtures";

/*
 * Two tabs of the app play one story over the same storage. Each test lets the other tab act in the moment
 * between one tab's last read and its write, the moment the story's lock across tabs closes.
 */

/** How long the other tab is given to act inside that moment, when nothing stops it. */
const WINDOW_MS = 20;

afterEach(() => {
  vi.unstubAllGlobals();
});

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function episode(text: string) {
  return reflection({ episodes: [{ text, importance: 3, intensity: 3 }] });
}

/** A tab's view of storage in which `onRead` runs after each of the tab's reads of `store`, before it returns. */
function interceptRead(storage: Storage, store: "messages" | "memory", onRead: (count: number) => Promise<void>) {
  let reads = 0;
  if (store === "messages") {
    const list = async (storyId: string) => {
      const read = await storage.messages.list(storyId);
      await onRead(++reads);
      return read;
    };
    return { ...storage, messages: { ...storage.messages, list } };
  }
  const list = async (storyId: string) => {
    const read = await storage.memory.list(storyId);
    await onRead(++reads);
    return read;
  };
  return { ...storage, memory: { ...storage.memory, list } };
}

async function seedFact(playground: Playground): Promise<MemoryVersion> {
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
  return fact;
}

describe("two tabs on one story", () => {
  it("hold the story's lock across tabs for their work", async () => {
    const playground = await createPlayground();

    await collect(playground.engine.send(STORY_ID, "Hello."));
    await playground.engine.whenIdle(STORY_ID);

    expect(playground.locks!.names.length).toBeGreaterThan(0);
    expect(new Set(playground.locks!.names)).toEqual(
      new Set([`racter:story:${STORY_ID}`, `racter:story:${STORY_ID}:reply`, `racter:story:${STORY_ID}:character:C`]),
    );
  });

  it("use the browser's lock manager when given none", async () => {
    const browserLocks = createFakeLockManager();
    vi.stubGlobal("navigator", { locks: browserLocks });
    const playground = await createPlayground({ locks: null });

    await collect(playground.engine.send(STORY_ID, "Hello."));

    expect(browserLocks.names).toContain(`racter:story:${STORY_ID}`);
  });

  it("play alone where there is no lock manager", async () => {
    vi.stubGlobal("navigator", {});
    const playground = await createPlayground({ locks: null });

    const done = lastEvent(await collect(playground.engine.send(STORY_ID, "Hello.")));
    await playground.engine.whenIdle(STORY_ID);

    expect(done).toMatchObject({ type: "done", message: { author: "C" } });
  });

  it("make a send wait, after saving the message, while the other tab holds the story", async () => {
    const playground = await createPlayground();
    const other = playground.openTab();
    const held = other.provider.hold("reflection");
    await collect(other.engine.send(STORY_ID, "Hello."));
    await held.reached;

    const events: ReplyEvent[] = [];
    const reply = (async () => {
      for await (const event of playground.engine.send(STORY_ID, "Again.")) {
        events.push(event);
      }
    })();
    await wait(WINDOW_MS);
    expect(events.map(({ type }) => type)).toEqual(["sent"]);
    held.release();
    await reply;

    expect(lastEvent(events)).toMatchObject({ type: "done", message: { author: "C" } });
  });

  it("give up waiting for the other tab when stopped", async () => {
    const playground = await createPlayground();
    const other = playground.openTab();
    const held = other.provider.hold("reflection");
    await collect(other.engine.send(STORY_ID, "Hello."));
    await held.reached;
    const controller = new AbortController();

    const reply = collect(playground.engine.send(STORY_ID, "Again.", controller.signal));
    await wait(WINDOW_MS);
    controller.abort();
    const done = lastEvent(await reply);
    held.release();
    await other.engine.whenIdle(STORY_ID);

    expect(done).toEqual({ type: "done", message: undefined, isMemoryBehind: false });
    expect(playground.provider.names()).toEqual([]);
  });

  it("never keep a reflection of text the other tab edited meanwhile", async () => {
    const playground = await createPlayground();
    const editor = playground.openTab();
    editor.provider.answer("reflection", episode("They spoke of the calm."));
    let edit: Promise<void> | undefined;
    let isArmed = false;
    const tab = playground.openTab({
      storage: interceptRead(playground.storage, "messages", async () => {
        if (isArmed) {
          isArmed = false;
          const [message] = await playground.storage.messages.list(STORY_ID);
          edit = editor.engine.editMessage(STORY_ID, message!.id, "The calm is here.");
          await wait(WINDOW_MS);
        }
      }),
    });
    tab.provider.answer("reflection", episode("They spoke of the storm."));
    const held = tab.provider.hold("reflection");
    await collect(tab.engine.send(STORY_ID, "The storm is coming."));
    await held.reached;

    // The reflection's next read of the messages is the last before it writes.
    isArmed = true;
    held.release();
    await tab.engine.whenIdle(STORY_ID);
    await edit;
    await editor.engine.whenIdle(STORY_ID);

    const memory = await playground.engine.readMemory(STORY_ID, "C");
    expect(memory.episodes.map(({ entry }) => entry.text)).toEqual(["They spoke of the calm."]);
  });

  it("never bring back a fact the other tab deleted while its vector was computed", async () => {
    const playground = await createPlayground();
    await seedFact(playground);
    const editor = playground.openTab();
    let deletion: Promise<unknown> | undefined;
    // Re-embedding reads memory once to find what needs a vector, and again just before it writes.
    const tab = playground.openTab({
      storage: interceptRead(playground.storage, "memory", async (count) => {
        if (count === 2) {
          deletion = editor.engine.correctMemory(STORY_ID, { characterId: "C", entryId: "f1", isDeleted: true });
          await wait(WINDOW_MS);
        }
      }),
    });

    await tab.engine.reembed(STORY_ID);
    await deletion;

    expect((await playground.engine.readMemory(STORY_ID, "C")).facts).toEqual([]);
  });

  it("never recreate a story the other tab deleted during a reply", async () => {
    const playground = await createPlayground();
    const held = playground.provider.hold("appraisal");
    const reply = collect(playground.engine.send(STORY_ID, "Hello."));
    await held.reached;

    // The story list deletes a story through storage; it takes no lock.
    await playground.storage.stories.delete(STORY_ID);
    held.release();
    await reply;
    await playground.engine.whenIdle(STORY_ID);

    expect(await playground.storage.stories.get(STORY_ID)).toBeUndefined();
  });
});
