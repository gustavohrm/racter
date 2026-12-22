import { expect, it } from "vitest";

import { LAST_TESTED, QUESTIONS, rememberedBy, TEST_RESULTS } from "./test-results";

it("has one mark for each question, for every model", () => {
  expect(TEST_RESULTS.map(({ marks }) => marks.replaceAll(/[x.]/g, "").length)).toEqual([0, 0, 0, 0, 0]);
  expect(new Set(TEST_RESULTS.map(({ marks }) => marks.length))).toEqual(new Set([QUESTIONS]));
});

it("counts what each remembered as the runs recorded it", () => {
  expect(Object.fromEntries(TEST_RESULTS.map((result) => [result.verdict, rememberedBy(result)]))).toEqual({
    deepseek: 28,
    muse: 31,
    mistral: 29,
    glm: 26,
    cydonia: 4,
  });
  expect(LAST_TESTED).toBe("2026-12-22");
});

it("supports what the pages say about cost: Muse costs the least, and Mistral over twice what DeepSeek does", () => {
  const replies = Object.fromEntries(TEST_RESULTS.map((result) => [result.verdict, result.repliesPerDollar]));
  expect(Math.max(...Object.values(replies))).toBe(replies.muse);
  expect(replies.deepseek! / replies.mistral!).toBeGreaterThan(2);
});

it("supports what the pages say: the first four are close, and the last is not", () => {
  const scores = TEST_RESULTS.map(rememberedBy).sort((a, b) => b - a);
  expect(scores[0]! - scores[3]!).toBeLessThanOrEqual(5);
  expect(scores[3]! - scores[4]!).toBeGreaterThan(5);
});
