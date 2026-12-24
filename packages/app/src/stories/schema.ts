import { array, boolean, check, number, object, oneOf, optional, string, type Infer } from "@codenhub/validation";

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
/** Together, more characters than this lose track of each other, and a reply knows too little of each. */
export const CAST_MAX = 8;

export const ID = string({ min: 1, max: 64 });
/**
 * Names the user's character wherever a person is named: a message's author, whom a feeling is for, whose
 * promise it is. Anyone else there is a character of the cast, by id.
 */
export const USER = "user";
// Checked where a story names a character: `CharacterSchema` is written as JSON Schema, which holds no check.
const CHARACTER_ID = string(
  { min: 1, max: 64 },
  check((id: string) => id !== USER),
);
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

/** A character's place in a story. */
export const CastMemberSchema = object({
  characterId: CHARACTER_ID,
  /** Set on a character who takes no part for now, and whose memory is kept. */
  isSetAside: optional(boolean()),
});
export type CastMember = Infer<typeof CastMemberSchema>;

/** How much the characters talk among themselves before the user is up: one answer each time, a few, or a lot. */
export const TALK_LEVELS = ["once", "few", "lot"] as const;
export type TalkLevel = (typeof TALK_LEVELS)[number];
/** What a story that says nothing about it plays with. */
export const DEFAULT_TALK: TalkLevel = "few";

export const StorySchema = object({
  id: ID,
  /** Who the model plays, in the order they joined; at least one of them is not set aside, so somebody answers. */
  cast: array(
    CastMemberSchema,
    { min: 1, max: CAST_MAX },
    check((cast) => new Set(cast.map(({ characterId }) => characterId)).size === cast.length),
    check((cast) => cast.some(({ isSetAside }) => !isSetAside)),
  ),
  personaId: ID,
  /** Empty means the names of the cast are shown instead. */
  title: string({ max: TITLE_MAX }),
  scenario: LONG_TEXT,
  /** How the cast know each other, which is all a character is told about the others, so it holds no secret. */
  relations: optional(LONG_TEXT),
  /** Left out, it is {@link DEFAULT_TALK}. */
  talk: optional(oneOf(TALK_LEVELS)),
  modelId: string({ min: 1, max: MODEL_ID_MAX }),
  createdAt: TIME,
  /** Moves with every message, so the most recently played story lists first. */
  updatedAt: TIME,
});
export type Story = Infer<typeof StorySchema>;

/** What the pipeline kept about how a reply was decided, for the details panel. */
export const ThoughtsSchema = object({
  appraisal: string({ max: 10_000 }),
  recalled: array(string({ max: 2000 }), { max: 50 }),
});
export type Thoughts = Infer<typeof ThoughtsSchema>;

export const MessageSchema = object({
  id: ID,
  storyId: ID,
  /** {@link USER}, or the character who said it. */
  author: ID,
  /** The characters who heard it, besides the one who said it. The user reads every message. */
  heardBy: array(CHARACTER_ID, { max: CAST_MAX }),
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

/** The characters who hear what `author` says now: everyone in the story but the author and who is set aside. */
export function listListeners(story: Story, author: string): string[] {
  return story.cast
    .filter(({ characterId, isSetAside }) => !isSetAside && characterId !== author)
    .map(({ characterId }) => characterId);
}

/** Whether a character knows what a message says, because they heard it or said it. */
export function hasHeard(message: Message, characterId: string): boolean {
  return message.author === characterId || message.heardBy.includes(characterId);
}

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
