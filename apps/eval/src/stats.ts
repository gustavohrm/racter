import type { Probe } from "./data.ts";

const Z_95 = 1.959963984540054;

export function score(points: readonly number[]) {
  if (!points.length) {
    throw new RangeError("No results to score.");
  }
  const n = points.length;
  const rate = points.reduce((sum, point) => sum + point, 0) / n;
  const z2 = Z_95 ** 2;
  const center = (n * rate + z2 / 2) / (n + z2);
  const margin = (Z_95 * Math.sqrt(n * rate * (1 - rate) + z2 / 4)) / (n + z2);
  const low = Math.max(0, center - margin);
  const high = Math.min(1, center + margin);
  return { n, rate, low, high, winner: low > 0.5 ? "first" : high < 0.5 ? "second" : "none" };
}
export function accuracy(results: readonly boolean[]) {
  return score(results.map(Number));
}
export function exactWin(first: boolean, second: boolean): number {
  return first === second ? 0.5 : Number(first);
}

/** Whether a reply passes a probe's exact check, or `undefined` for a probe only the judge can score. */
export function isCorrect(
  { expected, leaks, speakers }: Pick<Probe, "expected" | "leaks" | "speakers" | "checks">,
  reply: { text: string; isFiltered: boolean; speakers?: string[] },
): boolean | undefined {
  if (expected) {
    return matches(reply.text, typeof expected === "string" ? [expected] : expected);
  }
  if (leaks) {
    // A reply its provider withheld shows nothing about what the character knew.
    return !reply.isFiltered && !matches(reply.text, leaks);
  }
  return speakers && speakers.every((id, index) => reply.speakers?.[index] === id);
}

export function matches(text: string, answers: readonly string[]): boolean {
  const normalized = text.normalize();
  const word = String.raw`[\p{L}\p{M}\p{N}\p{Pc}]`;
  return answers.some((answer) => {
    const literal = answer.normalize().replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    return new RegExp(`(?<!${word})${literal}(?!${word})`, "iu").test(normalized);
  });
}
