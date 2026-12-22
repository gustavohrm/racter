import { expect, it } from "vitest";

import { modelUse } from "../storage/fixtures";
import { countUses } from "./count-uses";

const base = { cost: undefined, refusal: undefined, storyId: undefined };

it("counts replies, refusals and stories for each model, and every cost", () => {
  const counts = countUses([
    modelUse({ ...base, id: "1", modelId: "a", kind: "reply", storyId: "s1", at: 50, cost: 0.25 }),
    modelUse({ ...base, id: "2", modelId: "a", kind: "reply", storyId: "s1", at: 20, refusal: "provider" }),
    modelUse({ ...base, id: "3", modelId: "a", kind: "reply", storyId: "s2", at: 30, refusal: "player" }),
    modelUse({ ...base, id: "4", modelId: "a", kind: "memory", storyId: "s3", at: 40, cost: 0.5 }),
    modelUse({ ...base, id: "5", modelId: "b", kind: "draft", at: 60, cost: 1 }),
  ]);

  expect(counts.get("a")).toMatchObject({ replies: 3, refused: 2, stories: 2, cost: 0.75, since: 20 });
  expect(counts.get("b")).toMatchObject({ replies: 0, refused: 0, stories: 0, cost: 1, since: 60 });
  expect(counts.has("c")).toBe(false);
});

it("says nothing of a cost that was never reported, which is not the same as free", () => {
  const counts = countUses([
    modelUse({ ...base, id: "1", modelId: "a", kind: "reply" }),
    modelUse({ ...base, id: "2", modelId: "b", kind: "reply", cost: 0 }),
  ]);

  expect(counts.get("a")?.cost).toBeUndefined();
  expect(counts.get("b")?.cost).toBe(0);
});
