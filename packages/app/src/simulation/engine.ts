import { StoreError } from "@codenhub/store";
import { formatPath } from "@codenhub/validation";

import { ProviderError, type ModelInfo, type TextProvider } from "../ai/types";
import type { IdSource } from "../ids";
import { orderVersions } from "../memory/order";
import { isPinned, PINS_MAX, withPin, type PinnableEntry } from "../memory/pins";
import {
  ENTRY_IDS_MAX,
  MemoryEntrySchema,
  SINGLE_ENTRY_IDS,
  START,
  type MemoryEntry,
  type MemoryVersion,
} from "../memory/schema";
import { EmbedderError, type Embedder } from "../memory/types";
import { createUseMeter, type UseMeter } from "../models/use-meter";
import { StorageError } from "../storage/errors";
import type { Storage } from "../storage/types";
import { isActive, listActive } from "../stories/cast";
import { listDirectionsFor } from "../stories/directions";
import {
  DIRECTIONS_MAX,
  FIRST_BRANCH_ID,
  hasHeard,
  lastBranch,
  replyOf,
  StorySchema,
  USER,
  type Branch,
  type BranchRef,
  type Character,
  type Direction,
  type LineRef,
  type Message,
  type Relationship,
  type Story,
} from "../stories/schema";
import { listUnsure, settingsAtSplit, type SplitLines } from "./branching";
import { ONCE_ROUND_MESSAGES, STARTING_VALUES, SUMMARY_RETRY_REPLIES, type SimulationValues } from "./constants";
import { createInitialEmotions, feelingsToward } from "./emotions";
import { SimulationError } from "./errors";
import { foldMemory, listPins, listSearchableEntries, type CurrentEntry, type CurrentMemory } from "./fold";
import { abortion, createLock, type Lock, type LockMode, type Release } from "./lock";
import { castOf, type StoryCast, type StoryPeople } from "./people";
import {
  runPipeline,
  type PipelineDesign,
  type PipelineEvent,
  type PipelineOutcome,
  type PipelineSettings,
  type PipelineSteps,
  type ThinkingStep,
} from "./pipeline";
import { usableEmbedding } from "./recall";
import { embedVersions, toStoredEmbedding, workOutReflection, type ReflectionResult } from "./reflect";
import { memoryAtReply, pinsAtReply, planReflectionWrites } from "./reflection-writes";
import {
  findReflectedThrough,
  listExchange,
  listHeard,
  listOwnVersions,
  listReplies,
  listSpeakers,
  listUnreflectedReplies,
} from "./replies";
import { createStoryStates } from "./story-states";
import { createTermIndex } from "./text-search";
import { clip } from "./tools";
import {
  findLatestScene,
  guessSpeaker,
  presumeListeners,
  roundLimit,
  runTurn,
  type NextSpeaker,
  type TurnDecision,
} from "./turn";

/** A failure a story operation reports; none carries story text. */
export type StoryFailure = ProviderError | StoreError | StorageError | EmbedderError | SimulationError;

/** What playing a story reports, in order; the round is over when the events end. */
export type ReplyEvent =
  /** The user's message was saved; it stays in the story whatever happens to the reply. */
  | { type: "sent"; message: Message }
  /** With several characters: who heard the latest message, and who speaks next, is being worked out. */
  | { type: "turn" }
  /** Who heard a message was settled, and is not whom it was saved with. */
  | { type: "heard"; message: Message }
  /** A step before the reply started, which the story shows as the character thinking. */
  | { type: "thinking"; characterId: string; step: ThinkingStep }
  /** More of the reply, as it streams. */
  | { type: "text"; characterId: string; text: string }
  /**
   * A reply is saved, with `isStopped` when the user stopped it, it reached the length a message keeps, or the
   * model reached the longest answer it may give, or
   * `isFiltered` when the provider's filter ended it. `message` is `undefined` when it was stopped before a word
   * was written. Another character's reply may follow.
   */
  | { type: "done"; message: Message | undefined; isMemoryBehind: boolean }
  /**
   * The reply failed, which ends the round; what was said before it is kept, and the reply can be retried.
   * `characterId` is left out when it failed before anybody was to speak.
   */
  | { type: "failed"; characterId?: string; error: StoryFailure; isMemoryBehind: boolean };

/** Which reply to write again, the latest when left out, and who writes it, whoever wrote it when left out. */
export interface AnotherVersion {
  messageId?: string;
  answerFrom?: string;
}

/** Where a new branch starts. */
export interface BranchPoint {
  /** The message it splits off at, or another version of a reply the branch shows. */
  messageId: string;
  /** What that message says instead, in the new branch alone, which then splits off at the message before it. */
  text?: string;
}

/** What the user says: a text, and, when they picked one, who answers it. */
export type Said = string | { text: string; answerFrom?: string };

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

/** A change to one entry the user made by hand, in one character's memory. */
export type MemoryCorrection = { characterId: string } & (
  | /** A new value; `entryId` names the entry to change, and is left out to add one. Single entries need none. */
    { entryId?: string; entry: MemoryEntry }
  /** Removes the entry. */
  | { entryId: string; isDeleted: true }
);

/** What a character would remember of a message, for the user to read before it is pinned. */
export interface MemoryProposal {
  characterId: string;
  /** What their memory says of it, or, when it says nothing, who said what. */
  text: string;
  /** Whether that memory is pinned already. */
  isPinned: boolean;
  /** Whether they have as many pinned as they can, and this would be one more. */
  isFull: boolean;
}

/** What characters are to remember for good, each in the words given. */
export interface Remembering {
  /** The message it is from, which each of them heard or said. Left out, each text is a fact the user adds. */
  messageId?: string;
  memories: readonly { characterId: string; text: string }[];
}

/** A pinned memory, and whose it is. */
export interface PinnedMemory {
  characterId: string;
  entryId: string;
  entry: PinnableEntry;
}

/** A change to the story that rebuilds memory from one message on. */
export interface MessageChange {
  kind: "edit" | "delete" | "heard";
  messageId: string;
}

/** What one character remembers now. */
export interface CharacterMemory extends CurrentMemory {
  /** The last message their memory reaches, or `undefined` when they reflected on none yet. */
  throughMessageId: string | undefined;
}

/** What can be changed about a story while it is played. */
export type StoryChange = Partial<Pick<Story, "cast" | "relations" | "sideCharacters" | "talk" | "directions">>;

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
    options: { mode: LockMode; signal?: AbortSignal },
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
 * Plays stories, one branch at a time: the reply pipeline, the memory each character keeps, and the rebuilding of
 * that memory after a change.
 *
 * @remarks
 * Every method takes the branch it works on, and reads, writes, and reports on that one alone, except that a
 * change to a message reaches every branch that holds it. The others' memory is then behind until they are played.
 * One reply is written at a time, and waits for a running reflection of the character who gives it, not for
 * another's. Whatever changes the story or its memory by hand waits for both; an edit or a delete first cancels
 * the reflections. Every method takes an `AbortSignal`. A round's events must be read to their end, or ended
 * with `return` (as `break` in a `for await` does), to let the story's next work start; aborting the signal
 * stops the reply being written, which keeps its text, and ends the round.
 */
export interface StoryEngine {
  /**
   * Saves the user's message, then has the characters answer it: one, or, with several, a round of them, each
   * reply ending with its own `done`. Without `answerFrom`, who answers is worked out.
   */
  send(ref: BranchRef, said: Said, signal?: AbortSignal): AsyncIterable<ReplyEvent>;
  /**
   * Picks the round up after its reply failed or was stopped before any text, with the same character, or
   * answers the user's latest message when it has no answer.
   */
  retry(ref: BranchRef, signal?: AbortSignal): AsyncIterable<ReplyEvent>;
  /**
   * Has the characters go on without the user writing: a round that starts with `answerFrom`, or with whoever is
   * worked out to be next. In a story with no messages, that character opens the scene, and nobody follows.
   */
  carryOn(ref: BranchRef, signal?: AbortSignal, answerFrom?: string): AsyncIterable<ReplyEvent>;
  /**
   * Writes a reply given since the user's last message again, as if it, what followed, and the memory of both did
   * not exist, heard by whoever heard it. The new version is on show once it has text, and the one before is kept
   * with its memory and with whatever answered it. When others had, they answer the new one too, as the rest of
   * the round; when nobody had, nobody does.
   */
  regenerate(ref: BranchRef, signal?: AbortSignal, options?: AnotherVersion): AsyncIterable<ReplyEvent>;
  /**
   * Puts another version of a reply given since the user's last message on show, with what followed it and the
   * memory of both. What was never remembered of it is reflected on in the background.
   *
   * @throws {@link SimulationError} `simulation.not-found` when the branch shows no version of that reply, or the
   * user wrote after it.
   */
  showVersion(ref: BranchRef, messageId: string, signal?: AbortSignal): Promise<void>;
  /**
   * Deletes a version of a reply, what followed it, and the memory of both.
   *
   * @returns False, with nothing deleted, when a branch shows it.
   */
  deleteVersion(ref: BranchRef, messageId: string, signal?: AbortSignal): Promise<boolean>;
  /**
   * The characters in the cast of whom nothing stored says whether they were there at that point, who are in a story
   * from before it was recorded. Whoever makes the branch says.
   *
   * @throws {@link SimulationError} `simulation.not-found` when the branch does not hold that message.
   */
  listUnsure(ref: BranchRef, point: BranchPoint, signal?: AbortSignal): Promise<string[]>;
  /**
   * Starts a branch at a message, with the cast that was there, `present` among them when {@link listUnsure} names
   * them, and has the story open on it. Nothing is sent, unless a character's message says something else, which is
   * then reflected on in the background; after one of the user's, {@link retry} has the characters answer.
   *
   * @throws {@link SimulationError} `simulation.not-found` when the branch does not hold that message, and
   * `simulation.invalid-input` for a text storage would not keep.
   */
  startBranch(
    ref: BranchRef,
    point: BranchPoint,
    options?: { present?: readonly string[]; signal?: AbortSignal },
  ): Promise<BranchRef>;
  /** Has the story open on this branch from now on. When the story was last played does not change. */
  openBranch(ref: BranchRef, signal?: AbortSignal): Promise<void>;
  /**
   * Deletes a branch with the messages and the memory no other uses.
   *
   * @returns False, with nothing deleted, when it is the story's only one, or is gone.
   */
  deleteBranch(ref: BranchRef, signal?: AbortSignal): Promise<boolean>;
  /**
   * How many steps a reply moved each level of what its speaker feels about the user, from what is stored.
   *
   * @returns `undefined` until the reply is reflected on.
   */
  readFeelingsChange(ref: BranchRef, messageId: string, signal?: AbortSignal): Promise<Relationship | undefined>;
  /**
   * Changes a message's text, discards the memory written from it on, and reflects again over each reply from
   * it on, in the background.
   *
   * @throws {@link SimulationError} `simulation.not-found` when the story has no such message.
   */
  editMessage(ref: BranchRef, messageId: string, text: string, signal?: AbortSignal): Promise<void>;
  /** Deletes a message, discards the memory written from it on, and reflects again over each reply after it. */
  deleteMessage(ref: BranchRef, messageId: string, signal?: AbortSignal): Promise<void>;
  /**
   * Corrects which characters heard a message, discards the memory written from it on, since they lived another
   * story, and reflects again over each reply from it on.
   *
   * @throws {@link SimulationError} `simulation.not-found` when the story has no such message, and
   * `simulation.invalid-input` for a listener who is not in the cast, or said it.
   */
  correctHeard(ref: BranchRef, messageId: string, heardBy: readonly string[], signal?: AbortSignal): Promise<void>;
  /** How many reflections a change would run, for the confirmation the story shows first. */
  countReflectionsAfter(ref: BranchRef, change: MessageChange, signal?: AbortSignal): Promise<number>;
  /** A character's current memory, as their steps read it. */
  readMemory(ref: BranchRef, characterId: string, signal?: AbortSignal): Promise<CharacterMemory>;
  /** The story's status, read now. */
  getStatus(ref: BranchRef, signal?: AbortSignal): Promise<StoryStatus>;
  /**
   * Writes a correction the user made by hand, as a version with source `user`, after the latest message, or
   * before the story's first message when it has none yet, where no change to a message discards it. One of
   * something known before the replies given since the user's last message is written before those, so it holds
   * for every version of them.
   *
   * @throws {@link SimulationError} `simulation.invalid-input` for an entry storage would not keep, naming the
   * field, `simulation.not-found` to delete an entry that does not exist, or for a character not in the cast, and
   * `simulation.too-many-pins` for an entry to pin when the character has as many as they can.
   */
  correctMemory(ref: BranchRef, correction: MemoryCorrection, signal?: AbortSignal): Promise<MemoryVersion>;
  /**
   * What each character who heard or said a message would remember of it, in the order of the cast.
   *
   * @throws {@link SimulationError} `simulation.not-found` when the branch does not hold that message.
   */
  proposeMemories(ref: BranchRef, messageId: string, signal?: AbortSignal): Promise<MemoryProposal[]>;
  /**
   * Pins a memory for each character named, in the words given, all of them or none. From a message, it is the
   * episode {@link proposeMemories} finds, or a new one.
   *
   * @throws {@link SimulationError} `simulation.invalid-input` for an empty text, one storage would not keep, or a
   * character who did not hear the message, `simulation.not-found` for a message the branch does not hold or a
   * character not in the cast, and `simulation.too-many-pins` when one has as many as they can.
   */
  remember(ref: BranchRef, remembering: Remembering, signal?: AbortSignal): Promise<void>;
  /** The memories of the branch's cast that are pinned and came from a message, which a change to it may affect. */
  listPinsFrom(ref: BranchRef, messageId: string, signal?: AbortSignal): Promise<PinnedMemory[]>;
  /**
   * Computes the vectors of entries whose vector is missing or from another model; the story screen calls it
   * when a story opens.
   *
   * @returns How many entries got a new vector.
   * @throws {@link EmbedderError} when the model could not be loaded or run.
   */
  reembed(ref: BranchRef, signal?: AbortSignal): Promise<number>;
  /**
   * Switches the story to another model, for its next reply and each reflection after; a reply or reflection
   * already running finishes on the model it started with. When the story was last played does not change.
   *
   * @throws {@link SimulationError} `simulation.story-missing` when the story no longer exists.
   */
  switchModel(ref: BranchRef, modelId: string, signal?: AbortSignal): Promise<void>;
  /**
   * Changes the story's cast, how they know each other, or how much they talk, from its next reply on. `change`
   * is given the story as it stands, read once nothing else can write it. When the story was last played does
   * not change.
   *
   * @throws {@link SimulationError} `simulation.story-missing` when the story no longer exists, and
   * `simulation.invalid-input` for a story storage would not keep.
   */
  updateStory(ref: BranchRef, change: (story: Story) => StoryChange, signal?: AbortSignal): Promise<Story>;
  /** Runs the reflections memory has missed, each character's in order, now. */
  catchUp(ref: BranchRef, signal?: AbortSignal): Promise<StoryStatus>;
  /** Resolves once the reflections running or queued for the story have finished. */
  whenIdle(ref: BranchRef): Promise<void>;
  /**
   * Calls the listener with the story's status now and whenever it changes.
   *
   * @returns A function that stops the calls.
   */
  subscribe(ref: BranchRef, listener: (status: StoryStatus) => void): () => void;
}

/** What the engine keeps about a branch while it is played. */
interface StoryState {
  ref: BranchRef;
  storyId: string;
  /** Tells the branch from every other. */
  key: string;
  /** The locks the story's work takes, by name, which its branches share; see `hold`. */
  locks: Map<string, Lock>;
  /**
   * Held for a whole round of the branch, from saving the user's message, so two messages sent at once never interleave;
   * reflections need not wait for it.
   */
  turn: Lock;
  /** Aborted to cancel every reflection running or queued, and replaced. */
  reflections: AbortController;
  /** Background catch-ups queued or running. */
  queued: number;
  /** Catch-ups running inside a reply or `catchUp`. */
  catchingUp: number;
  isReplying: boolean;
  /** The replies no reflection has caught up with, by who gave them. */
  unreflected: Map<string, number>;
  background: Set<Promise<void>>;
  listeners: Set<(status: StoryStatus) => void>;
  status: StoryStatus | undefined;
}

/** A round cut short by a reply that failed, or was stopped before a word, which `retry` picks up. */
interface InterruptedRound {
  /** The latest message when it happened: once another follows, there is nothing to pick up. */
  afterMessageId: string | undefined;
  /** Who was to speak, unless the round failed before that was known. */
  speaker: NextSpeaker | undefined;
  /** How many messages the round had. */
  spoken: number;
}

/** A round being played. */
interface Round {
  /** Who speaks next, once chosen by the user or taken up from a round cut short. */
  speaker: NextSpeaker | undefined;
  /** True when the round takes up one cut short, whose speaker was already worked out. */
  isResumed: boolean;
  /** Whether a character spoke since the round began, or was taken up. */
  hasSpoken: boolean;
  /** How many messages from characters the round has, those before it was cut short among them. */
  spoken: number;
  /** How many it may have. */
  limit: number;
  /** The latest message the round knows; another in its place ends the round. */
  afterMessageId: string | undefined;
  /** Who spoke last, until their reflection is queued. */
  unreflected: string | undefined;
  isOver: boolean;
  /** Prepares the round once the story can be read; what it throws fails the round. */
  begin?: (round: Round, latest: Message | undefined) => void;
}

/** What one character's reply is written from. */
interface Heard {
  /** Every message of the line it is written at the end of. */
  line: Message[];
  /** The messages they heard or said. */
  heard: Message[];
  /** Their memory. */
  versions: MemoryVersion[];
}

interface ReplyRequest {
  people: StoryPeople;
  speaker: NextSpeaker;
  /** Who hears the reply, until Turn settles it. */
  heardBy: string[];
  /** The reply it is another version of. */
  replacing?: Message;
  /** What it is written at the end of: the branch, or the part of it before the reply it is a version of. */
  line: LineRef;
  model: ModelInfo;
  meter: UseMeter;
}

interface TurnRequest {
  ref: BranchRef;
  people: StoryPeople;
  /** Every message of the branch, oldest first. */
  messages: Message[];
  round: Round;
  model: ModelInfo;
  meter: UseMeter;
}

type ModelListing = { ok: true; models: ModelInfo[] } | { ok: false; error: unknown };

const MAX_MESSAGE_TEXT = 100_000;
/** How much of a message a new memory of it is proposed with, for the user to shorten or rewrite. */
const PROPOSED_TEXT = 500;
/** An episode the user has a character remember, before they say more about it. */
const NEW_EPISODE = { importance: 3, intensity: 3 };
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

/** The replies no reflection has caught up with, by who gave them. */
function countByCharacter(messages: readonly Message[], versions: readonly MemoryVersion[]): Map<string, number> {
  return new Map(
    listSpeakers(messages).map((characterId) => [
      characterId,
      listUnreflectedReplies(messages, versions, characterId).length,
    ]),
  );
}

function isSameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item) => b.includes(item));
}

/** A character the user picked to speak, who then answers rather than cuts in. */
function choose(characterId: string): NextSpeaker {
  return { characterId, isCuttingIn: false };
}

/** Whether a message can be regenerated: the story's opening the user wrote, or picked, cannot. */
function isReplaceable(messages: readonly Message[], message: Message): boolean {
  return (
    message.author !== USER && (message.useId !== undefined || listReplies(messages, message.author).includes(message))
  );
}

/** The memory written before a message. */
function memoryBefore(versions: readonly MemoryVersion[], messageId: string): MemoryVersion[] {
  return versions.filter(({ afterMessageId }) => afterMessageId < messageId);
}

/** The place among the messages of the one given since the user's last message that has this id. */
function findSinceUser(messages: readonly Message[], isIt: (message: Message) => boolean): number {
  const index = messages.findLastIndex(isIt);
  return messages.slice(index + 1).some(({ author }) => author === USER) ? -1 : index;
}

/**
 * The message a correction of an entry belongs after: the latest, or the one before the replies that can still be
 * written again, when it was known before them and they say nothing of it, so that it holds for every version.
 * What the user pins without a message it came from is known before them too, since no reply told it.
 */
function findCorrectedPlace(
  messages: readonly Message[],
  { own, characterId, entryId, entry, isDeleted }: Correction & { own: readonly MemoryVersion[] },
): string | undefined {
  const isPinning = isPinned(entry) && !isDeleted;
  const known = [
    ...own.filter((version) => version.entryId === entryId).map(({ afterMessageId }) => afterMessageId),
    ...(isPinning ? (entry.messageIds ?? []) : []),
  ];
  const through = findReflectedThrough(own) ?? "";
  const isSettled = ({ id, author }: Message) =>
    author === USER ||
    known.some((place) => id <= place) ||
    // What a reply still to be reflected on does to the entry is not known, and must not undo the correction. It
    // cannot undo a pin.
    (!isPinning && author === characterId && id > through);
  if (messages.length === 0 || (known.length === 0 && !isPinning)) {
    return messages.at(-1)?.id;
  }
  return messages.findLast(isSettled)?.id ?? START;
}

/** One entry as a correction leaves it. */
interface Correction {
  characterId: string;
  entryId: string;
  entry: MemoryEntry;
  isDeleted: boolean;
}

/** What is corrected, as the branch stands while nothing else can write to it. */
interface Correcting {
  messages: readonly Message[];
  /** What a character of the cast remembers; any other is refused. */
  recall(characterId: string): { own: MemoryVersion[]; memory: CurrentMemory };
}

/** Checks an entry against what storage keeps. */
function checkEntry(entry: MemoryEntry): MemoryEntry {
  const checked = MemoryEntrySchema(entry);
  if (!checked.ok) {
    throw new SimulationError("simulation.invalid-input", {
      field: formatPath(checked.error.issues[0]?.path ?? []),
    });
  }
  return checked.value;
}

function listEntries(memory: CurrentMemory): Pick<CurrentEntry, "entryId" | "entry">[] {
  const { scene, summary, emotions, episodes, facts, beliefs, intentions, grudges } = memory;
  const singles = [scene, summary, emotions].filter((entry) => entry !== undefined);
  return [...singles, ...episodes, ...facts, ...beliefs, ...intentions, ...grudges];
}

/** The entry, with the messages a reflection learned it from when it is a fact being pinned, which its pin names. */
function withSources(
  { characterId, entryId, entry }: Correction,
  { messages, own }: { messages: readonly Message[]; own: readonly MemoryVersion[] },
): MemoryEntry {
  if (entry.kind !== "fact" || !isPinned(entry) || entry.messageIds) {
    return entry;
  }
  const learned = orderVersions(own).findLast((version) => version.entryId === entryId && version.source === "reflect");
  if (!learned) {
    return entry;
  }
  const heard = listHeard(messages, characterId).filter(({ id }) => id <= learned.afterMessageId);
  const before = memoryBefore(own, learned.afterMessageId);
  const exchange = listExchange(heard, characterId, findReflectedThrough(before)).slice(-ENTRY_IDS_MAX);
  return exchange.length > 0 ? { ...entry, messageIds: exchange.map(({ id }) => id) } : entry;
}

/** The episode a character keeps of a message, by its words, or the one the user had them remember it as. */
function findEpisodeOf({ id, text }: Message, { episodes }: CurrentMemory): CurrentEntry<"episode"> | undefined {
  const from = episodes.filter(({ entry }) => entry.messageIds.includes(id));
  const scores = createTermIndex(from.map(({ entry }) => entry.text)).score(text);
  const best = Math.max(0, ...scores);
  return best > 0
    ? from[scores.indexOf(best)]
    : from.find(({ entry }) => isPinned(entry) && entry.messageIds.length === 1);
}

/** Whether a character who has others around heard more than they can carry without reflecting on it. */
function hasHeardTooMuch({ heard, versions }: Heard, cast: StoryCast, values: SimulationValues): boolean {
  const through = findReflectedThrough(versions);
  const since = heard.slice(0, -1).filter(({ id }) => through === undefined || id > through);
  return cast.others.length > 0 && since.length > values.maxQuietMessages;
}

/** Each entry's latest version id. */
function latestVersionIds(versions: readonly MemoryVersion[]): Map<string, string> {
  return new Map(orderVersions(versions).map(({ entryId, id }) => [entryId, id]));
}

function keyOf({ storyId, branchId }: BranchRef): string {
  return `${storyId}:${branchId}`;
}

/**
 * The first branch to share a reply with another, if any does. What the user corrected right after the reply once
 * it had split off is one branch's, and the reply's reflection, which every branch reads, must not repeat it.
 */
function findSharedSince(branches: readonly Branch[], replyId: string): string | undefined {
  return branches.find(({ id, splitId }) => id !== FIRST_BRANCH_ID && splitId !== undefined && splitId >= replyId)?.id;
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

async function* failFast(
  error: unknown,
  signal: AbortSignal | undefined,
  characterId?: string,
): AsyncGenerator<ReplyEvent> {
  if (isAbort(error, signal)) {
    yield stopped();
    return;
  }
  if (isStoryFailure(error)) {
    yield { type: "failed", ...(characterId ? { characterId } : {}), error, isMemoryBehind: false };
    return;
  }
  throw error;
}

/** Holds the Web Lock `name` until the returned function is called. */
async function holdAcrossTabs(
  locks: StoryLockManager,
  name: string,
  { mode, signal }: { mode: LockMode; signal: AbortSignal | undefined },
): Promise<Release> {
  let release!: Release;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let grant!: () => void;
  const granted = new Promise<void>((resolve) => {
    grant = resolve;
  });
  const request = locks.request(name, signal ? { mode, signal } : { mode }, async () => {
    grant();
    await released;
  });
  // The request settles only once released, unless it is aborted while it waits, which rejects it.
  await Promise.race([granted, request]);
  return release;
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
  const storyLocks = createStoryStates(
    () => new Map<string, Lock>(),
    (storyId: string) => storyId,
  );
  const createState = (ref: BranchRef): StoryState => ({
    ref,
    storyId: ref.storyId,
    key: keyOf(ref),
    locks: storyLocks.peek(ref.storyId)!,
    turn: createLock(),
    reflections: new AbortController(),
    queued: 0,
    catchingUp: 0,
    isReplying: false,
    unreflected: new Map(),
    background: new Set(),
    listeners: new Set(),
    status: undefined,
  });
  const states = createStoryStates(createState, keyOf);
  /** Branches whose embedder failed the last time it was used; kept apart, as a branch's state ends once idle. */
  const failingEmbedder = new Set<string>();
  /** For each character whose last summary rewrite failed, by branch, the number of the reply that it followed. */
  const failingSummary = new Map<string, Map<string, number>>();
  /** The rounds `retry` can pick up, by branch; only the latest of each, for as long as the engine lives. */
  const interrupted = new Map<string, InterruptedRound>();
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

  function enter(ref: BranchRef): StoryState {
    storyLocks.enter(ref.storyId);
    return states.enter(ref);
  }

  function leave(ref: BranchRef) {
    states.leave(ref);
    storyLocks.leave(ref.storyId);
  }

  /** Runs `work` while holding the branch's state, so nothing else starts it afresh meanwhile. */
  async function inStory<T>(ref: BranchRef, work: (state: StoryState) => Promise<T>): Promise<T> {
    const state = enter(ref);
    try {
      return await work(state);
    } finally {
      leave(ref);
    }
  }

  /**
   * Holds the branch's state for a whole reply.
   *
   * @yields The events of `body`.
   */
  async function* inStoryReply(
    ref: BranchRef,
    body: (state: StoryState) => AsyncGenerator<ReplyEvent>,
  ): AsyncGenerator<ReplyEvent> {
    const state = enter(ref);
    try {
      yield* body(state);
    } finally {
      leave(ref);
    }
  }

  /**
   * Takes one of the story's locks, in this tab and across the browser's.
   *
   * Other tabs play the same story over the same storage, which has no transactions: without locks between
   * them, one tab's reflection or re-embed can write over what another just changed, such as memory an edit
   * discarded or a fact the user deleted. The tab's own lock keeps its work in the order it asked; the Web Lock
   * then holds against the other tabs for as long as the work runs.
   *
   * The story's branches share its locks, since they share its messages and the memory of them. There are four
   * kinds, always taken in this order, so no two pieces of work wait for each other:
   *
   * - The story's, shared by replies and reflections, which only add to it, and exclusive to whatever changes
   *   what is there, such as an edit, a correction, or a new cast.
   * - `reply`, exclusive, so one reply is written at a time.
   * - One for each character, exclusive, so a reply waits for its own character's reflection and for no other.
   * - `append`, exclusive, so a new message is saved after the latest one, which another tab may have just added.
   */
  async function hold(
    state: StoryState,
    name: "" | ":reply" | ":append" | `:character:${string}`,
    { mode, signal }: { mode: LockMode; signal: AbortSignal | undefined },
  ): Promise<Release> {
    let lock = state.locks.get(name);
    if (!lock) {
      lock = createLock();
      state.locks.set(name, lock);
    }
    const release = await lock.acquire(signal, mode);
    if (!locks) {
      return release;
    }
    try {
      const releaseAcrossTabs = await holdAcrossTabs(locks, `racter:story:${state.storyId}${name}`, { mode, signal });
      return () => {
        releaseAcrossTabs();
        release();
      };
    } catch (error) {
      release();
      throw error;
    }
  }

  const holdStory = (state: StoryState, mode: LockMode, signal: AbortSignal | undefined) =>
    hold(state, "", { mode, signal });

  const holdCharacter = (state: StoryState, characterId: string, signal: AbortSignal | undefined) =>
    hold(state, `:character:${characterId}`, { mode: "exclusive", signal });

  /** Runs `work` while nothing else reads or writes the story. */
  async function holding<T>(state: StoryState, signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
    const release = await holdStory(state, "exclusive", signal);
    try {
      return await work();
    } finally {
      release();
    }
  }

  /**
   * Runs `work`, which changes only which messages a branch reads, between replies. It need not wait for a
   * reflection that is running, since that stays true of the line it reads.
   */
  async function betweenReplies<T>(
    state: StoryState,
    signal: AbortSignal | undefined,
    work: () => Promise<T>,
  ): Promise<T> {
    const releases: Release[] = [];
    try {
      releases.push(await holdStory(state, "shared", signal));
      releases.push(await hold(state, ":reply", { mode: "exclusive", signal }));
      releases.push(await hold(state, ":append", { mode: "exclusive", signal }));
      return await work();
    } finally {
      for (const release of releases.reverse()) {
        release();
      }
    }
  }

  function setEmbedderFailing(state: StoryState, hasFailed: boolean) {
    if (hasFailed) {
      failingEmbedder.add(state.key);
    } else {
      failingEmbedder.delete(state.key);
    }
  }

  function describe(state: StoryState): StoryStatus {
    const isCatchingUp = state.queued > 0 || state.catchingUp > 0;
    const unreflectedReplies = [...state.unreflected.values()].reduce((sum, count) => sum + count, 0);
    return {
      activity: state.isReplying ? "replying" : isCatchingUp ? "reflecting" : "idle",
      unreflectedReplies,
      isMemoryBehind: unreflectedReplies > 0 && !isCatchingUp,
      isEmbedderFailing: failingEmbedder.has(state.key),
      isSummaryFailing: failingSummary.has(state.key),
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

  async function countUnreflected(ref: BranchRef): Promise<Map<string, number>> {
    const [messages, versions] = await Promise.all([storage.messages.list(ref), storage.memory.list(ref)]);
    return countByCharacter(messages, versions);
  }

  /** Reads how far memory reaches and tells the listeners; a failed read keeps the last count. */
  async function refresh(state: StoryState): Promise<void> {
    try {
      state.unreflected = await countUnreflected(state.ref);
    } catch (error) {
      // The status is advisory: the operation that asked for it has already reported its own outcome, and the
      // next read tries again. Anything but a storage failure is a defect and is not hidden.
      if (!(error instanceof StoreError || error instanceof StorageError)) {
        throw error;
      }
    }
    publish(state);
  }

  async function loadPeople(ref: BranchRef): Promise<StoryPeople> {
    const story = await storage.branches.getStory(ref);
    if (!story) {
      throw new SimulationError("simulation.story-missing");
    }
    const [persona, ...cast] = await Promise.all([
      storage.personas.get(story.personaId),
      ...story.cast.map(({ characterId }) => storage.characters.get(characterId)),
    ]);
    const characters = new Map<string, Character>();
    for (const character of cast) {
      if (character) {
        characters.set(character.id, character);
      }
    }
    if (!persona || characters.size < story.cast.length) {
      throw new SimulationError("simulation.story-missing");
    }
    return { story, persona, characters };
  }

  /**
   * The story's branches. From here on, new ids sort after all of theirs, which a clock ahead of this one may have
   * made: what is written from now on must not pass for what was there before they split off.
   */
  async function followBranches(storyId: string): Promise<Branch[]> {
    const branches = await storage.branches.list(storyId);
    const latest = branches.findLast(({ id }) => id !== FIRST_BRANCH_ID);
    if (latest) {
      ids(latest.id);
    }
    return branches;
  }

  /** Saves a new message after the branch's latest, which another tab may have added since the story was read. */
  async function append(state: StoryState, message: Message): Promise<Message> {
    const { ref } = state;
    const release = await hold(state, ":append", { mode: "exclusive", signal: undefined });
    try {
      const latestId = (await storage.messages.list(ref)).at(-1)?.id;
      const isFirst = ref.branchId === FIRST_BRANCH_ID;
      const before = [latestId ?? "", isFirst ? "" : ref.branchId].reduce((a, b) => (a > b ? a : b));
      const placed: Message = {
        ...message,
        id: message.id > before ? message.id : ids(before),
        parentId: latestId ?? null,
        ...(isFirst ? {} : { branchId: ref.branchId }),
      };
      await storage.messages.put(placed);
      return placed;
    } finally {
      release();
    }
  }

  /** Saves another version of a reply and has the branch show it, unless the user wrote on from the one before. */
  async function appendVersion(state: StoryState, message: Message, replacing: Message): Promise<Message> {
    const { ref, storyId } = state;
    const isFirst = ref.branchId === FIRST_BRANCH_ID;
    const release = await hold(state, ":append", { mode: "exclusive", signal: undefined });
    try {
      const [line, all] = await Promise.all([storage.messages.list(ref), storage.messages.listAll(storyId)]);
      const versionOf = replyOf(replacing);
      const last = all.findLast((other) => replyOf(other) === versionOf) ?? replacing;
      const before = [line.at(-1)?.id ?? "", last.id, isFirst ? "" : ref.branchId].reduce((a, b) => (a > b ? a : b));
      const placed: Message = {
        ...message,
        id: message.id > before ? message.id : ids(before),
        parentId: line[line.findIndex(({ id }) => id === replacing.id) - 1]?.id ?? null,
        versionOf,
        ...(isFirst ? {} : { branchId: ref.branchId }),
      };
      if (findSinceUser(line, ({ id }) => id === replacing.id) < 0) {
        // Said so first, since a branch nobody chose a version on shows the newest.
        await storage.branches.show(ref, replacing.id);
        await storage.messages.put(placed);
      } else {
        await storage.messages.put(placed);
        await storage.branches.show(ref, placed.id);
      }
      return placed;
    } finally {
      release();
    }
  }

  async function readHeard(line: LineRef, characterId: string): Promise<Heard> {
    const [messages, versions] = await Promise.all([storage.messages.list(line), storage.memory.list(line)]);
    return {
      line: messages,
      heard: listHeard(messages, characterId),
      versions: listOwnVersions(versions, characterId),
    };
  }

  /**
   * Marks the story played now and drops the directions a reply used up, reading it again first, so a story deleted
   * meanwhile is never written back.
   */
  async function touchStory(ref: BranchRef, used: readonly Direction[]) {
    const story = await storage.branches.getStory(ref);
    if (!story) {
      throw new SimulationError("simulation.story-missing");
    }
    const usedIds = new Set(used.map(({ id }) => id));
    await storage.branches.putStory(ref, {
      ...story,
      ...(story.directions ? { directions: story.directions.filter(({ id }) => !usedIds.has(id)) } : {}),
      updatedAt: Math.max(story.updatedAt, now()),
    });
  }

  /** Marks the story played once a message is saved; the message stays saved whether or not this works. */
  async function touchAfterSave(ref: BranchRef, used: readonly Direction[] = []) {
    try {
      await touchStory(ref, used);
    } catch (error) {
      if (!isStoryFailure(error)) {
        throw error;
      }
      console.warn("The story's last-played time was not updated", failureCode(error));
    }
  }

  /**
   * Runs the reflections one character missed, oldest first, while the caller holds the character's lock and
   * shares the story's: those of the line given, or of the branch as it stands now. What it reads happened there
   * whichever version of a reply the branch shows by the time it is done.
   *
   * @returns False when the story changed under a reflection, which then wrote nothing.
   */
  async function catchUpHeld(
    state: StoryState,
    characterId: string,
    signal: AbortSignal,
    given?: LineRef,
  ): Promise<boolean> {
    const { ref, storyId } = state;
    state.catchingUp++;
    publish(state);
    let meter: UseMeter | undefined;
    const readOwn = async (line: LineRef, known?: MemoryVersion[]) => {
      const [listed, stored] = await Promise.all([storage.messages.list(line), known ?? storage.memory.list(line)]);
      return [listHeard(listed, characterId), listOwnVersions(stored, characterId)] as const;
    };
    try {
      const line = given ?? { ...ref, upTo: (await storage.messages.list(ref)).at(-1)?.id ?? null };
      const [people, branches] = await Promise.all([loadPeople(ref), followBranches(storyId)]);
      if (!people.characters.has(characterId)) {
        return true;
      }
      const cast = castOf(people, characterId);
      // Resolved once a reflection is to run: opening a story whose memory is not behind asks for no model list.
      let model: ModelInfo | undefined;
      let [messages, versions] = await readOwn(line);
      for (;;) {
        const unreflected = listUnreflectedReplies(messages, versions, characterId);
        state.unreflected.set(characterId, unreflected.length);
        publish(state);
        const reply = unreflected[0];
        if (!reply) {
          return true;
        }
        const read = messages.slice(0, messages.indexOf(reply) + 1);
        // oxlint-disable-next-line no-await-in-loop
        model ??= await resolveModel(cast.story.modelId, signal);
        meter ??= createUseMeter({ provider, storage, ids, now }, { modelId: model.id, storyId });
        const replyNumber = listReplies(read, characterId).length;
        const sharedSince = findSharedSince(branches, reply.id);
        // Each reflection reads the memory the one before it wrote, so they run in turn.
        // oxlint-disable-next-line no-await-in-loop
        const result = await workOutReflection(
          { provider: meter.provider, embedder, ids, now },
          {
            cast,
            model,
            messages: read,
            versions: memoryAtReply(versions, reply.id, sharedSince),
            pins: pinsAtReply(versions, reply.id, sharedSince),
            values: settings.values,
            isBounded: settings.steps.boundedEmotions,
            shouldSummarise: isSummaryDue(state, characterId, replyNumber),
            signal,
          },
        );
        // Read again, since the story may have changed; under the character's lock, nothing else wrote their memory.
        // oxlint-disable-next-line no-await-in-loop
        const [current, stored] = await readOwn(line, versions);
        if (!isSamePrefix(read, current)) {
          return false;
        }
        signal.throwIfAborted();
        // oxlint-disable-next-line no-await-in-loop
        versions = await writeReflection(stored, reply.id, result);
        messages = current;
        noteReflection(state, { characterId, replyNumber, result });
      }
    } finally {
      await meter?.settle("memory");
      state.catchingUp--;
      publish(state);
    }
  }

  /** Stores what a reflection worked out; returns the versions with it. */
  async function writeReflection(
    stored: readonly MemoryVersion[],
    replyId: string,
    result: ReflectionResult,
  ): Promise<MemoryVersion[]> {
    let versions = [...stored];
    for (const batch of planReflectionWrites({ versions: stored, replyId, written: result.versions, ids, now })) {
      // In order: the emotional state marks the reply reflected, so it is stored only once the rest is.
      // oxlint-disable-next-line no-await-in-loop
      await storage.memory.add(batch);
      versions = [...versions, ...batch];
    }
    return versions;
  }

  /** False while a character's failed summary rewrite waits to be asked for again. */
  function isSummaryDue({ key }: StoryState, characterId: string, replyNumber: number): boolean {
    const failedAt = failingSummary.get(key)?.get(characterId);
    // A reply number below the failed one means replies were deleted since, so the wait is over too.
    return failedAt === undefined || replyNumber < failedAt || replyNumber >= failedAt + SUMMARY_RETRY_REPLIES;
  }

  function noteReflection(
    state: StoryState,
    { characterId, replyNumber, result }: { characterId: string; replyNumber: number; result: ReflectionResult },
  ) {
    if (result.versions.some(({ embedding }) => embedding) || result.hasEmbedderFailed) {
      setEmbedderFailing(state, result.hasEmbedderFailed);
    }
    const failing = failingSummary.get(state.key) ?? new Map<string, number>();
    if (result.summary === "failed") {
      failingSummary.set(state.key, failing.set(characterId, replyNumber));
    } else if (result.summary === "written") {
      failing.delete(characterId);
      if (failing.size === 0) {
        failingSummary.delete(state.key);
      }
    }
  }

  /** Runs the missed reflections of each character at once, while the caller shares the story's lock. */
  async function catchUpAll(
    state: StoryState,
    characterIds: readonly string[],
    signal: AbortSignal | undefined,
  ): Promise<void> {
    const outcomes = await Promise.allSettled(
      characterIds.map(async (characterId) => {
        const own = state.reflections.signal;
        const combined = signal ? AbortSignal.any([signal, own]) : own;
        const release = await holdCharacter(state, characterId, combined);
        try {
          await catchUpHeld(state, characterId, combined);
        } finally {
          release();
        }
      }),
    );
    // One character's failure must not stop another's, so it is told once all are over.
    const failed = outcomes.find((outcome) => outcome.status === "rejected");
    if (failed) {
      throw failed.reason;
    }
  }

  async function runQueuedCatchUp(
    state: StoryState,
    signal: AbortSignal,
    characterIds: readonly string[] | undefined,
  ): Promise<void> {
    let release: Release | undefined;
    try {
      release = await holdStory(state, "shared", signal);
      await catchUpAll(state, characterIds ?? listSpeakers(await storage.messages.list(state.ref)), signal);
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

  /**
   * Queues a catch-up, of the characters given or of everyone who spoke; the caller holds the story's state,
   * which the catch-up holds too until it ends.
   */
  function scheduleCatchUp(state: StoryState, characterIds?: readonly string[]) {
    enter(state.ref);
    const { signal } = state.reflections;
    state.queued++;
    publish(state);
    // The job never rejects: nothing awaits it but `whenIdle`, which must still settle.
    const job = (async () => {
      try {
        await runQueuedCatchUp(state, signal, characterIds);
      } catch (error) {
        console.error("A reflection failed unexpectedly", failureCode(error));
      }
    })();
    state.background.add(job);
    void (async () => {
      await job;
      state.background.delete(job);
      leave(state.ref);
    })();
  }

  /** Cancels every reflection of the story running or queued. */
  function cancelReflections(state: StoryState) {
    state.reflections.abort(new ProviderError({ provider: provider.id, kind: "aborted" }));
    state.reflections = new AbortController();
  }

  /**
   * Has a character who heard more than they can carry reflect on it before they answer, up to the message
   * before the one they answer, which their reply's own reflection reads.
   */
  async function reflectOnQuiet(
    state: StoryState,
    { cast, model, line, heard, versions }: { cast: StoryCast; model: ModelInfo } & Heard,
    signal: AbortSignal,
  ): Promise<void> {
    const { branchId } = state.ref;
    const isShared = ({ id }: Message) => branchId !== FIRST_BRANCH_ID && id < branchId;
    // What they make of messages other branches share stays in this one, so it is written at the branch's own place.
    // That comes after all of those, the one they answer included when it is one of them.
    const read = isShared(heard.at(-1)!) ? heard : heard.slice(0, -1);
    const last = read.at(-1)!;
    // Once it has a message of its own before the one they answer, which they did not hear, that is a place too.
    const own = line.find((message) => !isShared(message) && message.id < heard.at(-1)!.id);
    const place = isShared(last) ? (own?.id ?? branchId) : last.id;
    const { id: characterId } = cast.character;
    const replyNumber = listReplies(read, characterId).length;
    const meter = createUseMeter({ provider, storage, ids, now }, { modelId: model.id, storyId: state.storyId });
    try {
      await followBranches(state.storyId);
      const result = await workOutReflection(
        { provider: meter.provider, embedder, ids, now },
        {
          cast,
          model,
          messages: read,
          isQuiet: true,
          place,
          versions: memoryAtReply(versions, place),
          pins: pinsAtReply(versions, place),
          values: settings.values,
          isBounded: settings.steps.boundedEmotions,
          shouldSummarise: isSummaryDue(state, characterId, replyNumber),
          signal,
        },
      );
      signal.throwIfAborted();
      await writeReflection(versions, place, result);
      noteReflection(state, { characterId, replyNumber, result });
    } finally {
      await meter.settle("memory");
    }
  }

  /**
   * Writes one character's reply while the caller holds the locks a reply needs. With `replacing`, it is
   * another version of that reply, and `line` ends before it.
   *
   * @yields The reply's events, ending with `done` or `failed`.
   * @returns The reply, or `undefined` when none was saved.
   */
  async function* replyHeld(
    state: StoryState,
    { people: stored, speaker, heardBy, replacing, line, model, meter }: ReplyRequest,
    signal: AbortSignal | undefined,
  ): AsyncGenerator<ReplyEvent, Message | undefined> {
    const { ref } = state;
    // A reply written again plays by the directions the old one used up, which the story no longer holds.
    const reused = replacing?.usedDirections ?? [];
    const directions = [...(stored.story.directions ?? []), ...reused];
    const people = { ...stored, story: { ...stored.story, directions } };
    const { characterId, isCuttingIn } = speaker;
    let isMemoryBehind = false;
    try {
      const cast = castOf(people, characterId);
      let known = await readHeard(line, characterId);
      const isBehind = () => listUnreflectedReplies(known.heard, known.versions, characterId).length > 0;
      // Memory of what other branches share, once this one goes on from it, is not written for a reply they share too.
      const isReplacingShared =
        replacing !== undefined && ref.branchId !== FIRST_BRANCH_ID && replacing.id < ref.branchId;
      const isQuiet = () => !isReplacingShared && hasHeardTooMuch(known, cast, settings.values);
      const ownReflections = state.reflections.signal;
      const catchUpSignal = signal ? AbortSignal.any([signal, ownReflections]) : ownReflections;
      const catchUp = async (work: () => Promise<unknown>) => {
        try {
          await work();
        } catch (error) {
          // The reply goes ahead on the memory it has, and says memory is behind: a story never stops because
          // its memory could not be written.
          if (signal?.aborted || !(isStoryFailure(error) || isAbort(error, catchUpSignal))) {
            throw error;
          }
        }
        known = await readHeard(line, characterId);
      };
      const wasBehind = isBehind();
      if (wasBehind || isQuiet()) {
        yield { type: "thinking", characterId, step: "catch-up" };
      }
      if (wasBehind) {
        await catchUp(() => catchUpHeld(state, characterId, catchUpSignal, line));
        isMemoryBehind = isBehind();
      }
      if (!isMemoryBehind && isQuiet()) {
        await catchUp(() => reflectOnQuiet(state, { cast, model, ...known }, catchUpSignal));
      }
      const pipeline = runPipeline(
        { provider: meter.provider, embedder, ids, now },
        {
          cast,
          model,
          messages: known.heard,
          versions: known.versions,
          isCuttingIn,
          heardBy,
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
          yield { ...step.value, characterId };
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
        const once = listDirectionsFor(stored.story.directions, characterId).filter(({ isOnce }) => isOnce);
        const usedDirections = [...reused, ...once].slice(-DIRECTIONS_MAX);
        message = { ...message, useId, ...(usedDirections.length ? { usedDirections } : {}) };
        message = replacing ? await appendVersion(state, message, replacing) : await append(state, message);
        await meter.record({ id: useId, kind: "reply", ...(message.isFiltered ? { refusal: "provider" } : {}) });
        await touchAfterSave(ref, once);
      }
      yield { type: "done", message, isMemoryBehind };
      return message;
    } catch (error) {
      if (isAbort(error, signal)) {
        yield { type: "done", message: undefined, isMemoryBehind };
        return undefined;
      }
      if (isStoryFailure(error)) {
        if (error instanceof ProviderError && error.isBlocked) {
          await meter.record({ id: ids(), kind: "reply", refusal: "provider" });
        }
        yield { type: "failed", characterId, error, isMemoryBehind };
        return undefined;
      }
      throw error;
    } finally {
      await meter.settle("unanswered");
    }
  }

  /**
   * Works out who heard the latest message and who speaks next, and saves the first.
   *
   * @yields `turn` when the model is asked, and `heard` when who heard the message changed.
   * @returns The speaker, or `undefined` when it is the user's turn, and whether Turn failed.
   */
  async function* decideTurn(
    { ref, people, messages, round, model, meter }: TurnRequest,
    signal: AbortSignal | undefined,
  ): AsyncGenerator<ReplyEvent, { speaker: NextSpeaker | undefined; hasFailed: boolean }> {
    const { story } = people;
    const active = listActive(story.cast);
    const cast = castOf(people, active[0]!);
    const latest = messages.at(-1);
    const isFirst = !round.hasSpoken;
    if (!latest) {
      return { speaker: round.speaker ?? { characterId: active[0]!, isCuttingIn: false }, hasFailed: false };
    }
    if (active.length === 1) {
      return { speaker: isFirst ? { characterId: active[0]!, isCuttingIn: false } : undefined, hasFailed: false };
    }
    const speakers = active.filter((characterId) => characterId !== latest.author);
    let speaker =
      round.speaker ??
      (isFirst && speakers.length === 1 ? { characterId: speakers[0]!, isCuttingIn: false } : undefined);
    // Who heard an earlier round's message was settled then, unless it was cut short, and the user may have
    // corrected it since; a message still heard by whom it was saved with was not.
    const presumed = presumeListeners(story, latest.author, messages.at(-2));
    const isUnsettled =
      !isFirst || ((latest.author === USER || latest.isStopped === true) && isSameSet(latest.heardBy, presumed));
    const isAsked = !speaker && (isFirst || round.spoken < round.limit);
    let decision: TurnDecision | undefined;
    let hasFailed = false;
    if (isUnsettled || isAsked) {
      yield { type: "turn" };
      try {
        const versions = await storage.memory.list(ref);
        decision = await runTurn(meter.provider, {
          cast,
          model,
          messages,
          scene: findLatestScene(versions),
          ...(isAsked ? { speakers } : {}),
          isFirst,
          values: settings.values,
          signal,
        });
      } catch (error) {
        if (isAbort(error, signal) || !(error instanceof ProviderError)) {
          throw error;
        }
        hasFailed = true;
      }
    }
    speaker ??= decision?.next;
    let heardBy = isUnsettled && decision ? decision.heardBy : latest.heardBy;
    if (isFirst && !speaker) {
      const characterId = guessSpeaker(cast, [...messages.slice(0, -1), { ...latest, heardBy }], speakers)!;
      speaker = { characterId, isCuttingIn: false };
    }
    if (speaker && latest.author === USER && !heardBy.includes(speaker.characterId)) {
      // Whoever answers the user heard them.
      heardBy = active.filter((id) => heardBy.includes(id) || id === speaker.characterId);
    }
    if (!isSameSet(heardBy, latest.heardBy)) {
      const message: Message = { ...latest, heardBy };
      await storage.messages.put(message);
      yield { type: "heard", message };
    }
    return { speaker, hasFailed };
  }

  /**
   * Plays one message of a round, or finds that the round is over.
   *
   * @yields What `decideTurn` and `replyHeld` yield, or how it failed or was stopped before either.
   */
  async function* playMessage(
    state: StoryState,
    round: Round,
    signal: AbortSignal | undefined,
  ): AsyncGenerator<ReplyEvent> {
    const { ref, storyId } = state;
    const releases: Release[] = [];
    let meter: UseMeter | undefined;
    let { speaker } = round;
    // Every way out but a reply that others may answer ends the round.
    round.isOver = true;
    try {
      releases.push(await holdStory(state, "shared", signal));
      releases.push(await hold(state, ":reply", { mode: "exclusive", signal }));
      const [people, messages] = await Promise.all([loadPeople(ref), storage.messages.list(ref)]);
      const latest = messages.at(-1);
      if (round.hasSpoken && latest?.id !== round.afterMessageId) {
        // The user wrote in another tab, or deleted what was just said: the round it belonged to is over.
        return;
      }
      if (!round.hasSpoken) {
        if (latest?.author === USER) {
          await touchAfterSave(ref);
        }
        round.begin?.(round, latest);
        round.afterMessageId = latest?.id;
        // Whoever opens the scene hands it to the user, who has yet to say who they are in it.
        round.limit = latest ? roundLimit(people.story, settings.values) : ONCE_ROUND_MESSAGES;
        if (round.speaker && !isActive(people.story.cast, round.speaker.characterId)) {
          round.speaker = undefined;
        }
        ({ speaker } = round);
      }
      const model = await resolveModel(people.story.modelId, signal);
      meter = createUseMeter({ provider, storage, ids, now }, { modelId: model.id, storyId });
      let hasFailed = false;
      if (!(round.isResumed && speaker)) {
        ({ speaker, hasFailed } = yield* decideTurn({ ref, people, messages, round, model, meter }, signal));
      }
      if (round.unreflected !== undefined) {
        // Only now that who heard them is settled, so their memory says who did.
        scheduleCatchUp(state, [round.unreflected]);
        round.unreflected = undefined;
      }
      if (!speaker || (round.hasSpoken && (hasFailed || round.spoken >= round.limit))) {
        return;
      }
      const { characterId } = speaker;
      releases.push(await holdCharacter(state, characterId, signal));
      const heardBy = presumeListeners(people.story, characterId, (await storage.messages.list(ref)).at(-1));
      const message = yield* replyHeld(state, { people, speaker, heardBy, line: ref, model, meter }, signal);
      if (!message) {
        interrupted.set(state.key, { afterMessageId: latest?.id, speaker, spoken: round.spoken });
        return;
      }
      interrupted.delete(state.key);
      round.hasSpoken = true;
      round.spoken++;
      round.afterMessageId = message.id;
      round.speaker = undefined;
      round.unreflected = characterId;
      round.isOver = hasFailed || signal?.aborted === true || listActive(people.story.cast).length === 1;
    } catch (error) {
      if (round.hasSpoken && isAbort(error, signal)) {
        return;
      }
      if (!(error instanceof SimulationError)) {
        interrupted.set(state.key, { afterMessageId: round.afterMessageId, speaker, spoken: round.spoken });
      }
      yield* failFast(error, signal, speaker?.characterId);
    } finally {
      // A turn that led to no reply only settled who heard, which is memory's to pay for.
      await meter?.settle("memory");
      for (const release of releases.reverse()) {
        release();
      }
    }
  }

  /**
   * Plays a round: messages from characters, until it is the user's turn.
   *
   * @yields The events of each message.
   */
  async function* playRound(
    state: StoryState,
    signal: AbortSignal | undefined,
    start: Partial<Round> = {},
  ): AsyncGenerator<ReplyEvent> {
    const round: Round = {
      speaker: undefined,
      isResumed: false,
      hasSpoken: false,
      spoken: 0,
      limit: ONCE_ROUND_MESSAGES,
      afterMessageId: undefined,
      unreflected: undefined,
      isOver: false,
      ...start,
    };
    state.isReplying = true;
    publish(state);
    try {
      while (!round.isOver) {
        yield* playMessage(state, round, signal);
      }
    } finally {
      state.isReplying = false;
      // Everyone's: the last reply's, and whatever was missed before or during the round.
      scheduleCatchUp(state);
    }
  }

  /**
   * Holds the story's turn, from saving the user's message to the end of the round it starts.
   *
   * @yields The events of `body`, or how it ended before it began.
   */
  async function* inTurn(
    state: StoryState,
    signal: AbortSignal | undefined,
    body: () => AsyncGenerator<ReplyEvent>,
  ): AsyncGenerator<ReplyEvent> {
    let release: Release;
    try {
      release = await state.turn.acquire(signal);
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
   * Writes another version of a reply, as `StoryEngine.regenerate` describes.
   *
   * @yields The new version's events, then those of whoever answers it.
   */
  async function* writeAgain(
    state: StoryState,
    signal: AbortSignal | undefined,
    { messageId, answerFrom }: AnotherVersion,
  ): AsyncGenerator<ReplyEvent> {
    const { ref, storyId } = state;
    const releases: Release[] = [];
    let rest: Partial<Round> | undefined;
    state.isReplying = true;
    publish(state);
    try {
      releases.push(await holdStory(state, "shared", signal));
      releases.push(await hold(state, ":reply", { mode: "exclusive", signal }));
      const [people, messages] = await Promise.all([loadPeople(ref), storage.messages.list(ref)]);
      const index = findSinceUser(messages, ({ id }) => id === (messageId ?? messages.at(-1)?.id));
      const replacing = messages[index];
      if (!replacing || !isReplaceable(messages, replacing)) {
        throw new SimulationError("simulation.nothing-to-regenerate");
      }
      const { author } = replacing;
      const cast = listActive(people.story.cast);
      const characterId = answerFrom ?? author;
      if (characterId !== author && !cast.includes(characterId)) {
        throw new SimulationError("simulation.invalid-input");
      }
      const line: LineRef = { ...ref, upTo: messages[index - 1]?.id ?? null };
      const known = await readHeard(line, characterId);
      if (
        listUnreflectedReplies(known.heard, known.versions, characterId).length > 0 ||
        hasHeardTooMuch(known, castOf(people, characterId), settings.values)
      ) {
        // Only to write what they missed: the reflection running otherwise is the old version's, which goes on.
        releases.push(await holdCharacter(state, characterId, signal));
      }
      const model = await resolveModel(people.story.modelId, signal);
      const meter = createUseMeter({ provider, storage, ids, now }, { modelId: model.id, storyId });
      const heardBy =
        characterId === author ? replacing.heardBy : cast.filter((id) => id !== characterId && hasHeard(replacing, id));
      const speaker = choose(characterId);
      const message = yield* replyHeld(state, { people, speaker, heardBy, replacing, line, model, meter }, signal);
      if (message && index < messages.length - 1 && cast.length > 1 && !signal?.aborted) {
        rest = {
          hasSpoken: true,
          spoken: index - messages.findLastIndex((message) => message.author === USER),
          limit: roundLimit(people.story, settings.values),
          afterMessageId: message.id,
          unreflected: characterId,
        };
      }
    } catch (error) {
      yield* failFast(error, signal, answerFrom);
    } finally {
      for (const release of releases.reverse()) {
        release();
      }
      if (!rest) {
        state.isReplying = false;
        scheduleCatchUp(state);
      }
    }
    if (rest) {
      yield* playRound(state, signal, rest);
    }
  }

  async function findMessage(ref: BranchRef, messageId: string): Promise<Message> {
    const message = (await storage.messages.list(ref)).find(({ id }) => id === messageId);
    if (!message) {
      throw new SimulationError("simulation.not-found");
    }
    return message;
  }

  /**
   * Runs `work`, which changes what was said, with nothing else running, and then has the reflections it
   * cancelled, and those of each reply from the change on, redone.
   */
  async function rewriteStory<T>(ref: BranchRef, signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
    signal?.throwIfAborted();
    return inStory(ref, async (state) => {
      cancelReflections(state);
      try {
        return await holding(state, signal, work);
      } finally {
        scheduleCatchUp(state);
      }
    });
  }

  /** What a branch started at that point has in common with this one. */
  async function readSplit(
    ref: BranchRef,
    { messageId, text }: BranchPoint,
  ): Promise<{ story: Story; message: Message; lines: SplitLines }> {
    const [story, line, all] = await Promise.all([
      storage.branches.getStory(ref),
      storage.messages.list(ref),
      storage.messages.listAll(ref.storyId),
    ]);
    if (!story) {
      throw new SimulationError("simulation.story-missing");
    }
    const message = all.find(({ id }) => id === messageId);
    const at = line.findIndex((other) => message !== undefined && replyOf(other) === replyOf(message));
    if (!message || at < 0) {
      throw new SimulationError("simulation.not-found");
    }
    if (text !== undefined) {
      return { story, message, lines: { from: line, shared: line.slice(0, at), author: message.author } };
    }
    return { story, message, lines: { from: line, shared: await storage.messages.list({ ...ref, upTo: messageId }) } };
  }

  /** An id for a new branch, after everything this one holds, as each of its places has to sort. */
  async function nextPlace(ref: BranchRef): Promise<string> {
    const [branches, messages, versions] = await Promise.all([
      storage.branches.list(ref.storyId),
      storage.messages.listAll(ref.storyId),
      storage.memory.list(ref),
    ]);
    const made = [...branches.filter(({ id }) => id !== FIRST_BRANCH_ID), ...messages, ...versions];
    return ids(made.reduce((latest, { id }) => (id > latest ? id : latest), ""));
  }

  /**
   * Writes what the user corrected, all of it or nothing, with nothing else reading or writing the story meanwhile.
   * `plan` works it out from the branch as it then stands.
   */
  async function correct(
    ref: BranchRef,
    signal: AbortSignal | undefined,
    plan: (correcting: Correcting) => Correction[],
  ): Promise<MemoryVersion[]> {
    return inStory(ref, async (state) => {
      try {
        return await holding(state, signal, async () => {
          const [story, messages, versions] = await Promise.all([
            storage.branches.getStory(ref),
            storage.messages.list(ref),
            storage.memory.list(ref),
            followBranches(ref.storyId),
          ]);
          if (!story) {
            throw new SimulationError("simulation.story-missing");
          }
          const recall = (characterId: string) => {
            if (!story.cast.some((member) => member.characterId === characterId)) {
              throw new SimulationError("simulation.not-found");
            }
            const own = listOwnVersions(versions, characterId);
            return { own, memory: foldMemory(own) };
          };
          signal?.throwIfAborted();
          const pins = new Map<string, Set<string>>();
          const written = plan({ messages, recall }).map((correction): MemoryVersion => {
            const { characterId, entryId, isDeleted } = correction;
            const { own, memory } = recall(characterId);
            const entry = withSources(correction, { messages, own });
            if (isPinned(entry) && !isDeleted) {
              const pinned = pins.get(characterId) ?? new Set(listPins(memory).map((pin) => pin.entryId));
              if (!pinned.has(entryId) && pinned.size >= PINS_MAX) {
                throw new SimulationError("simulation.too-many-pins");
              }
              pins.set(characterId, pinned.add(entryId));
            }
            const placeId = findCorrectedPlace(messages, { ...correction, entry, own });
            const id = ids();
            // Until a branch has a message of its own, the latest is one other branches share, and its own id stands
            // for the place after it. Before a story's first message, the version's own id stands for "after no
            // message": ids sort in the order they are made, so it sorts before every message written later, and no
            // change to one discards it.
            const afterMessageId =
              ref.branchId !== FIRST_BRANCH_ID && (placeId ?? "") < ref.branchId ? ref.branchId : (placeId ?? id);
            return {
              id,
              storyId: ref.storyId,
              characterId,
              entryId,
              afterMessageId,
              source: "user",
              createdAt: now(),
              entry,
              ...(isDeleted ? { isDeleted: true } : {}),
            };
          });
          const kept = written.filter(({ isDeleted }) => !isDeleted);
          if (kept.length > 0) {
            setEmbedderFailing(state, await embedVersions(embedder, kept, signal));
          }
          await storage.memory.add(written);
          return written;
        });
      } finally {
        await refresh(state);
      }
    });
  }

  return {
    send(ref, said, signal) {
      const { text, answerFrom } = typeof said === "string" ? { text: said } : said;
      return inStoryReply(ref, (state) =>
        inTurn(state, signal, async function* () {
          let message: Message;
          try {
            checkText(text);
            const { story } = await loadPeople(ref);
            const isAlone = listActive(story.cast).length === 1;
            const previous = isAlone ? undefined : (await storage.messages.list(ref)).at(-1);
            signal?.throwIfAborted();
            message = await append(state, {
              id: ids(),
              storyId: ref.storyId,
              author: USER,
              heardBy: presumeListeners(story, USER, previous),
              text,
              createdAt: now(),
            });
          } catch (error) {
            yield* failFast(error, signal);
            return;
          }
          yield { type: "sent", message };
          yield* playRound(state, signal, answerFrom ? { speaker: choose(answerFrom) } : {});
        }),
      );
    },

    retry(ref, signal) {
      return inStoryReply(ref, (state) =>
        inTurn(state, signal, async function* () {
          const cutShort = interrupted.get(state.key);
          yield* playRound(state, signal, {
            begin(round, latest) {
              if (cutShort && cutShort.afterMessageId === latest?.id) {
                round.speaker = cutShort.speaker;
                round.isResumed = true;
                round.spoken = cutShort.spoken;
              } else if (latest?.author !== USER) {
                throw new SimulationError("simulation.nothing-to-retry");
              }
            },
          });
        }),
      );
    },

    carryOn(ref, signal, answerFrom) {
      return inStoryReply(ref, (state) =>
        inTurn(state, signal, () => playRound(state, signal, answerFrom ? { speaker: choose(answerFrom) } : {})),
      );
    },

    regenerate(ref, signal, options = {}) {
      return inStoryReply(ref, (state) => inTurn(state, signal, () => writeAgain(state, signal, options)));
    },

    async showVersion(ref, messageId, signal) {
      await inStory(ref, (state) =>
        betweenReplies(state, signal, async () => {
          const [line, all] = await Promise.all([storage.messages.list(ref), storage.messages.listAll(ref.storyId)]);
          const version = all.find(({ id }) => id === messageId);
          const isReply = version !== undefined && version.author !== USER;
          if (!isReply || findSinceUser(line, (message) => replyOf(message) === replyOf(version)) < 0) {
            throw new SimulationError("simulation.not-found");
          }
          signal?.throwIfAborted();
          if (!(await storage.branches.show(ref, messageId))) {
            throw new SimulationError("simulation.not-found");
          }
          scheduleCatchUp(state);
        }),
      );
    },

    deleteVersion(ref, messageId, signal) {
      return rewriteStory(ref, signal, async () => {
        signal?.throwIfAborted();
        return storage.messages.deleteVersion(ref.storyId, messageId);
      });
    },

    async listUnsure(ref, point, signal) {
      signal?.throwIfAborted();
      const { story, lines } = await readSplit(ref, point);
      return listUnsure(story.cast, lines);
    },

    async startBranch(ref, point, { present = [], signal } = {}) {
      const { text } = point;
      if (text !== undefined) {
        checkText(text);
      }
      return inStory(ref, (state) =>
        betweenReplies(state, signal, async () => {
          const { story, message, lines } = await readSplit(ref, point);
          const settings = settingsAtSplit(story, lines, present);
          const splitId = lines.shared.at(-1)?.id;
          const branchId = await nextPlace(ref);
          signal?.throwIfAborted();
          const made = await storage.branches.split(ref, {
            id: branchId,
            name: "",
            ...(splitId === undefined ? {} : { splitId }),
            settings,
            createdAt: now(),
          });
          if (!made) {
            throw new SimulationError("simulation.not-found");
          }
          const started: BranchRef = { storyId: ref.storyId, branchId };
          if (text !== undefined) {
            const { storyId, author, heardBy } = message;
            await storage.messages.put({
              id: ids(branchId),
              storyId,
              parentId: splitId ?? null,
              branchId,
              author,
              heardBy: heardBy.filter((characterId) =>
                settings.cast.some((member) => member.characterId === characterId),
              ),
              text,
              createdAt: now(),
            });
          }
          await storage.branches.putStory(started, settings);
          if (text !== undefined ? message.author !== USER : state.queued + state.catchingUp > 0) {
            // What is being reflected on is part of this branch too, whose status has to say when it is done.
            await inStory(started, async (own) => scheduleCatchUp(own));
          }
          return started;
        }),
      );
    },

    async openBranch(ref, signal) {
      await inStory(ref, (state) =>
        betweenReplies(state, signal, async () => {
          const story = await storage.branches.getStory(ref);
          signal?.throwIfAborted();
          if (story && lastBranch(story).branchId !== ref.branchId) {
            await storage.branches.putStory(ref, story);
          }
        }),
      );
    },

    async deleteBranch(ref, signal) {
      signal?.throwIfAborted();
      return inStory(ref, async (state) => {
        cancelReflections(state);
        return holding(state, signal, async () => {
          signal?.throwIfAborted();
          return storage.branches.delete(ref);
        });
      });
    },

    async readFeelingsChange(ref, messageId, signal) {
      signal?.throwIfAborted();
      const [{ characters }, message, stored] = await Promise.all([
        loadPeople(ref),
        findMessage(ref, messageId),
        storage.memory.list({ ...ref, upTo: messageId }),
      ]);
      const character = characters.get(message.author);
      const own = listOwnVersions(stored, message.author);
      if (!character || findReflectedThrough(own) !== messageId) {
        return undefined;
      }
      const levelsIn = (versions: readonly MemoryVersion[]) =>
        feelingsToward(
          foldMemory(versions).emotions?.entry ?? createInitialEmotions(character.personality),
          USER,
          character.personality.temperament.relationship,
        ).levels;
      const before = levelsIn(memoryBefore(own, messageId));
      // What the user corrected after it is not what the reply did.
      const after = levelsIn(
        own.filter(({ source, afterMessageId }) => source === "reflect" || afterMessageId < messageId),
      );
      return {
        trust: after.trust - before.trust,
        affection: after.affection - before.affection,
        tension: after.tension - before.tension,
      };
    },

    async editMessage(ref, messageId, text, signal) {
      checkText(text);
      await rewriteStory(ref, signal, async () => {
        const message = await findMessage(ref, messageId);
        signal?.throwIfAborted();
        // Memory first, as deleting a message does: a failure in between leaves memory behind the story, which a
        // catch-up repairs, never memory of text the user took back.
        await storage.memory.discardFrom(ref.storyId, messageId);
        // A reply's thoughts are how it was decided; once the user rewrites it, they no longer describe it, and
        // its reflection falls back to proposing the emotional change itself.
        const rewritten: Message = { ...message, text };
        delete rewritten.thoughts;
        await storage.messages.put(rewritten);
      });
    },

    async deleteMessage(ref, messageId, signal) {
      await rewriteStory(ref, signal, async () => {
        signal?.throwIfAborted();
        await storage.messages.delete(ref.storyId, messageId);
      });
    },

    async correctHeard(ref, messageId, heardBy, signal) {
      await rewriteStory(ref, signal, async () => {
        const [{ story }, message] = await Promise.all([loadPeople(ref), findMessage(ref, messageId)]);
        const listeners = story.cast.map(({ characterId }) => characterId).filter((id) => id !== message.author);
        if (!heardBy.every((id) => listeners.includes(id))) {
          throw new SimulationError("simulation.invalid-input", { field: "heardBy" });
        }
        if (isSameSet(heardBy, message.heardBy)) {
          return;
        }
        signal?.throwIfAborted();
        // In the order an edit writes, for the same reason.
        await storage.memory.discardFrom(ref.storyId, messageId);
        await storage.messages.put({ ...message, heardBy: listeners.filter((id) => heardBy.includes(id)) });
      });
    },

    async countReflectionsAfter(ref, { kind, messageId }, signal) {
      signal?.throwIfAborted();
      const [messages, versions] = await Promise.all([storage.messages.list(ref), storage.memory.list(ref)]);
      const remaining = kind !== "delete" ? messages : messages.filter(({ id }) => id !== messageId);
      const counts = countByCharacter(remaining, memoryBefore(versions, messageId));
      return [...counts.values()].reduce((sum, count) => sum + count, 0);
    },

    async readMemory(ref, characterId, signal) {
      signal?.throwIfAborted();
      const own = listOwnVersions(await storage.memory.list(ref), characterId);
      return { ...foldMemory(own), throughMessageId: findReflectedThrough(own) };
    },

    async getStatus(ref, signal) {
      signal?.throwIfAborted();
      return inStory(ref, async (state) => {
        state.unreflected = await countUnreflected(ref);
        publish(state);
        return describe(state);
      });
    },

    async correctMemory(ref, correction, signal) {
      const [version] = await correct(ref, signal, ({ recall }) => {
        const { characterId } = correction;
        const { memory } = recall(characterId);
        if ("isDeleted" in correction) {
          const current = listEntries(memory).find(({ entryId }) => entryId === correction.entryId);
          if (!current) {
            throw new SimulationError("simulation.not-found");
          }
          return [{ characterId, entryId: current.entryId, entry: current.entry, isDeleted: true }];
        }
        const entry = checkEntry(correction.entry);
        const entryId =
          entry.kind in SINGLE_ENTRY_IDS
            ? SINGLE_ENTRY_IDS[entry.kind as keyof typeof SINGLE_ENTRY_IDS]
            : (correction.entryId ?? ids());
        return [{ characterId, entryId, entry, isDeleted: false }];
      });
      return version!;
    },

    async proposeMemories(ref, messageId, signal) {
      signal?.throwIfAborted();
      const [{ story, persona, characters }, messages, versions] = await Promise.all([
        loadPeople(ref),
        storage.messages.list(ref),
        storage.memory.list(ref),
      ]);
      const message = messages.find(({ id }) => id === messageId);
      if (!message) {
        throw new SimulationError("simulation.not-found");
      }
      const author = message.author === USER ? persona.name : characters.get(message.author)?.name;
      const said = clip(author ? `${author}: ${message.text}` : message.text, PROPOSED_TEXT);
      return story.cast
        .filter(({ characterId }) => hasHeard(message, characterId))
        .map(({ characterId }) => {
          const memory = foldMemory(listOwnVersions(versions, characterId));
          const episode = findEpisodeOf(message, memory)?.entry;
          const isAlready = episode !== undefined && isPinned(episode);
          return {
            characterId,
            text: episode?.text ?? said,
            isPinned: isAlready,
            isFull: !isAlready && listPins(memory).length >= PINS_MAX,
          };
        });
    },

    async remember(ref, { messageId, memories }, signal) {
      await correct(ref, signal, ({ messages, recall }) => {
        const message = messages.find(({ id }) => id === messageId);
        if (messageId !== undefined && !message) {
          throw new SimulationError("simulation.not-found");
        }
        return memories.map(({ characterId, text: written }) => {
          const { memory } = recall(characterId);
          const text = written.trim();
          if (!text || (message && !hasHeard(message, characterId))) {
            throw new SimulationError("simulation.invalid-input", { field: text ? "characterId" : "text" });
          }
          const known = message
            ? findEpisodeOf(message, memory)
            : memory.facts.find(({ entry }) => entry.text === text);
          const entry: PinnableEntry = message
            ? { ...NEW_EPISODE, messageIds: [message.id], ...known?.entry, kind: "episode", text }
            : { ...known?.entry, kind: "fact", text };
          return {
            characterId,
            entryId: known?.entryId ?? ids(),
            entry: checkEntry(withPin(entry, true)),
            isDeleted: false,
          };
        });
      });
    },

    async listPinsFrom(ref, messageId, signal) {
      signal?.throwIfAborted();
      const [story, versions] = await Promise.all([storage.branches.getStory(ref), storage.memory.list(ref)]);
      return (story?.cast ?? []).flatMap(({ characterId }) =>
        listPins(foldMemory(listOwnVersions(versions, characterId)))
          .filter(({ entry }) => entry.messageIds?.includes(messageId))
          .map(({ entryId, entry }) => ({ characterId, entryId, entry })),
      );
    },

    async reembed(ref, signal) {
      return inStory(ref, async (state) => {
        try {
          return await holding(state, signal, async () => {
            const stale = listSearchableEntries(foldMemory(await storage.memory.list(ref))).filter(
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
              const latest = latestVersionIds(await storage.memory.list(ref));
              signal?.throwIfAborted();
              // The one thing ever written over a version: the vector says what its text means and nothing new, and
              // a copy of the version would count as one more thing that happened.
              const fresh = batch.flatMap(({ version }, index) =>
                latest.get(version.entryId) === version.id
                  ? [{ ...version, embedding: toStoredEmbedding(embedder.model, vectors[index]!) }]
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

    async switchModel(ref, modelId, signal) {
      signal?.throwIfAborted();
      await inStory(ref, async (state) => {
        await holding(state, signal, async () => {
          // Read under the lock: a story deleted, or played, while this waited is never written back as it was.
          const story = await storage.branches.getStory(ref);
          if (!story) {
            throw new SimulationError("simulation.story-missing");
          }
          signal?.throwIfAborted();
          await storage.branches.putStory(ref, { ...story, modelId });
        });
      });
    },

    async updateStory(ref, change, signal) {
      signal?.throwIfAborted();
      return inStory(ref, async (state) =>
        holding(state, signal, async () => {
          const story = await storage.branches.getStory(ref);
          if (!story) {
            throw new SimulationError("simulation.story-missing");
          }
          const latestId = (await storage.messages.list(ref)).at(-1)?.id ?? null;
          const changed = { ...story, ...change(story) };
          const here = new Set(story.cast.map(({ characterId }) => characterId));
          const checked = StorySchema({
            ...changed,
            cast: changed.cast.map((member) =>
              here.has(member.characterId) ? member : { ...member, joinedAfterId: latestId },
            ),
          });
          if (!checked.ok) {
            throw new SimulationError("simulation.invalid-input", {
              field: formatPath(checked.error.issues[0]?.path ?? []),
            });
          }
          signal?.throwIfAborted();
          await storage.branches.putStory(ref, checked.value);
          return checked.value;
        }),
      );
    },

    async catchUp(ref, signal) {
      return inStory(ref, async (state) => {
        const release = await holdStory(state, "shared", signal);
        try {
          await catchUpAll(state, listSpeakers(await storage.messages.list(ref)), signal);
        } finally {
          release();
        }
        await refresh(state);
        return describe(state);
      });
    },

    async whenIdle(ref) {
      for (;;) {
        const state = states.peek(ref);
        if (!state || state.background.size === 0) {
          return;
        }
        // Waiting for each job may queue another, such as a reply's reflection, so the set is read again.
        // oxlint-disable-next-line no-await-in-loop
        await Promise.all(state.background);
      }
    },

    subscribe(ref, listener) {
      const state = enter(ref);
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
        leave(ref);
      };
    },
  };
}
