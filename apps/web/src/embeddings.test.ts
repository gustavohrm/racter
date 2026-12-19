import { describe, expect, it } from "vitest";

import { findDeployProblems, LARGEST_FILE } from "../vite/embeddings.ts";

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
