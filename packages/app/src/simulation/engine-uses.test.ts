import { StoreError } from "@codenhub/store";
import { describe, expect, it, vi } from "vitest";

import type { ModelUse } from "../stories/schema";
import {
  STORY_ID,
  TEST_MODEL,
  appraisal,
  collect,
  createPlayground,
  lastEvent,
  reflection,
  type Playground,
} from "./fixtures";

/*
 * What the engine records of the model's work, as docs/specs/providers.md#what-racter-knows-about-a-model counts
 * it. The scripted costs are powers of two, so a sum says exactly which requests it holds.
 */

const APPRAISAL_COST = 0.5;
const REPLY_COST = 0.25;
const REFLECTION_COST = 0.125;

async function createPricedPlayground(): Promise<Playground> {
  const playground = await createPlayground({ options: { steps: { check: false } } });
  playground.provider.answer("appraisal", { value: appraisal(), cost: APPRAISAL_COST });
  return playground;
}

/** The records without the ids and times, which only have to exist. */
async function usesOf({ storage }: Playground): Promise<Omit<ModelUse, "id" | "at">[]> {
  return (await storage.uses.list()).map(({ id: _id, at: _at, ...use }) => use);
}

const REPLY = { modelId: TEST_MODEL.id, storyId: STORY_ID, kind: "reply" } as const;

describe("what a story records of its model", () => {
  it("records a reply with the cost of all its steps, and ties the message to the record", async () => {
    const playground = await createPricedPlayground();
    playground.provider.stream({ chunks: ["Hm."], cost: REPLY_COST });

    const events = await collect(playground.engine.send(STORY_ID, "Hello."));
    await playground.engine.whenIdle(STORY_ID);

    expect(await usesOf(playground)).toEqual([{ ...REPLY, cost: APPRAISAL_COST + REPLY_COST }]);
    const { message } = lastEvent(events) as { message: { useId?: string } };
    const [use] = await playground.storage.uses.list();
    expect(use?.id).toBeDefined();
    expect(message.useId).toBe(use?.id);
    expect((await playground.storage.messages.list(STORY_ID)).at(-1)?.useId).toBe(use?.id);
  });

  it("has recorded it by the time the reply is reported done", async () => {
    const playground = await createPricedPlayground();
    let atDone: ModelUse[] = [];
    for await (const event of playground.engine.send(STORY_ID, "Hello.")) {
      if (event.type === "done") {
        atDone = await playground.storage.uses.list();
      }
    }
    expect(atDone).toHaveLength(1);
  });

  it("leaves the cost out when the provider reports none", async () => {
    const playground = await createPlayground();

    await collect(playground.engine.send(STORY_ID, "Hello."));
    await playground.engine.whenIdle(STORY_ID);

    const uses = await usesOf(playground);
    expect(uses).toEqual([REPLY]);
    expect(uses[0]).not.toHaveProperty("cost");
  });

  it("records what updating the memory cost, apart from the reply", async () => {
    const playground = await createPricedPlayground();
    playground.provider.answer("reflection", { value: reflection(), cost: REFLECTION_COST });

    await collect(playground.engine.send(STORY_ID, "Hello."));
    await playground.engine.whenIdle(STORY_ID);

    expect(await usesOf(playground)).toEqual([
      { ...REPLY, cost: APPRAISAL_COST },
      { ...REPLY, kind: "memory", cost: REFLECTION_COST },
    ]);
  });

  it("counts a reply the provider's filter ended as refused", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["He leans"], finishReason: "content-filter" });

    await collect(playground.engine.send(STORY_ID, "Hello."));

    expect(await usesOf(playground)).toEqual([{ ...REPLY, refusal: "provider" }]);
  });

  it("counts a reply the provider would not take as refused, with what was spent on it", async () => {
    const playground = await createPricedPlayground();
    playground.provider.stream({ chunks: [], failure: { kind: "invalid-request", at: 0, isBlocked: true } });
    let atFailure: ModelUse[] = [];
    for await (const event of playground.engine.send(STORY_ID, "Hello.")) {
      if (event.type === "failed") {
        atFailure = await playground.storage.uses.list();
      }
    }

    expect(atFailure).toHaveLength(1);
    expect(await usesOf(playground)).toEqual([{ ...REPLY, refusal: "provider", cost: APPRAISAL_COST }]);
  });

  it("records only the spending of a reply that failed for another reason", async () => {
    const playground = await createPricedPlayground();
    playground.provider.stream({ chunks: [], failure: { kind: "unavailable", at: 0 } });

    await collect(playground.engine.send(STORY_ID, "Hello."));

    expect(await usesOf(playground)).toEqual([{ ...REPLY, kind: "unanswered", cost: APPRAISAL_COST }]);
  });

  it("records nothing of a reply that failed before anything was charged", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: [], failure: { kind: "unavailable", at: 0 } });

    await collect(playground.engine.send(STORY_ID, "Hello."));

    expect(await usesOf(playground)).toEqual([]);
  });

  it("records the spending of a reply whose reader left before it ended", async () => {
    const playground = await createPricedPlayground();
    playground.provider.stream({ chunks: ["One.", "Two."] });

    for await (const event of playground.engine.send(STORY_ID, "Hello.")) {
      if (event.type === "text") {
        break;
      }
    }

    expect((await usesOf(playground))[0]).toEqual({ ...REPLY, kind: "unanswered", cost: APPRAISAL_COST });
  });

  it("records a reply written again as another one, and moves the message to it", async () => {
    const playground = await createPlayground();
    const first = lastEvent(await collect(playground.engine.send(STORY_ID, "Hello."))) as { message: { id: string } };
    const second = lastEvent(await collect(playground.engine.regenerate(STORY_ID))) as {
      message: { id: string; useId?: string };
    };

    const uses = await playground.storage.uses.list();
    expect(uses).toHaveLength(2);
    expect(second.message.id).toBe(first.message.id);
    expect(second.message.useId).toBe(uses[1]?.id);
  });

  it("keeps the reply when the record cannot be written, and logs only the failure's code", async () => {
    const playground = await createPlayground();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const failing = {
      ...playground.storage,
      uses: { ...playground.storage.uses, put: async () => Promise.reject(new StoreError("store.write_failed")) },
    };
    const tab = playground.openTab({ storage: failing });

    const last = lastEvent(await collect(tab.engine.send(STORY_ID, "Hello.")));

    expect(last).toMatchObject({ type: "done", message: { text: "Hm." } });
    expect((await playground.storage.messages.list(STORY_ID)).at(-1)?.text).toBe("Hm.");
    expect(warn.mock.calls).toEqual([["What the model did was not recorded", "store.write_failed"]]);
    warn.mockRestore();
  });
});
