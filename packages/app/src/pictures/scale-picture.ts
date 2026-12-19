/** The longer side a stored picture may have, in pixels, as docs/specs/stories.md#what-is-stored says. */
export const MAX_PICTURE_SIDE = 512;
/** The longest data URL storage accepts for a picture, in characters. */
export const MAX_PICTURE_LENGTH = 1_000_000;
/** A file larger than this is refused before it is decoded, because decoding it could stall the tab. */
export const MAX_PICTURE_FILE_BYTES = 25 * 1024 * 1024;

const QUALITIES = [0.85, 0.7, 0.55, 0.4] as const;
const SHRINK = 0.75;

/** Why a file could not become a picture. */
export type PictureProblem = "not-an-image" | "too-large" | "unreadable";

export class PictureError extends Error {
  constructor(readonly problem: PictureProblem) {
    super(problem);
    this.name = "PictureError";
  }
}

/**
 * The size an image has once its longer side is at most `max`, keeping its proportions.
 *
 * @returns The same size when it already fits, and never a side below one pixel.
 */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const longer = Math.max(width, height);
  if (longer <= max) {
    return { width, height };
  }
  const scale = max / longer;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Scales an image file down in the browser and returns it as a data URL, small enough to store.
 *
 * @remarks
 * This is the one place that touches the canvas, so a test replaces this module. The result is a JPEG on a
 * white background: transparency is lost, and so is whatever the browser could not decode. When the file will
 * not fit at the first size, quality drops, then the size does, until it fits.
 *
 * @throws {@link PictureError} when the file is not an image, is too large to decode, or cannot be read.
 */
export async function scalePicture(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new PictureError("not-an-image");
  }
  if (file.size > MAX_PICTURE_FILE_BYTES) {
    throw new PictureError("too-large");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new PictureError("unreadable");
  }
  try {
    let { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_PICTURE_SIDE);
    for (;;) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) {
        throw new PictureError("unreadable");
      }
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);
      for (const quality of QUALITIES) {
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        if (dataUrl.length <= MAX_PICTURE_LENGTH) {
          return dataUrl;
        }
      }
      if (width <= 16 && height <= 16) {
        throw new PictureError("too-large");
      }
      width = Math.max(1, Math.round(width * SHRINK));
      height = Math.max(1, Math.round(height * SHRINK));
    }
  } finally {
    bitmap.close();
  }
}
