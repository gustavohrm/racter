// Draws the app icon as a PNG, for the browsers that take no SVG when Racter is added to a home screen. The mark
// is circles and straight lines, so a point is in it or not by arithmetic, and no image library is needed.
import { crc32, deflateSync } from "node:zlib";

import { MARK_SIZE, bounds, tangent } from "./logo.ts";
import type { Ink, MarkGeometry } from "./logo.ts";

/** Each pixel is the average of this many points a side, which smooths the edges. */
const SAMPLES = 4;

interface PngIcon {
  /** The side, in pixels. */
  size: number;
  geometry: MarkGeometry;
  ink: Ink;
  plate: string;
  /** The mark's height, as a share of the side. */
  markHeight: number;
  /** The plate's corner radius, as a share of the side. Zero fills the square, for a system that cuts its own. */
  corner: number;
}

/** The icon's pixels, row by row, as red, green, blue, and alpha. */
export function drawIcon({ size, geometry, ink, plate, markHeight, corner }: PngIcon): Uint8Array {
  const { top, bottom } = bounds(geometry);
  const unit = (bottom - top) / (markHeight * size);
  const colors = { plate: parseHex(plate), body: parseHex(ink.body), cursor: parseHex(ink.cursor) };
  const inMark = markTest(geometry);
  const pixels = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const sum = [0, 0, 0];
      let covered = 0;
      for (let sample = 0; sample < SAMPLES * SAMPLES; sample++) {
        const x = column + ((sample % SAMPLES) + 0.5) / SAMPLES;
        const y = row + (Math.floor(sample / SAMPLES) + 0.5) / SAMPLES;
        if (!isInPlate(x, y, size, corner * size)) {
          continue;
        }
        const part = inMark(MARK_SIZE / 2 + (x - size / 2) * unit, (top + bottom) / 2 + (y - size / 2) * unit);
        covered++;
        colors[part ?? "plate"].forEach((value, channel) => {
          sum[channel]! += value;
        });
      }
      const at = (row * size + column) * 4;
      pixels.set(
        sum.map((value) => (covered ? Math.round(value / covered) : 0)),
        at,
      );
      pixels[at + 3] = Math.round((covered / (SAMPLES * SAMPLES)) * 255);
    }
  }
  return pixels;
}

/** Which part of the mark a point of its grid is in, if any. */
function markTest({ body, lens, cursor }: MarkGeometry): (x: number, y: number) => "body" | "cursor" | undefined {
  const centre = MARK_SIZE / 2;
  const [tx, ty] = tangent(body);
  return (x, y) => {
    // The mark is symmetric, so only its right half is worked out.
    const side = Math.abs(x - centre);
    if (Math.hypot(side, y - lens.cy) < lens.r) {
      return side < cursor.width / 2 && Math.abs(y - lens.cy) < cursor.height / 2 ? "cursor" : undefined;
    }
    const isInLobe = Math.hypot(side - body.d, y - body.cy) < body.r;
    // Under the line from the tip to where it touches the lobe, and above the line from there to the middle.
    const right = tx - centre;
    const isInPoint =
      side * (ty - body.tipY) < (y - body.tipY) * right &&
      (y <= ty || (y <= body.cy && side * (body.cy - ty) < right * (body.cy - y) + body.d * (y - ty)));
    return isInLobe || isInPoint ? "body" : undefined;
  };
}

function isInPlate(x: number, y: number, size: number, radius: number): boolean {
  const dx = Math.max(radius - x, x - (size - radius), 0);
  const dy = Math.max(radius - y, y - (size - radius), 0);
  return Math.hypot(dx, dy) <= radius;
}

function parseHex(color: string): number[] {
  return [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
}

/** Writes pixels as a PNG file, in 8-bit RGBA. */
export function encodePng(pixels: Uint8Array, size: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let row = 0; row < size; row++) {
    // The first byte of a row names its filter; 0 is none.
    rows.set(pixels.subarray(row * size * 4, (row + 1) * size * 4), row * (size * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, check]);
}
