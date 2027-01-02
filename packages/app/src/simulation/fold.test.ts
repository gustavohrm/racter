import { describe, expect, it } from "vitest";

import type { MemoryVersion } from "../memory/schema";
import { version } from "../storage/fixtures";
import { foldMemory, listSearchableEntries } from "./fold";

function fact(id: string, entryId: string, text: string, overrides: Partial<MemoryVersion> = {}): MemoryVersion {
  return version({ id, entryId, entry: { kind: "fact", text }, ...overrides });
}

describe("foldMemory", () => {
  it("reads an empty memory when there are no versions", () => {
    expect(foldMemory([])).toEqual({
      scene: undefined,
      summary: undefined,
      emotions: undefined,
      episodes: [],
      facts: [],
      beliefs: [],
      intentions: [],
      grudges: [],
    });
  });

  it("reads each entry from its latest version, whatever order the versions come in", () => {
    const memory = foldMemory([
      fact("V3", "lamp", "The lamp is mended."),
      fact("V1", "lamp", "The lamp is broken."),
      fact("V2", "lamp", "The lamp is half mended."),
    ]);
    expect(memory.facts.map(({ entry }) => entry.text)).toEqual(["The lamp is mended."]);
  });

  it("keeps the message an entry was first written after", () => {
    const memory = foldMemory([
      fact("V1", "lamp", "The lamp is broken.", { afterMessageId: "02" }),
      fact("V2", "lamp", "The lamp is mended.", { afterMessageId: "08" }),
    ]);
    expect(memory.facts[0]).toMatchObject({ firstAfterMessageId: "02", version: { id: "V2" } });
  });

  it("keeps who wrote an entry first, whoever changed it since", () => {
    const memory = foldMemory([
      fact("V1", "lamp", "The lamp is broken.", { source: "reflect" }),
      fact("V2", "lamp", "The lamp is mended.", { source: "user" }),
    ]);
    expect(memory.facts[0]).toMatchObject({ firstSource: "reflect", version: { source: "user" } });
  });

  it("leaves out an entry whose latest version deletes it", () => {
    const memory = foldMemory([
      fact("V1", "lamp", "The lamp is broken."),
      fact("V2", "lamp", "x", { isDeleted: true }),
    ]);
    expect(memory.facts).toEqual([]);
  });

  it("brings an entry back when a version after its deletion writes it again", () => {
    const memory = foldMemory([
      fact("V1", "lamp", "The lamp is broken."),
      fact("V2", "lamp", "x", { isDeleted: true }),
      fact("V3", "lamp", "The lamp is lit."),
    ]);
    expect(memory.facts.map(({ entry }) => entry.text)).toEqual(["The lamp is lit."]);
  });

  it("orders each list by when its entries were first written, not last changed", () => {
    const memory = foldMemory([
      fact("V1", "first", "One."),
      fact("V2", "second", "Two."),
      fact("V3", "first", "One, changed."),
    ]);
    expect(memory.facts.map(({ entryId }) => entryId)).toEqual(["first", "second"]);
  });

  it("reads a scene only under its fixed id", () => {
    const scene = { kind: "scene" as const, place: "Pier", present: [], time: "Noon", situation: "Waiting" };
    const memory = foldMemory([
      version({ id: "V1", entryId: "scene", entry: scene }),
      version({ id: "V2", entryId: "other", entry: { ...scene, place: "Cellar" } }),
    ]);
    expect(memory.scene?.entry.place).toBe("Pier");
  });

  it("ignores a list entry written under a fixed id", () => {
    expect(foldMemory([fact("V1", "scene", "Not a scene.")]).facts).toEqual([]);
  });

  it("keeps a fact's earlier values, oldest first, with the message each was replaced after", () => {
    const memory = foldMemory([
      fact("V1", "watch", "The watch stopped at twenty past four.", { afterMessageId: "02" }),
      fact("V2", "watch", "The watch is in Mara's coat.", { afterMessageId: "05" }),
      fact("V3", "watch", "The watch is broken.", { afterMessageId: "09" }),
    ]);
    expect(memory.facts[0]!.entry.text).toBe("The watch is broken.");
    expect(memory.facts[0]!.earlier).toEqual([
      expect.objectContaining({ text: "The watch stopped at twenty past four.", untilMessageId: "05" }),
      expect.objectContaining({ text: "The watch is in Mara's coat.", untilMessageId: "09" }),
    ]);
  });

  it("keeps no earlier value that a user's correction replaced, or that a deletion removed", () => {
    const memory = foldMemory([
      fact("V1", "boat", "The boat is called Kestrel.", { afterMessageId: "02" }),
      fact("V2", "boat", "The boat is called Kittiwake.", { afterMessageId: "04", source: "user" }),
      fact("V3", "boat", "The boat was sold.", { afterMessageId: "08" }),
      fact("V4", "net", "The net is torn.", { afterMessageId: "02" }),
      fact("V5", "net", "The net is torn.", { afterMessageId: "03", isDeleted: true }),
      fact("V6", "net", "The net is mended.", { afterMessageId: "06" }),
    ]);
    expect(memory.facts.map(({ earlier }) => earlier.map(({ text }) => text))).toEqual([
      ["The boat is called Kittiwake."],
      [],
    ]);
  });

  it("counts a version that repeats a fact's value, such as a new vector, as no change", () => {
    const vector = { model: "test/embedding", vector: [1, 0] };
    const memory = foldMemory([
      fact("V1", "bell", "The bell is named Agnes.", { afterMessageId: "02" }),
      fact("V2", "bell", "The bell is named Agnes.", { afterMessageId: "02", embedding: vector }),
      fact("V3", "bell", "The bell is cracked.", { afterMessageId: "07" }),
      fact("V4", "bell", "The bell is named Agnes.", { afterMessageId: "09" }),
    ]);
    expect(memory.facts[0]!.earlier).toEqual([
      { text: "The bell is cracked.", untilMessageId: "09", embedding: expect.anything() },
    ]);
    const first = foldMemory([
      fact("V1", "bell", "The bell is named Agnes.", { afterMessageId: "02" }),
      fact("V2", "bell", "The bell is named Agnes.", { afterMessageId: "02", embedding: vector }),
      fact("V3", "bell", "The bell is cracked.", { afterMessageId: "07" }),
    ]);
    expect(first.facts[0]!.earlier).toEqual([
      { text: "The bell is named Agnes.", untilMessageId: "07", embedding: vector },
    ]);
  });

  it("sorts every kind into its own list", () => {
    const memory = foldMemory([
      version({
        id: "V1",
        entryId: "e",
        entry: { kind: "episode", text: "They met.", messageIds: ["02"], importance: 3, intensity: 2 },
      }),
      fact("V2", "f", "The lamp is broken."),
      version({ id: "V3", entryId: "b", entry: { kind: "belief", text: "The sailor lies.", episodeIds: ["e"] } }),
      version({
        id: "V4",
        entryId: "i",
        entry: { kind: "intention", text: "Mend the lamp.", holder: "C", status: "open" },
      }),
    ]);
    expect([memory.episodes, memory.facts, memory.beliefs, memory.intentions].map((list) => list.length)).toEqual([
      1, 1, 1, 1,
    ]);
    expect(listSearchableEntries(memory).map(({ entryId }) => entryId)).toEqual(["e", "f", "b"]);
  });
});
