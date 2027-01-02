import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { PNG_ICONS, ROOT, WORDMARK, generate } from "./assets.ts";
import { drawIcon } from "./icon-png.ts";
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

describe("the home screen icons", () => {
  /** The pixels of a PNG this repository wrote: one IDAT chunk, no filters. */
  function decode(png: Buffer) {
    const size = png.readUInt32BE(16);
    const rows = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
    const pixels = Buffer.concat(
      Array.from({ length: size }, (_, row) => rows.subarray(row * (size * 4 + 1) + 1, (row + 1) * (size * 4 + 1))),
    );
    return {
      size,
      pixels,
      at: (x: number, y: number) => [...pixels.subarray((y * size + x) * 4, (y * size + x) * 4 + 4)],
    };
  }

  // Pixels, not bytes: another release of Node may compress the same picture differently.
  it.each([...PNG_ICONS])("matches the committed %s", (path, icon) => {
    const committed = decode(readFileSync(join(ROOT, path)));
    expect(committed.size).toBe(icon.size);
    expect(committed.pixels.equals(drawIcon(icon))).toBe(true);
  });

  it.each([...PNG_ICONS])("draws in %s the cursor in its lens, the body, and the plate", (path, { size, corner }) => {
    const { at } = decode(readFileSync(join(ROOT, path)));
    const point = (x: number, y: number) => at(Math.floor(x * size), Math.floor(y * size));
    expect(point(0.5, 0.57)).toEqual([241, 69, 63, 255]);
    expect(point(0.58, 0.57)).toEqual([10, 10, 10, 255]);
    expect(point(0.5, 0.3)).toEqual([250, 250, 250, 255]);
    expect(point(0.25, 0.6)).toEqual([250, 250, 250, 255]);
    expect(point(0, 0)).toEqual(corner > 0 ? [0, 0, 0, 0] : [10, 10, 10, 255]);
  });

  it("keeps the whole mark of the maskable icon in the circle Android keeps", () => {
    const { size, pixels } = decode(readFileSync(join(ROOT, "apps/web/src/public/icon-maskable-512.png")));
    const outside = Array.from({ length: size * size }, (_, index) => index).filter((index) => {
      const [x, y] = [(index % size) - size / 2, Math.floor(index / size) - size / 2];
      return Math.hypot(x, y) > size * 0.4 && pixels[index * 4] !== 10;
    });
    expect(outside).toEqual([]);
  });
});
