import type { ModelLocation } from "./transformers";
import { EmbedderError, type Embedder } from "./types";

/*
 * The messages between createWorkerEmbedder and the embedding worker. Each request has an id its reply repeats,
 * so replies can arrive in any order and an aborted request's late reply is dropped.
 */

export type EmbedderRequest =
  | { type: "configure"; location: ModelLocation }
  | { type: "embed"; id: number; texts: readonly string[] }
  | { type: "abort"; id: number };

export type EmbedderReply =
  | { type: "vectors"; id: number; vectors: Float32Array[] }
  /** `detail` is the underlying error's message, for debugging; it never holds the texts. */
  | { type: "failed"; id: number; detail: string };

/** The worker's side of the channel: its global scope in a browser, or a stand-in in tests. */
export interface EmbedderPort {
  addEventListener(type: "message", listener: (event: MessageEvent<EmbedderRequest>) => void): void;
  postMessage(message: EmbedderReply, transfer: Transferable[]): void;
}

function describeFailure(error: unknown): string {
  const cause = error instanceof EmbedderError ? error.cause : error;
  return cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
}

/**
 * Answers embedding requests arriving on `port` with an embedder built from the first `configure` message.
 *
 * @param port - Where requests arrive and replies go.
 * @param create - Builds the embedder that does the work, such as `createTransformersEmbedder`.
 */
export function serveEmbedder(port: EmbedderPort, create: (location: ModelLocation) => Embedder): void {
  let embedder: Embedder | undefined;
  const running = new Map<number, AbortController>();

  async function embed(id: number, texts: readonly string[]): Promise<void> {
    const controller = new AbortController();
    running.set(id, controller);
    try {
      if (!embedder) {
        throw new Error("The worker received a request before its configuration");
      }
      const vectors = await embedder.embed(texts, controller.signal);
      // Each buffer once: transferring the same one twice throws.
      port.postMessage({ type: "vectors", id, vectors }, [...new Set(vectors.map((vector) => vector.buffer))]);
    } catch (error) {
      // The caller already rejected an aborted request, and nobody waits for its reply.
      if (!controller.signal.aborted) {
        port.postMessage({ type: "failed", id, detail: describeFailure(error) }, []);
      }
    } finally {
      running.delete(id);
    }
  }

  port.addEventListener("message", ({ data: request }) => {
    switch (request.type) {
      case "configure":
        embedder = create(request.location);
        break;
      case "abort":
        running.get(request.id)?.abort();
        break;
      case "embed":
        void embed(request.id, request.texts);
        break;
    }
  });
}
