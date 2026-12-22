import { expect, it } from "vitest";

import { accuracy, exactWin, matches, score } from "./stats.ts";

it("gives both versions half for a tie and a 95% Wilson interval", () => {
  const result = score([1, 0, 0.5, 0.5]);
  expect(result.rate).toBe(0.5);
  expect(result.low).toBeCloseTo(0.15004, 4);
  expect(result.high).toBeCloseTo(0.84996, 4);
  expect(result.winner).toBe("none");
});
it("counts exact pairs and separates four wins from three", () => {
  const wins = Array.from({ length: 4 }, () => exactWin(true, false));
  expect(score(wins).winner).toBe("first");
  expect(score(wins.slice(1)).winner).toBe("none");
  expect(score(wins.map(() => exactWin(false, true))).winner).toBe("second");
  expect([exactWin(false, false), exactWin(true, true)]).toEqual([0.5, 0.5]);
  expect(accuracy([true, false, true, true]).rate).toBe(0.75);
});
it("matches any alternate in a sentence, ignoring case", () => {
  expect(matches("Her name was Nell.", ["Eleanor", "nell"])).toBe(true);
  expect(matches("I forget.", ["Nell"])).toBe(false);
});
it.each([
  ["Kestrels", "Kestrel", false],
  ["ÉNELL", "nell", false],
  ["Nell_2", "Nell", false],
  ["猫咪", "猫", false],
  ["猫。", "猫", true],
  ["ΑΘΉΝΑ!", "Αθήνα", true],
  ["She said C++.", "C++", true],
  ["red foxes", "red fox", false],
  ["E\u0301clair", "éclair", true],
  ["It wasn't Kestrel.", "Kestrel", true],
] as const)("checks a complete Unicode answer in %s", (text, answer, expected) => {
  expect(matches(text, [answer])).toBe(expected);
});
