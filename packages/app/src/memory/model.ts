import manifest from "./model.json";

/*
 * The embedding model, as docs/architecture.md#embeddings chooses it. model.json pins the revision of its files
 * on Hugging Face and their SHA-256 hashes, which scripts/models.ts downloads and checks at build time.
 */

/** The model every vector is computed with. */
export const MODEL = {
  /** Recorded with each vector stored; changing it computes a story's vectors again. */
  name: manifest.name,
  /** The repository the files come from, which is also the folder Transformers.js reads them from. */
  repo: manifest.repo,
  /** The commit the files were downloaded at, and the folder they are kept in. */
  revision: manifest.revision,
  dimensions: manifest.dimensions,
} as const;

/** The plain WebAssembly build of ONNX Runtime, which the build serves; its default build is over 25 MiB. */
export const ORT_FILES = { mjs: "ort-wasm-simd-threaded.mjs", wasm: "ort-wasm-simd-threaded.wasm" } as const;
