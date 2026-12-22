import { describe, expect, it } from "vitest";

import { priceLevel } from "./format";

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
