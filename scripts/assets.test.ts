import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ROOT, WORDMARK, generate } from "./assets.ts";
import { MARK_SIZE, MARKS, bodyPath, tangent, parseWordmark, translatePath } from "./logo.ts";

const files = generate(readFileSync(WORDMARK, "utf8"));

describe("generate", () => {
  it.each([...files.keys()])("matches the committed %s", (path) => {
    // Run `pnpm assets` when this fails after a change to scripts/logo.ts or scripts/assets.ts.
    expect(readFileSync(join(ROOT, path), "utf8")).toBe(files.get(path));
  });

  it.each([...files.keys()])("writes %s as solid fills, with no text, stroke, transform, or style", (path) => {
    expect(files.get(path)).not.toMatch(/<text|stroke|transform|<style/);
  });
});

describe("bodyPath", () => {
  it.each(Object.keys(MARKS) as (keyof typeof MARKS)[])("draws the %s mark symmetric about its centre line", (size) => {
    const d = bodyPath(MARKS[size]);
    const right = Number(/L(-?[\d.]+)/.exec(d)![1]);
    const left = Number(/ 0 [01] 1 (-?[\d.]+) [\d.]+Z/.exec(d)![1]);
    expect(right + left).toBeCloseTo(MARK_SIZE, 2);
  });

  it("keeps at least 1.5 units of body around the lens, so the cut never opens its edge", () => {
    for (const { body, lens } of Object.values(MARKS)) {
      for (let step = 0; step < 72; step++) {
        const angle = (step / 72) * 2 * Math.PI;
        const x = MARK_SIZE / 2 + lens.r * Math.cos(angle);
        const y = lens.cy + lens.r * Math.sin(angle);
        // Each point of the lens's edge lies well inside one of the two lobes or the point between them.
        const lobes = [-1, 1].map((side) => body.r - Math.hypot(x - (MARK_SIZE / 2 + side * body.d), y - body.cy));
        const [tx, ty] = tangent(body);
        // Distance inside the right tangent line; the left one mirrors it.
        const inside = (px: number) =>
          ((ty - body.tipY) * (px - MARK_SIZE / 2) - (tx - MARK_SIZE / 2) * (y - body.tipY)) /
          -Math.hypot(tx - MARK_SIZE / 2, ty - body.tipY);
        const point = Math.min(inside(x), inside(MARK_SIZE - x));
        const depth = Math.max(...lobes, point);
        expect(depth).toBeGreaterThanOrEqual(1.5);
      }
    }
  });
});

describe("parseWordmark", () => {
  it("refuses an outline with relative or curved commands it cannot move", () => {
    expect(() => parseWordmark('<svg viewBox="0 0 1 1"><path d="M0 0c1 1 2 2 3 3Z"/></svg>')).toThrow(/absolute/);
  });
});

describe("translatePath", () => {
  it("moves every number, including those written without a leading zero or with a trailing dot", () => {
    expect(translatePath("M.5 -.5L1. 2Z", 1, 10)).toBe("M1.5 9.5L2 12Z");
  });
});

describe("the app's inline lockup", () => {
  it("matches assets/logo/logo-dark.svg", () => {
    const committed = [...files.get("assets/logo/logo-dark.svg")!.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
    // Read from the source: the scripts project does not compile the app's TSX.
    const component = readFileSync(join(ROOT, "packages/app/src/brand/lockup.tsx"), "utf8");
    const inline = /body: "([^"]+)",\s*cursor: "([^"]+)",\s*word: "([^"]+)"/.exec(component)?.slice(1);
    expect(inline).toEqual(committed);
  });
});
