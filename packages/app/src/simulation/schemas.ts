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

import { INTENTION_STATUSES } from "../memory/schema";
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

/** Recall: what the character would think of in this moment, as short queries. */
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

const AppraisalSchema = object(AppraisalShape);
const CastAppraisalSchema = object({ ...AppraisalShape, others: OTHERS });
const DirectedAppraisalSchema = object({ ...AppraisalShape, directions: FOLLOWED });
const DirectedCastAppraisalSchema = object({ ...AppraisalShape, others: OTHERS, directions: FOLLOWED });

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

/** An appraisal as a reply's thoughts keep it, with the other characters by id. */
export const StoredAppraisalSchema = object({
  ...AppraisalShape,
  others: optional(array(object({ person: ID, relationshipChange: RelationshipChangeSchema }), { max: CAST_MAX })),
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
