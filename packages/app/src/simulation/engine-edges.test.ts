import { describe, expect, it } from "vitest";

import { STORY_ID, collect, createPlayground, lastEvent } from "./fixtures";

describe("a reply longer than a story keeps", () => {
  it("stops at the limit, saving exactly what was shown, marked stopped", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: Array.from({ length: 12 }, () => "x".repeat(10_000)) });

    const events = await collect(playground.engine.send(STORY_ID, "Tell me everything."));

    const shown = events.flatMap((event) => (event.type === "text" ? [event.text] : [])).join("");
    const done = lastEvent(events);
    const saved = (await playground.storage.messages.list(STORY_ID)).at(-1)!;
    expect(shown).toHaveLength(100_000);
    expect(saved.text).toBe(shown);
    expect(saved.isStopped).toBe(true);
    expect(done).toMatchObject({ type: "done", message: { text: shown, isStopped: true } });
  });

  it("never cuts a character in half at the limit", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["x".repeat(99_999), "\u{1F600} and more"] });

    const done = lastEvent(await collect(playground.engine.send(STORY_ID, "Smile.")));

    expect(done).toMatchObject({ type: "done", message: { text: "x".repeat(99_999), isStopped: true } });
  });
});

describe("a reply cut off at the longest answer a model may give", () => {
  it("keeps what was written, marked stopped", async () => {
    const playground = await createPlayground();
    playground.provider.stream({ chunks: ["And then", " she"], finishReason: "length" });

    const done = lastEvent(await collect(playground.engine.send(STORY_ID, "Go on.")));

    expect(done).toMatchObject({ type: "done", message: { text: "And then she", isStopped: true } });
    expect((await playground.storage.messages.list(STORY_ID)).at(-1)).toMatchObject({
      text: "And then she",
      isStopped: true,
    });
  });
});
