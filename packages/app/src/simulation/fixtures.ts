import { memoryDriver } from "@codenhub/store";

import { createScriptedProvider, type ScriptedObjectReply, type ScriptedStreamReply } from "../ai/scripted";
import {
  ProviderError,
  type ModelInfo,
  type ObjectRequest,
  type PromptMessage,
  type TextProvider,
  type TextRequest,
} from "../ai/types";
import { createFakeEmbedder } from "../memory/fake";
import type { MemoryVersion } from "../memory/schema";
import type { Embedder } from "../memory/types";
import { character, persona, story } from "../storage/fixtures";
import { createStoreStorage } from "../storage/store";
import type { Storage } from "../storage/types";
import { firstBranch, USER, type Character, type Message, type Story } from "../stories/schema";
import {
  createStoryEngine,
  type ReplyEvent,
  type StoryEngine,
  type StoryEngineOptions,
  type StoryLockManager,
} from "./engine";
import { createLock, type Lock } from "./lock";
import type { Appraisal, CheckAnswer, Reflection, TurnAnswer } from "./schemas";

/*
 * Test helpers for the simulation: a provider that answers each step by name, records every request in full,
 * and can hold a step until a test lets it go; and a story ready to play.
 */

export const STORY_ID = "A";
/** The branch the tests play, unless they make another. */
export const STORY = firstBranch(STORY_ID);

export const TEST_MODEL: ModelInfo = {
  id: "test/model",
  name: "Test model",
  contextLength: 16_000,
  pricing: { input: 0, output: 0 },
  supports: { tools: true, structuredOutputs: true, jsonMode: true },
};

export type StepName = "recall" | "appraisal" | "check" | "reflection" | "beliefs" | "summary" | "turn";

/** A recorded request, in full. */
export interface RecordedRequest {
  operation: "object" | "stream";
  /** The step's name for structured requests, `speak` for the streamed reply. */
  name: StepName | "speak";
  /** The model the request was sent to. */
  modelId: string;
  instructions: string;
  messages: readonly PromptMessage[];
  toolNames: readonly string[];
}

export function appraisal(overrides: Partial<Appraisal> = {}): Appraisal {
  return {
    notices: "A sail on the horizon.",
    feeling: "Uneasy.",
    wants: "To know who is coming.",
    action: "Asks who sails it.",
    relationshipChange: { trust: 0, affection: 0, tension: 0 },
    changeCause: "",
    grudges: [],
    mood: "Watchful",
    ...overrides,
  };
}

export function reflection(overrides: Partial<Reflection> = {}): Reflection {
  return {
    scene: { place: "The lighthouse", present: ["Keeper", "Sailor"], time: "Dusk", situation: "Talking" },
    episodes: [],
    facts: [],
    intentions: [],
    grudges: [],
    relationshipChange: { trust: 0, affection: 0, tension: 0 },
    changeCause: "",
    mood: "Calm",
    ...overrides,
  };
}

export function verdict(overrides: Partial<CheckAnswer> = {}): CheckAnswer {
  return { verdict: "ok", note: "", ...overrides };
}

/** A Turn that hands the story back to the user, everybody having heard. */
export function turn(overrides: Partial<TurnAnswer> = {}): TurnAnswer {
  return { heard: ["Keeper", "Mara", "Jo"], next: "Sailor", isCuttingIn: false, ...overrides };
}

const DEFAULT_ANSWERS: Record<StepName, () => unknown> = {
  recall: () => ({ queries: [] }),
  // With `others` and `directions`, which only a story that has any asks for; another leaves them out unread.
  appraisal: () => ({ ...appraisal(), others: [], directions: [] }),
  check: () => verdict(),
  reflection: () => ({ ...reflection(), others: [] }),
  beliefs: () => ({ beliefs: [] }),
  summary: () => ({ summary: "Earlier, they met at the lighthouse." }),
  turn: () => turn(),
};

/** An answer for one step: a value, or what the scripted provider takes, such as tool calls first. */
export type StepAnswer = unknown;

export interface Hold {
  /** Resolves once the held request arrives. */
  reached: Promise<void>;
  release(): void;
}

export interface StepProvider extends TextProvider {
  readonly requests: RecordedRequest[];
  /** Queues answers for a step, used in order before its default answer. */
  answer(step: StepName, ...answers: StepAnswer[]): void;
  /** Queues streamed replies, used in order before an empty one. */
  stream(...replies: ScriptedStreamReply[]): void;
  /** Holds the next request of a step until released. */
  hold(step: StepName): Hold;
  /** The names of the requests made, in order. */
  names(): string[];
}

function record(operation: RecordedRequest["operation"], name: RecordedRequest["name"], request: TextRequest) {
  return {
    operation,
    name,
    modelId: request.model.id,
    instructions: request.instructions,
    messages: request.messages.map((message) => ({ ...message })),
    toolNames: ((request as Partial<ObjectRequest<unknown>>).tools ?? []).map((tool) => tool.name),
  };
}

/** Waits for the gate, or rejects as a provider does when the request is aborted while it waits. */
async function waitUnlessAborted(gate: Promise<void>, signal: AbortSignal | undefined): Promise<void> {
  signal?.throwIfAborted();
  if (!signal) {
    return gate;
  }
  let onAbort = () => {};
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(new ProviderError({ provider: "openrouter", kind: "aborted" }));
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    await Promise.race([gate, aborted]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

/** A provider for the simulation's tests that routes each structured request by its step's name. */
export function createStepProvider(model: ModelInfo = TEST_MODEL): StepProvider {
  const answers = new Map<string, StepAnswer[]>();
  const holds = new Map<string, { gate: Promise<void>; arrive: () => void }[]>();
  const queuedStreams: ScriptedStreamReply[] = [];
  const requests: RecordedRequest[] = [];
  const provider: StepProvider = {
    id: "openrouter",
    requests,
    answer(step, ...queued) {
      answers.set(step, [...(answers.get(step) ?? []), ...queued]);
    },
    stream(...replies) {
      queuedStreams.push(...replies);
    },
    hold(step) {
      let arrive!: () => void;
      let release!: () => void;
      const reached = new Promise<void>((resolve) => {
        arrive = resolve;
      });
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      holds.set(step, [...(holds.get(step) ?? []), { gate, arrive }]);
      return { reached, release };
    },
    names() {
      return requests.map(({ name }) => name);
    },
    listModels: async () => [model],
    checkKey: async () => ({ valid: true }),
    streamText(request) {
      requests.push(record("stream", "speak", request));
      const reply = queuedStreams.shift() ?? { chunks: ["Hm."] };
      return createScriptedProvider({ models: [model], streamReplies: [reply] }).streamText(request);
    },
    async generateObject<T>(request: ObjectRequest<T>): Promise<T> {
      const name = request.name as StepName;
      requests.push(record("object", name, request));
      const hold = holds.get(name)?.shift();
      if (hold) {
        hold.arrive();
        await waitUnlessAborted(hold.gate, request.signal);
      }
      const queue = answers.get(name) ?? [];
      const next = queue.length > 0 ? queue.shift() : DEFAULT_ANSWERS[name]?.();
      const reply: StepAnswer | ScriptedObjectReply = next;
      return createScriptedProvider({ models: [model], objectReplies: [reply, reply] }).generateObject(request);
    },
  };
  return provider;
}

/** Ids that sort in the order they were made, as the system's do. */
export function createCountingIds(prefix = "") {
  let count = 0;
  return (after = "") => {
    count = Math.max(count, Number(after.slice(prefix.length)) || 0) + 1;
    return `${prefix}${String(count).padStart(6, "0")}`;
  };
}

export interface FakeLockManager extends StoryLockManager {
  /** The name of every lock requested, in order. */
  readonly names: string[];
}

/** A stand-in for `navigator.locks` that several engines share, as the tabs of one browser do. */
export function createFakeLockManager(): FakeLockManager {
  const locks = new Map<string, Lock>();
  const names: string[] = [];
  return {
    names,
    async request(name, options, callback) {
      names.push(name);
      let lock = locks.get(name);
      if (!lock) {
        lock = createLock();
        locks.set(name, lock);
      }
      const release = await lock.acquire(options.signal, options.mode);
      try {
        return await callback();
      } finally {
        release();
      }
    },
  };
}

/** Another tab of the app: its own engine and provider, over the same storage and locks. */
export interface Tab {
  engine: StoryEngine;
  provider: StepProvider;
}

export interface Playground {
  engine: StoryEngine;
  storage: Storage;
  locks: FakeLockManager | null;
  provider: StepProvider;
  embedder: Embedder;
  ids: () => string;
  /** Saves messages as they are, alternating the user and the character from `first`. */
  seed(texts: readonly string[], first?: "user" | "character"): Promise<Message[]>;
  /** Saves memory versions as they are. */
  seedMemory(versions: readonly MemoryVersion[]): Promise<void>;
  /** Opens another tab on the story, reading and writing through `storage` when given, such as a wrapped one. */
  openTab(overrides?: { storage?: Storage }): Tab;
}

export interface PlaygroundOptions {
  options?: StoryEngineOptions;
  embedder?: Embedder;
  model?: ModelInfo;
  /** `null` gives the engine none, so it falls back to `navigator.locks`, or to none. */
  locks?: FakeLockManager | null;
  /** Characters who share the story with the Keeper, as {@link mara} and {@link jo} do. */
  others?: readonly Character[];
  story?: Partial<Story>;
}

export const mara = () => character({ id: "M", name: "Mara" });
export const jo = () => character({ id: "J", name: "Jo" });

/** A story with a character and a persona, an engine to play it, and no messages. */
export async function createPlayground(settings: PlaygroundOptions = {}): Promise<Playground> {
  const storage = createStoreStorage({ driver: memoryDriver() });
  await storage.characters.put(character());
  await storage.personas.put(persona());
  const others = settings.others ?? [];
  await Promise.all(others.map((other) => storage.characters.put(other)));
  const cast = ["C", ...others.map(({ id }) => id)].map((characterId) => ({ characterId }));
  await storage.stories.put(story({ id: STORY_ID, cast, ...settings.story }));
  const provider = createStepProvider(settings.model);
  const embedder = settings.embedder ?? createFakeEmbedder();
  const ids = createCountingIds();
  const locks = settings.locks === undefined ? createFakeLockManager() : settings.locks;
  let clock = 10;
  const createEngine = (tabStorage: Storage, tabProvider: StepProvider) =>
    createStoryEngine({
      storage: tabStorage,
      provider: tabProvider,
      embedder,
      ids,
      now: () => ++clock,
      options: settings.options,
      locks: locks ?? undefined,
    });
  return {
    engine: createEngine(storage, provider),
    storage,
    locks,
    provider,
    embedder,
    ids,
    openTab(overrides = {}) {
      const tabProvider = createStepProvider(settings.model);
      return { engine: createEngine(overrides.storage ?? storage, tabProvider), provider: tabProvider };
    },
    async seed(texts, first = "user") {
      const messages = texts.map((text, index): Message => {
        const isUser = (index % 2 === 0) === (first === "user");
        return {
          id: ids(),
          storyId: STORY_ID,
          author: isUser ? USER : "C",
          heardBy: [...(isUser ? ["C"] : []), ...others.map(({ id: other }) => other)],
          text,
          createdAt: ++clock,
        };
      });
      for (const message of messages) {
        // Saved in order, as a story is written.
        // oxlint-disable-next-line no-await-in-loop
        await storage.messages.put(message);
      }
      return messages;
    },
    async seedMemory(versions) {
      await storage.memory.add(versions);
    },
  };
}

/** Reads a reply's events to the end. */
export async function collect(events: AsyncIterable<ReplyEvent>): Promise<ReplyEvent[]> {
  const read: ReplyEvent[] = [];
  for await (const event of events) {
    read.push(event);
  }
  return read;
}

/** The event that ended a reply. */
export function lastEvent(events: readonly ReplyEvent[]): ReplyEvent {
  return events.at(-1)!;
}
