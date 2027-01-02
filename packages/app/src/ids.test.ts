import { describe, expect, it } from "vitest";

import { createIdSource } from "./ids";

function source(...times: number[]) {
  let last = 0;
  return createIdSource({
    now: () => {
      last = times.shift() ?? last;
      return last;
    },
    fillRandom: (bytes) => bytes.fill(5),
  });
}

describe("an id source", () => {
  it("makes ids that sort in the order they were made, even once the clock went back", () => {
    const ids = source(1000, 1000, 999, 2000);
    const made = [ids(), ids(), ids(), ids()];
    expect([...made].sort()).toEqual(made);
    expect(new Set(made.map((id) => id.length))).toEqual(new Set([22]));
  });

  it("makes one that sorts after the one it must follow, made by a clock ahead of this one", () => {
    const ahead = source(9000)();
    const ids = source(1000);
    const next = ids(ahead);
    expect(next > ahead).toBe(true);
    expect(next).toHaveLength(22);
    expect(ids() > next).toBe(true);
  });

  it("does not move for one it already sorts after", () => {
    const early = source(1000)();
    expect(source(9000)(early)).toBe(source(9000)());
  });

  it.each(["Z".repeat(22), "zz", "9".repeat(30), "ÿ"])("follows %j, which no source made", (other) => {
    const ids = source(1000);
    const first = ids(other);
    const second = ids(first);
    expect(first > other).toBe(true);
    expect(second > first).toBe(true);
    // Following one after another does not make them longer, or a story would end at the longest id allowed.
    expect(second.length).toBeLessThanOrEqual(first.length);
    expect(ids()).toHaveLength(22);
  });
});
