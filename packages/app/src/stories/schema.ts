import { array, boolean, number, object, oneOf, optional, string, type Infer } from "@codenhub/validation";

/*
 * The records docs/specs/stories.md defines, as schemas. Every value read from storage is checked against
 * one, because an older version of Racter, or a hand edit, can have written something else. Every string and
 * list has a maximum, as docs/guidelines/security.md requires of untrusted input.
 */

/** The sizes the records allow. The forms import these, so a field stops where storage would refuse. */
export const NAME_MAX = 100;
export const LONG_TEXT_MAX = 20_000;
export const PERSONALITY_TEXT_MAX = 2000;
export const TITLE_MAX = 200;
export const MODEL_ID_MAX = 200;
export const MESSAGE_MAX = 100_000;

const ID = string({ min: 1, max: 64 });
const NAME = string({ min: 1, max: NAME_MAX });
const LONG_TEXT = string({ max: LONG_TEXT_MAX });
const PERSONALITY_TEXT = string({ max: PERSONALITY_TEXT_MAX });
/** A picture is a data URL of an image scaled to at most 512 pixels on its longer side; a megabyte is ample. */
const PICTURE = string({ min: 1, max: 1_000_000 });
/** A colour somebody chose for a character or persona, in degrees around the colour wheel. */
const HUE = number({ int: true, min: 0, max: 359 });
const TIME = number({ int: true, min: 0 });

/** The relationship levels docs/specs/simulation.md#starting-values names. */
export const RELATIONSHIP_LEVELS = ["trust", "affection", "tension"] as const;
export type RelationshipLevel = (typeof RELATIONSHIP_LEVELS)[number];

/** A step on a level's scale: seven steps, with 0 as the middle and neutral one. */
export const STEP = number({ int: true, min: -3, max: 3 });

export const RelationshipSchema = object({
  trust: STEP,
  affection: STEP,
  tension: STEP,
});
export type Relationship = Infer<typeof RelationshipSchema>;

export const PersonalitySchema = object({
  traits: PERSONALITY_TEXT,
  values: PERSONALITY_TEXT,
  fears: PERSONALITY_TEXT,
  wants: PERSONALITY_TEXT,
  voice: PERSONALITY_TEXT,
  limits: PERSONALITY_TEXT,
  underStress: PERSONALITY_TEXT,
  temperament: object({
    /** How they feel when nothing is happening, in a sentence or two. */
    mood: PERSONALITY_TEXT,
    /** Where each relationship level rests when nothing pushes it. */
    relationship: RelationshipSchema,
  }),
});
export type Personality = Infer<typeof PersonalitySchema>;

export const CharacterSchema = object({
  id: ID,
  name: NAME,
  description: LONG_TEXT,
  personality: PersonalitySchema,
  picture: optional(PICTURE),
  /** Left out, the colour comes from the name. */
  hue: optional(HUE),
  scenario: optional(LONG_TEXT),
  openingMessage: optional(LONG_TEXT),
  exampleDialogue: optional(LONG_TEXT),
  createdAt: TIME,
  updatedAt: TIME,
});
export type Character = Infer<typeof CharacterSchema>;

export const PersonaSchema = object({
  id: ID,
  name: NAME,
  description: LONG_TEXT,
  picture: optional(PICTURE),
  /** Left out, the colour comes from the name. */
  hue: optional(HUE),
  isDefault: boolean(),
  createdAt: TIME,
  updatedAt: TIME,
});
export type Persona = Infer<typeof PersonaSchema>;

export const StorySchema = object({
  id: ID,
  characterId: ID,
  personaId: ID,
  /** Empty means the character's name is shown instead. */
  title: string({ max: TITLE_MAX }),
  scenario: LONG_TEXT,
  modelId: string({ min: 1, max: MODEL_ID_MAX }),
  createdAt: TIME,
  /** Moves with every message, so the most recently played story lists first. */
  updatedAt: TIME,
});
export type Story = Infer<typeof StorySchema>;

export const MESSAGE_AUTHORS = ["user", "character"] as const;
export type MessageAuthor = (typeof MESSAGE_AUTHORS)[number];

/** What the pipeline kept about how a reply was decided, for the details panel. */
export const ThoughtsSchema = object({
  appraisal: string({ max: 10_000 }),
  recalled: array(string({ max: 2000 }), { max: 50 }),
});
export type Thoughts = Infer<typeof ThoughtsSchema>;

export const MessageSchema = object({
  id: ID,
  storyId: ID,
  author: oneOf(MESSAGE_AUTHORS),
  text: string({ max: MESSAGE_MAX }),
  createdAt: TIME,
  /** Set on a reply the user stopped before it finished. */
  isStopped: optional(boolean()),
  /** Set on a reply the provider ended because of its content filter. */
  isFiltered: optional(boolean()),
  thoughts: optional(ThoughtsSchema),
  /** The {@link ModelUse} that wrote it. Left out on what no model wrote, and on replies older than the record. */
  useId: optional(ID),
});
export type Message = Infer<typeof MessageSchema>;

/**
 * What a model was used for: a `reply` it wrote or was kept from writing, a reply that was paid for in part and
 * never came (`unanswered`), a catch-up of a story's `memory`, or a `draft` of a text for its author.
 */
export const MODEL_USE_KINDS = ["reply", "unanswered", "memory", "draft"] as const;
export type ModelUseKind = (typeof MODEL_USE_KINDS)[number];

/** Who says a reply was refused: the provider, whose filter stopped it, or the player, who marked it. */
export const REFUSALS = ["provider", "player"] as const;
export type Refusal = (typeof REFUSALS)[number];

/**
 * One thing a model did, for the counts on its page. It holds no text, and only the id of its story, so that a
 * deleted story leaves its spending behind and not its name.
 */
export const ModelUseSchema = object({
  id: ID,
  modelId: string({ min: 1, max: MODEL_ID_MAX }),
  kind: oneOf(MODEL_USE_KINDS),
  /** Left out for a draft, which belongs to no story. */
  storyId: optional(ID),
  at: TIME,
  /** US dollars, as the provider reported them. Left out when it reported none, which is not the same as free. */
  cost: optional(number({ min: 0 })),
  refusal: optional(oneOf(REFUSALS)),
});
export type ModelUse = Infer<typeof ModelUseSchema>;
