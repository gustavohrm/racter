import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cachedPath, fetchModel, parseManifest, readManifest, type ModelManifest } from "./models.ts";

const CONFIG = new TextEncoder().encode('{"model_type":"bert"}');
const WEIGHTS = new Uint8Array([1, 2, 3, 4]);

function sha256(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

const MANIFEST: ModelManifest = {
  repo: "Owner/model",
  revision: "0123456789abcdef0123456789abcdef01234567",
  files: { "config.json": sha256(CONFIG), "onnx/model.onnx": sha256(WEIGHTS) },
};

const BODIES: Record<string, Uint8Array> = {
  [`https://huggingface.co/Owner/model/resolve/${MANIFEST.revision}/config.json`]: CONFIG,
  [`https://huggingface.co/Owner/model/resolve/${MANIFEST.revision}/onnx/model.onnx`]: WEIGHTS,
};

function serve(bodies: Record<string, Uint8Array> = BODIES) {
  return vi.fn<typeof fetch>(async (input) => {
    const body = bodies[String(input)];
    return body ? new Response(body) : new Response(null, { status: 404 });
  });
}

let cache: string;

beforeEach(async () => {
  cache = await mkdtemp(join(tmpdir(), "racter-models-"));
});

afterEach(async () => {
  await rm(cache, { recursive: true, force: true });
});

async function place(file: string, data: Uint8Array): Promise<string> {
  const path = cachedPath(cache, MANIFEST, file);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
  return path;
}

describe("fetchModel", () => {
  it("downloads every file at the pinned revision into the cache", async () => {
    const fetch = serve();
    await fetchModel({ manifest: MANIFEST, cache, fetch, log: () => {} });

    expect(await readFile(join(cache, MANIFEST.revision, "Owner", "model", "config.json"))).toEqual(
      Buffer.from(CONFIG),
    );
    expect(await readFile(join(cache, MANIFEST.revision, "Owner", "model", "onnx", "model.onnx"))).toEqual(
      Buffer.from(WEIGHTS),
    );
  });

  it("downloads nothing when every file is already there with its hash", async () => {
    await place("config.json", CONFIG);
    await place("onnx/model.onnx", WEIGHTS);
    const fetch = serve();

    expect(await fetchModel({ manifest: MANIFEST, cache, fetch, log: () => {} })).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("downloads a cached file again when it does not match its hash", async () => {
    const path = await place("config.json", new TextEncoder().encode("stale"));
    await place("onnx/model.onnx", WEIGHTS);

    expect(await fetchModel({ manifest: MANIFEST, cache, fetch: serve(), log: () => {} })).toEqual([path]);
    expect(await readFile(path)).toEqual(Buffer.from(CONFIG));
  });

  it("fails and keeps nothing when a download does not match its hash", async () => {
    const stale = await place("config.json", new TextEncoder().encode("stale"));
    const fetch = serve({ ...BODIES, [Object.keys(BODIES)[0]!]: new TextEncoder().encode("changed upload") });

    await expect(fetchModel({ manifest: MANIFEST, cache, fetch, log: () => {} })).rejects.toThrow(
      /config\.json does not match the hash/,
    );
    await expect(readFile(stale)).rejects.toThrow(/ENOENT/);
  });

  it("fails naming the URL when a download is refused", async () => {
    // Only one file is refused: the files download together, so with both refused either could fail first.
    const config = `https://huggingface.co/Owner/model/resolve/${MANIFEST.revision}/config.json`;
    const fetch = serve({ [config]: CONFIG });
    await expect(fetchModel({ manifest: MANIFEST, cache, fetch, log: () => {} })).rejects.toThrow(
      /Owner\/model\/resolve\/0123456789abcdef0123456789abcdef01234567\/onnx\/model\.onnx: HTTP 404/,
    );
  });
});

describe("parseManifest", () => {
  it("accepts the committed manifest", async () => {
    const manifest = await readManifest();
    expect(Object.keys(manifest.files)).toContain("onnx/model_quantized.onnx");
  });

  it("refuses a branch where a commit is required", () => {
    expect(() => parseManifest({ ...MANIFEST, revision: "main" }, "model.json")).toThrow(
      'model.json: "revision" is missing or malformed',
    );
  });

  it("refuses a file path that leaves the cache", () => {
    const files = { "../outside.json": sha256(CONFIG) };
    expect(() => parseManifest({ ...MANIFEST, files }, "model.json")).toThrow(/files\.\.\.\/outside\.json/);
  });

  it("refuses a hash that is not SHA-256", () => {
    const files = { "config.json": "abc" };
    expect(() => parseManifest({ ...MANIFEST, files }, "model.json")).toThrow(/files\.config\.json/);
  });
});
