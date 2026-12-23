import { StoreError } from "@codenhub/store";
import { formatPath } from "@codenhub/validation";

import { ProviderError, type ModelInfo, type TextProvider } from "../ai/types";
import type { IdSource } from "../ids";
import { MemoryEntrySchema, SINGLE_ENTRY_IDS, type MemoryEntry, type MemoryVersion } from "../memory/schema";
import { EmbedderError, type Embedder } from "../memory/types";
import { createUseMeter, type UseMeter } from "../models/use-meter";
import { StorageError } from "../storage/errors";
import type { Storage } from "../storage/types";
import { listListeners, USER, type Message } from "../stories/schema";
import { STARTING_VALUES, SUMMARY_RETRY_REPLIES, type SimulationValues } from "./constants";
import { SimulationError } from "./errors";
import { foldMemory, listSearchableEntries, type CurrentMemory } from "./fold";
import { abortion, createLock, type Lock, type Release } from "./lock";
import {
  runPipeline,
  type PipelineDesign,
  type PipelineEvent,
  type PipelineOutcome,
  type PipelineSettings,
  type PipelineSteps,
  type ThinkingStep,
} from "./pipeline";
import type { StoryCast } from "./prompts";
import { usableEmbedding } from "./recall";
import { embedVersions, toStoredEmbedding, workOutReflection } from "./reflect";
import { memoryAtReply, planReflectionWrites } from "./reflection-writes";
import { listReplies, listUnreflectedReplies } from "./replies";
import { createStoryStates } from "./story-states";

/** A failure a story operation reports; none carries story text. */
export type StoryFailure = ProviderError | StoreError | StorageError | EmbedderError | SimulationError;

/** What sending, retrying, or regenerating a reply reports, in order. */
export type ReplyEvent =
  /** The user's message was saved; it stays in the story whatever happens to the reply. */
  | { type: "sent"; message: Message }
  /** A step before the reply started, which the story shows as the character thinking. */
  | { type: "thinking"; step: ThinkingStep }
  /** More of the reply, as it streams. */
  | { type: "text"; text: string }
  /**
   * The reply is saved, with `isStopped` when the user stopped it, it reached the length a message keeps, or the
   * model reached the longest answer it may give, or
   * `isFiltered` when the provider's filter ended it. `message` is `undefined` when it was stopped before a word
   * was written.
   */
  | { type: "done"; message: Message | undefined; isMemoryBehind: boolean }
  /** The reply failed; the user's message is kept, and the reply can be retried. */
  | { type: "failed"; error: StoryFailure; isMemoryBehind: boolean };

/** What a story is doing, and how far its memory reaches. */
export interface StoryStatus {
  activity: "idle" | "replying" | "reflecting";
  /** Replies no reflection has caught up with yet. */
  unreflectedReplies: number;
  /** True when replies are unreflected and nothing is catching up: a reflection failed, or was never run. */
  isMemoryBehind: boolean;
  /** True when the embedder failed the last time it was used, so search runs by words alone. */
  isEmbedderFailing: boolean;
  /** True when the last summary rewrite failed, so the summary misses the messages that left the recent ones. */
  isSummaryFailing: boolean;
}

/** A change to one entry the user made by hand. */
export type MemoryCorrection =
  /** A new value; `entryId` names the entry to change, and is left out to add one. Single entries need none. */
  | { entryId?: string; entry: MemoryEntry }
  /** Removes the entry. */
  | { entryId: string; isDeleted: true };

/** A change to the story that rebuilds memory from one message on. */
export interface MessageChange {
  kind: "edit" | "delete" | "regenerate";
  messageId: string;
}

/** Selects the version of the pipeline a run plays, for the evaluation; the default is the full pipeline. */
export interface StoryEngineOptions {
  /** `baseline` is one request per reply with the memory in the prompt, the design Simulation rejects. */
  design?: PipelineDesign;
  /** Steps to turn off, for an ablation. */
  steps?: Partial<PipelineSteps>;
  /** Starting values to vary. */
  values?: Partial<SimulationValues>;
}

/** The versions docs/specs/evaluation.md#versions names, as engine options. */
export const PIPELINE_VERSIONS = {
  baseline: { design: "baseline" },
  full: {},
  "without-recall": { steps: { recall: false } },
  "without-appraise": { steps: { appraise: false } },
  "without-check": { steps: { check: false } },
  "without-tools": { steps: { tools: false } },
  "without-repeated-voice": { steps: { repeatVoice: false } },
  "without-bounded-emotions": { steps: { boundedEmotions: false } },
} as const satisfies Record<string, StoryEngineOptions>;

/** The part of the Web Locks API the engine uses, as `navigator.locks` provides it. */
export interface StoryLockManager {
  request(
    name: string,
    options: { mode: "exclusive"; signal?: AbortSignal },
    callback: () => Promise<void>,
  ): Promise<unknown>;
}

export interface StoryEngineDependencies {
  storage: Storage;
  provider: TextProvider;
  embedder: Embedder;
  ids: IdSource;
  now: () => number;
  /**
   * Finds the model a story plays on. Defaults to the provider's list, read once per engine.
   *
   * @throws {@link ProviderError} of kind `invalid-request` when the provider lists no such model.
   */
  resolveModel?: (modelId: string, signal: AbortSignal | undefined) => Promise<ModelInfo>;
  options?: StoryEngineOptions;
  /**
   * Keeps work on a story in one tab from running while another tab works on it. Defaults to `navigator.locks`;
   * without one, as in Node or an older browser, the engine keeps its own work in order alone.
   */
  locks?: StoryLockManager;
}

/**
 * Plays stories: the reply pipeline, the memory it keeps, and the rebuilding of that memory after a change.
 *
 * @remarks
 * Work on one story runs one piece at a time: a reply waits for a running reflection, and an edit, a delete,
 * or a regeneration first cancels it. Every method takes an `AbortSignal`. A reply's stream must be read to its
 * end, or ended with `return` (as `break` in a `for await` does), to let the story's next work start.
 */
export interface StoryEngine {
  /** Saves the user's message, then replies to it. */
  send(storyId: string, text: string, signal?: AbortSignal): AsyncIterable<ReplyEvent>;
  /** Replies again to the user's latest message, after a reply to it failed or was stopped before any text. */
  retry(storyId: string, signal?: AbortSignal): AsyncIterable<ReplyEvent>;
  /**
   * Replaces the latest reply with a new one, written as if the old one and its memory did not exist. The old
   * reply, and the memory written from it, are replaced only once the new reply has text: when it fails, or is
   * stopped before a word, the old one stays.
   */
  regenerate(storyId: string, signal?: AbortSignal): AsyncIterable<ReplyEvent>;
  /**
   * Changes a message's text, discards the memory written from it on, and reflects again over each reply from
   * it on, in the background.
   *
   * @throws {@link SimulationError} `simulation.not-found` when the story has no such message.
   */
  editMessage(storyId: string, messageId: string, text: string, signal?: AbortSignal): Promise<void>;
  /** Deletes a message, discards the memory written from it on, and reflects again over each reply after it. */
  deleteMessage(storyId: string, messageId: string, signal?: AbortSignal): Promise<void>;
  /** How many reflections a change would run, for the confirmation the story shows first. */
  countReflectionsAfter(storyId: string, change: MessageChange, signal?: AbortSignal): Promise<number>;
  /** The story's current memory, as every step reads it. */
  readMemory(storyId: string, signal?: AbortSignal): Promise<CurrentMemory>;
  /** The story's status, read now. */
  getStatus(storyId: string, signal?: AbortSignal): Promise<StoryStatus>;
  /**
   * Writes a correction the user made by hand, as a version with source `user`, after the latest message, or
   * before the story's first message when it has none yet, where no change to a message discards it.
   *
   * @throws {@link SimulationError} `simulation.invalid-input` for an entry storage would not keep, naming the
   * field, and `simulation.not-found` to delete an entry that does not exist.
   */
  correctMemory(storyId: string, correction: MemoryCorrection, signal?: AbortSignal): Promise<MemoryVersion>;
  /**
   * Computes the vectors of entries whose vector is missing or from another model; the story screen calls it
   * when a story opens.
   *
   * @returns How many entries got a new vector.
   * @throws {@link EmbedderError} when the model could not be loaded or run.
   */
  reembed(storyId: string, signal?: AbortSignal): Promise<number>;
  /**
   * Switches the story to another model, for its next reply and each reflection after; a reply or reflection
   * already running finishes on the model it started with. When the story was last played does not change.
   *
   * @throws {@link SimulationError} `simulation.story-missing` when the story no longer exists.
   */
  switchModel(storyId: string, modelId: string, signal?: AbortSignal): Promise<void>;
  /** Runs the reflections memory has missed, in order, now. */
  catchUp(storyId: string, signal?: AbortSignal): Promise<StoryStatus>;
  /** Resolves once the reflections running or queued for the story have finished. */
  whenIdle(storyId: string): Promise<void>;
  /**
   * Calls the listener with the story's status now and whenever it changes.
   *
   * @returns A function that stops the calls.
   */
  subscribe(storyId: string, listener: (status: StoryStatus) => void): () => void;
}

interface StoryState {
  storyId: string;
  /** Held by whatever changes the story or its memory, so they run one at a time. */
  lock: Lock;
  /**
   * Held from saving the user's message to the end of its reply, so two messages sent at once never interleave;
   * reflections need not wait for it, as they take only `lock`.
   */
  turn: Lock;
  /** Aborted to cancel every reflection running or queued, and replaced. */
  reflections: AbortController;
  /** Background catch-ups queued or running. */
  queued: number;
  /** Catch-ups running inside a reply or `catchUp`. */
  catchingUp: number;
  isReplying: boolean;
  unreflectedReplies: number;
  background: Set<Promise<void>>;
  listeners: Set<(status: StoryStatus) => void>;
  status: StoryStatus | undefined;
}

type ModelListing = { ok: true; models: ModelInfo[] } | { ok: false; error: unknown };

const MAX_MESSAGE_TEXT = 100_000;
/** Re-embedding sends this many texts per request, so the worker's memory stays bounded on a long story. */
const REEMBED_BATCH = 32;

const DEFAULT_STEPS: PipelineSteps = {
  recall: true,
  appraise: true,
  check: true,
  tools: true,
  repeatVoice: true,
  boundedEmotions: true,
};

function isStoryFailure(error: unknown): error is StoryFailure {
  return (
    error instanceof ProviderError ||
    error instanceof StoreError ||
    error instanceof StorageError ||
    error instanceof EmbedderError ||
    error instanceof SimulationError
  );
}

function isAbort(error: unknown, signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true || (error instanceof ProviderError && error.kind === "aborted");
}

/** All the engine logs of a failure: a message or a cause may carry story text, a code or a name never does. */
function failureCode(error: unknown): string {
  if (isStoryFailure(error)) {
    return error.code;
  }
  return error instanceof Error ? error.name : typeof error;
}

function isSamePrefix(read: readonly Message[], now: readonly Message[]): boolean {
  return (
    now.length >= read.length &&
    read.every((message, index) => now[index]!.id === message.id && now[index]!.text === message.text)
  );
}

/** The messages before `before`, or all of them. */
function messagesBefore(messages: Message[], before: string | undefined): Message[] {
  return before === undefined ? messages : messages.filter(({ id }) => id < before);
}

/** The memory written before `before`, or all of it. */
function memoryBefore(versions: MemoryVersion[], before: string | undefined): MemoryVersion[] {
  return before === undefined ? versions : versions.filter(({ afterMessageId }) => afterMessageId < before);
}

/** Each entry's latest version id. */
function latestVersionIds(versions: readonly MemoryVersion[]): Map<string, string> {
  const latest = new Map<string, string>();
  for (const { entryId, id } of versions) {
    const known = latest.get(entryId);
    if (known === undefined || id > known) {
      latest.set(entryId, id);
    }
  }
  return latest;
}

function checkText(text: string): string {
  if (text.length > MAX_MESSAGE_TEXT) {
    throw new SimulationError("simulation.invalid-input");
  }
  return text;
}

/** Waits for `promise`, or rejects with the signal's reason once it is aborted, leaving `promise` to run. */
async function untilAborted<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) {
    return promise;
  }
  signal.throwIfAborted();
  const aborted = abortion(signal);
  try {
    return await Promise.race([promise, aborted.promise]);
  } finally {
    aborted.dispose();
  }
}

function stopped(): ReplyEvent {
  return { type: "done", message: undefined, isMemoryBehind: false };
}

async function* failFast(error: unknown, signal: AbortSignal | undefined): AsyncGenerator<ReplyEvent> {
  if (isAbort(error, signal)) {
    yield stopped();
    return;
  }
  if (isStoryFailure(error)) {
    yield { type: "failed", error, isMemoryBehind: false };
    return;
  }
  throw error;
}

/** Holds the Web Lock `name` until the returned function is called. */
async function holdAcrossTabs(
  locks: StoryLockManager,
  name: string,
  signal: AbortSignal | undefined,
): Promise<Release> {
  let release!: Release;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let grant!: () => void;
  const granted = new Promise<void>((resolve) => {
    grant = resolve;
  });
  const request = locks.request(name, signal ? { mode: "exclusive", signal } : { mode: "exclusive" }, async () => {
    grant();
    await released;
  });
  // The request settles only once released, unless it is aborted while it waits, which rejects it.
  await Promise.race([granted, request]);
  return release;
}

/**
 * Runs a reply's work while it holds a lock; a stop while it waits ends the reply before it began.
 *
 * @yields The events of `body`.
 */
async function* whileHolding(
  acquire: () => Promise<Release>,
  signal: AbortSignal | undefined,
  body: () => AsyncGenerator<ReplyEvent>,
): AsyncGenerator<ReplyEvent> {
  let release: Release;
  try {
    release = await acquire();
  } catch (error) {
    yield* failFast(error, signal);
    return;
  }
  try {
    yield* body();
  } finally {
    release();
  }
}

/**
 * Creates the engine the story screen and the evaluation play stories through.
 *
 * @example
 * ```ts
 * const engine = createStoryEngine({ storage, provider, embedder, ids: createSystemIdSource(), now: Date.now });
 * for await (const event of engine.send(story.id, "Is the harbour safe tonight?", controller.signal)) {
 *   if (event.type === "text") showMore(event.text);
 *   if (event.type === "failed") offerRetry(event.error);
 * }
 * ```
 */
export function createStoryEngine(dependencies: StoryEngineDependencies): StoryEngine {
  const { storage, provider, embedder, ids, now } = dependencies;
  const locks = dependencies.locks ?? globalThis.navigator?.locks;
  const settings: PipelineSettings = {
    design: dependencies.options?.design ?? "pipeline",
    steps: { ...DEFAULT_STEPS, ...dependencies.options?.steps },
    values: { ...STARTING_VALUES, ...dependencies.options?.values },
  };
  const states = createStoryStates((storyId): StoryState => ({
    storyId,
    lock: createLock(),
    turn: createLock(),
    reflections: new AbortController(),
    queued: 0,
    catchingUp: 0,
    isReplying: false,
    unreflectedReplies: 0,
    background: new Set(),
    listeners: new Set(),
    status: undefined,
  }));
  /** Stories whose embedder failed the last time it was used; kept apart, as a story's state ends once idle. */
  const failingEmbedder = new Set<string>();
  /** For each story whose last summary rewrite failed, the number of the reply that reflection followed. */
  const failingSummary = new Map<string, number>();
  let models: Promise<ModelListing> | undefined;

  async function listModels(): Promise<ModelListing> {
    try {
      return { ok: true, models: await provider.listModels() };
    } catch (error) {
      return { ok: false, error };
    }
  }

  const resolveModel =
    dependencies.resolveModel ??
    (async (modelId: string, signal: AbortSignal | undefined) => {
      // The list is read once for every caller, with no caller's signal: one caller stopping would otherwise
      // fail the others waiting on it. Each stops waiting on its own signal instead.
      const listing = (models ??= listModels());
      const result = await untilAborted(listing, signal);
      if (!result.ok) {
        if (models === listing) {
          models = undefined;
        }
        throw result.error;
      }
      const model = result.models.find(({ id }) => id === modelId);
      if (!model) {
        throw new ProviderError({ provider: provider.id, kind: "invalid-request" });
      }
      return model;
    });

  function enter(storyId: string): StoryState {
    return states.enter(storyId);
  }

  /** Runs `work` while holding the story's state, so nothing else starts it afresh meanwhile. */
  async function inStory<T>(storyId: string, work: (state: StoryState) => Promise<T>): Promise<T> {
    const state = enter(storyId);
    try {
      return await work(state);
    } finally {
      states.leave(storyId);
    }
  }

  /**
   * Holds the story's state for a whole reply.
   *
   * @yields The events of `body`.
   */
  async function* inStoryReply(
    storyId: string,
    body: (state: StoryState) => AsyncGenerator<ReplyEvent>,
  ): AsyncGenerator<ReplyEvent> {
    const state = enter(storyId);
    try {
      yield* body(state);
    } finally {
      states.leave(storyId);
    }
  }

  /**
   * Takes the lock everything that changes a story or its memory holds.
   *
   * Other tabs play the same story over the same storage, which has no transactions: without a lock between
   * them, one tab's reflection or re-embed can write over what another just changed, such as memory an edit
   * discarded or a fact the user deleted. The tab's own lock keeps its work in the order it asked; the Web Lock
   * then holds the story against the other tabs for as long as the work runs.
   */
  async function holdStory(state: StoryState, signal: AbortSignal | undefined): Promise<Release> {
    const release = await state.lock.acquire(signal);
    if (!locks) {
      return release;
    }
    try {
      const releaseAcrossTabs = await holdAcrossTabs(locks, `racter:story:${state.storyId}`, signal);
      return () => {
        releaseAcrossTabs();
        release();
      };
    } catch (error) {
      release();
      throw error;
    }
  }

  async function holding<T>(state: StoryState, signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
    const release = await holdStory(state, signal);
    try {
      return await work();
    } finally {
      release();
    }
  }

  function setEmbedderFailing(state: StoryState, hasFailed: boolean) {
    if (hasFailed) {
      failingEmbedder.add(state.storyId);
    } else {
      failingEmbedder.delete(state.storyId);
    }
  }

  function describe(state: StoryState): StoryStatus {
    const isCatchingUp = state.queued > 0 || state.catchingUp > 0;
    return {
      activity: state.isReplying ? "replying" : isCatchingUp ? "reflecting" : "idle",
      unreflectedReplies: state.unreflectedReplies,
      isMemoryBehind: state.unreflectedReplies > 0 && !isCatchingUp,
      isEmbedderFailing: failingEmbedder.has(state.storyId),
      isSummaryFailing: failingSummary.has(state.storyId),
    };
  }

  /** Calls a listener; one that throws is the screen's defect, and must not stop the story's work. */
  function notify(listener: (status: StoryStatus) => void, status: StoryStatus) {
    try {
      listener(status);
    } catch (error) {
      console.error("A story status listener failed", failureCode(error));
    }
  }

  function publish(state: StoryState) {
    const status = describe(state);
    const previous = state.status;
    state.status = status;
    if (
      previous &&
      previous.activity === status.activity &&
      previous.unreflectedReplies === status.unreflectedReplies &&
      previous.isMemoryBehind === status.isMemoryBehind &&
      previous.isEmbedderFailing === status.isEmbedderFailing &&
      previous.isSummaryFailing === status.isSummaryFailing
    ) {
      return;
    }
    for (const listener of state.listeners) {
      notify(listener, status);
    }
  }

  async function countUnreflected(storyId: string): Promise<number> {
    const [messages, versions] = await Promise.all([storage.messages.list(storyId), storage.memory.list(storyId)]);
    return listUnreflectedReplies(messages, versions).length;
  }

  /** Reads how far memory reaches and tells the listeners; a failed read keeps the last count. */
  async function refresh(state: StoryState): Promise<void> {
    try {
      state.unreflectedReplies = await countUnreflected(state.storyId);
    } catch (error) {
      // The status is advisory: the operation that asked for it has already reported its own outcome, and the
      // next read tries again. Anything but a storage failure is a defect and is not hidden.
      if (!(error instanceof StoreError || error instanceof StorageError)) {
        throw error;
      }
    }
    publish(state);
  }

  async function loadCast(storyId: string): Promise<StoryCast> {
    const story = await storage.stories.get(storyId);
    if (!story) {
      throw new SimulationError("simulation.story-missing");
    }
    const [character, persona] = await Promise.all([
      storage.characters.get(story.cast[0]!.characterId),
      storage.personas.get(story.personaId),
    ]);
    if (!character || !persona) {
      throw new SimulationError("simulation.story-missing");
    }
    return { story, character, persona };
  }

  /** Marks the story played now, reading it again first, so a story deleted meanwhile is never written back. */
  async function touchStory(storyId: string) {
    const story = await storage.stories.get(storyId);
    if (!story) {
      throw new SimulationError("simulation.story-missing");
    }
    await storage.stories.put({ ...story, updatedAt: Math.max(story.updatedAt, now()) });
  }

  /** Marks the story played once a message is saved; the message stays saved whether or not this works. */
  async function touchAfterSave(storyId: string) {
    try {
      await touchStory(storyId);
    } catch (error) {
      if (!isStoryFailure(error)) {
        throw error;
      }
      console.warn("The story's last-played time was not updated", failureCode(error));
    }
  }

  /**
   * Runs the missed reflections, oldest first, while the caller holds the story's lock; with `before`, only
   * those of the replies before that message.
   *
   * @returns False when the story changed under a reflection, which then wrote nothing.
   */
  async function catchUpHeld(state: StoryState, signal: AbortSignal, before?: string): Promise<boolean> {
    const { storyId } = state;
    state.catchingUp++;
    publish(state);
    let meter: UseMeter | undefined;
    try {
      const cast = await loadCast(storyId);
      // Resolved once a reflection is to run: opening a story whose memory is not behind asks for no model list.
      let model: ModelInfo | undefined;
      const [listed, stored] = await Promise.all([storage.messages.list(storyId), storage.memory.list(storyId)]);
      let messages = messagesBefore(listed, before);
      let versions = memoryBefore(stored, before);
      for (;;) {
        const unreflected = listUnreflectedReplies(messages, versions);
        state.unreflectedReplies = unreflected.length;
        publish(state);
        const reply = unreflected[0];
        if (!reply) {
          return true;
        }
        const read = messages.slice(0, messages.indexOf(reply) + 1);
        // oxlint-disable-next-line no-await-in-loop
        model ??= await resolveModel(cast.story.modelId, signal);
        meter ??= createUseMeter({ provider, storage, ids, now }, { modelId: model.id, storyId });
        const replyNumber = listReplies(read).length;
        const failedAt = failingSummary.get(storyId);
        // Each reflection reads the memory the one before it wrote, so they run in turn.
        // oxlint-disable-next-line no-await-in-loop
        const result = await workOutReflection(
          { provider: meter.provider, embedder, ids, now },
          {
            cast,
            model,
            messages: read,
            versions: memoryAtReply(versions, reply.id),
            values: settings.values,
            isBounded: settings.steps.boundedEmotions,
            // A reply number below the failed one means replies were deleted since, so the wait is over too.
            shouldSummarise:
              failedAt === undefined || replyNumber < failedAt || replyNumber >= failedAt + SUMMARY_RETRY_REPLIES,
            signal,
          },
        );
        // oxlint-disable-next-line no-await-in-loop
        const current = messagesBefore(await storage.messages.list(storyId), before);
        if (!isSamePrefix(read, current)) {
          return false;
        }
        signal.throwIfAborted();
        const writes = planReflectionWrites({ versions, replyId: reply.id, written: result.versions, ids, now });
        for (const batch of writes) {
          // In order: the emotional state marks the reply reflected, so it is stored only once the rest is.
          // oxlint-disable-next-line no-await-in-loop
          await storage.memory.add(batch);
          versions = [...versions, ...batch];
        }
        messages = current;
        if (result.versions.some(({ embedding }) => embedding) || result.hasEmbedderFailed) {
          setEmbedderFailing(state, result.hasEmbedderFailed);
        }
        if (result.summary === "failed") {
          failingSummary.set(storyId, replyNumber);
        } else if (result.summary === "written") {
          failingSummary.delete(storyId);
        }
      }
    } finally {
      await meter?.settle("memory");
      state.catchingUp--;
      publish(state);
    }
  }

  async function runQueuedCatchUp(state: StoryState, signal: AbortSignal): Promise<void> {
    let release: Release | undefined;
    try {
      release = await holdStory(state, signal);
      await catchUpHeld(state, signal);
    } catch (error) {
      // A failed or cancelled reflection leaves memory behind, which the status reports and the next reply's
      // catch-up repairs. Anything else is a defect.
      if (!isAbort(error, signal) && !isStoryFailure(error)) {
        throw error;
      }
    } finally {
      release?.();
      state.queued--;
      await refresh(state);
    }
  }

  /** Queues a catch-up; the caller holds the story's state, which the catch-up holds too until it ends. */
  function scheduleCatchUp(state: StoryState) {
    enter(state.storyId);
    const { signal } = state.reflections;
    state.queued++;
    publish(state);
    // The job never rejects: nothing awaits it but `whenIdle`, which must still settle.
    const job = (async () => {
      try {
        await runQueuedCatchUp(state, signal);
      } catch (error) {
        console.error("A reflection failed unexpectedly", failureCode(error));
      }
    })();
    state.background.add(job);
    void (async () => {
      await job;
      state.background.delete(job);
      states.leave(state.storyId);
    })();
  }

  function cancelReflections(state: StoryState) {
    state.reflections.abort(new ProviderError({ provider: provider.id, kind: "aborted" }));
    state.reflections = new AbortController();
  }

  /**
   * Replies to the user's latest message while the caller holds the story's lock. With `replacing`, the reply is
   * written as if that reply and its memory did not exist, and takes its place once it has text.
   *
   * @yields The reply's events, ending with `done` or `failed`.
   */
  async function* replyHeld(
    state: StoryState,
    signal: AbortSignal | undefined,
    replacing?: Message,
  ): AsyncGenerator<ReplyEvent> {
    const { storyId } = state;
    const before = replacing?.id;
    state.isReplying = true;
    publish(state);
    let isMemoryBehind = false;
    let meter: UseMeter | undefined;
    try {
      const cast = await loadCast(storyId);
      const model = await resolveModel(cast.story.modelId, signal);
      meter = createUseMeter({ provider, storage, ids, now }, { modelId: model.id, storyId });
      const read = async () => {
        const [listed, stored] = await Promise.all([storage.messages.list(storyId), storage.memory.list(storyId)]);
        return [messagesBefore(listed, before), memoryBefore(stored, before)] as const;
      };
      let [messages, versions] = await read();
      if (listUnreflectedReplies(messages, versions).length > 0) {
        yield { type: "thinking", step: "catch-up" };
        const catchUpSignal = signal ? AbortSignal.any([signal, state.reflections.signal]) : state.reflections.signal;
        try {
          await catchUpHeld(state, catchUpSignal, before);
        } catch (error) {
          // The reply goes ahead on the memory it has, and says memory is behind: a story never stops because
          // its memory could not be written.
          if (signal?.aborted || !(isStoryFailure(error) || isAbort(error, catchUpSignal))) {
            throw error;
          }
        }
        [messages, versions] = await read();
        isMemoryBehind = listUnreflectedReplies(messages, versions).length > 0;
      }
      const pipeline = runPipeline(
        { provider: meter.provider, embedder, ids, now },
        {
          cast,
          model,
          messages,
          versions,
          settings,
          signal,
          onEmbedder: (hasFailed) => {
            setEmbedderFailing(state, hasFailed);
            publish(state);
          },
        },
      );
      let step: IteratorResult<PipelineEvent, PipelineOutcome>;
      try {
        step = await pipeline.next();
        while (!step.done) {
          yield step.value;
          // The stream's events arrive one after another.
          // oxlint-disable-next-line no-await-in-loop
          step = await pipeline.next();
        }
      } finally {
        // A reader that stops reading ends the provider's stream too, rather than leaving it to run unread.
        await pipeline.return({ kind: "stopped", message: undefined });
      }
      let { message } = step.value;
      if (message) {
        const useId = message.id;
        message = { ...message, useId };
        if (replacing) {
          // The old reply goes only now that there is text to take its place: its memory first, as an edit
          // does, then the new reply under its id in one write, so the story never shows both. A failure in
          // between keeps the old reply, without memory, which a catch-up rebuilds.
          await storage.memory.discardFrom(storyId, replacing.id);
          message = { ...message, id: replacing.id };
        }
        await storage.messages.put(message);
        await meter.record({ id: useId, kind: "reply", ...(message.isFiltered ? { refusal: "provider" } : {}) });
        await touchAfterSave(storyId);
      }
      yield { type: "done", message, isMemoryBehind };
    } catch (error) {
      if (isAbort(error, signal)) {
        yield { type: "done", message: undefined, isMemoryBehind };
        return;
      }
      if (isStoryFailure(error)) {
        if (error instanceof ProviderError && error.isBlocked) {
          await meter?.record({ id: ids(), kind: "reply", refusal: "provider" });
        }
        yield { type: "failed", error, isMemoryBehind };
        return;
      }
      throw error;
    } finally {
      await meter?.settle("unanswered");
      state.isReplying = false;
      publish(state);
    }
  }

  /**
   * Holds the story's lock for a whole reply, and queues its reflection once the reply is over.
   *
   * @yields The events of `body`.
   */
  function withLock(
    state: StoryState,
    signal: AbortSignal | undefined,
    body: () => AsyncGenerator<ReplyEvent>,
  ): AsyncGenerator<ReplyEvent> {
    return whileHolding(
      () => holdStory(state, signal),
      signal,
      async function* () {
        try {
          yield* body();
        } finally {
          scheduleCatchUp(state);
        }
      },
    );
  }

  /** Holds the story's turn, from saving the user's message to the end of its reply. */
  function inTurn(
    state: StoryState,
    signal: AbortSignal | undefined,
    body: () => AsyncGenerator<ReplyEvent>,
  ): AsyncGenerator<ReplyEvent> {
    return whileHolding(() => state.turn.acquire(signal), signal, body);
  }

  return {
    send(storyId, text, signal) {
      return inStoryReply(storyId, (state) =>
        inTurn(state, signal, async function* () {
          let message: Message;
          try {
            checkText(text);
            const { story } = await loadCast(storyId);
            signal?.throwIfAborted();
            message = {
              id: ids(),
              storyId,
              author: USER,
              heardBy: listListeners(story, USER),
              text,
              createdAt: now(),
            };
            await storage.messages.put(message);
          } catch (error) {
            yield* failFast(error, signal);
            return;
          }
          await touchAfterSave(storyId);
          yield { type: "sent", message };
          yield* withLock(state, signal, () => replyHeld(state, signal));
        }),
      );
    },

    retry(storyId, signal) {
      return inStoryReply(storyId, (state) =>
        inTurn(state, signal, () =>
          withLock(state, signal, async function* () {
            try {
              const messages = await storage.messages.list(storyId);
              if (messages.at(-1)?.author !== USER) {
                throw new SimulationError("simulation.nothing-to-retry");
              }
            } catch (error) {
              yield* failFast(error, signal);
              return;
            }
            yield* replyHeld(state, signal);
          }),
        ),
      );
    },

    regenerate(storyId, signal) {
      return inStoryReply(storyId, (state) =>
        inTurn(state, signal, async function* () {
          // The reflection running may be the old reply's: it is cancelled so the new reply need not wait for
          // it, and the catch-up after the reply redoes whichever reply stands.
          cancelReflections(state);
          yield* withLock(state, signal, async function* () {
            let latest: Message;
            try {
              const messages = await storage.messages.list(storyId);
              const last = messages.at(-1);
              if (!last || !listReplies(messages).includes(last)) {
                throw new SimulationError("simulation.nothing-to-regenerate");
              }
              latest = last;
            } catch (error) {
              yield* failFast(error, signal);
              return;
            }
            yield* replyHeld(state, signal, latest);
          });
        }),
      );
    },

    async editMessage(storyId, messageId, text, signal) {
      checkText(text);
      signal?.throwIfAborted();
      await inStory(storyId, async (state) => {
        cancelReflections(state);
        try {
          await holding(state, signal, async () => {
            const message = (await storage.messages.list(storyId)).find(({ id }) => id === messageId);
            if (!message) {
              throw new SimulationError("simulation.not-found");
            }
            signal?.throwIfAborted();
            // Memory first, as deleting a message does: a failure in between leaves memory behind the story,
            // which a catch-up repairs, never memory of text the user took back.
            await storage.memory.discardFrom(storyId, messageId);
            // A reply's thoughts are how it was decided; once the user rewrites it, they no longer describe it,
            // and its reflection falls back to proposing the emotional change itself.
            const rewritten: Message = { ...message, text };
            delete rewritten.thoughts;
            await storage.messages.put(rewritten);
          });
        } finally {
          // The cancelled reflection, and each reply from the change on, are redone.
          scheduleCatchUp(state);
        }
      });
    },

    async deleteMessage(storyId, messageId, signal) {
      signal?.throwIfAborted();
      await inStory(storyId, async (state) => {
        cancelReflections(state);
        try {
          await holding(state, signal, async () => {
            signal?.throwIfAborted();
            await storage.messages.delete(storyId, messageId);
          });
        } finally {
          scheduleCatchUp(state);
        }
      });
    },

    async countReflectionsAfter(storyId, { kind, messageId }, signal) {
      signal?.throwIfAborted();
      const [messages, versions] = await Promise.all([storage.messages.list(storyId), storage.memory.list(storyId)]);
      const remaining = kind === "edit" ? messages : messages.filter(({ id }) => id !== messageId);
      const kept = versions.filter(({ afterMessageId }) => afterMessageId < messageId);
      return listUnreflectedReplies(remaining, kept).length;
    },

    async readMemory(storyId, signal) {
      signal?.throwIfAborted();
      return foldMemory(await storage.memory.list(storyId));
    },

    async getStatus(storyId, signal) {
      signal?.throwIfAborted();
      return inStory(storyId, async (state) => {
        state.unreflectedReplies = await countUnreflected(storyId);
        publish(state);
        return describe(state);
      });
    },

    async correctMemory(storyId, correction, signal) {
      return inStory(storyId, async (state) => {
        try {
          return await holding(state, signal, async () => {
            const [story, messages, versions] = await Promise.all([
              storage.stories.get(storyId),
              storage.messages.list(storyId),
              storage.memory.list(storyId),
            ]);
            if (!story) {
              throw new SimulationError("simulation.story-missing");
            }
            signal?.throwIfAborted();
            const id = ids();
            // Before the first message, the version's own id stands for "after no message": ids sort in the order
            // they are made, so it sorts before every message written later, and no change to one discards it.
            const afterMessageId = messages.at(-1)?.id ?? id;
            let entryId: string;
            let entry: MemoryEntry;
            let isDeleted = false;
            if ("isDeleted" in correction) {
              const memory = foldMemory(versions);
              const current = [
                memory.scene,
                memory.summary,
                memory.emotions,
                ...memory.episodes,
                ...memory.facts,
                ...memory.beliefs,
                ...memory.intentions,
              ].find((item) => item?.entryId === correction.entryId);
              if (!current) {
                throw new SimulationError("simulation.not-found");
              }
              ({ entryId, entry } = current);
              isDeleted = true;
            } else {
              const checked = MemoryEntrySchema(correction.entry);
              if (!checked.ok) {
                throw new SimulationError("simulation.invalid-input", {
                  field: formatPath(checked.error.issues[0]?.path ?? []),
                });
              }
              entry = checked.value;
              entryId =
                entry.kind in SINGLE_ENTRY_IDS
                  ? SINGLE_ENTRY_IDS[entry.kind as keyof typeof SINGLE_ENTRY_IDS]
                  : (correction.entryId ?? ids());
            }
            const version: MemoryVersion = {
              id,
              storyId,
              ...(entry.kind === "scene" ? {} : { characterId: story.cast[0]!.characterId }),
              entryId,
              afterMessageId,
              source: "user",
              createdAt: now(),
              entry,
              ...(isDeleted ? { isDeleted: true } : {}),
            };
            if (!isDeleted) {
              setEmbedderFailing(state, await embedVersions(embedder, [version], signal));
            }
            await storage.memory.add([version]);
            return version;
          });
        } finally {
          await refresh(state);
        }
      });
    },

    async reembed(storyId, signal) {
      return inStory(storyId, async (state) => {
        try {
          return await holding(state, signal, async () => {
            const stale = listSearchableEntries(foldMemory(await storage.memory.list(storyId))).filter(
              ({ version }) => !usableEmbedding(version.embedding, embedder.model),
            );
            let written = 0;
            for (let start = 0; start < stale.length; start += REEMBED_BATCH) {
              const batch = stale.slice(start, start + REEMBED_BATCH);
              let vectors: Float32Array[];
              try {
                // Batches run in turn, so a long story never holds every vector in memory at once.
                // oxlint-disable-next-line no-await-in-loop
                vectors = await embedder.embed(
                  batch.map(({ entry }) => entry.text),
                  signal,
                );
              } catch (error) {
                if (error instanceof EmbedderError) {
                  setEmbedderFailing(state, true);
                }
                throw error;
              }
              // A vector is written only for a version still its entry's latest, read again now: one changed or
              // deleted while the vector was computed is never brought back.
              // oxlint-disable-next-line no-await-in-loop
              const latest = latestVersionIds(await storage.memory.list(storyId));
              signal?.throwIfAborted();
              // Versions are added, never rewritten: the vector arrives as a new version of the same entry,
              // written after the same message, so an edit before that message discards it with the rest.
              const fresh = batch.flatMap(({ version }, index) =>
                latest.get(version.entryId) === version.id
                  ? [
                      {
                        ...version,
                        id: ids(),
                        createdAt: now(),
                        embedding: toStoredEmbedding(embedder.model, vectors[index]!),
                      },
                    ]
                  : [],
              );
              if (fresh.length > 0) {
                // oxlint-disable-next-line no-await-in-loop
                await storage.memory.add(fresh);
              }
              written += fresh.length;
            }
            setEmbedderFailing(state, false);
            return written;
          });
        } finally {
          publish(state);
        }
      });
    },

    async switchModel(storyId, modelId, signal) {
      signal?.throwIfAborted();
      await inStory(storyId, async (state) => {
        await holding(state, signal, async () => {
          // Read under the lock: a story deleted, or played, while this waited is never written back as it was.
          const story = await storage.stories.get(storyId);
          if (!story) {
            throw new SimulationError("simulation.story-missing");
          }
          signal?.throwIfAborted();
          await storage.stories.put({ ...story, modelId });
        });
      });
    },

    async catchUp(storyId, signal) {
      return inStory(storyId, async (state) => {
        await holding(state, signal, async () => {
          const combined = signal ? AbortSignal.any([signal, state.reflections.signal]) : state.reflections.signal;
          await catchUpHeld(state, combined);
        });
        await refresh(state);
        return describe(state);
      });
    },

    async whenIdle(storyId) {
      for (;;) {
        const state = states.peek(storyId);
        if (!state || state.background.size === 0) {
          return;
        }
        // Waiting for each job may queue another, such as a reply's reflection, so the set is read again.
        // oxlint-disable-next-line no-await-in-loop
        await Promise.all(state.background);
      }
    },

    subscribe(storyId, listener) {
      const state = enter(storyId);
      state.listeners.add(listener);
      let isSubscribed = true;
      void (async () => {
        try {
          await refresh(state);
        } catch (error) {
          console.error("A story's status could not be read", failureCode(error));
        }
        if (isSubscribed) {
          notify(listener, describe(state));
        }
      })();
      return () => {
        if (!isSubscribed) {
          return;
        }
        isSubscribed = false;
        state.listeners.delete(listener);
        states.leave(storyId);
      };
    },
  };
}
