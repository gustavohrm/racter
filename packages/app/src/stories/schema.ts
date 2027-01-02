import {
  array,
  boolean,
  check,
  nullable,
  number,
  object,
  oneOf,
  optional,
  string,
  type Infer,
} from "@codenhub/validation";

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
export const DIRECTION_MAX = 500;
/** How many directions a story holds in force: each is sent with every reply. */
export const DIRECTIONS_MAX = 20;
/** How many directions that are over a story keeps, and how many earlier versions each direction does. */
export const DIRECTIONS_ENDED_MAX = 20;
export const DIRECTION_EARLIER_MAX = 20;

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

const PersonalityShape = {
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
};

export const PersonalitySchema = object({
  ...PersonalityShape,
  /** How they forgive: what it takes, how long, and what they never forgive. Characters from before it have none. */
  forgiveness: optional(PERSONALITY_TEXT),
});
export type Personality = Infer<typeof PersonalitySchema>;

/** A personality as a draft writes it, with every part of it. */
export const PersonalityDraftSchema = object({ ...PersonalityShape, forgiveness: PERSONALITY_TEXT });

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
  /**
   * The latest message when they joined, or `null` when they were there before the first. Left out on who joined
   * before this was recorded.
   */
  joinedAfterId: optional(nullable(ID)),
});
export type CastMember = Infer<typeof CastMemberSchema>;

/** How much the characters talk among themselves before the user is up: one answer each time, a few, or a lot. */
export const TALK_LEVELS = ["once", "few", "lot"] as const;
export type TalkLevel = (typeof TALK_LEVELS)[number];
/** What a story that says nothing about it plays with. */
export const DEFAULT_TALK: TalkLevel = "few";

const DIRECTION_TEXT = string({ min: 1, max: DIRECTION_MAX });

/** What a direction said before, which the user kept as no longer true. */
export const EarlierDirectionSchema = object({ text: DIRECTION_TEXT, until: TIME });
export type EarlierDirection = Infer<typeof EarlierDirectionSchema>;

/** A note from the user about how the story is to be played, which its characters never see. */
export const DirectionSchema = object({
  id: ID,
  /** Left out once it is over: only its earlier versions are left then. */
  text: optional(DIRECTION_TEXT),
  /** The one character it is for. Left out, it is for everyone. */
  characterId: optional(CHARACTER_ID),
  /** Set on one that holds for a single reply. */
  isOnce: optional(boolean()),
  /** What it said before, oldest first. */
  earlier: optional(array(EarlierDirectionSchema, { min: 1, max: DIRECTION_EARLIER_MAX })),
});
export type Direction = Infer<typeof DirectionSchema>;

/** How a story is played, which each of its branches keeps for itself. */
const SettingsShape = {
  /** Who the model plays, in the order they joined; at least one of them is not set aside, so somebody answers. */
  cast: array(
    CastMemberSchema,
    { min: 1, max: CAST_MAX },
    check((cast) => new Set(cast.map(({ characterId }) => characterId)).size === cast.length),
    check((cast) => cast.some(({ isSetAside }) => !isSetAside)),
  ),
  /** How the cast know each other, which is all a character is told about the others, so it holds no secret. */
  relations: optional(LONG_TEXT),
  /** Whoever else turns up, with no mind of their own. The one speaking voices them, and everyone reads it. */
  sideCharacters: optional(LONG_TEXT),
  /** Left out, it is {@link DEFAULT_TALK}. */
  talk: optional(oneOf(TALK_LEVELS)),
  /** In the order they were added, those that are over among them. */
  directions: optional(
    array(
      DirectionSchema,
      { max: DIRECTIONS_MAX + DIRECTIONS_ENDED_MAX },
      check((directions) => directions.filter(({ text }) => text !== undefined).length <= DIRECTIONS_MAX),
    ),
  ),
  modelId: string({ min: 1, max: MODEL_ID_MAX }),
};

export const StorySchema = object({
  id: ID,
  personaId: ID,
  /** Empty means the names of the cast are shown instead. */
  title: string({ max: TITLE_MAX }),
  scenario: LONG_TEXT,
  /** As the branch last played has them. Each branch's own are in its {@link BranchSchema}, if the story has any. */
  ...SettingsShape,
  /** The branch last played, which opening the story returns to. Left out, it is the first. */
  lastBranchId: optional(ID),
  createdAt: TIME,
  /** Moves with every message, so the most recently played story lists first. */
  updatedAt: TIME,
});
export type Story = Infer<typeof StorySchema>;

/** The branch every story starts with, which has no record of its own until the story has another. */
export const FIRST_BRANCH_ID = "first";
/** How many branches a story can have split off from, one from the other. */
export const BRANCH_DEPTH_MAX = 1000;

/** One course a story takes, as docs/specs/branches.md describes. It shares everything before its split point. */
export const BranchSchema = object({
  /** Sorts after the message it split off at, so it also names the place right after it, in this branch alone. */
  id: ID,
  storyId: ID,
  /** Empty on the first branch until it gets one. */
  name: string({ max: TITLE_MAX }),
  /** Its latest message. Left out when it has none. */
  latestId: optional(ID),
  /** The message it split off at. Left out on the first branch, and once nothing before the split is left. */
  splitId: optional(ID),
  /** The branches its path runs through before it, oldest first, other than the first. */
  through: array(ID, { max: BRANCH_DEPTH_MAX }),
  ...SettingsShape,
  createdAt: TIME,
  playedAt: TIME,
});
export type Branch = Infer<typeof BranchSchema>;

/** A story as one of its branches tells it, which is how everything that plays or shows one names it. */
export interface BranchRef {
  storyId: string;
  branchId: string;
}

/** A branch, or the part of it up to one message, as it read before anything followed. */
export interface LineRef extends BranchRef {
  /** Left out, all of it. `null` is before its first message. */
  upTo?: string | null;
}

export function firstBranch(storyId: string): BranchRef {
  return { storyId, branchId: FIRST_BRANCH_ID };
}

/** The branch a story opens on. */
export function lastBranch({ id, lastBranchId }: Pick<Story, "id" | "lastBranchId">): BranchRef {
  return { storyId: id, branchId: lastBranchId ?? FIRST_BRANCH_ID };
}

/** What a branch keeps for itself, out of a story or another branch. */
export function settingsOf({
  cast,
  relations,
  sideCharacters,
  talk,
  directions,
  modelId,
}: Story | Branch): Pick<Story, keyof typeof SettingsShape> {
  return {
    cast,
    ...(relations === undefined ? {} : { relations }),
    ...(sideCharacters === undefined ? {} : { sideCharacters }),
    ...(talk === undefined ? {} : { talk }),
    ...(directions === undefined ? {} : { directions }),
    modelId,
  };
}

/** What the pipeline kept about how a reply was decided, for the details panel. */
export const ThoughtsSchema = object({
  appraisal: string({ max: 10_000 }),
  recalled: array(string({ max: 2000 }), { max: 50 }),
  /** The directions it followed, as they read then. Left out when none was in force. */
  directions: optional(array(DIRECTION_TEXT, { max: 2 * DIRECTIONS_MAX })),
});
export type Thoughts = Infer<typeof ThoughtsSchema>;

export const MessageSchema = object({
  /** Sorts after the message before it. */
  id: ID,
  storyId: ID,
  /**
   * The message before it, or `null` on a story's first. Left out on one from before branches existed, which
   * follows the one before it on the first branch.
   */
  parentId: optional(nullable(ID)),
  /** The branch it was written on. Left out on the first. */
  branchId: optional(ID),
  /** The first version of the same reply, on each of the others. */
  versionOf: optional(ID),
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
  /** The directions for a single reply that this one used up, and that writing it again plays by once more. */
  usedDirections: optional(array(DirectionSchema, { max: DIRECTIONS_MAX })),
  /** The {@link ModelUse} that wrote it. Left out on what no model wrote, and on replies older than the record. */
  useId: optional(ID),
});
export type Message = Infer<typeof MessageSchema>;

/** What the versions of one reply have in common: the id of the first. */
export function replyOf({ id, versionOf }: Message): string {
  return versionOf ?? id;
}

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
