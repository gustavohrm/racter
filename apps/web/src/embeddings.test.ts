import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { build } from "vite";
import type { Plugin } from "vite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { embeddings, findDeployProblems, LARGEST_FILE } from "../vite/embeddings.ts";

describe("the checks on the embedding model's build", () => {
  it("accept ONNX Runtime's plain WebAssembly file and the model", () => {
    expect(
      findDeployProblems([
        { path: "ort/ort-wasm-simd-threaded.wasm", size: 14_264_838 },
        { path: "models/abc/Xenova/all-MiniLM-L6-v2/onnx/model_quantized.onnx", size: 22_972_370 },
      ]),
    ).toEqual([]);
  });

  it("refuse a file larger than Cloudflare accepts", () => {
    expect(findDeployProblems([{ path: "assets/big.js", size: LARGEST_FILE + 1 }])).toEqual([
      `assets/big.js is ${LARGEST_FILE + 1} bytes, over Cloudflare's limit of ${LARGEST_FILE}`,
    ]);
  });

  it("accept a file of exactly the limit", () => {
    expect(findDeployProblems([{ path: "assets/big.js", size: LARGEST_FILE }])).toEqual([]);
  });

  it("refuse any other WebAssembly file, such as the asyncify build", () => {
    expect(findDeployProblems([{ path: "assets/ort-wasm-simd-threaded.asyncify-Bx1.wasm", size: 1024 }])).toEqual([
      "assets/ort-wasm-simd-threaded.asyncify-Bx1.wasm is a WebAssembly file other than ONNX Runtime's plain build",
    ]);
  });
});

describe("building", () => {
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "racter-build-"));
    await writeFile(join(folder, "index.html"), "<!doctype html><title>A page</title>");
  });

  afterEach(async () => {
    await rm(folder, { recursive: true });
  });

  /** Builds a page with the plugin and one more, without the model, which the plugin would download first. */
  function buildWith(other: Plugin) {
    const plugins = [{ ...embeddings(), buildStart: undefined }, other];
    return build({ root: folder, configFile: false, logLevel: "silent", plugins });
  }

  it("says why a build failed, not that the files it never wrote are missing", async () => {
    const failing: Plugin = {
      name: "failing",
      transformIndexHtml() {
        throw new Error("the real cause");
      },
    };

    await expect(buildWith(failing)).rejects.toThrow("the real cause");
  });

  it("refuses a build Cloudflare would not take", async () => {
    const extra: Plugin = {
      name: "extra",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "other.wasm", source: "" });
      },
    };

    await expect(buildWith(extra)).rejects.toThrow(/cannot be deployed:\nother\.wasm/);
  });

  it("accepts one it would", async () => {
    await buildWith({ name: "nothing" });

    await expect(access(join(folder, "dist/index.html"))).resolves.toBeUndefined();
  });
});
