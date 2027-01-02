import { describe, expect, it } from "vitest";

import type { MemoryVersion } from "../memory/schema";
import { version } from "../storage/fixtures";
import { createCountingIds } from "./fixtures";
import { foldMemory } from "./fold";
import { memoryAtReply, pinsAtReply, planReflectionWrites } from "./reflection-writes";

const REPLY = "m2";

function fact(id: string, entryId: string, afterMessageId: string, text: string, source: "reflect" | "user") {
  return version({ id, entryId, afterMessageId, source, entry: { kind: "fact", text } });
}

function emotions(id: string, afterMessageId: string, mood: string, source: "reflect" | "user"): MemoryVersion {
  return version({
    id,
    entryId: "emotions",
    afterMessageId,
    source,
    entry: {
      kind: "emotions",
      mood,
      relationships: [],
    },
  });
}

function plan(versions: MemoryVersion[], written: MemoryVersion[]) {
  return planReflectionWrites({ versions, replyId: REPLY, written, ids: createCountingIds("z"), now: () => 99 });
}

describe("pinsAtReply", () => {
  const pin = (id: string, afterMessageId: string, messageIds?: string[]) =>
    version({
      id,
      entryId: id,
      afterMessageId,
      source: "user",
      entry: { kind: "fact", text: id, isPinned: true, ...(messageIds ? { messageIds } : {}) },
    });
  const ids = (versions: MemoryVersion[], sharedSince?: string) =>
    pinsAtReply(versions, REPLY, sharedSince).map(({ entryId }) => entryId);

  it("is what was pinned by then, or came from a message they had heard by then, and nothing known since", () => {
    expect(
      ids([
        pin("v1", "m1"),
        pin("v2", REPLY),
        pin("v3", "m4"),
        pin("v4", "m4", [REPLY, "m3"]),
        pin("v5", "m4", ["m3"]),
        fact("v6", "other", "m1", "Not pinned.", "user"),
      ]),
    ).toEqual(["v1", "v2", "v4"]);
  });

  it("leaves out what another branch pinned at a reply it shares", () => {
    expect(ids([pin("v1", "m1"), pin("v2", REPLY), pin("v4", REPLY)], "v3")).toEqual(["v1", "v2"]);
  });
});

describe("memoryAtReply", () => {
  it("keeps what was written before the reply and the user's corrections after it, nothing later", () => {
    const versions = [
      fact("v1", "a", "m1", "Before.", "reflect"),
      fact("v2", "b", REPLY, "An earlier attempt.", "reflect"),
      fact("v3", "c", REPLY, "Corrected after the reply.", "user"),
      fact("v4", "d", "m4", "Corrected after a later message.", "user"),
    ];

    expect(memoryAtReply(versions, REPLY).map(({ id }) => id)).toEqual(["v1", "v3"]);
  });
});

describe("planReflectionWrites", () => {
  it("writes the emotional state alone, after everything else", () => {
    const written = [fact("w1", "a", REPLY, "New.", "reflect"), emotions("w2", REPLY, "Calm", "reflect")];

    expect(plan([], written).map((batch) => batch.map(({ id }) => id))).toEqual([["w1"], ["w2"]]);
  });

  it("returns an entry an earlier attempt changed to what it was before, when the new attempt leaves it", () => {
    const versions = [
      fact("v1", "a", "m1", "The lamp is lit.", "reflect"),
      fact("v2", "a", REPLY, "The lamp is out.", "reflect"),
    ];

    const writes = plan(versions, [emotions("w1", REPLY, "Calm", "reflect")]);

    const memory = foldMemory([...versions, ...writes.flat()]);
    expect(memory.facts.map(({ entry }) => entry.text)).toEqual(["The lamp is lit."]);
  });

  it("leaves an entry the user corrected after the reply as they corrected it", () => {
    const versions = [fact("v1", "a", "m4", "Corrected.", "user")];

    const writes = plan(versions, [
      fact("w1", "a", REPLY, "Replayed.", "reflect"),
      emotions("w2", REPLY, "Calm", "reflect"),
    ]);

    expect(foldMemory([...versions, ...writes.flat()]).facts.map(({ entry }) => entry.text)).toEqual(["Corrected."]);
  });

  it("leaves a corrected emotional state as it is, and still marks the reply reflected", () => {
    const versions = [emotions("v1", "m4", "Corrected", "user")];

    const writes = plan(versions, [emotions("w1", REPLY, "Replayed", "reflect")]);

    expect(writes.map((batch) => batch.map(({ id }) => id))).toEqual([["w1"]]);
    expect(foldMemory([...versions, ...writes.flat()]).emotions?.entry.mood).toBe("Corrected");
  });

  it("brings a replaced entry back after the reply, and never over what the user corrected since", () => {
    const versions = [
      fact("v1", "a", "m1", "The lamp is lit.", "user"),
      fact("v2", "a", REPLY, "The lamp is out.", "reflect"),
      fact("v3", "b", REPLY, "A gull came.", "reflect"),
    ];

    const [replaced] = plan(versions, [emotions("w1", REPLY, "Calm", "reflect")]);

    expect(replaced).toMatchObject([
      { entryId: "a", afterMessageId: REPLY, source: "reflect", createdAt: 99 },
      { entryId: "b", afterMessageId: REPLY, source: "reflect", isDeleted: true },
    ]);
    const corrected = fact("v4", "a", "m4", "The lamp is gone.", "user");
    expect(foldMemory([...versions, corrected, ...(replaced ?? [])]).facts.map(({ entry }) => entry.text)).toEqual([
      "The lamp is gone.",
    ]);
  });
});
