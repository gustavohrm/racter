import { describe, expect, it } from "vitest";

import { message, story } from "../storage/fixtures";
import { CAST_MAX, hasHeard, listListeners, MessageSchema, StorySchema, USER } from "./schema";

const members = (count: number) => Array.from({ length: count }, (_, index) => ({ characterId: `C${index}` }));

describe("a story's cast", () => {
  it.each([1, CAST_MAX])("takes %i characters", (count) => {
    expect(StorySchema(story({ cast: members(count) })).ok).toBe(true);
  });

  it.each([
    ["nobody", []],
    ["one more than fits", members(CAST_MAX + 1)],
    ["the same character twice", [{ characterId: "C" }, { characterId: "D" }, { characterId: "C" }]],
    ["the user's character", [{ characterId: USER }]],
  ])("refuses %s", (_, cast) => {
    expect(StorySchema(story({ cast })).ok).toBe(false);
  });
});

describe("who heard a message", () => {
  const cast = [{ characterId: "C" }, { characterId: "D", isSetAside: true }, { characterId: "E" }];

  it("is everyone in the cast but who said it and who is set aside", () => {
    expect(listListeners(story({ cast }), USER)).toStrictEqual(["C", "E"]);
    expect(listListeners(story({ cast }), "C")).toStrictEqual(["E"]);
  });

  it("counts who said it as having heard it", () => {
    const said = message({ author: "C", heardBy: ["E"] });
    expect(["C", "D", "E"].map((id) => hasHeard(said, id))).toStrictEqual([true, false, true]);
  });

  it("cannot be left out of a message", () => {
    const { heardBy, ...without } = message();
    expect(heardBy).toStrictEqual([]);
    expect(MessageSchema(message()).ok).toBe(true);
    expect(MessageSchema(without).ok).toBe(false);
  });
});
