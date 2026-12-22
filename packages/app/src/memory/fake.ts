import { EmbedderError, type Embedder } from "./types";

export interface FakeEmbedderOptions {
  /** @defaultValue 64 */
  dimensions?: number;
  /** @defaultValue `"fake-bag-of-words"` */
  model?: string;
  /** Makes every request with text reject with {@link EmbedderError}, as a model that cannot be loaded does. */
  failToLoad?: boolean;
}

const WORD = /[\p{L}\p{N}]+/gu;

// FNV-1a, 32 bits: stable across runs and engines, which is all a fake needs.
function hash(word: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < word.length; index++) {
    value = Math.imul(value ^ word.charCodeAt(index), 0x01000193);
  }
  return value >>> 0;
}

function bagOfWords(text: string, dimensions: number): Float32Array {
  const vector = new Float32Array(dimensions);
  // A text without words still gets a unit vector, the same one every time.
  const words = text.toLowerCase().match(WORD) ?? [""];
  for (const word of words) {
    const value = hash(word);
    vector[value % dimensions]! += value & 0x8000_0000 ? -1 : 1;
  }
  let norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) {
    // Words that cancel out: fall back to the empty text's vector.
    vector[hash("") % dimensions] = 1;
    norm = 1;
  }
  return vector.map((value) => value / norm);
}

/**
 * Creates a deterministic embedder for tests, with no model: each word sets one number of the vector, so texts
 * that share words are close, and texts that only mean the same thing are not.
 *
 * @param options - The dimension, the model name, and whether to act as a model that cannot be loaded.
 */
export function createFakeEmbedder(options: FakeEmbedderOptions = {}): Embedder {
  const { dimensions = 64, model = "fake-bag-of-words", failToLoad = false } = options;
  return {
    model,
    dimensions,
    async embed(texts, signal) {
      signal?.throwIfAborted();
      if (texts.length === 0) {
        return [];
      }
      // A real model answers later, so a caller can abort a request that is under way.
      await Promise.resolve();
      signal?.throwIfAborted();
      if (failToLoad) {
        throw new EmbedderError({ cause: new Error("The fake embedder was built to fail") });
      }
      return texts.map((text) => bagOfWords(text, dimensions));
    },
  };
}
