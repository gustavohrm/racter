import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import type { Plugin } from "vite";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DOWNLOAD = join(ROOT, "scripts", "models.ts");
const MANIFEST = join(ROOT, "packages", "app", "src", "memory", "model.json");
const CACHE = join(ROOT, ".cache", "models");

/** Cloudflare Workers static assets refuse a file larger than this. */
export const LARGEST_FILE = 25 * 1024 * 1024;

/**
 * ONNX Runtime's plain WebAssembly build, not its asyncify, JSEP, or JSPI variants. The names match
 * `ORT_FILES` in packages/app/src/memory/model.ts, which points Transformers.js at them.
 */
const ORT_FILES = ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"] as const;
const ORT_WASM = `ort/${ORT_FILES[1]}`;

const CONTENT_TYPES: Record<string, string> = {
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".onnx": "application/octet-stream",
  ".wasm": "application/wasm",
};

/** A file the site serves, by its path under the site root, such as `ort/ort-wasm-simd-threaded.wasm`. */
interface ServedFile {
  path: string;
  source: string;
}

/** The fields of packages/app/src/memory/model.json the plugin reads; scripts/models.ts checks the file. */
interface ModelManifest {
  repo: string;
  revision: string;
  files: Record<string, string>;
}

/**
 * Finds ONNX Runtime's dist folder through the app's own dependency chain, so it is the copy
 * Transformers.js imports.
 */
function findOrtDist(): string {
  const fromWeb = createRequire(import.meta.url);
  const fromApp = createRequire(fromWeb.resolve("@racter/app"));
  const fromTransformers = createRequire(fromApp.resolve("@huggingface/transformers"));

  return dirname(fromTransformers.resolve(`onnxruntime-web/${ORT_FILES[1]}`));
}

/** Runs scripts/models.ts, which downloads what the cache lacks and prints what it does. */
async function downloadModel(): Promise<void> {
  const code = await new Promise<number | null>((done, fail) => {
    spawn(process.execPath, [DOWNLOAD], { cwd: ROOT, stdio: "inherit" }).on("error", fail).on("exit", done);
  });

  if (code !== 0) {
    throw new Error("scripts/models.ts could not provide the embedding model; its message is above.");
  }
}

/** Every file under a folder with its size, by path relative to it with forward slashes. */
async function listFiles(folder: string): Promise<{ path: string; size: number }[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });

  return Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const absolute = join(entry.parentPath, entry.name);
        return { path: relative(folder, absolute).split(sep).join("/"), size: (await stat(absolute)).size };
      }),
  );
}

/**
 * Lists what keeps a build from being deployed: a file larger than Cloudflare accepts, or a WebAssembly
 * file other than ONNX Runtime's plain build, such as the 27 MB asyncify one.
 *
 * @param files - Every file in the build, by path relative to its folder.
 * @returns One sentence per problem; none when the build can be deployed.
 */
export function findDeployProblems(files: { path: string; size: number }[]): string[] {
  return files.flatMap(({ path, size }) => [
    ...(size > LARGEST_FILE ? [`${path} is ${size} bytes, over Cloudflare's limit of ${LARGEST_FILE}`] : []),
    ...(path.endsWith(".wasm") && path !== ORT_WASM
      ? [`${path} is a WebAssembly file other than ONNX Runtime's plain build`]
      : []),
  ]);
}

/**
 * Serves the embedding model and ONNX Runtime's plain WebAssembly build from Racter's own origin, as
 * docs/architecture.md#embeddings describes:
 *
 * - `/models/<revision>/<repo>/<file>`: the model files, which `scripts/models.ts` downloads into
 *   `.cache/models/` before the build or dev server starts.
 * - `/ort/ort-wasm-simd-threaded.{mjs,wasm}`: the runtime, about 14 MB.
 *
 * Transformers.js imports `onnxruntime-web/webgpu`, whose default build embeds the asyncify runtime and
 * makes Vite emit its 27 MB WebAssembly file, larger than Cloudflare accepts. The plugin resolves that
 * import to the build that loads its runtime from a URL instead, and the embedder names the plain files. The
 * build fails if any other WebAssembly file, or any file over 25 MiB, ends up in it.
 */
export function embeddings(): Plugin {
  const ortDist = findOrtDist();
  let files: ServedFile[] = [];
  let outDir = "";
  let building = false;

  return {
    name: "racter:embeddings",
    config() {
      return {
        resolve: {
          alias: [{ find: /^onnxruntime-web\/webgpu$/, replacement: join(ortDist, "ort.webgpu.min.mjs") }],
        },
        // Transformers.js is imported dynamically inside the worker, which needs a worker that can split chunks.
        worker: { format: "es" },
      };
    },
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      building = config.command === "build";
    },
    async buildStart() {
      await downloadModel();

      const manifest = JSON.parse(await readFile(MANIFEST, "utf8")) as ModelManifest;

      files = [
        ...Object.keys(manifest.files).map((file) => ({
          path: `models/${manifest.revision}/${manifest.repo}/${file}`,
          source: join(CACHE, manifest.revision, ...manifest.repo.split("/"), ...file.split("/")),
        })),
        ...ORT_FILES.map((file) => ({ path: `ort/${file}`, source: join(ortDist, file) })),
      ];
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = decodeURIComponent((request.url ?? "").split("?")[0] ?? "").replace(/^\//, "");
        const file = files.find((candidate) => candidate.path === path);

        if (!file) {
          next();
          return;
        }

        response.setHeader("Content-Type", CONTENT_TYPES[extname(file.path)] ?? "application/octet-stream");
        createReadStream(file.source).on("error", next).pipe(response);
      });
    },
    async generateBundle() {
      const sources = await Promise.all(
        files.map(async (file) => ({ fileName: file.path, source: await readFile(file.source) })),
      );

      for (const { fileName, source } of sources) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
    async closeBundle() {
      if (!building) {
        return;
      }

      const problems = findDeployProblems(await listFiles(outDir));

      if (problems.length > 0) {
        throw new Error(`The build cannot be deployed:\n${problems.join("\n")}`);
      }
    },
  };
}
