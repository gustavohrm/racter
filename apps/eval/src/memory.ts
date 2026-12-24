import { execFile } from "node:child_process";
import { lstat, readFile, readdir, rm } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { memoryDriver } from "@codenhub/store";
import { array, object, string } from "@codenhub/validation";
import { ProviderError, type ModelInfo, type ObjectRequest, type TextProvider } from "@racter/app/ai/types";
import { createIdSource } from "@racter/app/ids";
import { MemoryVersionSchema, type MemoryVersion } from "@racter/app/memory/schema";
import type { Embedder } from "@racter/app/memory/types";
import {
  createStoryEngine,
  STARTING_VALUES,
  type SimulationValues,
  type StoryEngineOptions,
} from "@racter/app/simulation";
import { createStoreStorage } from "@racter/app/storage";
import { USER, type Message } from "@racter/app/stories/schema";

import type { Probe, Transcript } from "./data.ts";
import { EvalError, hash, missing, readJson, save } from "./files.ts";

const APP_SOURCE = fileURLToPath(new URL("../../../packages/app/src/", import.meta.url));
const ENTRY = join(import.meta.dirname, "cli.ts");
const TSC = fileURLToPath(new URL("./bin/tsc", import.meta.resolve("typescript/package.json")));
const listFiles = promisify(execFile);

export async function appSourceHash(dir = APP_SOURCE, entry = ENTRY): Promise<string> {
  // Give the compiler just the CLI entry so it follows imports, re-exports and
  // literal import() calls without pulling in test roots from the project config.
  const { stdout } = await listFiles(
    process.execPath,
    [
      TSC,
      "--ignoreConfig",
      "--listFilesOnly",
      "--noEmit",
      "--noLib",
      "--module",
      "preserve",
      "--moduleResolution",
      "bundler",
      "--resolveJsonModule",
      "--allowImportingTsExtensions",
      entry,
    ],
    { cwd: dirname(entry), env: {}, windowsHide: true },
  );
  const files = stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((path) => relative(dir, path))
    .filter((name) => !isAbsolute(name) && !name.startsWith(".." + sep))
    .map((name) => name.replaceAll(sep, "/"))
    .sort();
  if (!files.length) {
    throw new EvalError("Could not resolve the app imports for the memory cache.");
  }
  return hash(await Promise.all(files.map(async (name) => [name, await readFile(join(dir, name), "utf8")])));
}

interface Identity {
  memoryHash: string;
  values: SimulationValues;
  boundedEmotions: boolean;
  model: string;
  embedder: string;
  source: string;
}
export function cacheFile(root: string, key: Identity): string {
  return join(root, ".out", "cache", hash(key) + ".json");
}

export function memoryInputs(options: StoryEngineOptions): { values: SimulationValues; boundedEmotions: boolean } {
  return {
    values: { ...STARTING_VALUES, ...options.values },
    boundedEmotions: options.steps?.boundedEmotions !== false,
  };
}

export async function cleanCache(root: string): Promise<number> {
  const out = join(root, ".out");
  const dir = join(out, "cache");
  try {
    if (!(await lstat(out)).isDirectory() || !(await lstat(dir)).isDirectory()) {
      throw new EvalError("Expected a local cache directory.");
    }
    const files = (await readdir(dir, { withFileTypes: true })).filter(
      (file) => file.isFile() && /^[a-f0-9]{64}\.json$/.test(file.name),
    );
    await Promise.all(files.map((file) => rm(join(dir, file.name), { force: true })));
    return files.length;
  } catch (error) {
    if (missing(error)) {
      return 0;
    }
    throw error;
  }
}

const STORY = "story";
export function messagesFor(transcript: Transcript): Message[] {
  const ids = createIdSource({
    now: () => 0,
    fillRandom: (bytes) => {
      bytes.fill(0);
    },
  });
  return transcript.messages.map((message, i) => ({ ...message, storyId: STORY, createdAt: i + 1, id: ids() }));
}

const Cache = object({ digest: string({ max: 64 }), versions: array(MemoryVersionSchema, { max: 100000 }) });
export async function readCache(file: string, transcript: Transcript): Promise<MemoryVersion[] | undefined> {
  try {
    const result = Cache(await readJson(file));
    if (result.ok) {
      const { digest, versions } = result.value;
      const ids = new Set(messagesFor(transcript).map((m) => m.id));
      if (
        hash([basename(file), versions]) === digest &&
        versions.every((v) => v.storyId === STORY && ids.has(v.afterMessageId))
      ) {
        return versions;
      }
    }
  } catch (error) {
    if (missing(error)) {
      return undefined;
    }
    if (!(error instanceof EvalError)) {
      throw error;
    }
  }
  await rm(file, { force: true });
  return undefined;
}

export interface Session {
  transcript: Transcript;
  model: ModelInfo;
  options: StoryEngineOptions;
  provider: TextProvider;
  embedder: Embedder;
}

async function openStory(session: Session, now: () => number) {
  const { model, options, embedder, provider, transcript } = session;
  const { cast, persona, story } = transcript;
  const storage = createStoreStorage({ driver: memoryDriver() });
  await Promise.all([...cast.map((character) => storage.characters.put(character)), storage.personas.put(persona)]);
  await storage.stories.put({
    ...story,
    id: STORY,
    cast: cast.map(({ id }) => ({ characterId: id })),
    personaId: persona.id,
    modelId: model.id,
    title: "",
    createdAt: 0,
    updatedAt: 0,
  });
  const ids = createIdSource({
    now,
    fillRandom: (bytes) => {
      bytes.fill(0);
    },
  });
  const engine = createStoryEngine({ storage, provider, embedder, options, ids, now, resolveModel: async () => model });
  return { engine, storage };
}

export async function buildMemory(session: Session, file: string): Promise<MemoryVersion[]> {
  const { engine, storage } = await openStory(session, () => 1000);
  // Reflecting as each reply arrives, as in play: every character writes the one scene they share, so a catch-up
  // over the whole story would have each read a scene the others had not reached. Versions are append-only, so
  // each afterMessageId is a snapshot boundary without duplicating the vectors.
  for (const message of messagesFor(session.transcript)) {
    /* oxlint-disable no-await-in-loop */
    await storage.messages.put(message);
    if (message.author === USER) {
      continue;
    }
    const status = await engine.catchUp(STORY);
    if (status.isEmbedderFailing || status.isMemoryBehind) {
      throw new EvalError("Cannot cache incomplete memory. Check the local embedding model.");
    }
    /* oxlint-enable no-await-in-loop */
  }
  const versions = await storage.memory.list(STORY);
  await save(file, { versions, digest: hash([basename(file), versions]) });
  return versions;
}

function probeProvider(provider: TextProvider) {
  let closed = false;
  const refused = () => {
    throw new ProviderError({ provider: provider.id, kind: "aborted" });
  };
  const wrapped: TextProvider = {
    ...provider,
    async checkKey(key, signal) {
      if (closed) {
        refused();
      }
      return provider.checkKey(key, signal);
    },
    async listModels(signal) {
      if (closed) {
        refused();
      }
      return provider.listModels(signal);
    },
    streamText(request) {
      if (closed) {
        refused();
      }
      return provider.streamText(request);
    },
    async generateObject<T>(request: ObjectRequest<T>) {
      if (closed) {
        refused();
      }
      return provider.generateObject(request);
    },
  } as TextProvider;
  return { provider: wrapped, close: () => (closed = true), isClosed: () => closed };
}

/**
 * Plays one probe on the memory saved at its point: one reply, or as many as a turns probe names speakers. A full
 * reply also returns the queries Recall wrote, as the model wrote them, so a run can show what the reply searched
 * for; the memories it found follow from them, the saved memory, and the code the run imports.
 */
export async function probeReply(session: Session & { memory: MemoryVersion[] }, probe: Probe) {
  const { cast } = session.transcript;
  const guarded = probeProvider(session.provider);
  let queries: string[] | undefined;
  let refusal: ProviderError | undefined;
  const probeSession = {
    ...session,
    provider: {
      ...guarded.provider,
      async generateObject<T>(request: ObjectRequest<T>) {
        try {
          const answer = await guarded.provider.generateObject(request);
          if (request.name === "recall") {
            queries = (answer as { queries: string[] }).queries;
          }
          return answer;
        } catch (error) {
          // The story goes on when nobody could be asked who speaks, which a budget stop must not score as a miss.
          if (request.name === "turn" && !guarded.isClosed() && isRefused(error)) {
            refusal = error;
          }
          throw error;
        }
      },
    } as TextProvider,
  };
  // Probe IDs sort after both the numbered history and every cached reflection.
  const { engine, storage } = await openStory(probeSession, () => 2000);
  const messages = messagesFor(session.transcript).slice(0, probe.point);
  for (const message of messages) {
    // Preserve story order even when a storage driver delays one write.
    // oxlint-disable-next-line no-await-in-loop
    await storage.messages.put(message);
  }
  const last = messages.at(-1)!.id;
  const snapshot = session.memory.filter((v) => v.afterMessageId <= last);
  if (snapshot.length) {
    await storage.memory.add(snapshot);
  }
  const replies: Message[] = [];
  const wanted = probe.speakers?.length ?? 1;
  try {
    for await (const event of engine.send(STORY, { text: probe.message, answerFrom: probe.to })) {
      if (event.type === "failed") {
        throw event.error;
      }
      if (event.type === "done" && event.message) {
        replies.push(event.message);
        if (replies.length === wanted) {
          guarded.close();
        }
      }
    }
  } finally {
    guarded.close();
    await engine.whenIdle(STORY);
  }
  if (refusal) {
    throw refusal;
  }
  const isFiltered = replies.some((reply) => reply.isFiltered);
  const isStopped = replies.some((reply) => reply.isStopped);
  if (!replies.length || (!isFiltered && !isStopped && !replies.some(({ text }) => text.trim()))) {
    throw new EvalError("The probe returned no reply.");
  }
  const nameOf = (id: string) => cast.find((character) => character.id === id)!.name;
  return {
    text: probe.speakers
      ? replies.map(({ author, text }) => nameOf(author) + ": " + text).join("\n\n")
      : replies[0]!.text,
    isFiltered,
    isStopped,
    ...(cast.length > 1 ? { speakers: replies.map(({ author }) => author) } : {}),
    ...(queries ? { queries } : {}),
  };
}

function isRefused(error: unknown): error is ProviderError {
  return error instanceof ProviderError && error.kind === "aborted";
}
