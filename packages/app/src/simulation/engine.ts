import { StoreError } from "@codenhub/store";
import { formatPath } from "@codenhub/validation";

import { ProviderError, type ModelInfo, type TextProvider } from "../ai/types";
import type { IdSource } from "../ids";
import { MemoryEntrySchema, SINGLE_ENTRY_IDS, type MemoryEntry, type MemoryVersion } from "../memory/schema";
import { EmbedderError, type Embedder } from "../memory/types";
import type { Storage } from "../storage/types";
import type { Message } from "../stories/schema";
import { STARTING_VALUES, type SimulationValues } from "./constants";
import { SimulationError } from "./errors";
import { foldMemory, listSearchableEntries, type CurrentMemory } from "./fold";
import { createLock, type Lock, type Release } from "./lock";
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

/** A failure a story operation reports; none carries story text. */
export type StoryFailure = ProviderError | StoreError | EmbedderError | SimulationError;

/** What sending, retrying, or regenerating a reply reports, in order. */
export type ReplyEvent =
  /** The user's message was saved; it stays in the story whatever happens to the reply. */
  | { type: "sent"; message: Message }
  /** A step before the reply started, which the story shows as the character thinking. */
  | { type: "thinking"; step: ThinkingStep }
  /** More of the reply, as it streams. */
  | { type: "text"; text: string }
  /**
   * The reply is saved, with `isStopped` when the user stopped it or it reached the length a message keeps, or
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
  /** Replaces the latest reply with a new one, after discarding the memory written from it. */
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
   * Writes a correction the user made by hand, as a version with source `user`, after the latest message.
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
  lock: Lock;
  /** Aborted to cancel every reflection running or queued, and replaced. */
  reflections: AbortController;
  /** Background catch-ups queued or running. */
  queued: number;
  /** Catch-ups running inside a reply or `catchUp`. */
  catchingUp: number;
  isReplying: boolean;
  isEmbedderFailing: boolean;
  unreflectedReplies: number;
  background: Set<Promise<void>>;
  listeners: Set<(status: StoryStatus) => void>;
  status: StoryStatus | undefined;
}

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
    error instanceof EmbedderError ||
    error instanceof SimulationError
  );
}

function isAbort(error: unknown, signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true || (error instanceof ProviderError && error.kind === "aborted");
}

function isSamePrefix(read: readonly Message[], now: readonly Message[]): boolean {
  return (
    now.length >= read.length &&
    read.every((message, index) => now[index]!.id === message.id && now[index]!.text === message.text)
  );
}

function checkText(text: string): string {
  if (text.length > MAX_MESSAGE_TEXT) {
    throw new SimulationError("simulation.invalid-input");
  }
  return text;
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
  const settings: PipelineSettings = {
    design: dependencies.options?.design ?? "pipeline",
    steps: { ...DEFAULT_STEPS, ...dependencies.options?.steps },
    values: { ...STARTING_VALUES, ...dependencies.options?.values },
  };
  const states = new Map<string, StoryState>();
  let models: Promise<ModelInfo[]> | undefined;

  const resolveModel =
    dependencies.resolveModel ??
    (async (modelId: string, signal: AbortSignal | undefined) => {
      models ??= provider.listModels(signal);
      let listed: ModelInfo[];
      try {
        listed = await models;
      } catch (error) {
        models = undefined;
        throw error;
      }
      const model = listed.find(({ id }) => id === modelId);
      if (!model) {
        throw new ProviderError({ provider: provider.id, kind: "invalid-request" });
      }
      return model;
    });

  function stateOf(storyId: string): StoryState {
    let state = states.get(storyId);
    if (!state) {
      state = {
        lock: createLock(),
        reflections: new AbortController(),
        queued: 0,
        catchingUp: 0,
        isReplying: false,
        isEmbedderFailing: false,
        unreflectedReplies: 0,
        background: new Set(),
        listeners: new Set(),
        status: undefined,
      };
      states.set(storyId, state);
    }
    return state;
  }

  function describe(state: StoryState): StoryStatus {
    const isCatchingUp = state.queued > 0 || state.catchingUp > 0;
    return {
      activity: state.isReplying ? "replying" : isCatchingUp ? "reflecting" : "idle",
      unreflectedReplies: state.unreflectedReplies,
      isMemoryBehind: state.unreflectedReplies > 0 && !isCatchingUp,
      isEmbedderFailing: state.isEmbedderFailing,
    };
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
      previous.isEmbedderFailing === status.isEmbedderFailing
    ) {
      return;
    }
    for (const listener of state.listeners) {
      listener(status);
    }
  }

  async function countUnreflected(storyId: string): Promise<number> {
    const [messages, versions] = await Promise.all([storage.messages.list(storyId), storage.memory.list(storyId)]);
    return listUnreflectedReplies(messages, versions).length;
  }

  /** Reads how far memory reaches and tells the listeners; a failed read keeps the last count. */
  async function refresh(storyId: string): Promise<void> {
    const state = stateOf(storyId);
    try {
      state.unreflectedReplies = await countUnreflected(storyId);
    } catch (error) {
      // The status is advisory: the operation that asked for it has already reported its own outcome, and the
      // next read tries again. Anything but a storage failure is a defect and is not hidden.
      if (!(error instanceof StoreError)) {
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
      storage.characters.get(story.characterId),
      storage.personas.get(story.personaId),
    ]);
    if (!character || !persona) {
      throw new SimulationError("simulation.story-missing");
    }
    return { story, character, persona };
  }

  async function touchStory(cast: StoryCast) {
    const story = (await storage.stories.get(cast.story.id)) ?? cast.story;
    await storage.stories.put({ ...story, updatedAt: Math.max(story.updatedAt, now()) });
  }

  /**
   * Runs the missed reflections, oldest first, while the caller holds the story's lock.
   *
   * @returns False when the story changed under a reflection, which then wrote nothing.
   */
  async function catchUpHeld(storyId: string, signal: AbortSignal): Promise<boolean> {
    const state = stateOf(storyId);
    state.catchingUp++;
    publish(state);
    try {
      const cast = await loadCast(storyId);
      const model = await resolveModel(cast.story.modelId, signal);
      let [messages, versions] = await Promise.all([storage.messages.list(storyId), storage.memory.list(storyId)]);
      for (;;) {
        const unreflected = listUnreflectedReplies(messages, versions);
        state.unreflectedReplies = unreflected.length;
        publish(state);
        const reply = unreflected[0];
        if (!reply) {
          return true;
        }
        const read = messages.slice(0, messages.indexOf(reply) + 1);
        // Each reflection reads the memory the one before it wrote, so they run in turn.
        // oxlint-disable-next-line no-await-in-loop
        const result = await workOutReflection(
          { provider, embedder, ids, now },
          {
            cast,
            model,
            messages: read,
            versions: memoryAtReply(versions, reply.id),
            values: settings.values,
            isBounded: settings.steps.boundedEmotions,
            signal,
          },
        );
        // oxlint-disable-next-line no-await-in-loop
        const current = await storage.messages.list(storyId);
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
          state.isEmbedderFailing = result.hasEmbedderFailed;
        }
      }
    } finally {
      state.catchingUp--;
      publish(state);
    }
  }

  function scheduleCatchUp(storyId: string) {
    const state = stateOf(storyId);
    const { signal } = state.reflections;
    state.queued++;
    publish(state);
    const job = (async () => {
      let release: Release | undefined;
      try {
        release = await state.lock.acquire(signal);
        await catchUpHeld(storyId, signal);
      } catch (error) {
        // A failed or cancelled reflection leaves memory behind, which the status reports and the next reply's
        // catch-up repairs. Anything else is a defect.
        if (!isAbort(error, signal) && !isStoryFailure(error)) {
          console.error("A reflection failed unexpectedly", error);
        }
      } finally {
        release?.();
        state.queued--;
        await refresh(storyId);
      }
    })();
    state.background.add(job);
    void (async () => {
      await job;
      state.background.delete(job);
    })();
  }

  function cancelReflections(state: StoryState) {
    state.reflections.abort(new ProviderError({ provider: provider.id, kind: "aborted" }));
    state.reflections = new AbortController();
  }

  /**
   * Replies to the user's latest message while the caller holds the story's lock.
   *
   * @yields The reply's events, ending with `done` or `failed`.
   */
  async function* replyHeld(storyId: string, signal: AbortSignal | undefined): AsyncGenerator<ReplyEvent> {
    const state = stateOf(storyId);
    state.isReplying = true;
    publish(state);
    let isMemoryBehind = false;
    try {
      const cast = await loadCast(storyId);
      const model = await resolveModel(cast.story.modelId, signal);
      let [messages, versions] = await Promise.all([storage.messages.list(storyId), storage.memory.list(storyId)]);
      if (listUnreflectedReplies(messages, versions).length > 0) {
        yield { type: "thinking", step: "catch-up" };
        const catchUpSignal = signal ? AbortSignal.any([signal, state.reflections.signal]) : state.reflections.signal;
        try {
          await catchUpHeld(storyId, catchUpSignal);
        } catch (error) {
          // The reply goes ahead on the memory it has, and says memory is behind: a story never stops because
          // its memory could not be written.
          if (signal?.aborted || !(isStoryFailure(error) || isAbort(error, catchUpSignal))) {
            throw error;
          }
        }
        [messages, versions] = await Promise.all([storage.messages.list(storyId), storage.memory.list(storyId)]);
        isMemoryBehind = listUnreflectedReplies(messages, versions).length > 0;
      }
      const pipeline = runPipeline(
        { provider, embedder, ids, now },
        {
          cast,
          model,
          messages,
          versions,
          settings,
          signal,
          onEmbedder: (hasFailed) => {
            state.isEmbedderFailing = hasFailed;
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
      const { message } = step.value;
      if (message) {
        await storage.messages.put(message);
        await touchStory(cast);
      }
      yield { type: "done", message, isMemoryBehind };
    } catch (error) {
      if (isAbort(error, signal)) {
        yield { type: "done", message: undefined, isMemoryBehind };
        return;
      }
      if (isStoryFailure(error)) {
        yield { type: "failed", error, isMemoryBehind };
        return;
      }
      throw error;
    } finally {
      state.isReplying = false;
      publish(state);
    }
  }

  /**
   * Holds the story's lock for a whole reply, and queues its reflection once the reply is over.
   *
   * @yields The events of `body`.
   */
  async function* withLock(
    storyId: string,
    signal: AbortSignal | undefined,
    body: () => AsyncGenerator<ReplyEvent>,
  ): AsyncGenerator<ReplyEvent> {
    const state = stateOf(storyId);
    let release: Release;
    try {
      release = await state.lock.acquire(signal);
    } catch (error) {
      if (isAbort(error, signal)) {
        yield { type: "done", message: undefined, isMemoryBehind: false };
        return;
      }
      throw error;
    }
    try {
      yield* body();
    } finally {
      release();
      scheduleCatchUp(storyId);
    }
  }

  async function* failFast(error: unknown): AsyncGenerator<ReplyEvent> {
    if (isStoryFailure(error)) {
      yield { type: "failed", error, isMemoryBehind: false };
      return;
    }
    throw error;
  }

  async function lastMessages(storyId: string): Promise<Message[]> {
    return storage.messages.list(storyId);
  }

  return {
    async *send(storyId, text, signal) {
      let message: Message;
      try {
        checkText(text);
        const cast = await loadCast(storyId);
        message = { id: ids(), storyId, author: "user", text, createdAt: now() };
        await storage.messages.put(message);
        await touchStory(cast);
      } catch (error) {
        yield* failFast(error);
        return;
      }
      yield { type: "sent", message };
      yield* withLock(storyId, signal, () => replyHeld(storyId, signal));
    },

    retry(storyId, signal) {
      return withLock(storyId, signal, async function* () {
        try {
          const messages = await lastMessages(storyId);
          if (messages.at(-1)?.author !== "user") {
            throw new SimulationError("simulation.nothing-to-retry");
          }
        } catch (error) {
          yield* failFast(error);
          return;
        }
        yield* replyHeld(storyId, signal);
      });
    },

    regenerate(storyId, signal) {
      cancelReflections(stateOf(storyId));
      return withLock(storyId, signal, async function* () {
        try {
          const messages = await lastMessages(storyId);
          const latest = messages.at(-1);
          if (!latest || !listReplies(messages).includes(latest)) {
            throw new SimulationError("simulation.nothing-to-regenerate");
          }
          await storage.messages.delete(storyId, latest.id);
        } catch (error) {
          yield* failFast(error);
          return;
        }
        yield* replyHeld(storyId, signal);
      });
    },

    async editMessage(storyId, messageId, text, signal) {
      checkText(text);
      const state = stateOf(storyId);
      cancelReflections(state);
      const release = await state.lock.acquire(signal);
      try {
        const message = (await storage.messages.list(storyId)).find(({ id }) => id === messageId);
        if (!message) {
          throw new SimulationError("simulation.not-found");
        }
        // Memory first, as deleting a message does: a failure in between leaves memory behind the story,
        // which a catch-up repairs, never memory of text the user took back.
        await storage.memory.discardFrom(storyId, messageId);
        // A reply's thoughts are how it was decided; once the user rewrites it, they no longer describe it, and
        // its reflection falls back to proposing the emotional change itself.
        const rewritten: Message = { ...message, text };
        delete rewritten.thoughts;
        await storage.messages.put(rewritten);
      } finally {
        release();
        scheduleCatchUp(storyId);
      }
    },

    async deleteMessage(storyId, messageId, signal) {
      const state = stateOf(storyId);
      cancelReflections(state);
      const release = await state.lock.acquire(signal);
      try {
        await storage.messages.delete(storyId, messageId);
      } finally {
        release();
        scheduleCatchUp(storyId);
      }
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
      const state = stateOf(storyId);
      state.unreflectedReplies = await countUnreflected(storyId);
      publish(state);
      return describe(state);
    },

    async correctMemory(storyId, correction, signal) {
      const state = stateOf(storyId);
      const release = await state.lock.acquire(signal);
      try {
        const [messages, versions] = await Promise.all([storage.messages.list(storyId), storage.memory.list(storyId)]);
        const afterMessageId = messages.at(-1)?.id;
        if (afterMessageId === undefined) {
          throw new SimulationError("simulation.not-found");
        }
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
          id: ids(),
          storyId,
          entryId,
          afterMessageId,
          source: "user",
          createdAt: now(),
          entry,
          ...(isDeleted ? { isDeleted: true } : {}),
        };
        if (!isDeleted) {
          state.isEmbedderFailing = await embedVersions(embedder, [version], signal);
        }
        await storage.memory.add([version]);
        return version;
      } finally {
        release();
        await refresh(storyId);
      }
    },

    async reembed(storyId, signal) {
      const state = stateOf(storyId);
      const release = await state.lock.acquire(signal);
      try {
        const stale = listSearchableEntries(foldMemory(await storage.memory.list(storyId))).filter(
          ({ version }) => !usableEmbedding(version.embedding, embedder.model),
        );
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
              state.isEmbedderFailing = true;
            }
            throw error;
          }
          // Versions are added, never rewritten: the vector arrives as a new version of the same entry, written
          // after the same message, so an edit before that message discards it with the rest.
          // oxlint-disable-next-line no-await-in-loop
          await storage.memory.add(
            batch.map(({ version }, index) => ({
              ...version,
              id: ids(),
              createdAt: now(),
              embedding: toStoredEmbedding(embedder.model, vectors[index]!),
            })),
          );
        }
        state.isEmbedderFailing = false;
        return stale.length;
      } finally {
        release();
        publish(state);
      }
    },

    async catchUp(storyId, signal) {
      const state = stateOf(storyId);
      const release = await state.lock.acquire(signal);
      try {
        const combined = signal ? AbortSignal.any([signal, state.reflections.signal]) : state.reflections.signal;
        await catchUpHeld(storyId, combined);
      } finally {
        release();
      }
      await refresh(storyId);
      return describe(state);
    },

    async whenIdle(storyId) {
      const state = stateOf(storyId);
      while (state.background.size > 0) {
        // Waiting for each job may queue another, such as a reply's reflection, so the set is read again.
        // oxlint-disable-next-line no-await-in-loop
        await Promise.all(state.background);
      }
    },

    subscribe(storyId, listener) {
      const state = stateOf(storyId);
      state.listeners.add(listener);
      void (async () => {
        await refresh(storyId);
        if (state.listeners.has(listener)) {
          listener(describe(state));
        }
      })();
      return () => {
        state.listeners.delete(listener);
      };
    },
  };
}
