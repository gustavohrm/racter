import { describe, expect, it } from "vitest";

import { scene, version } from "../storage/fixtures";
import { EmotionsSchema, MemoryVersionSchema } from "./schema";

describe("whose a memory is", () => {
  it("is one character's, and the scene is the story's", () => {
    expect(MemoryVersionSchema(version()).ok).toBe(true);
    expect(MemoryVersionSchema(scene()).ok).toBe(true);
  });

  it("refuses a memory nobody holds, and a scene somebody does", () => {
    const { characterId, ...unowned } = version();
    expect(MemoryVersionSchema(unowned).ok).toBe(false);
    expect(MemoryVersionSchema({ ...scene(), characterId }).ok).toBe(false);
  });
});

it("keeps one set of levels for each person", () => {
  const toward = (person: string) => ({
    person,
    levels: { trust: 1, affection: 0, tension: 0 },
    quietReplies: { trust: 0, affection: 0, tension: 2 },
    pushes: { trust: 1, affection: 0, tension: 0 },
  });
  expect(EmotionsSchema({ mood: "Calm", relationships: [toward("user"), toward("D")] }).ok).toBe(true);
  expect(EmotionsSchema({ mood: "Calm", relationships: [toward("user"), toward("user")] }).ok).toBe(false);
});
