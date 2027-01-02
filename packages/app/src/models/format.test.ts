import { beforeAll, describe, expect, it } from "vitest";

import { i18n } from "../i18n";
import { formatCost, formatDay, formatMoment, formatSpent, priceLevel } from "./format";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
});

describe("the price level", () => {
  it.each([
    [0, 0, 0],
    [0.15, 0.6, 1],
    [0.3, 0.3, 2],
    [1.25, 10, 2],
    [3, 15, 3],
    [15, 75, 4],
  ])("of a model that costs $%d to read and $%d to write is %d", (input, output, level) => {
    expect(priceLevel({ input, output })).toBe(level);
  });

  it("weighs reading far over writing, as a reply does", () => {
    expect(priceLevel({ input: 0.1, output: 5 })).toBe(1);
    expect(priceLevel({ input: 5, output: 0.1 })).toBe(3);
  });

  it("is unknown for a model with no price of its own", () => {
    expect(priceLevel({ input: null, output: null })).toBeUndefined();
  });
});

describe("what was spent", () => {
  it.each([
    [0, "$0.00"],
    [0.004, "under $0.01"],
    [0.01, "$0.01"],
    [12.345, "$12.35"],
  ])("of $%d reads %s", (cost, text) => {
    expect(formatSpent(cost)).toBe(text);
  });
});

describe("what one reply costs", () => {
  it.each([
    [0, "$0.00"],
    [0.00432, "$0.004"],
    [0.00012, "$0.0001"],
    [0.0096, "$0.01"],
    [0.0234, "$0.02"],
    [1.2, "$1.20"],
  ])("of $%d reads %s, never as nothing when it was something", (cost, text) => {
    expect(formatCost(cost)).toBe(text);
  });
});

describe("a day", () => {
  it("of our tests is the one written down, in any time zone", () => {
    expect(formatDay("2026-12-22")).toBe("December 22, 2026");
  });

  it("of the player's has its year only when that is another year", () => {
    const now = new Date(2026, 11, 22).getTime();

    expect(formatMoment(new Date(2026, 1, 3).getTime(), now, "short")).toBe("Feb 3");
    expect(formatMoment(new Date(2025, 1, 3).getTime(), now, "long")).toBe("February 3, 2025");
  });
});
