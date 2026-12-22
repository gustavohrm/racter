/*
 * The embeddings contract: how memory gets vectors to search by meaning. docs/architecture.md#embeddings
 * states its rules, and `describeEmbedderContract` in ./contract.ts tests them for every
 * implementation. Only src/memory/ touches the model.
 */

/** Turns text into vectors that are close when the texts mean similar things. */
export interface Embedder {
  /** The model's name, recorded with every vector stored, such as `all-MiniLM-L6-v2-q8`, naming its weights too, so vectors from different weights never mix. */
  readonly model: string;
  /** How many numbers each vector holds. */
  readonly dimensions: number;
  /**
   * Computes one vector per text, in the same order, each of length 1, so comparing two is a dot product.
   *
   * @returns An empty list for an empty list, without loading the model.
   * @throws {@link EmbedderError} when the model could not be loaded or run, and the signal's reason when
   * it is aborted.
   */
  embed(texts: readonly string[], signal?: AbortSignal): Promise<Float32Array[]>;
}

/** The model could not be loaded or run. */
export class EmbedderError extends Error {
  override readonly name = "EmbedderError";
  readonly code = "embedder.failed";

  constructor(options?: { cause?: unknown }) {
    super("The embedding model could not be loaded or run", options);
  }
}
