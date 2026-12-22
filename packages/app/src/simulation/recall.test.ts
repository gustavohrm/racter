import { describe, expect, it } from "vitest";

import type { MemoryEntryOf, MemoryVersion } from "../memory/schema";
import { version } from "../storage/fixtures";
import { foldMemory, listSearchableEntries, type SearchableEntry } from "./fold";
import { rankMemories } from "./recall";
import { createTermIndex, tokenize } from "./text-search";

const MODEL = "test/embedding";

interface EpisodeSpec {
  text: string;
  vector?: number[];
  importance?: number;
  lastMessageId?: string;
}

function episodes(specs: readonly EpisodeSpec[]): SearchableEntry[] {
  const versions = specs.map(({ text, vector, importance = 3, lastMessageId = "10" }, index): MemoryVersion => ({
    ...version({
      id: `V${String(index).padStart(3, "0")}`,
      entryId: `e${index}`,
      afterMessageId: lastMessageId,
      entry: { kind: "episode", text, messageIds: [lastMessageId], importance, intensity: 3 },
    }),
    embedding: vector ? { model: MODEL, vector } : undefined,
  }));
  return listSearchableEntries(foldMemory(versions));
}

function texts(ranked: ReturnType<typeof rankMemories>): string[] {
  return ranked.map(({ item }) => (item.entry as MemoryEntryOf<"episode">).text);
}

const MESSAGE_IDS = Array.from({ length: 300 }, (_, index) => String(index).padStart(3, "0"));

describe("tokenize", () => {
  it("finds words without case, accents, or common words", () => {
    expect(tokenize("The Café of Ørsted, and the BOATS")).toEqual(["cafe", "ørsted", "boats"]);
  });
});

describe("createTermIndex", () => {
  it("scores a rare word above a common one", () => {
    const index = createTermIndex(["harbour boat", "harbour net", "harbour Orsolya"]);
    const [common] = index.score("harbour");
    const [, , rare] = index.score("Orsolya");
    expect(rare).toBeGreaterThan(common!);
  });

  it("scores nothing for a query that shares no words", () => {
    expect(createTermIndex(["harbour boat"]).score("lantern")).toEqual([0]);
  });
});

describe("rankMemories", () => {
  it("recalls a name only search by words finds, among memories close in meaning", () => {
    const close = [0.8, 0.6];
    const items = episodes([
      ...Array.from({ length: 8 }, (_, index) => ({ text: `A sailor came ashore ${index}`, vector: close })),
      { text: "Orsolya sold the map", vector: [0, -1] },
    ]);
    const ranked = rankMemories({
      items,
      queries: ["Orsolya"],
      queryVectors: [new Float32Array([1, 0])],
      embedderModel: MODEL,
      messageIds: MESSAGE_IDS.slice(0, 11),
      limit: 3,
    });
    expect(texts(ranked)).toContain("Orsolya sold the map");
  });

  it("recalls by meaning a memory that shares no words with the query", () => {
    const items = episodes([
      { text: "The keeper wept at the grave", vector: [1, 0] },
      { text: "Fish were cheap today", vector: [0, 1] },
    ]);
    const ranked = rankMemories({
      items,
      queries: ["grief"],
      queryVectors: [new Float32Array([1, 0])],
      embedderModel: MODEL,
      messageIds: MESSAGE_IDS.slice(0, 11),
      limit: 6,
    });
    expect(texts(ranked)).toEqual(["The keeper wept at the grave"]);
  });

  it("ignores vectors from another embedding model", () => {
    const items = episodes([{ text: "The keeper wept at the grave", vector: [1, 0] }]);
    const ranked = rankMemories({
      items,
      queries: ["grief"],
      queryVectors: [new Float32Array([1, 0])],
      embedderModel: "another-model",
      messageIds: MESSAGE_IDS.slice(0, 11),
      limit: 6,
    });
    expect(ranked).toEqual([]);
  });

  it("searches by words alone when the queries have no vectors", () => {
    const items = episodes([{ text: "The lantern broke", vector: [1, 0] }, { text: "A gull cried" }]);
    const ranked = rankMemories({
      items,
      queries: ["lantern"],
      queryVectors: undefined,
      embedderModel: MODEL,
      messageIds: MESSAGE_IDS.slice(0, 11),
      limit: 6,
    });
    expect(texts(ranked)).toEqual(["The lantern broke"]);
  });

  it("ranks the more important of two equally relevant memories first", () => {
    const items = episodes([
      { text: "The storm took a boat", importance: 1 },
      { text: "The storm took a brother", importance: 5 },
    ]);
    const ranked = rankMemories({
      items,
      queries: ["storm"],
      queryVectors: undefined,
      embedderModel: MODEL,
      messageIds: MESSAGE_IDS.slice(0, 11),
      limit: 6,
    });
    expect(texts(ranked)).toEqual(["The storm took a brother", "The storm took a boat"]);
  });

  it("ranks the more recent of two equally relevant and important memories first", () => {
    const items = episodes([
      { text: "The storm took a boat", lastMessageId: "001" },
      { text: "The storm took a net", lastMessageId: "250" },
    ]);
    const ranked = rankMemories({
      items,
      queries: ["storm"],
      queryVectors: undefined,
      embedderModel: MODEL,
      messageIds: MESSAGE_IDS,
      limit: 6,
    });
    expect(texts(ranked)).toEqual(["The storm took a net", "The storm took a boat"]);
  });

  it("ranks a memory several queries find above one a single query finds", () => {
    const items = episodes([{ text: "The lantern broke in the storm" }, { text: "The lantern was new" }]);
    const ranked = rankMemories({
      items,
      queries: ["lantern", "storm"],
      queryVectors: undefined,
      embedderModel: MODEL,
      messageIds: MESSAGE_IDS.slice(0, 11),
      limit: 6,
    });
    expect(ranked[0]!.relevance).toBe(1);
    expect(texts(ranked)[0]).toBe("The lantern broke in the storm");
  });

  it("counts each query's lists by its weight", () => {
    const items = episodes([{ text: "The lantern broke" }, { text: "The storm came" }]);
    const ranked = rankMemories({
      items,
      queries: ["lantern", "storm"],
      weights: [1, 3],
      queryVectors: undefined,
      embedderModel: MODEL,
      messageIds: MESSAGE_IDS.slice(0, 11),
      limit: 6,
    });
    expect(texts(ranked)).toEqual(["The storm came", "The lantern broke"]);
    expect(ranked[1]!.relevance).toBeCloseTo(1 / 3);
  });

  it("finds a fact by an earlier value, by words or by meaning", () => {
    const versions: MemoryVersion[] = [
      version({
        id: "V1",
        entryId: "watch",
        afterMessageId: "002",
        entry: { kind: "fact", text: "The watch stopped at twenty past four." },
        embedding: { model: MODEL, vector: [1, 0] },
      }),
      version({
        id: "V2",
        entryId: "watch",
        afterMessageId: "005",
        entry: { kind: "fact", text: "The watch is broken." },
        embedding: { model: MODEL, vector: [0, 1] },
      }),
    ];
    const items = listSearchableEntries(foldMemory(versions));
    const search = (query: string, vector?: number[]) =>
      rankMemories({
        items,
        queries: [query],
        queryVectors: vector ? [new Float32Array(vector)] : undefined,
        embedderModel: MODEL,
        messageIds: MESSAGE_IDS.slice(0, 11),
        limit: 6,
      }).map(({ item }) => item.entryId);
    expect(search("twenty past four")).toEqual(["watch"]);
    expect(search("what time it was", [1, 0])).toEqual(["watch"]);
  });

  it("keeps a query's best match that older, weightier memories outscore", () => {
    const items = episodes([
      ...Array.from({ length: 8 }, (_, index) => ({
        text: `The storm took boat ${index}`,
        importance: 5,
        lastMessageId: "250",
      })),
      { text: "Ferro owned the club", importance: 1, lastMessageId: "001" },
    ]);
    const ranked = rankMemories({
      items,
      queries: ["Ferro", "storm"],
      weights: [1, 3],
      queryVectors: undefined,
      embedderModel: MODEL,
      messageIds: MESSAGE_IDS,
      limit: 4,
    });
    expect(texts(ranked)).toEqual([
      "The storm took boat 0",
      "The storm took boat 1",
      "The storm took boat 2",
      "Ferro owned the club",
    ]);
  });

  it("gives the best scores half the places, and the best of the other best matches the rest", () => {
    const items = episodes([
      ...Array.from({ length: 8 }, (_, index) => ({
        text: `The storm took boat ${index}`,
        importance: 5,
        lastMessageId: "250",
      })),
      { text: "Gertrude is the engine", importance: 1, lastMessageId: "001" },
      { text: "Hesketh taught her", importance: 2, lastMessageId: "001" },
      { text: "Ferro owned the club", importance: 3, lastMessageId: "001" },
    ]);
    const ranked = rankMemories({
      items,
      queries: ["Gertrude", "Hesketh", "Ferro", "storm"],
      weights: [1, 1, 1, 3],
      queryVectors: undefined,
      embedderModel: MODEL,
      messageIds: MESSAGE_IDS,
      limit: 4,
    });
    expect(texts(ranked)).toEqual([
      "The storm took boat 0",
      "The storm took boat 1",
      "Ferro owned the club",
      "Hesketh taught her",
    ]);
  });

  it("returns at most the limit, and never a memory no search found", () => {
    const items = episodes(Array.from({ length: 10 }, (_, index) => ({ text: `Storm number ${index}` })));
    const ranked = rankMemories({
      items: [...items, ...episodes([{ text: "Calm seas", importance: 5 }])],
      queries: ["storm"],
      queryVectors: undefined,
      embedderModel: MODEL,
      messageIds: MESSAGE_IDS.slice(0, 11),
      limit: 6,
    });
    expect(ranked).toHaveLength(6);
    expect(texts(ranked)).not.toContain("Calm seas");
  });

  it("ranks an episode whose message is gone by where that message stood", () => {
    const items = episodes([
      { text: "The storm took a boat", lastMessageId: "0015" },
      { text: "The storm took a net", lastMessageId: "2495" },
    ]);
    const ranked = rankMemories({
      items,
      queries: ["storm"],
      queryVectors: undefined,
      embedderModel: MODEL,
      // Neither anchor is among the ids, which are four digits long and none ends in 5.
      messageIds: MESSAGE_IDS.map((id) => `${id}0`),
      limit: 6,
    });
    expect(texts(ranked)).toEqual(["The storm took a net", "The storm took a boat"]);
  });

  it("reads the story's message ids a bounded number of times, however many memories it holds", () => {
    const count = 4000;
    const ids = Array.from({ length: count }, (_, index) => String(index).padStart(5, "0"));
    let reads = 0;
    const messageIds = new Proxy(ids, {
      get(target, property, receiver) {
        if (typeof property === "string" && /^\d+$/.test(property)) {
          reads++;
        }
        return Reflect.get(target, property, receiver);
      },
    });
    const items = episodes(
      Array.from({ length: count }, (_, index) => ({
        text: index === 7 ? "The lighthouse keeper's sister" : `Plain day number ${index}`,
        lastMessageId: ids[index],
      })),
    );

    const ranked = rankMemories({
      items,
      queries: ["sister"],
      queryVectors: undefined,
      embedderModel: MODEL,
      messageIds,
      limit: 6,
    });

    expect(texts(ranked)).toEqual(["The lighthouse keeper's sister"]);
    expect(reads).toBeLessThan(count * 4);
  });
});
