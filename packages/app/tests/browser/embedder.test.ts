import transformers from "@huggingface/transformers?url";
import { describe } from "vitest";
import { server } from "vitest/browser";

import { createWorkerEmbedder, describeEmbedderContract } from "../../src/memory";
import { MODEL } from "../../src/memory/model";

// Vitest's server is not the web host, so it serves the files the host serves at /models/ and /ort/ from
// where they are on disk: the model from the cache `node scripts/models.ts` fills, and ONNX Runtime from the
// copy Transformers.js imports, which pnpm installs next to it.
const repository = new URL("../../", `file:///${server.config.root.replace(/^\//, "")}/`).pathname;
const modelPath = `/@fs${repository}.cache/models/`;
const wasmPath = new URL("../../../onnxruntime-web/dist/", new URL(transformers, location.origin)).pathname;
const present = await fetch(`${modelPath}${MODEL.revision}/${MODEL.repo}/config.json`, { method: "HEAD" }).then(
  (response) => response.ok && !response.headers.get("Content-Type")?.includes("html"),
);

describe.skipIf(!present)("the real model, which `node scripts/models.ts` downloads", () => {
  describeEmbedderContract(
    "Web Worker",
    () => ({
      embedder: createWorkerEmbedder({ modelPath, wasmPath }),
      createBroken: () => createWorkerEmbedder({ modelPath: `/missing-${crypto.randomUUID()}/`, wasmPath }),
    }),
    { timeout: 60_000 },
  );
});
