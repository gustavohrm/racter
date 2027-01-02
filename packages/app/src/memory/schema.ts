import {
  array,
  boolean,
  check,
  number,
  object,
  oneOf,
  optional,
  string,
  tagged,
  type Infer,
} from "@codenhub/validation";

import { CAST_MAX, ID, RelationshipSchema } from "../stories/schema";

/*
 * A story's memory, as docs/specs/simulation.md#memory describes it: entries of several kinds, each stored as
 * versions that are added. Only their vectors, and the message a deleted one leaves behind, are ever written again.
 * ./order.ts says which is the latest.
 * Each kind below is one variant of `MemoryEntrySchema`, which adds the `kind` property that tells them apart.
 */

/** The sizes an entry's text allows. The details panel's fields import these, so one stops where storage refuses. */
export const SHORT_TEXT_MAX = 2000;
export const SUMMARY_TEXT_MAX = 20_000;
export const PRESENT_ITEM_MAX = 200;
export const PRESENT_MAX = 30;
/** How many messages, or episodes, an entry names as what it came from. */
export const ENTRY_IDS_MAX = 200;

/** The place before a story's first message, for a version written after none: it sorts before every id. */
export const START = "0";

const SHORT_TEXT = string({ max: SHORT_TEXT_MAX });
const IDS = array(ID, { max: ENTRY_IDS_MAX });
/** How much an episode mattered to the character, or how strongly it affected them, from 1 to 5. */
const WEIGHT = number({ int: true, min: 1, max: 5 });
/** Set on what the user pinned, which ./pins.ts reads. */
const PIN = optional(boolean());

export const SceneSchema = object({
  place: SHORT_TEXT,
  present: array(string({ max: PRESENT_ITEM_MAX }), { max: PRESENT_MAX }),
  time: SHORT_TEXT,
  situation: SHORT_TEXT,
});

export const SummarySchema = object({
  text: string({ max: SUMMARY_TEXT_MAX }),
  /** The last message the summary covers. */
  throughMessageId: ID,
});

/** A number of replies for each relationship level. */
const REPLY_COUNTS = object({
  trust: number({ int: true, min: 0, max: 1_000_000 }),
  affection: number({ int: true, min: 0, max: 1_000_000 }),
  tension: number({ int: true, min: 0, max: 1_000_000 }),
});

/** What a character feels toward one person: the user's character, or another member of the cast. */
export const FeelingsSchema = object({
  /** `USER`, or a character's id. */
  person: ID,
  levels: RelationshipSchema,
  /** For each level, how many replies in a row proposed no change to it, which drives drift to temperament. */
  quietReplies: REPLY_COUNTS,
  /** For each level, how many replies have pushed it away from the middle since it last moved. */
  pushes: REPLY_COUNTS,
});
export type Feelings = Infer<typeof FeelingsSchema>;

export const EmotionsSchema = object({
  mood: SHORT_TEXT,
  /** One for each person who matters: at most the user's character and the rest of the cast. */
  relationships: array(
    FeelingsSchema,
    { max: CAST_MAX },
    check((relationships) => new Set(relationships.map(({ person }) => person)).size === relationships.length),
  ),
});

export const EpisodeSchema = object({
  text: SHORT_TEXT,
  /** The messages it came from, oldest first. */
  messageIds: IDS,
  importance: WEIGHT,
  intensity: WEIGHT,
  isPinned: PIN,
});

export const FactSchema = object({
  text: SHORT_TEXT,
  isPinned: PIN,
  /** The messages a pinned one came from, oldest first; none when the user wrote it. */
  messageIds: optional(IDS),
});

export const BeliefSchema = object({
  text: SHORT_TEXT,
  /** The episodes behind it. */
  episodeIds: IDS,
});

export const INTENTION_STATUSES = ["open", "kept", "broken"] as const;

export const IntentionSchema = object({
  text: SHORT_TEXT,
  /** Whose plan or promise it is: `USER`, or a character's id, the one who remembers it included. */
  holder: ID,
  status: oneOf(INTENTION_STATUSES),
});

/** From the lightest: a grudge opened again after it was forgiven goes one deeper. */
export const GRUDGE_DEPTHS = ["slight", "hurt", "betrayal"] as const;
export const GRUDGE_STATUSES = ["open", "softened", "forgiven"] as const;

export const GrudgeSchema = object({
  /** Who it is against: `USER`, or a character's id. */
  person: ID,
  /** What they did. */
  text: SHORT_TEXT,
  /** The episodes behind it. */
  episodeIds: IDS,
  depth: oneOf(GRUDGE_DEPTHS),
  /** What would mend it. */
  mends: SHORT_TEXT,
  status: oneOf(GRUDGE_STATUSES),
});

export const MemoryEntrySchema = tagged("kind", {
  scene: SceneSchema,
  summary: SummarySchema,
  emotions: EmotionsSchema,
  episode: EpisodeSchema,
  fact: FactSchema,
  belief: BeliefSchema,
  intention: IntentionSchema,
  grudge: GrudgeSchema,
});
export type MemoryEntry = Infer<typeof MemoryEntrySchema>;
export type MemoryKind = MemoryEntry["kind"];
export type MemoryEntryOf<TKind extends MemoryKind> = Extract<MemoryEntry, { kind: TKind }>;

/** The entries there is one of at most, in each character's memory, under these fixed entry ids. */
export const SINGLE_ENTRY_IDS = { scene: "scene", summary: "summary", emotions: "emotions" } as const;

export const MEMORY_SOURCES = ["reflect", "user"] as const;

export const EmbeddingSchema = object({
  /** The model that computed the vector; a vector from another model is computed again. */
  model: string({ min: 1, max: 200 }),
  vector: array(number({ min: -1, max: 1 }), { max: 4096 }),
});
export type Embedding = Infer<typeof EmbeddingSchema>;

export const MemoryVersionSchema = object({
  /** Sorts in the order versions were written. */
  id: ID,
  storyId: ID,
  /** Whose memory it is. */
  characterId: ID,
  /** Stays the same across an entry's versions. */
  entryId: ID,
  /** The message this version was written after; editing or deleting it, or an earlier one, discards it. */
  afterMessageId: ID,
  source: oneOf(MEMORY_SOURCES),
  createdAt: number({ int: true, min: 0 }),
  entry: MemoryEntrySchema,
  /** Set on the version that deletes its entry; `entry` then repeats the last value. */
  isDeleted: optional(boolean()),
  embedding: optional(EmbeddingSchema),
});
export type MemoryVersion = Infer<typeof MemoryVersionSchema>;
