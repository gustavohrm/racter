import { describe, expect, it, vi } from "vitest";

import { describeEmbedderContract } from "./contract";
import { createFakeEmbedder } from "./fake";
import { MODEL } from "./model";
import { EmbedderError, type Embedder } from "./types";
import { createWorkerEmbedder, type EmbedderWorker } from "./worker";
import { serveEmbedder } from "./worker-protocol";

const LOCATION = { modelPath: "/models/", wasmPath: "/ort/" };

/**
 * Stands in for the worker: messages are structured-cloned and delivered on a later task, as postMessage does,
 * and the other side runs the real serveEmbedder around `create`.
 */
function loopback(create: () => Embedder) {
  const toWorker = new EventTarget();
  const toPage = new EventTarget();
  const deliver = (target: EventTarget, message: unknown, transfer: Transferable[]) => {
    const data: unknown = structuredClone(message, { transfer });
    setTimeout(() => target.dispatchEvent(new MessageEvent("message", { data })), 0);
  };
  serveEmbedder(
    {
      addEventListener: (type, listener) => toWorker.addEventListener(type, listener as EventListener),
      postMessage: (message, transfer) => deliver(toPage, message, transfer),
    },
    create,
  );
  const worker = {
    terminated: false,
    page: toPage,
    postMessage: (message: unknown) => deliver(toWorker, message, []),
    addEventListener: (type: string, listener: (event: MessageEvent) => void) =>
      toPage.addEventListener(type, listener as EventListener),
    terminate() {
      worker.terminated = true;
    },
  };
  return worker satisfies EmbedderWorker;
}

describeEmbedderContract("Web Worker (loopback)", () => ({
  embedder: createWorkerEmbedder({
    ...LOCATION,
    createWorker: () => loopback(() => createFakeEmbedder({ dimensions: MODEL.dimensions })),
  }),
  createBroken: () =>
    createWorkerEmbedder({
      ...LOCATION,
      createWorker: () => loopback(() => createFakeEmbedder({ dimensions: MODEL.dimensions, failToLoad: true })),
    }),
}));

describe("createWorkerEmbedder", () => {
  it("starts no worker for an empty list", async () => {
    const createWorker = vi.fn(() => loopback(() => createFakeEmbedder()));
    expect(await createWorkerEmbedder({ ...LOCATION, createWorker }).embed([])).toEqual([]);
    expect(createWorker).not.toHaveBeenCalled();
  });

  it("starts one worker and passes it where the files are", async () => {
    const create = vi.fn(() => createFakeEmbedder({ dimensions: MODEL.dimensions }));
    const createWorker = vi.fn(() => loopback(create));
    const embedder = createWorkerEmbedder({ ...LOCATION, createWorker });
    await Promise.all([embedder.embed(["one"]), embedder.embed(["two"])]);
    expect(createWorker).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(LOCATION);
  });

  it("tells the worker to drop a request aborted before it ran", async () => {
    const seen: boolean[] = [];
    const embedder = createWorkerEmbedder({
      ...LOCATION,
      createWorker: () =>
        loopback(() => ({
          model: "spy",
          dimensions: 1,
          async embed(texts, signal) {
            // Wait a task, so the abort message arrives while this request is under way.
            await new Promise((resolve) => setTimeout(resolve, 0));
            seen.push(signal?.aborted ?? false);
            return texts.map(() => new Float32Array([1]));
          },
        })),
    });
    const controller = new AbortController();
    const request = embedder.embed(["dropped"], controller.signal);
    controller.abort();
    await expect(request).rejects.toBe(controller.signal.reason);
    await embedder.embed(["kept"]);
    expect(seen).toEqual([true, false]);
  });

  it("rejects every request with an EmbedderError once the worker fails", async () => {
    const worker = loopback(() => ({ model: "silent", dimensions: 1, embed: () => new Promise(() => {}) }));
    const embedder = createWorkerEmbedder({ ...LOCATION, createWorker: () => worker });
    const request = embedder.embed(["never answered"]);
    worker.page.dispatchEvent(new Event("error"));

    await expect(request).rejects.toBeInstanceOf(EmbedderError);
    await expect(embedder.embed(["later"])).rejects.toBeInstanceOf(EmbedderError);
    expect(worker.terminated).toBe(true);
  });

  it("rejects every request with an EmbedderError when the worker cannot start", async () => {
    const createWorker = vi.fn((): EmbedderWorker => {
      throw new DOMException("Refused by the content security policy", "SecurityError");
    });
    const embedder = createWorkerEmbedder({ ...LOCATION, createWorker });

    await expect(embedder.embed(["first"])).rejects.toBeInstanceOf(EmbedderError);
    await expect(embedder.embed(["second"])).rejects.toBeInstanceOf(EmbedderError);
    expect(createWorker).toHaveBeenCalledTimes(1);
  });
});
