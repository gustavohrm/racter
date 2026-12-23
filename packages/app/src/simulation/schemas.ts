import { array, number, object, oneOf, string, type Infer } from "@codenhub/validation";

import { INTENTION_STATUSES } from "../memory/schema";

/*
 * The shapes the structured steps ask the model for, as docs/specs/simulation.md#structured-answers requires.
 * Each bound is generous on purpose: a model that writes a long sentence should not fail a reply over it.
 * The engine fits each value into what storage accepts before keeping it.
 */

const TEXT = string({ max: 4000 });
const REF = string({ max: 16 });
/** A proposed move on a relationship level. Larger moves are clamped here and again, to one step, in code. */
const CHANGE = number({ int: true, clamp: { min: -6, max: 6 } });
const WEIGHT = number({ int: true, clamp: { min: 1, max: 5 } });

const RelationshipChangeSchema = object({ trust: CHANGE, affection: CHANGE, tension: CHANGE });

/** Recall: what the character would think of in this moment, as short queries. */
export const RecallAnswerSchema = object({
  queries: array(string({ min: 1, max: 300 }), { max: 8 }),
});
export type RecallAnswer = Infer<typeof RecallAnswerSchema>;

/** Appraise: the character's private inner state for this reply, and the change to their emotions it proposes. */
export const AppraisalSchema = object({
  notices: TEXT,
  feeling: TEXT,
  wants: TEXT,
  action: TEXT,
  relationshipChange: RelationshipChangeSchema,
  changeCause: TEXT,
  mood: TEXT,
});
export type Appraisal = Infer<typeof AppraisalSchema>;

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
export const ReflectionSchema = object({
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
});
export type Reflection = Infer<typeof ReflectionSchema>;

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
