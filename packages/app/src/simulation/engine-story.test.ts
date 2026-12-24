import { describe, expect, it } from "vitest";

import type { ModelInfo } from "../ai/types";
import { STORY_ID, collect, createPlayground, type Playground } from "./fixtures";

/** Counts the provider's model-list requests. */
function countModelLists(playground: Playground): () => number {
  const { provider } = playground;
  const list = provider.listModels.bind(provider);
  let count = 0;
  provider.listModels = async (signal?: AbortSignal): Promise<ModelInfo[]> => {
    count++;
    return list(signal);
  };
  return () => count;
}

describe("catching up", () => {
  it("asks the provider for nothing when memory is not behind", async () => {
    const playground = await createPlayground();
    await playground.seed(["Hello."]);
    const lists = countModelLists(playground);

    const status = await playground.engine.catchUp(STORY_ID);

    expect(status.unreflectedReplies).toBe(0);
    expect(lists()).toBe(0);
    expect(playground.provider.requests).toEqual([]);
  });
});

describe("a correction before the first message", () => {
  it("is accepted, and kept by every change to the messages written after it", async () => {
    const playground = await createPlayground();

    const version = await playground.engine.correctMemory(STORY_ID, {
      characterId: "C",
      entry: { kind: "fact", text: "The lamp is lit." },
    });
    await collect(playground.engine.send(STORY_ID, "Hello."));
    await playground.engine.whenIdle(STORY_ID);
    const [message] = await playground.storage.messages.list(STORY_ID);
    await playground.engine.editMessage(STORY_ID, message!.id, "Hello again.");
    await playground.engine.whenIdle(STORY_ID);

    expect(version.afterMessageId < message!.id).toBe(true);
    expect((await playground.engine.readMemory(STORY_ID, "C")).facts.map(({ entry }) => entry.text)).toEqual([
      "The lamp is lit.",
    ]);
  });

  it("is written after the opening message when the story has one", async () => {
    const playground = await createPlayground();
    const [opening] = await playground.seed(["The tide is in."], "character");

    const version = await playground.engine.correctMemory(STORY_ID, {
      characterId: "C",
      entry: { kind: "fact", text: "The lamp is lit." },
    });

    expect(version.afterMessageId).toBe(opening!.id);
  });
});
