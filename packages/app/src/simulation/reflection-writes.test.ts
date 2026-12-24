import { describe, expect, it } from "vitest";

import type { MemoryVersion } from "../memory/schema";
import { scene, version } from "../storage/fixtures";
import { createCountingIds } from "./fixtures";
import { foldMemory } from "./fold";
import { memoryAtReply, planReflectionWrites } from "./reflection-writes";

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

  it("writes nothing for an entry the user corrected after the reply", () => {
    const versions = [fact("v1", "a", "m4", "Corrected.", "user")];

    const writes = plan(versions, [
      fact("w1", "a", REPLY, "Replayed.", "reflect"),
      emotions("w2", REPLY, "Calm", "reflect"),
    ]);

    expect(foldMemory([...versions, ...writes.flat()]).facts.map(({ entry }) => entry.text)).toEqual(["Corrected."]);
  });

  it("writes a corrected emotional state again after its own, which marks the reply reflected", () => {
    const versions = [emotions("v1", "m4", "Corrected", "user")];

    const writes = plan(versions, [emotions("w1", REPLY, "Replayed", "reflect")]);

    expect(writes.map((batch) => batch.map(({ source }) => source))).toEqual([["reflect"], ["user"]]);
    expect(foldMemory([...versions, ...writes.flat()]).emotions?.entry.mood).toBe("Corrected");
  });

  it("leaves the scene alone once a later reply's reflection wrote it", () => {
    const versions = [scene({ id: "v1", afterMessageId: "m3" })];
    const written = [scene({ id: "w1", afterMessageId: REPLY }), emotions("w2", REPLY, "Calm", "reflect")];

    expect(plan(versions, written).flat()).toEqual([written[1]]);
  });

  it("writes the scene after an earlier reply's", () => {
    const versions = [scene({ id: "v1", afterMessageId: "m1" })];
    const written = [scene({ id: "w1", afterMessageId: REPLY }), emotions("w2", REPLY, "Calm", "reflect")];

    expect(plan(versions, written).flat()).toEqual(written);
  });
});
