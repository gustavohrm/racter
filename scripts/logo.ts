// The geometry of Racter's logo: the planchette mark, the wordmark lockup, and the app icon. Everything is
// built from circles and straight lines, so a change here is a change of numbers, not of drawing.
// `docs/guidelines/brand.md` records why it looks this way.

/** A mark's construction on its 64-unit grid, symmetric about x = 32. */
export interface MarkGeometry {
  /**
   * The body: two circles of radius `r`, `d` either side of the centre line at height `cy`, joined by tangent
   * lines to the pointer's tip at `tipY`. An upturned heart, the shape of a Ouija planchette.
   */
  body: { tipY: number; cy: number; r: number; d: number };
  /** The lens: the round window cut through the body. */
  lens: { cy: number; r: number };
  /** The cursor standing in the lens. */
  cursor: { width: number; height: number };
}

/** The grid every mark is drawn on. */
export const MARK_SIZE = 64;

/** The vertical line the mark is symmetric about. */
const CENTRE = MARK_SIZE / 2;

/**
 * The regular mark, above 24 px, and the small one, at 24 px and below, where the lens and the cursor
 * grow so they survive being a few pixels wide.
 */
export const MARKS = {
  regular: { body: { tipY: 6, cy: 38, r: 15, d: 11 }, lens: { cy: 36, r: 9 }, cursor: { width: 3, height: 12 } },
  small: { body: { tipY: 5, cy: 38, r: 16, d: 11 }, lens: { cy: 35, r: 10.5 }, cursor: { width: 5, height: 13 } },
} as const satisfies Record<string, MarkGeometry>;

/** Rounds to three decimals, so the files carry no floating-point noise. */
export const round = (value: number): number => Math.round(value * 1000) / 1000;

/** A circle as a closed path of two arcs, so it can be cut out of another shape with `evenodd`. */
function circlePath(cx: number, cy: number, r: number): string {
  return `M${round(cx - r)} ${round(cy)}A${r} ${r} 0 1 0 ${round(cx + r)} ${round(cy)}A${r} ${r} 0 1 0 ${round(cx - r)} ${round(cy)}Z`;
}

/** Where the line from the tip touches the right lobe, on its outer side. The left one mirrors it. */
export function tangent(body: MarkGeometry["body"]): [number, number] {
  const cx = CENTRE + body.d;
  const vx = CENTRE - cx;
  const vy = body.tipY - body.cy;
  const toward = Math.atan2(vy, vx);
  const spread = Math.acos(body.r / Math.hypot(vx, vy));
  // Of the two tangents from the tip, the outer one is the one further right.
  const points = [toward + spread, toward - spread].map((t) => [
    cx + body.r * Math.cos(t),
    body.cy + body.r * Math.sin(t),
  ]);
  return points[0]![0]! > points[1]![0]! ? (points[0] as [number, number]) : (points[1] as [number, number]);
}

/** The mark's box on its grid. */
export function bounds(geometry: MarkGeometry): { left: number; top: number; right: number; bottom: number } {
  const { body } = geometry;
  return { left: CENTRE - body.d - body.r, top: body.tipY, right: CENTRE + body.d + body.r, bottom: body.cy + body.r };
}

/** The planchette's body with its lens cut out, to be filled with `fill-rule="evenodd"`. */
export function bodyPath(geometry: MarkGeometry): string {
  const { body, lens } = geometry;
  const [x, y] = tangent(body);
  const notch = body.cy + Math.sqrt(body.r * body.r - body.d * body.d);
  // The arc runs clockwise from the tangent point to the notch, around the right lobe's centre.
  const lobe = CENTRE + body.d;
  const turn =
    (Math.atan2(notch - body.cy, CENTRE - lobe) - Math.atan2(y - body.cy, x - lobe) + 2 * Math.PI) % (2 * Math.PI);
  const large = turn > Math.PI ? 1 : 0;
  const outline =
    `M${CENTRE} ${body.tipY}L${round(x)} ${round(y)}` +
    `A${body.r} ${body.r} 0 ${large} 1 ${CENTRE} ${round(notch)}` +
    `A${body.r} ${body.r} 0 ${large} 1 ${round(2 * CENTRE - x)} ${round(y)}Z`;
  return outline + circlePath(CENTRE, lens.cy, lens.r);
}

/** The cursor, centred in the lens. */
export function cursorPath(geometry: MarkGeometry): string {
  const { lens, cursor } = geometry;
  const x = round(CENTRE - cursor.width / 2);
  const y = round(lens.cy - cursor.height / 2);
  return `M${x} ${y}h${cursor.width}v${cursor.height}h${-cursor.width}Z`;
}

/** The colours one version of the artwork is drawn in. */
export interface Ink {
  /** The body, and the wordmark. */
  body: string;
  /** The cursor. */
  cursor: string;
}

/** Moves every coordinate of an absolute path made of M, L, Q, and Z commands. */
export function translatePath(d: string, dx: number, dy: number): string {
  return d.replace(/([MLQ])([^MLQZ]+)/g, (_, command: string, args: string) => {
    const numbers = args
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const moved = numbers.map((n, i) => round(i % 2 === 0 ? n + dx : n + dy));
    return command + moved.join(" ");
  });
}

/** The outlined wordmark: its path, and its box in the font's units, with the baseline at y = 0. */
export interface Wordmark {
  d: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Reads the outlined wordmark the branding skill's outline script writes. */
export function parseWordmark(svg: string): Wordmark {
  const box = /viewBox="([^"]+)"/.exec(svg)?.[1]?.split(" ").map(Number);
  const paths = [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]!.replace(/\s+/g, " ").trim());
  if (!box || box.length !== 4 || paths.length === 0) {
    throw new Error("The wordmark outline has no viewBox or no path.");
  }
  const d = paths.join("");
  if (/[^MLQZ\d\s.,-]/.test(d)) {
    throw new Error("The wordmark outline must use only absolute M, L, Q, and Z commands.");
  }
  const [x, y, width, height] = box as [number, number, number, number];
  return { d, x, y, width, height };
}

/** An SVG document's parts, before they are written out. */
export interface Artwork {
  width: number;
  height: number;
  body: string;
}

/** Writes artwork as an SVG file: solid fills only, a `viewBox`, and no fixed size. */
export function toSvg(artwork: Artwork): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${artwork.width} ${artwork.height}">${artwork.body}</svg>\n`;
}

/** The mark alone, on its 64-unit grid. */
export function mark(geometry: MarkGeometry, ink: Ink): Artwork {
  return {
    width: MARK_SIZE,
    height: MARK_SIZE,
    body: `<path fill="${ink.body}" fill-rule="evenodd" d="${bodyPath(geometry)}"/><path fill="${ink.cursor}" d="${cursorPath(geometry)}"/>`,
  };
}

/**
 * The mark beside the wordmark. The mark stands 1.2 cap heights tall, centred on the capitals, with half a
 * cap height between its widest point and the R.
 */
export function lockup(wordmark: Wordmark, ink: Ink): Artwork {
  const capHeight = -wordmark.y;
  const geometry = MARKS.regular;
  const box = bounds(geometry);
  const markTop = box.top;
  const markLeft = box.left;
  const scale = (capHeight * 1.2) / (box.bottom - box.top);
  const markHeight = (box.bottom - box.top) * scale;
  const markWidth = (box.right - box.left) * scale;
  const gap = capHeight * 0.5;
  const height = round(markHeight);
  const baseline = round(height / 2 + capHeight / 2);
  const width = round(markWidth + gap + wordmark.width);
  // The mark is placed by rewriting its numbers rather than with a transform, so the file holds plain paths.
  const placed = (d: string) => transformArcPath(d, scale, -markLeft * scale, -markTop * scale);
  const letters = translatePath(wordmark.d, round(markWidth + gap - wordmark.x), baseline);
  return {
    width,
    height,
    body:
      `<path fill="${ink.body}" fill-rule="evenodd" d="${placed(bodyPath(geometry))}"/>` +
      `<path fill="${ink.cursor}" d="${placed(cursorPath(geometry))}"/>` +
      `<path fill="${ink.body}" d="${letters}"/>`,
  };
}

/**
 * Scales then moves a mark path, which uses M, L, A, h, v, and Z. Arc radii scale; arc flags do not move.
 */
export function transformArcPath(d: string, scale: number, dx: number, dy: number): string {
  return d.replace(/([MLAhvZ])([^MLAhvZ]*)/g, (_, command: string, args: string) => {
    const n =
      args.trim() === ""
        ? []
        : args
            .trim()
            .split(/[\s,]+/)
            .map(Number);
    switch (command) {
      case "M":
      case "L":
        return command + `${round(n[0]! * scale + dx)} ${round(n[1]! * scale + dy)}`;
      case "A":
        return (
          command +
          `${round(n[0]! * scale)} ${round(n[1]! * scale)} ${n[2]} ${n[3]} ${n[4]} ${round(n[5]! * scale + dx)} ${round(n[6]! * scale + dy)}`
        );
      case "h":
      case "v":
        return command + round(n[0]! * scale);
      default:
        return command;
    }
  });
}

/** The app icon: the mark on a rounded ink plate, 1024 units square. */
export function appIcon(geometry: MarkGeometry, ink: Ink, plate: string): Artwork {
  const size = 1024;
  const markHeight = geometry === MARKS.small ? 760 : 640;
  const { top, bottom } = bounds(geometry);
  const scale = markHeight / (bottom - top);
  const dx = size / 2 - CENTRE * scale;
  const dy = size / 2 - ((top + bottom) / 2) * scale;
  const place = (d: string) => transformArcPath(d, scale, dx, dy);
  return {
    width: size,
    height: size,
    body:
      `<rect width="${size}" height="${size}" rx="224" fill="${plate}"/>` +
      `<path fill="${ink.body}" fill-rule="evenodd" d="${place(bodyPath(geometry))}"/>` +
      `<path fill="${ink.cursor}" d="${place(cursorPath(geometry))}"/>`,
  };
}
