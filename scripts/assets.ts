// Writes every generated brand file: the logos, the app icons, the favicon, and the home screen icons, all from scripts/logo.ts. Run
// `pnpm assets` after changing the logo or a brand colour; scripts/assets.test.ts fails while a committed file
// differs from what this would write. docs/guidelines/brand.md, Files, lists them.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { drawIcon, encodePng } from "./icon-png.ts";
import { MARKS, appIcon, lockup, mark, parseWordmark, toSvg } from "./logo.ts";

/** The brand colours docs/guidelines/brand.md#colours records, as their sRGB hex values. */
export const COLORS = {
  lamp: "#f1453f",
  lampDeep: "#c92324",
  ink: "#0a0a0a",
  paper: "#fafafa",
} as const;

// "dark" and "light" name the artwork's own colour: dark artwork goes on a light ground.
const VERSIONS = {
  dark: { body: COLORS.ink, cursor: COLORS.lampDeep },
  light: { body: COLORS.paper, cursor: COLORS.lamp },
  "mono-dark": { body: COLORS.ink, cursor: COLORS.ink },
  "mono-light": { body: COLORS.paper, cursor: COLORS.paper },
} as const;

/**
 * Builds every generated file.
 *
 * @param wordmarkSvg - The contents of scripts/wordmark-outlines.svg.
 * @returns The files' contents, by path from the repository root.
 */
export function generate(wordmarkSvg: string): Map<string, string> {
  const wordmark = parseWordmark(wordmarkSvg);
  const files = new Map<string, string>();
  for (const [version, ink] of Object.entries(VERSIONS)) {
    files.set(`assets/logo/logo-${version}.svg`, toSvg(lockup(wordmark, ink)));
    files.set(`assets/logo/mark-${version}.svg`, toSvg(mark(MARKS.regular, ink)));
    files.set(`assets/logo/mark-small-${version}.svg`, toSvg(mark(MARKS.small, ink)));
  }
  // Every icon is the light mark on the ink plate, the Coden family's app icon.
  const favicon = toSvg(appIcon(MARKS.small, VERSIONS.light, COLORS.ink));
  files.set("assets/icon/app-icon.svg", toSvg(appIcon(MARKS.regular, VERSIONS.light, COLORS.ink)));
  files.set("assets/icon/app-icon-small.svg", favicon);
  files.set("assets/favicon/favicon.svg", favicon);
  files.set("apps/web/src/public/favicon.svg", favicon);
  return files;
}

/**
 * The icons a home screen or a list of apps shows, by path, with what each is drawn from.
 *
 * @remarks Two fill the whole square because the system cuts the corners itself: iOS, and Android for the maskable
 * one, which keeps only a circle four fifths as wide as the icon. The mark fits inside it.
 */
export const PNG_ICONS = new Map(
  [
    { name: "icon-192.png", size: 192, corner: 224 / 1024 },
    { name: "icon-512.png", size: 512, corner: 224 / 1024 },
    { name: "icon-maskable-512.png", size: 512, corner: 0 },
    { name: "apple-touch-icon.png", size: 180, corner: 0 },
  ].map(({ name, size, corner }) => [
    `apps/web/src/public/${name}`,
    { size, corner, geometry: MARKS.regular, ink: VERSIONS.light, plate: COLORS.ink, markHeight: 640 / 1024 },
  ]),
);

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const WORDMARK = join(ROOT, "scripts", "wordmark-outlines.svg");

if (import.meta.main) {
  for (const [path, contents] of generate(readFileSync(WORDMARK, "utf8"))) {
    mkdirSync(dirname(join(ROOT, path)), { recursive: true });
    writeFileSync(join(ROOT, path), contents);
  }
  for (const [path, icon] of PNG_ICONS) {
    writeFileSync(join(ROOT, path), encodePng(drawIcon(icon), icon.size));
  }
}
