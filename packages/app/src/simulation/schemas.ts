import {
  array,
  boolean,
  number,
  object,
  oneOf,
  optional,
  string,
  type Infer,
  type Validator,
} from "@codenhub/validation";

import { GRUDGE_DEPTHS, GRUDGE_STATUSES, INTENTION_STATUSES } from "../memory/schema";
import { CAST_MAX, DIRECTIONS_MAX, ID } from "../stories/schema";

/*
 * The shapes the structured steps ask the model for, as docs/specs/simulation.md#structured-answers requires.
 * Each bound is generous on purpose: a model that writes a long sentence should not fail a reply over it.
 * The engine fits each value into what storage accepts before keeping it.
 *
 * With several characters, a model names people as the story does, and the engine finds who it means: a name
 * nobody has is dropped, never a reason to fail the step.
 */

const TEXT = string({ max: 4000 });
const REF = string({ max: 16 });
/** A proposed move on a relationship level. Larger moves are clamped here and again, to one step, in code. */
const CHANGE = number({ int: true, clamp: { min: -6, max: 6 } });
const WEIGHT = number({ int: true, clamp: { min: 1, max: 5 } });

const PERSON_NAME = string({ max: 400 });

const RelationshipChangeSchema = object({ trust: CHANGE, affection: CHANGE, tension: CHANGE });
/** The change toward each other member of the cast, by name. */
const OTHERS = array(object({ name: PERSON_NAME, relationshipChange: RelationshipChangeSchema }), { max: 16 });

/** A grudge that starts, with an empty reference, or a known one that moves. */
const GrudgeChangeSchema = object({
  ref: REF,
  person: PERSON_NAME,
  text: TEXT,
  depth: oneOf(GRUDGE_DEPTHS),
  mends: TEXT,
  status: oneOf(GRUDGE_STATUSES),
});
export type GrudgeChange = Infer<typeof GrudgeChangeSchema>;
const GRUDGES = array(GrudgeChangeSchema, { max: 30 });

/** The most a new grudge's text, and what would mend it, may hold, so a reply's thoughts can keep both whole. */
export const GRUDGE_NEW_TEXT_MAX = 1000;

/** A grudge that started or moved, as code settled it and a reply's thoughts keep it. */
const GrudgeMoveSchema = object({
  /** The grudge's entry in memory, which a new one gets here. */
  id: ID,
  isNew: boolean(),
  person: ID,
  text: string({ max: GRUDGE_NEW_TEXT_MAX }),
  depth: oneOf(GRUDGE_DEPTHS),
  mends: string({ max: GRUDGE_NEW_TEXT_MAX }),
  /** Where it stands after the move. */
  status: oneOf(GRUDGE_STATUSES),
});
export type GrudgeMove = Infer<typeof GrudgeMoveSchema>;

/** Recall: what to search the character's memory for in this moment, as short queries. */
export const RecallAnswerSchema = object({
  queries: array(string({ min: 1, max: 300 }), { max: 8 }),
});
export type RecallAnswer = Infer<typeof RecallAnswerSchema>;

/** Appraise: the character's private inner state for this reply, and the change to their emotions it proposes. */
const AppraisalShape = {
  notices: TEXT,
  feeling: TEXT,
  wants: TEXT,
  action: TEXT,
  /** Toward the user's character. */
  relationshipChange: RelationshipChangeSchema,
  changeCause: TEXT,
  mood: TEXT,
};
/** The references of the directions it followed. */
const FOLLOWED = array(REF, { max: 2 * DIRECTIONS_MAX });

const AppraisalAnswerShape = { ...AppraisalShape, grudges: GRUDGES };
const AppraisalSchema = object(AppraisalAnswerShape);
const CastAppraisalSchema = object({ ...AppraisalAnswerShape, others: OTHERS });
const DirectedAppraisalSchema = object({ ...AppraisalAnswerShape, directions: FOLLOWED });
const DirectedCastAppraisalSchema = object({ ...AppraisalAnswerShape, others: OTHERS, directions: FOLLOWED });

export type AppraisalAnswer = Infer<typeof AppraisalSchema> & {
  others?: Infer<typeof OTHERS>;
  directions?: Infer<typeof FOLLOWED>;
};

/** What Appraise is asked for: the changes toward others with several characters, and directions when there are any. */
export function appraisalSchemaFor({
  isOfSeveral,
  hasDirections,
}: {
  isOfSeveral: boolean;
  hasDirections: boolean;
}): Validator<AppraisalAnswer> {
  if (isOfSeveral) {
    return hasDirections ? DirectedCastAppraisalSchema : CastAppraisalSchema;
  }
  return hasDirections ? DirectedAppraisalSchema : AppraisalSchema;
}

/** An appraisal as a reply's thoughts keep it, with the other characters by id and the grudges as they moved. */
export const StoredAppraisalSchema = object({
  ...AppraisalShape,
  others: optional(array(object({ person: ID, relationshipChange: RelationshipChangeSchema }), { max: CAST_MAX })),
  grudges: optional(array(GrudgeMoveSchema, { max: 100 })),
});
export type Appraisal = Infer<typeof StoredAppraisalSchema>;

export const CHECK_VERDICTS = ["ok", "contradiction"] as const;

/** Check: whether the appraisal holds against the personality, the scene, the facts, and the emotional state. */
export const CheckAnswerSchema = object({
  verdict: oneOf(CHECK_VERDICTS),
  note: TEXT,
});
export type CheckAnswer = Infer<typeof CheckAnswerSchema>;

/** Whose intention it is, in the words Reflect answers with; memory stores the person. */
const INTENTION_HOLDERS = ["character", "user"] as const;

/** Reflect: what one exchange changed in the character's memory. */
const ReflectionShape = {
  scene: object({
    place: TEXT,
    present: array(string({ max: 400 }), { max: 60 }),
    time: TEXT,
    situation: TEXT,
  }),
  episodes: array(object({ text: string({ min: 1, max: 4000 }), importance: WEIGHT, intensity: WEIGHT }), { max: 12 }),
  facts: array(object({ ref: REF, text: string({ min: 1, max: 4000 }) }), { max: 30 }),
  intentions: array(
    object({
      ref: REF,
      text: string({ min: 1, max: 4000 }),
      holder: oneOf(INTENTION_HOLDERS),
      status: oneOf(INTENTION_STATUSES),
    }),
    { max: 30 },
  ),
  grudges: GRUDGES,
  relationshipChange: RelationshipChangeSchema,
  changeCause: TEXT,
  mood: TEXT,
};
export const ReflectionSchema = object(ReflectionShape);
export type Reflection = Infer<typeof ReflectionSchema>;

/** Reflect in a story with several characters. */
export const CastReflectionSchema = object({
  ...ReflectionShape,
  intentions: array(
    object({
      ref: REF,
      text: string({ min: 1, max: 4000 }),
      holder: PERSON_NAME,
      status: oneOf(INTENTION_STATUSES),
    }),
    { max: 30 },
  ),
  others: OTHERS,
});
export type CastReflection = Infer<typeof CastReflectionSchema>;

/** Beliefs: what the character has concluded from recent episodes, each citing the episodes behind it. */
export const BeliefRevisionSchema = object({
  beliefs: array(object({ ref: REF, text: string({ min: 1, max: 4000 }), episodeRefs: array(REF, { max: 100 }) }), {
    max: 30,
  }),
});
export type BeliefRevision = Infer<typeof BeliefRevisionSchema>;

/** Summary: the story so far, taking over the messages that leave the recent ones. */
export const SummaryAnswerSchema = object({
  summary: string({ min: 1, max: 40_000 }),
});
export type SummaryAnswer = Infer<typeof SummaryAnswerSchema>;

/** Turn, when it only settles who heard a message. */
export const HeardAnswerSchema = object({
  heard: array(PERSON_NAME, { max: 30 }),
});

/** Turn: who heard the latest message, and who speaks next. */
export const TurnAnswerSchema = object({
  heard: array(PERSON_NAME, { max: 30 }),
  next: PERSON_NAME,
  isCuttingIn: boolean(),
});
export type TurnAnswer = Infer<typeof TurnAnswerSchema>;
