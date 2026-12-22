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
        entry: { kind: "intention", text: "Mend the lamp.", holder: "character", status: "open" },
      }),
    ]);
    expect([memory.episodes, memory.facts, memory.beliefs, memory.intentions].map((list) => list.length)).toEqual([
      1, 1, 1, 1,
    ]);
    expect(listSearchableEntries(memory).map(({ entryId }) => entryId)).toEqual(["e", "f", "b"]);
  });
});
