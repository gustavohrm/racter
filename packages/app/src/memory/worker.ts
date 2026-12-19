import { MODEL } from "./model";
import type { ModelLocation } from "./transformers";
import { EmbedderError, type Embedder } from "./types";
import type { EmbedderReply, EmbedderRequest } from "./worker-protocol";

/** The parts of a `Worker` the embedder uses, so a test can stand in for one. */
export interface EmbedderWorker {
  postMessage(message: EmbedderRequest): void;
  addEventListener(type: "message", listener: (event: MessageEvent<EmbedderReply>) => void): void;
  /** A worker whose script cannot load or run reports `error`; a reply that cannot be read, `messageerror`. */
  addEventListener(type: "error" | "messageerror", listener: (event: Event) => void): void;
  terminate(): void;
}

export interface WorkerEmbedderOptions extends ModelLocation {
  /** Starts the worker. @defaultValue the module worker in ./embedder.worker.ts, which Vite bundles */
  createWorker?: () => EmbedderWorker;
}

function startModuleWorker(): EmbedderWorker {
  return new Worker(new URL("./embedder.worker.ts", import.meta.url), { type: "module" });
}

interface Pending {
  resolve: (vectors: Float32Array[]) => void;
  reject: (error: unknown) => void;
}

/**
 * Creates the browser's embedder, which runs the model in a Web Worker so computing vectors never holds up typing
 * or scrolling. The worker starts, and the model loads, on the first request with any text.
 *
 * @remarks
 * A model that fails to load rejects that request and every later one with {@link EmbedderError}, as does a
 * worker that cannot start. Aborting a request rejects it at once with the signal's reason; the worker drops it
 * if it has not reached it yet.
 *
 * @param options - Where the model's and the runtime's files are served from, such as `/models/` and `/ort/`.
 */
export function createWorkerEmbedder(options: WorkerEmbedderOptions): Embedder {
  const { createWorker = startModuleWorker, ...location } = options;
  const pending = new Map<number, Pending>();
  let worker: EmbedderWorker | undefined;
  let broken: EmbedderError | undefined;
  let nextId = 0;

  function fail(event: Event): void {
    broken = new EmbedderError({ cause: event });
    for (const request of pending.values()) {
      request.reject(broken);
    }
    pending.clear();
    worker?.terminate();
  }

  function start(): EmbedderWorker {
    const started = createWorker();
    started.addEventListener("message", ({ data: reply }) => {
      const request = pending.get(reply.id);
      pending.delete(reply.id);
      if (reply.type === "vectors") {
        request?.resolve(reply.vectors);
      } else {
        request?.reject(new EmbedderError({ cause: new Error(reply.detail) }));
      }
    });
    started.addEventListener("error", fail);
    started.addEventListener("messageerror", fail);
    started.postMessage({ type: "configure", location });
    return started;
  }

  return {
    model: MODEL.name,
    dimensions: MODEL.dimensions,
    embed(texts, signal) {
      return new Promise((resolve, reject) => {
        signal?.throwIfAborted();
        if (texts.length === 0) {
          resolve([]);
          return;
        }
        if (broken) {
          throw broken;
        }
        if (!worker) {
          try {
            worker = start();
          } catch (cause) {
            // Such as a browser without module workers, or a policy that refuses the script.
            broken = new EmbedderError({ cause });
            throw broken;
          }
        }
        const running = worker;
        const id = nextId++;
        const onAbort = () => {
          pending.delete(id);
          running.postMessage({ type: "abort", id });
          reject(signal!.reason);
        };
        pending.set(id, {
          resolve: (vectors) => {
            signal?.removeEventListener("abort", onAbort);
            resolve(vectors);
          },
          reject: (error) => {
            signal?.removeEventListener("abort", onAbort);
            reject(error);
          },
        });
        signal?.addEventListener("abort", onAbort, { once: true });
        running.postMessage({ type: "embed", id, texts });
      });
    },
  };
}
