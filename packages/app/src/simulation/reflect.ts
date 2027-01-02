import { ProviderError, type ModelInfo, type TextProvider } from "../ai/types";
import type { IdSource } from "../ids";
import { orderVersions } from "../memory/order";
import type { Embedding, MemoryEntry, MemoryEntryOf, MemoryVersion } from "../memory/schema";
import { SINGLE_ENTRY_IDS } from "../memory/schema";
import { EmbedderError, type Embedder } from "../memory/types";
import { RELATIONSHIP_LEVELS, USER, type Message, type Relationship } from "../stories/schema";
import { MAX_ENTRIES_SHOWN, type SimulationValues } from "./constants";
import { applyEmotionProposal, createInitialEmotions, type Emotions } from "./emotions";
import { foldMemory, type CurrentMemory, type Pin } from "./fold";
import { applyGrudgeMoves, listKnownGrudges, resolveGrudges, type HeldGrudge } from "./grudges";
import { findPerson, isSameName, type StoryCast } from "./people";
import { findOthers, listChanges, parseAppraisal, type RelationshipChange } from "./pipeline";
import { composePrompt, writeBeliefTask, writeReflectTask, writeSummaryTask, type ReferencedText } from "./prompts";
import { findReflectedThrough, listExchange, listReplies } from "./replies";
import {
  BeliefRevisionSchema,
  CastReflectionSchema,
  ReflectionSchema,
  SummaryAnswerSchema,
  type BeliefRevision,
  type CastReflection,
  type Reflection,
} from "./schemas";
import { createTermIndex } from "./text-search";
import { clip } from "./tools";
import { planSummaryRetirement, selectRecentMessages } from "./window";

/*
 * Reflect, as docs/specs/simulation.md#memory describes: after a reply, what it changed in memory, written as
 * new versions after that reply. This module works out the versions; the engine decides whether they may be
 * written, since the story may have changed while they were worked out, and writes them as
 * ./reflection-writes.ts plans.
 *
 * The emotional state is always the last version of a reflection: it is how far memory reaches, as
 * ./replies.ts reads it, so writing it last means a reflection cut short counts as not done, and is done again.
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
  /** The messages the character heard or said through the reply, oldest first; the reply is the last. */
  messages: readonly Message[];
  /**
   * True to reflect on what the character heard while they were quiet, up to the last message, which is not
   * theirs. It moves their feelings and memory, but no count of their replies.
   */
  isQuiet?: boolean;
  /** Where what it works out is written, when not after the last message. */
  place?: string;
  /** The character's memory as it stands before this reflection. */
  versions: readonly MemoryVersion[];
  /** What the user pinned of it, which a reflection neither changes nor writes again. */
  pins: readonly Pin[];
  values: SimulationValues;
  /** False for the ablation without bounded emotions. */
  isBounded: boolean;
  /** False while a failed summary rewrite waits to be asked for again; the summary is then left as it is. */
  shouldSummarise: boolean;
  signal: AbortSignal | undefined;
}

export interface ReflectionResult {
  versions: MemoryVersion[];
  /** True when the embedder failed, and the versions were kept without vectors, for words-only search. */
  hasEmbedderFailed: boolean;
  /** Whether the summary was rewritten, or failed and was left as it was; absent when it was not due or paused. */
  summary?: "written" | "failed";
}

/** Of the entries Reflect may revise, this share at most are chosen for their relevance to the exchange. */
const RELEVANT_SHARE = 0.5;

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

/**
 * The entries Reflect is offered to revise, at most `limit`: those the exchange's words point to, then those
 * changed most recently, in the order they were first written so their references read in story order.
 */
function selectRevisable<T extends { entry: { text: string }; version: MemoryVersion }>(
  entries: readonly T[],
  exchange: readonly Message[],
  limit: number,
): T[] {
  if (entries.length <= limit) {
    return [...entries];
  }
  const scores = createTermIndex(entries.map(({ entry }) => entry.text)).score(
    exchange.map(({ text }) => text).join("\n"),
  );
  const chosen = new Set(
    scores
      .map((score, index) => ({ score, index }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, Math.floor(limit * RELEVANT_SHARE))
      .map(({ index }) => index),
  );
  const indexOf = new Map(entries.map(({ version }, index) => [version, index]));
  for (const version of orderVersions([...indexOf.keys()]).reverse()) {
    if (chosen.size >= limit) {
      break;
    }
    chosen.add(indexOf.get(version)!);
  }
  return entries.filter((_, index) => chosen.has(index));
}

/** The words Reflect answers with for whose intention it is, in a story of one. */
const HOLDER_CHARACTER = "character";
const HOLDER_USER = "user";

function findHolder(cast: StoryCast, holder: string): string | undefined {
  return (
    findPerson(cast, holder) ??
    (isSameName(holder, HOLDER_CHARACTER) ? cast.character.id : isSameName(holder, HOLDER_USER) ? USER : undefined)
  );
}

/** Whom the character was with in an exchange, whose feelings toward them drift when nothing moves them. */
function listCompany(
  cast: StoryCast,
  { exchange, scene }: { exchange: readonly Message[]; scene: MemoryEntryOf<"scene"> },
): Set<string> {
  const reply = exchange.at(-1)!;
  const company = new Set([...exchange.map(({ author }) => author), ...reply.heardBy]);
  if (cast.others.length === 0 || scene.present.some((name) => isSameName(name, cast.persona.name))) {
    company.add(USER);
  }
  return company;
}

function hasChange(change: Readonly<Relationship>): boolean {
  return RELATIONSHIP_LEVELS.some((level) => change[level] !== 0);
}

/** The emotional state after an exchange: the mood, and what is felt toward each person it moved or was with. */
function moveEmotions(
  { cast, values, isBounded }: Pick<ReflectionInput, "cast" | "values" | "isBounded">,
  current: Emotions,
  {
    changes,
    mood,
    company,
    grudges,
  }: {
    changes: readonly RelationshipChange[];
    mood: string;
    company: ReadonlySet<string>;
    /** The grudges as they stand after the exchange. */
    grudges: readonly HeldGrudge[];
  },
): Emotions {
  let next: Emotions = { ...current, mood: clip(mood, STORED_TEXT).trim() || current.mood };
  for (const person of [USER, ...cast.others.map(({ id }) => id)]) {
    const change = changes.find((proposed) => proposed.person === person)?.relationshipChange;
    if (!company.has(person) && !(change && hasChange(change))) {
      continue;
    }
    next = applyEmotionProposal(
      next,
      { person, change: change ?? { trust: 0, affection: 0, tension: 0 }, mood: "" },
      cast.character.personality.temperament.relationship,
      {
        maxChange: values.maxRelationshipChange,
        driftAfterQuietReplies: values.driftAfterQuietReplies,
        driftFromEndAfterQuietReplies: values.driftFromEndAfterQuietReplies,
        isBounded,
        canDrift: company.has(person),
        isHeld: grudges.some(({ entry }) => entry.person === person && entry.status === "open"),
      },
    );
  }
  return next;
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
  cast: StoryCast,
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
        storyId: cast.story.id,
        characterId: cast.character.id,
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

/*
 * What one reflection may add is limited, as docs/specs/simulation.md#memory requires: the first new entries of
 * each kind are kept and the rest dropped, never the whole answer refused. A revision of a known entry is not
 * counted, since it adds no entry and dropping it would leave memory saying what the story has changed.
 */

function writeFacts(
  known: Set<string>,
  factRefs: Map<string, CurrentMemory["facts"][number]>,
  answer: Pick<Reflection, "facts">,
  limit: number,
  writer: VersionWriter,
  ids: IdSource,
) {
  let added = 0;
  for (const { ref, text: proposed } of answer.facts) {
    const text = clip(proposed.trim(), STORED_TEXT);
    if (!text || known.has(text)) {
      continue;
    }
    const existing = factRefs.get(ref.trim());
    if (ref.trim() && !existing) {
      // A reference Reflect was never given is a mistake, not a new fact.
      continue;
    }
    if (!existing && added++ >= limit) {
      continue;
    }
    known.add(text);
    writer.write(existing?.entryId ?? ids(), { kind: "fact", text });
  }
}

function writeIntentions(
  cast: StoryCast,
  intentionRefs: Map<string, CurrentMemory["intentions"][number]>,
  answer: Reflection | CastReflection,
  limit: number,
  writer: VersionWriter,
  ids: IdSource,
) {
  let added = 0;
  for (const { ref, text: proposed, holder: whose, status } of answer.intentions) {
    const holder = findHolder(cast, whose);
    const text = clip(proposed.trim(), STORED_TEXT);
    const existing = intentionRefs.get(ref.trim());
    if (
      !text ||
      !holder ||
      (ref.trim() && !existing) ||
      (existing &&
        existing.entry.text === text &&
        existing.entry.status === status &&
        existing.entry.holder === holder) ||
      (!existing && added++ >= limit)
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
    if (!text || (ref.trim() && !existing) || existing?.entry.text === text) {
      continue;
    }
    const citedIds = cited.flatMap((episodeRef) => {
      const id = episodeRefs.get(episodeRef.trim());
      return id ? [id] : [];
    });
    if (!existing && citedIds.length === 0) {
      // Beliefs are formed from episodes: a new one that cites none it was given has nothing behind it.
      continue;
    }
    const episodeIds = [...new Set([...(existing?.entry.episodeIds ?? []), ...citedIds])].slice(-STORED_IDS);
    writer.write(existing?.entryId ?? ids(), { kind: "belief", text, episodeIds });
  }
}

/**
 * Works out what one reply changed in memory: the scene, episodes, facts, intentions, and the emotional state
 * every time; beliefs every `beliefRevisionInterval` replies; and the summary when messages are about to leave
 * the recent ones. A failed summary is reported, not thrown, and the earlier summary stays.
 *
 * @remarks
 * Every version records the reply as the message it was written after, and the emotional state comes last.
 * The emotional state moves by the change the reply's appraisal proposed, which Speak wrote to, or by Reflect's
 * own proposal when the reply keeps no appraisal. Episodes, facts, and beliefs carry a vector from the
 * embedder, or none when it failed. Nothing is written here.
 *
 * @throws {@link ProviderError} when a step fails, and the signal's reason when it is aborted.
 */
export async function workOutReflection(
  deps: ReflectionDependencies,
  input: ReflectionInput,
): Promise<ReflectionResult> {
  const { cast, model, messages, versions, values, isQuiet = false, signal } = input;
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
  const exchange = listExchange(messages, cast.character.id, findReflectedThrough(versions));
  const pinnedIds = new Set(input.pins.map(({ entryId }) => entryId));
  const pinned = input.pins.map(({ entry }) => entry.text);
  const revisable = memory.facts.filter(({ entryId }) => !pinnedIds.has(entryId));
  const factRefs = refsFor("F", selectRevisable(revisable, exchange, MAX_ENTRIES_SHOWN));
  const intentionRefs = refsFor(
    "I",
    selectRevisable(
      memory.intentions.filter(({ entry }) => entry.status === "open"),
      exchange,
      MAX_ENTRIES_SHOWN,
    ),
  );
  const knownGrudges = listKnownGrudges(memory);
  const writer = createVersionWriter(deps, cast, input.place ?? reply.id);

  const reflect = async () => {
    const { reference, task } = writeReflectTask(cast, {
      pinned,
      facts: referenced(factRefs),
      intentions: referenced(intentionRefs),
      limits: values,
      exchangeLength: exchange.length,
    });
    const prompt = composePrompt({
      cast,
      summary,
      recent,
      notes: { scene: memory.scene?.entry, grudges: knownGrudges.map(({ entry }) => entry), emotions, reference },
      task,
    });
    const request = { model, name: "reflection", ...prompt, signal };
    return cast.others.length
      ? deps.provider.generateObject({ ...request, schema: CastReflectionSchema })
      : deps.provider.generateObject({ ...request, schema: ReflectionSchema });
  };

  const summarise = async () => {
    if (!input.shouldSummarise) {
      return undefined;
    }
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
    const prompt = composePrompt({ cast, summary, recent, notes: { scene: memory.scene?.entry, reference }, task });
    const answer = await deps.provider.generateObject({
      model,
      name: "summary",
      schema: SummaryAnswerSchema,
      ...prompt,
      signal,
    });
    return { text: clip(answer.summary.trim(), STORED_SUMMARY), throughMessageId: retiring.at(-1)!.id };
  };

  // The summary does not depend on the reflection, so the two requests run together. A failed summary leaves the
  // earlier one in place and fails nothing else, so a model that cannot write one still keeps memory moving.
  const [answer, summarised] = await Promise.all([
    reflect(),
    summarise().then(
      (value) => ({ value }),
      (error: unknown) => {
        if (signal?.aborted || !(error instanceof ProviderError) || error.kind === "aborted") {
          throw error;
        }
        return { value: undefined, hasFailed: true };
      },
    ),
  ]);
  const newSummary = summarised.value;

  const scene = fitScene(answer.scene);
  if (!isSameScene(scene, memory.scene?.entry)) {
    writer.write(SINGLE_ENTRY_IDS.scene, scene);
  }
  const episodeMessageIds = exchange.map(({ id }) => id).slice(-STORED_IDS);
  const episodes = answer.episodes
    .filter(({ text }) => text.trim() && !pinned.includes(text.trim()))
    .slice(0, values.maxNewEpisodes);
  const written = episodes.map(({ text, importance, intensity }) => ({
    importance,
    intensity,
    entryId: deps.ids(),
    text: clip(text.trim(), STORED_TEXT),
  }));
  for (const { entryId, text, importance, intensity } of written) {
    writer.write(entryId, {
      kind: "episode",
      text,
      messageIds: episodeMessageIds,
      importance,
      intensity,
    });
  }
  const known = new Set([...memory.facts.map(({ entry }) => entry.text), ...pinned]);
  writeFacts(known, factRefs, answer, values.maxNewFacts, writer, deps.ids);
  writeIntentions(cast, intentionRefs, answer, values.maxNewIntentions, writer, deps.ids);
  // The change Speak was told about, kept in the reply's thoughts. An edited reply, whose thoughts the edit
  // dropped, an imported one, one from a run without Appraise, and what a quiet character heard have none, and
  // Reflect's own is used.
  const appraisal = isQuiet ? undefined : parseAppraisal(reply.thoughts);
  const proposal = appraisal ?? {
    ...answer,
    others: "others" in answer ? findOthers(cast, answer.others) : undefined,
  };
  // Behind a grudge goes the episode of this exchange that affected the character the most. Reflect's own
  // grudges also stand in when an earlier edit took back one the appraisal moves.
  const behind = [...written].sort((a, b) => b.intensity - a.intensity || b.importance - a.importance)[0]?.entryId;
  const changedGrudges =
    (appraisal?.grudges && applyGrudgeMoves(memory.grudges, appraisal.grudges, behind)) ??
    applyGrudgeMoves(
      memory.grudges,
      resolveGrudges(cast, {
        known: knownGrudges,
        changes: answer.grudges,
        limit: values.maxNewGrudges,
        ids: deps.ids,
      }),
      behind,
    ) ??
    [];
  for (const { entryId, entry } of changedGrudges) {
    writer.write(entryId, entry);
  }
  const nextEmotions = moveEmotions(input, emotions, {
    changes: listChanges(proposal),
    mood: proposal.mood,
    company: isQuiet ? new Set() : listCompany(cast, { exchange, scene }),
    grudges: [
      ...memory.grudges.filter(({ entryId }) => !changedGrudges.some((changed) => changed.entryId === entryId)),
      ...changedGrudges,
    ],
  });
  if (newSummary) {
    writer.write(SINGLE_ENTRY_IDS.summary, { kind: "summary", ...newSummary });
  }

  const replies = listReplies(messages, cast.character.id);
  const replyNumber = replies.length;
  if (!isQuiet && replyNumber % values.beliefRevisionInterval === 0) {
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
      const prompt = composePrompt({
        cast,
        summary,
        recent,
        notes: { scene, reference },
        task,
      });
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

  writer.write(SINGLE_ENTRY_IDS.emotions, { kind: "emotions", ...nextEmotions });
  const hasEmbedderFailed = await embedVersions(deps.embedder, writer.versions, signal);
  const outcome = "hasFailed" in summarised ? "failed" : newSummary ? "written" : undefined;
  return { versions: writer.versions, hasEmbedderFailed, ...(outcome ? { summary: outcome } : {}) };
}
