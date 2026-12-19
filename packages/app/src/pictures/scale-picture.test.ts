import { describe, expect, it } from "vitest";

import { fitWithin, PictureError, scalePicture } from "./scale-picture";

describe("fitWithin", () => {
  it("leaves an image that already fits alone", () => {
    expect(fitWithin(300, 200, 512)).toEqual({ width: 300, height: 200 });
  });

  it("scales a wide image so its width is the limit", () => {
    expect(fitWithin(2048, 1024, 512)).toEqual({ width: 512, height: 256 });
  });

  it("scales a tall image so its height is the limit", () => {
    expect(fitWithin(1000, 4000, 512)).toEqual({ width: 128, height: 512 });
  });

  it("never returns a side below one pixel", () => {
    expect(fitWithin(10_000, 3, 512).height).toBe(1);
  });
});

describe("scalePicture", () => {
  it("refuses a file that is not an image", async () => {
    const file = new File(["text"], "notes.txt", { type: "text/plain" });

    await expect(scalePicture(file)).rejects.toMatchObject({ problem: "not-an-image" });
    await expect(scalePicture(file)).rejects.toBeInstanceOf(PictureError);
  });
});
