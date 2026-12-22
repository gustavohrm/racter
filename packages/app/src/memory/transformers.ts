import type { FeatureExtractionPipeline, env as transformersEnv } from "@huggingface/transformers";

import { MODEL, ORT_FILES } from "./model";
import { EmbedderError, type Embedder } from "./types";

/** Where the model's files are, which the host decides. */
export interface ModelLocation {
  /**
   * The folder holding the model's files by revision, laid out as scripts/models.ts writes them: a URL path such
   * as `/models/` in a browser, or a directory such as the repository's `.cache/models` in Node.
   */
  modelPath: string;
  /**
   * The URL folder ONNX Runtime's plain WebAssembly build is served from, such as `/ort/`. Node runs ONNX Runtime
   * natively and ignores it.
   */
  wasmPath?: string;
}

/**
 * Points Transformers.js at Racter's own copy of the model and runtime, and never at Hugging Face or jsDelivr,
 * its defaults. The settings are global to the library, so every embedder in one page or process shares them.
 */
function configure(env: typeof transformersEnv, location: ModelLocation): void {
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = `${location.modelPath.replace(/[\\/]+$/, "")}/${MODEL.revision}/`;
  // The files are already on disk in Node; a copy in Transformers.js's own cache would only go stale.
  env.useFSCache = false;
  // With it on, the runtime's loader is imported from a blob: URL, which `script-src 'self'` refuses. The
  // browser's HTTP cache keeps the runtime's files instead.
  env.useWasmCache = false;
  const wasm = env.backends.onnx.wasm;
  if (wasm && location.wasmPath !== undefined) {
    const base = location.wasmPath.endsWith("/") ? location.wasmPath : `${location.wasmPath}/`;
    // Naming both files picks the plain build over the asyncify one Transformers.js would choose.
    wasm.wasmPaths = { mjs: `${base}${ORT_FILES.mjs}`, wasm: `${base}${ORT_FILES.wasm}` };
    // Threads need cross-origin isolation, which the page does not have; saying so skips ONNX Runtime's warning.
    wasm.numThreads = 1;
  }
}

/** Rejects with the signal's reason as soon as it aborts, whether or not `work` has settled. */
async function abortable<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) {
    return await work;
  }
  signal.throwIfAborted();
  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([work, aborted]);
  } finally {
    signal.removeEventListener("abort", onAbort!);
  }
}

/**
 * Computes one text's vector. Texts go through the model one at a time: the 8-bit model scales its numbers to the
 * whole batch, so a text batched with others came out at a cosine of 0.990 to the same text alone, enough to
 * reorder close matches. Alone, the same text gives the same vector every time.
 */
async function run(extractor: FeatureExtractionPipeline, text: string): Promise<Float32Array> {
  const output = await extractor([text], { pooling: "mean", normalize: true });
  const [count, dimensions] = output.dims;
  if (count !== 1 || dimensions !== MODEL.dimensions || !(output.data instanceof Float32Array)) {
    throw new Error(`The model returned a tensor of shape [${output.dims.join(", ")}]`);
  }
  return output.data;
}

/**
 * Creates an embedder that runs the model in the calling thread: in Node, for the evaluation, and inside the
 * browser's embedding worker. The model loads on the first request with any text.
 *
 * @remarks
 * A model that fails to load is not loaded again: that request and every later one reject with
 * {@link EmbedderError}. The location is applied when the model loads, and is global to Transformers.js, so two
 * embedders with different locations must not load at the same time.
 *
 * @param location - Where the model's files, and in a browser the runtime's, are served from.
 */
export function createTransformersEmbedder(location: ModelLocation): Embedder {
  let loading: Promise<FeatureExtractionPipeline> | undefined;
  const load = async (): Promise<FeatureExtractionPipeline> => {
    try {
      // Imported on first use: the library has side effects, so a static import would put all of it in every
      // bundle that names this factory, such as the page's, which only ever starts the worker.
      const { env, pipeline } = await import("@huggingface/transformers");
      configure(env, location);
      return await pipeline("feature-extraction", MODEL.repo, { dtype: "q8" });
    } catch (cause) {
      throw new EmbedderError({ cause });
    }
  };

  return {
    model: MODEL.name,
    dimensions: MODEL.dimensions,
    async embed(texts, signal) {
      signal?.throwIfAborted();
      if (texts.length === 0) {
        return [];
      }
      try {
        const extractor = await abortable((loading ??= load()), signal);
        const vectors: Float32Array[] = [];
        for (const text of texts) {
          // One text at a time, as `run` explains; an abort stops the list between two texts.
          // oxlint-disable-next-line no-await-in-loop
          vectors.push(await abortable(run(extractor, text), signal));
        }
        return vectors;
      } catch (error) {
        if ((signal?.aborted && error === signal.reason) || error instanceof EmbedderError) {
          throw error;
        }
        throw new EmbedderError({ cause: error });
      }
    },
  };
}
