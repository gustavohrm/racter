import type { ModelInfo, TextProvider } from "../ai/types";
import type { IdSource } from "../ids";
import type { Embedding, MemoryEntry, MemoryEntryOf, MemoryVersion } from "../memory/schema";
import { SINGLE_ENTRY_IDS } from "../memory/schema";
import { EmbedderError, type Embedder } from "../memory/types";
import type { Message } from "../stories/schema";
import { MAX_ENTRIES_SHOWN, type SimulationValues } from "./constants";
import { applyEmotionProposal, createInitialEmotions } from "./emotions";
import { foldMemory, type CurrentMemory } from "./fold";
import {
  composePrompt,
  writeBeliefTask,
  writeReflectTask,
  writeSummaryTask,
  type ReferencedText,
  type StoryCast,
} from "./prompts";
import { listExchange, listReplies } from "./replies";
import {
  BeliefRevisionSchema,
  ReflectionSchema,
  SummaryAnswerSchema,
  type BeliefRevision,
  type Reflection,
} from "./schemas";
import { clip } from "./tools";
import { planSummaryRetirement, selectRecentMessages } from "./window";

/*
 * Reflect, as docs/specs/simulation.md#memory describes: after a reply, what it changed in memory, written as
 * new versions after that reply. This module works out the versions; the engine decides whether they may be
 * written, since the story may have changed while they were worked out.
 */

/** What storage keeps of each kind of text; anything longer is cut to fit rather than lost. */
const STORED_TEXT = 2000;
const STORED_NAME = 200;
const STORED_PRESENT = 30;
const STORED_IDS = 200;
const STORED_SUMMARY = 20_000;

export interface ReflectionDependencies {
  provider: TextProvider;
  embedder: Embedder;
  ids: IdSource;
  now: () => number;
}

export interface ReflectionInput {
  cast: StoryCast;
  model: ModelInfo;
  /** The story's messages through the reply, oldest first; the reply is the last. */
  messages: readonly Message[];
  /** Every memory version of the story as it stands before this reflection. */
  versions: readonly MemoryVersion[];
  values: SimulationValues;
  /** False for the ablation without bounded emotions. */
  isBounded: boolean;
  signal: AbortSignal | undefined;
}

export interface ReflectionResult {
  versions: MemoryVersion[];
  /** True when the embedder failed, and the versions were kept without vectors, for words-only search. */
  hasEmbedderFailed: boolean;
}

function refsFor<T>(prefix: string, items: readonly T[]): Map<string, T> {
  return new Map(items.map((item, index) => [`${prefix}${index + 1}`, item]));
}

function referenced<T extends { entry: { text: string } }>(refs: Map<string, T>): ReferencedText[] {
  return [...refs].map(([ref, { entry }]) => ({ ref, text: entry.text }));
}

/** Rounds a vector into what storage accepts: numbers from -1 to 1. */
export function toStoredEmbedding(model: string, vector: Float32Array): Embedding {
  return { model, vector: Array.from(vector, (value) => Math.min(1, Math.max(-1, value))) };
}

/**
 * Attaches a vector to each episode, fact, and belief version, computed in one request.
 *
 * @returns Whether the embedder failed, in which case the versions keep no vector and search finds them by words.
 * @throws The signal's reason when it is aborted.
 */
export async function embedVersions(
  embedder: Embedder,
  versions: MemoryVersion[],
  signal: AbortSignal | undefined,
): Promise<boolean> {
  const searchable = versions.filter(
    ({ entry }) => entry.kind === "episode" || entry.kind === "fact" || entry.kind === "belief",
  );
  if (searchable.length === 0) {
    return false;
  }
  try {
    const vectors = await embedder.embed(
      searchable.map(({ entry }) => (entry as MemoryEntryOf<"episode" | "fact" | "belief">).text),
      signal,
    );
    searchable.forEach((version, index) => {
      version.embedding = toStoredEmbedding(embedder.model, vectors[index]!);
    });
    return false;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof EmbedderError) {
      return true;
    }
    throw error;
  }
}

function fitScene(scene: Reflection["scene"]): MemoryEntryOf<"scene"> {
  return {
    kind: "scene",
    place: clip(scene.place, STORED_TEXT),
    present: scene.present.slice(0, STORED_PRESENT).map((name) => clip(name, STORED_NAME)),
    time: clip(scene.time, STORED_TEXT),
    situation: clip(scene.situation, STORED_TEXT),
  };
}

function isSameScene(a: MemoryEntryOf<"scene">, b: MemoryEntryOf<"scene"> | undefined): boolean {
  return (
    b !== undefined &&
    a.place === b.place &&
    a.time === b.time &&
    a.situation === b.situation &&
    a.present.join("\n") === b.present.join("\n")
  );
}

interface VersionWriter {
  write(entryId: string, entry: MemoryEntry): MemoryVersion;
}

function createVersionWriter(
  deps: ReflectionDependencies,
  storyId: string,
  afterMessageId: string,
): VersionWriter & {
  versions: MemoryVersion[];
} {
  const versions: MemoryVersion[] = [];
  return {
    versions,
    write(entryId, entry) {
      const version: MemoryVersion = {
        id: deps.ids(),
        storyId,
        entryId,
        afterMessageId,
        source: "reflect",
        createdAt: deps.now(),
        entry,
      };
      versions.push(version);
      return version;
    },
  };
}

function writeFacts(
  memory: CurrentMemory,
  factRefs: Map<string, CurrentMemory["facts"][number]>,
  answer: Reflection,
  writer: VersionWriter,
  ids: IdSource,
) {
  const known = new Set(memory.facts.map(({ entry }) => entry.text));
  for (const { ref, text: proposed } of answer.facts) {
    const text = clip(proposed.trim(), STORED_TEXT);
    if (!text || known.has(text)) {
      continue;
    }
    known.add(text);
    const existing = factRefs.get(ref.trim());
    writer.write(existing?.entryId ?? ids(), { kind: "fact", text });
  }
}

function writeIntentions(
  intentionRefs: Map<string, CurrentMemory["intentions"][number]>,
  answer: Reflection,
  writer: VersionWriter,
  ids: IdSource,
) {
  for (const { ref, text: proposed, holder, status } of answer.intentions) {
    const text = clip(proposed.trim(), STORED_TEXT);
    const existing = intentionRefs.get(ref.trim());
    if (
      !text ||
      (existing && existing.entry.text === text && existing.entry.status === status && existing.entry.holder === holder)
    ) {
      continue;
    }
    writer.write(existing?.entryId ?? ids(), { kind: "intention", text, holder, status });
  }
}

function writeBeliefs(
  memory: CurrentMemory,
  revision: BeliefRevision,
  episodeRefs: Map<string, string>,
  writer: VersionWriter,
  ids: IdSource,
) {
  const beliefRefs = refsFor("B", memory.beliefs);
  for (const { ref, text: proposed, episodeRefs: cited } of revision.beliefs) {
    const text = clip(proposed.trim(), STORED_TEXT);
    const existing = beliefRefs.get(ref.trim());
    if (!text || existing?.entry.text === text) {
      continue;
    }
    const episodeIds = [
      ...new Set([
        ...(existing?.entry.episodeIds ?? []),
        ...cited.flatMap((episodeRef) => {
          const id = episodeRefs.get(episodeRef.trim());
          return id ? [id] : [];
        }),
      ]),
    ].slice(-STORED_IDS);
    writer.write(existing?.entryId ?? ids(), { kind: "belief", text, episodeIds });
  }
}

/**
 * Works out what one reply changed in memory: the scene, episodes, facts, intentions, and the emotional state
 * every time; beliefs every `beliefRevisionInterval` replies; and the summary when messages are about to leave
 * the recent ones.
 *
 * @remarks
 * Every version records the reply as the message it was written after. Episodes, facts, and beliefs carry a
 * vector from the embedder, or none when it failed. Nothing is written here.
 *
 * @throws {@link ProviderError} when a step fails, and the signal's reason when it is aborted.
 */
export async function workOutReflection(
  deps: ReflectionDependencies,
  input: ReflectionInput,
): Promise<ReflectionResult> {
  const { cast, model, messages, versions, values, isBounded, signal } = input;
  const reply = messages.at(-1)!;
  const memory = foldMemory(versions);
  const summaryThrough = memory.summary?.entry.throughMessageId;
  const recent = selectRecentMessages({
    messages,
    summaryThroughMessageId: summaryThrough,
    contextLength: model.contextLength,
    values,
  });
  const summary = memory.summary?.entry.text;
  const emotions = memory.emotions?.entry ?? {
    kind: "emotions" as const,
    ...createInitialEmotions(cast.character.personality),
  };
  const factRefs = refsFor("F", memory.facts.slice(-MAX_ENTRIES_SHOWN));
  const intentionRefs = refsFor(
    "I",
    memory.intentions.filter(({ entry }) => entry.status === "open").slice(-MAX_ENTRIES_SHOWN),
  );
  const writer = createVersionWriter(deps, cast.story.id, reply.id);
  const exchange = listExchange(messages, messages.length - 1);

  const reflect = async () => {
    const { reference, task } = writeReflectTask(cast, {
      facts: referenced(factRefs),
      intentions: referenced(intentionRefs),
    });
    const prompt = composePrompt({
      cast,
      summary,
      recent,
      notes: { scene: memory.scene?.entry, emotions, reference },
      task,
    });
    return deps.provider.generateObject({ model, name: "reflection", schema: ReflectionSchema, ...prompt, signal });
  };

  const summarise = async () => {
    const retiring = planSummaryRetirement({
      messages,
      summaryThroughMessageId: summaryThrough,
      contextLength: model.contextLength,
      values,
    });
    if (retiring.length === 0) {
      return undefined;
    }
    const { reference, task } = writeSummaryTask(cast, { retiring });
    const prompt = composePrompt({ cast, summary, recent, notes: { reference }, task });
    const answer = await deps.provider.generateObject({
      model,
      name: "summary",
      schema: SummaryAnswerSchema,
      ...prompt,
      signal,
    });
    return { text: clip(answer.summary.trim(), STORED_SUMMARY), throughMessageId: retiring.at(-1)!.id };
  };

  // The summary does not depend on the reflection, so the two requests run together.
  const [answer, newSummary] = await Promise.all([reflect(), summarise()]);

  const scene = fitScene(answer.scene);
  if (!isSameScene(scene, memory.scene?.entry)) {
    writer.write(SINGLE_ENTRY_IDS.scene, scene);
  }
  const episodeMessageIds = exchange.map(({ id }) => id).slice(-STORED_IDS);
  for (const { text, importance, intensity } of answer.episodes) {
    if (text.trim()) {
      writer.write(deps.ids(), {
        kind: "episode",
        text: clip(text.trim(), STORED_TEXT),
        messageIds: episodeMessageIds,
        importance,
        intensity,
      });
    }
  }
  writeFacts(memory, factRefs, answer, writer, deps.ids);
  writeIntentions(intentionRefs, answer, writer, deps.ids);
  const nextEmotions = applyEmotionProposal(
    emotions,
    { change: answer.relationshipChange, mood: clip(answer.mood, STORED_TEXT) },
    cast.character.personality.temperament.relationship,
    { maxChange: values.maxRelationshipChange, driftAfterQuietReplies: values.driftAfterQuietReplies, isBounded },
  );
  writer.write(SINGLE_ENTRY_IDS.emotions, { kind: "emotions", ...nextEmotions });
  if (newSummary) {
    writer.write(SINGLE_ENTRY_IDS.summary, { kind: "summary", ...newSummary });
  }

  const replies = listReplies(messages);
  const replyNumber = replies.length;
  if (replyNumber % values.beliefRevisionInterval === 0) {
    // The episodes since the last revision: those first written after the reply that revision followed.
    const since = replies[replyNumber - values.beliefRevisionInterval - 1]?.id;
    const recentEpisodes = foldMemory([...versions, ...writer.versions]).episodes.filter(
      ({ firstAfterMessageId }) => since === undefined || firstAfterMessageId > since,
    );
    if (recentEpisodes.length > 0) {
      const episodeRefs = refsFor("E", recentEpisodes);
      const { reference, task } = writeBeliefTask(cast, {
        beliefs: referenced(refsFor("B", memory.beliefs)),
        episodes: referenced(episodeRefs),
      });
      const prompt = composePrompt({ cast, summary, recent, notes: { reference }, task });
      const revision = await deps.provider.generateObject({
        model,
        name: "beliefs",
        schema: BeliefRevisionSchema,
        ...prompt,
        signal,
      });
      writeBeliefs(
        memory,
        revision,
        new Map([...episodeRefs].map(([ref, { entryId }]) => [ref, entryId])),
        writer,
        deps.ids,
      );
    }
  }

  const hasEmbedderFailed = await embedVersions(deps.embedder, writer.versions, signal);
  return { versions: writer.versions, hasEmbedderFailed };
}
