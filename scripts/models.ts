// Downloads the embedding model's files into .cache/models/, at the revision and with the SHA-256 hashes that
// packages/app/src/memory/model.json pins, as docs/architecture.md#embeddings records. The web build and dev
// server run it before they serve the files, and the evaluation reads the same folder. Run it by hand with
// `node scripts/models.ts` from the repository root.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** What packages/app/src/memory/model.json holds. */
export interface ModelManifest {
  /** The repository on Hugging Face, such as `Xenova/all-MiniLM-L6-v2`. */
  repo: string;
  /** The commit the files are downloaded at, never a branch, so an upload cannot change them. */
  revision: string;
  /** Each file the model is loaded from, by path in the repository, with its SHA-256 hash in hex. */
  files: Record<string, string>;
}

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const MANIFEST = join(ROOT, "packages", "app", "src", "memory", "model.json");
export const CACHE = join(ROOT, ".cache", "models");

const REPO = /^[\w.-]+\/[\w.-]+$/;
const REVISION = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const FILE = /^[\w.-]+(\/[\w.-]+)*$/;

/**
 * Checks a manifest read from disk.
 *
 * @param value - The parsed JSON.
 * @param source - Where it was read from, for the error message.
 * @returns The manifest.
 * @throws {Error} When a field is missing or malformed, naming it.
 */
export function parseManifest(value: unknown, source: string): ModelManifest {
  const fail = (field: string): never => {
    throw new Error(`${source}: "${field}" is missing or malformed`);
  };
  if (typeof value !== "object" || value === null) {
    return fail("(root)");
  }
  const { repo, revision, files } = value as Record<string, unknown>;
  if (typeof repo !== "string" || !REPO.test(repo)) {
    fail("repo");
  }
  if (typeof revision !== "string" || !REVISION.test(revision)) {
    fail("revision");
  }
  if (typeof files !== "object" || files === null || Object.keys(files).length === 0) {
    fail("files");
  }
  for (const [file, hash] of Object.entries(files as Record<string, unknown>)) {
    // `..` passes the pattern, and would write outside the cache.
    if (!FILE.test(file) || file.split("/").some((part) => part === "." || part === "..")) {
      fail(`files.${file}`);
    }
    if (typeof hash !== "string" || !SHA256.test(hash)) {
      fail(`files.${file}`);
    }
  }
  return value as ModelManifest;
}

/** Reads and checks the manifest at `path`. */
export async function readManifest(path = MANIFEST): Promise<ModelManifest> {
  return parseManifest(JSON.parse(await readFile(path, "utf8")), path);
}

/**
 * Where a file of the model is kept: `<cache>/<revision>/<repo>/<file>`, the layout the app reads, so a new
 * revision never reuses a file, or a browser's cached copy, from the old one.
 */
export function cachedPath(cache: string, manifest: ModelManifest, file: string): string {
  return join(cache, manifest.revision, ...manifest.repo.split("/"), ...file.split("/"));
}

function sha256(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

async function readIfPresent(path: string): Promise<Uint8Array | undefined> {
  try {
    return await readFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

export interface FetchModelOptions {
  manifest: ModelManifest;
  /** The folder the files are kept in. */
  cache: string;
  /** @defaultValue the global `fetch` */
  fetch?: typeof fetch;
  /** Reports each file downloaded. @defaultValue `console.warn`, so a build's output stays readable */
  log?: (message: string) => void;
}

/**
 * Makes sure every file the manifest names is in the cache with its hash, downloading the ones that are
 * missing or differ. A file whose download does not match its hash is deleted and fails the run.
 *
 * @returns The paths of the files downloaded, empty when every file was already there.
 * @throws {Error} When a download fails or does not match its hash, naming the file.
 */
export async function fetchModel(options: FetchModelOptions): Promise<string[]> {
  const { manifest, cache, fetch: get = fetch, log = console.warn } = options;
  const downloaded = await Promise.all(
    Object.entries(manifest.files).map(async ([file, hash]) => {
      const path = cachedPath(cache, manifest, file);
      const present = await readIfPresent(path);
      if (present && sha256(present) === hash) {
        return undefined;
      }
      const url = `https://huggingface.co/${manifest.repo}/resolve/${manifest.revision}/${file}`;
      log(present ? `Downloading ${file} again: the cached copy does not match its hash` : `Downloading ${file}`);
      const response = await get(url);
      if (!response.ok) {
        throw new Error(`Could not download ${url}: HTTP ${response.status}`);
      }
      const data = new Uint8Array(await response.arrayBuffer());
      const actual = sha256(data);
      if (actual !== hash) {
        // The stale copy, if any, goes too: nothing that fails its hash stays in the cache.
        await rm(path, { force: true });
        throw new Error(
          `${url} does not match the hash in the manifest (expected ${hash}, got ${actual}). Nothing was kept.`,
        );
      }
      await mkdir(dirname(path), { recursive: true });
      // Written beside the target and renamed, so an interrupted run never leaves part of a file behind.
      const partial = `${path}.partial`;
      await writeFile(partial, data);
      await rename(partial, path);
      return path;
    }),
  );
  return downloaded.filter((path) => path !== undefined);
}

if (import.meta.main) {
  try {
    await fetchModel({ manifest: await readManifest(), cache: CACHE });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
