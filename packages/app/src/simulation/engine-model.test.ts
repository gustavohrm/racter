import { describe, expect, it } from "vitest";

import type { ModelInfo } from "../ai/types";
import { SimulationError } from "./errors";
import { STORY_ID, TEST_MODEL, collect, createPlayground, type Playground } from "./fixtures";

const OTHER_MODEL: ModelInfo = { ...TEST_MODEL, id: "test/other-model", name: "Other model" };

async function createTwoModelPlayground(): Promise<Playground> {
  const playground = await createPlayground();
  const { provider } = playground;
  const list = provider.listModels.bind(provider);
  provider.listModels = async (signal?: AbortSignal) => [...(await list(signal)), OTHER_MODEL];
  return playground;
}

describe("switching a story's model", () => {
  it("sends the next reply to the new model", async () => {
    const playground = await createTwoModelPlayground();

    await playground.engine.switchModel(STORY_ID, OTHER_MODEL.id);
    await collect(playground.engine.send(STORY_ID, "Hello."));

    const models = new Set(playground.provider.requests.map(({ modelId }) => modelId));
    expect(models).toEqual(new Set([OTHER_MODEL.id]));
  });

  it("changes nothing else about the story, not even when it was last played", async () => {
    const playground = await createTwoModelPlayground();
    const before = await playground.storage.stories.get(STORY_ID);

    await playground.engine.switchModel(STORY_ID, OTHER_MODEL.id);

    expect(await playground.storage.stories.get(STORY_ID)).toEqual({ ...before, modelId: OTHER_MODEL.id });
  });

  it("waits for the reply in progress, which keeps the model it started with", async () => {
    const playground = await createTwoModelPlayground();
    const held = playground.provider.hold("appraisal");
    const reply = collect(playground.engine.send(STORY_ID, "Hello."));
    await held.reached;

    const switched = playground.engine.switchModel(STORY_ID, OTHER_MODEL.id);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const during = await playground.storage.stories.get(STORY_ID);
    held.release();
    await Promise.all([reply, switched]);

    expect(during?.modelId).toBe(TEST_MODEL.id);
    expect(new Set(playground.provider.requests.map(({ modelId }) => modelId))).toEqual(new Set([TEST_MODEL.id]));
    expect((await playground.storage.stories.get(STORY_ID))?.modelId).toBe(OTHER_MODEL.id);
  });

  it("fails as a missing story, and writes nothing, when the story is deleted before its turn", async () => {
    const playground = await createTwoModelPlayground();
    const held = playground.provider.hold("appraisal");
    const reply = collect(playground.engine.send(STORY_ID, "Hello."));
    await held.reached;

    const switched = playground.engine.switchModel(STORY_ID, OTHER_MODEL.id);
    await playground.storage.stories.delete(STORY_ID);
    held.release();
    await reply;

    await expect(switched).rejects.toEqual(new SimulationError("simulation.story-missing"));
    expect(await playground.storage.stories.get(STORY_ID)).toBeUndefined();
  });

  it("stops without writing when its signal is aborted while it waits", async () => {
    const playground = await createTwoModelPlayground();
    const held = playground.provider.hold("appraisal");
    const reply = collect(playground.engine.send(STORY_ID, "Hello."));
    await held.reached;
    const controller = new AbortController();

    const switched = playground.engine.switchModel(STORY_ID, OTHER_MODEL.id, controller.signal);
    controller.abort();
    held.release();
    await reply;

    await expect(switched).rejects.toBe(controller.signal.reason);
    expect((await playground.storage.stories.get(STORY_ID))?.modelId).toBe(TEST_MODEL.id);
  });
});
