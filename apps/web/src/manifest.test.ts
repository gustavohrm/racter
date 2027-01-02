import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const page = read("index.html").toString();
const href = (rel: string) => new RegExp(`<link rel="${rel}" href="([^"]+)"`).exec(page)?.[1] ?? "";
const manifest = JSON.parse(read(`public${href("manifest")}`).toString()) as Record<string, unknown> & {
  icons: { src: string; sizes: string; type: string; purpose: string }[];
};

/** The width and height a PNG file declares. */
function sizeOf(path: string): string {
  const file = read(`public${path}`);
  expect(file.toString("latin1", 1, 4)).toBe("PNG");
  return `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`;
}

describe("installing", () => {
  it("opens Racter on its own, from any page of the site", () => {
    expect(manifest).toMatchObject({ name: "Racter", id: "/", start_url: "/", scope: "/", display: "standalone" });
  });

  it("offers the sizes Chromium asks for, and one that Android may crop", () => {
    expect(manifest.icons.map(({ sizes, purpose }) => `${sizes} ${purpose}`)).toEqual([
      "192x192 any",
      "512x512 any",
      "512x512 maskable",
    ]);
  });

  it("names icons that exist, in the sizes it says", () => {
    expect(manifest.icons.map(({ src }) => sizeOf(src))).toEqual(manifest.icons.map(({ sizes }) => sizes));
    expect(manifest.icons.every(({ type }) => type === "image/png")).toBe(true);
  });

  it("gives the iPhone its own icon", () => {
    expect(sizeOf(href("apple-touch-icon"))).toBe("180x180");
  });
});
