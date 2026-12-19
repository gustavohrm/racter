// @vitest-environment node
// Under jsdom, Transformers.js would see a window, pick its browser build, and look for the WebAssembly runtime.
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

import { describeEmbedderContract } from "./contract";
import { MODEL } from "./model";
import manifest from "./model.json";
import { createTransformersEmbedder } from "./transformers";

// Workaround: src/test/setup.ts clears browser storage and the address after every test, and Node has neither.
// Remove these stand-ins once the setup skips that without a window.
vi.stubGlobal("localStorage", { clear() {} });
vi.stubGlobal("sessionStorage", { clear() {} });
vi.stubGlobal("window", { history: { replaceState() {} } });

// The files scripts/models.ts downloads. This test never downloads them: without them, it is skipped.
const CACHE = fileURLToPath(new URL("../../../../.cache/models/", import.meta.url));
const present = Object.keys(manifest.files).every((file) => existsSync(join(CACHE, MODEL.revision, MODEL.repo, file)));
const LOAD_TIMEOUT = 60_000;

describe.skipIf(!present)("the real model, which `node scripts/models.ts` downloads", () => {
  describeEmbedderContract(
    "Transformers.js",
    () => ({
      embedder: createTransformersEmbedder({ modelPath: CACHE }),
      // A folder that does not exist, so loading fails; remote models are off, so nothing is downloaded instead.
      createBroken: () => createTransformersEmbedder({ modelPath: join(tmpdir(), `racter-no-model-${randomUUID()}`) }),
    }),
    { timeout: LOAD_TIMEOUT },
  );

  it(
    "puts texts that mean the same thing closer than texts that only share words",
    async () => {
      const [query, paraphrase, sharedWords] = await createTransformersEmbedder({ modelPath: CACHE }).embed([
        "The cat slept on the mat.",
        "A kitten was napping on the rug.",
        "The stock market report mentioned the mat company.",
      ]);
      const dot = (a: Float32Array, b: Float32Array) => a.reduce((sum, value, index) => sum + value * b[index]!, 0);
      expect(dot(query!, paraphrase!)).toBeGreaterThan(dot(query!, sharedWords!));
    },
    LOAD_TIMEOUT,
  );
});
