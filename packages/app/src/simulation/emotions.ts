import type { Feelings, MemoryEntryOf } from "../memory/schema";
import {
  RELATIONSHIP_LEVELS,
  USER,
  type Personality,
  type Relationship,
  type RelationshipLevel,
} from "../stories/schema";

/** The emotional state docs/specs/simulation.md#emotions describes, as Reflect stores it. */
export type Emotions = Omit<MemoryEntryOf<"emotions">, "kind">;

/** The lowest and highest step of every relationship level; 0 is the middle, neutral one. */
export const LOWEST_STEP = -3;
export const HIGHEST_STEP = 3;

type StepNames = readonly [string, string, string, string, string, string, string];

/**
 * The names of each level's seven steps, from the lowest (-3) to the highest (3).
 *
 * @remarks
 * Appraise and Reflect see these names, and the interface shows the same ones, so what the model reads and what
 * the user reads never disagree. The middle name is the neutral step.
 */
export const RELATIONSHIP_STEP_NAMES: Readonly<Record<RelationshipLevel, StepNames>> = Object.freeze({
  trust: ["deep distrust", "distrust", "wary", "neutral", "inclined to trust", "trusting", "complete trust"],
  affection: ["loathing", "dislike", "cool", "neutral", "warm", "fond", "devoted"],
  tension: ["completely at ease", "relaxed", "calm", "neutral", "uneasy", "tense", "on the edge of conflict"],
});

/** The name of a step on a level's scale, such as `wary` for trust at -1. */
export function nameRelationshipStep(level: RelationshipLevel, step: number): string {
  return RELATIONSHIP_STEP_NAMES[level][clampStep(step) - LOWEST_STEP]!;
}

/** A change Appraise or Reflect proposes: how many steps each level toward `person` should move, and the mood. */
export interface EmotionProposal {
  person: string;
  change: Readonly<Record<RelationshipLevel, number>>;
  mood: string;
}

/** How a proposal is applied; the spec's rules hold when `isBounded` is true. */
export interface EmotionRules {
  maxChange: number;
  driftAfterQuietReplies: number;
  driftFromEndAfterQuietReplies: number;
  /**
   * False only for the evaluation's ablation without bounded emotions: the whole proposed change applies,
   * within the scale, and nothing drifts.
   */
  isBounded: boolean;
  /**
   * False when the reply says nothing about where the two stand, such as one the person was not there for: a
   * level it proposes no change for then counts no quiet reply, and does not drift.
   */
  canDrift?: boolean;
  /**
   * True while the character holds an open grudge against the person: trust and affection then do not drift up,
   * nor tension down, and no quiet reply counts toward it.
   */
  isHeld?: boolean;
}

/** Whether a level that moves this way takes the character closer to the person. */
function isRecovery(level: RelationshipLevel, direction: number): boolean {
  return level === "tension" ? direction < 0 : direction > 0;
}

function clampStep(step: number): number {
  return Math.min(HIGHEST_STEP, Math.max(LOWEST_STEP, Math.trunc(step)));
}

/** A proposed change with each level moved at most `maxChange` steps, as the spec bounds it. */
export function boundChange(
  change: Readonly<Record<RelationshipLevel, number>>,
  maxChange: number,
): Record<RelationshipLevel, number> {
  const bounded = { trust: 0, affection: 0, tension: 0 };
  for (const level of RELATIONSHIP_LEVELS) {
    const proposed = Math.trunc(change[level]);
    bounded[level] = Math.sign(proposed) * Math.min(Math.abs(proposed), maxChange);
  }
  return bounded;
}

/** The state a story starts in: the character's temperament, with nothing yet pushing it. */
export function createInitialEmotions(personality: Personality): Emotions {
  return {
    mood: personality.temperament.mood,
    relationships: [atRest(USER, personality.temperament.relationship)],
  };
}

function atRest(person: string, temperament: Relationship): Feelings {
  return {
    person,
    levels: { ...temperament },
    quietReplies: { trust: 0, affection: 0, tension: 0 },
    pushes: { trust: 0, affection: 0, tension: 0 },
  };
}

/** What a character feels toward `person`: their temperament, until the story has moved it. */
export function feelingsToward(emotions: Emotions, person: string, temperament: Relationship): Feelings {
  return emotions.relationships.find((feelings) => feelings.person === person) ?? atRest(person, temperament);
}

/**
 * Applies one reply's proposed change to the emotional state, by the rules docs/specs/simulation.md#emotions
 * sets in code rather than leaving to the model.
 *
 * @remarks
 * A level moves at most `maxChange` steps toward the proposal, and never past the ends of its scale. Toward the
 * middle it moves at once; away from it, the first step takes one reply that pushes it, the second two, and the
 * third three, and a reply that pushes back starts the count again. A level
 * with no change proposed counts one more quiet reply; once it has `driftAfterQuietReplies` in a row, or
 * `driftFromEndAfterQuietReplies` at an end of its scale, it moves one step toward the temperament and the count
 * starts again. Proposing any change, even one the scale's end
 * stops, ends the quiet stretch. What is felt toward anyone else stays as it is.
 *
 * @param current - The state after the previous reply.
 * @param proposal - What this reply proposes.
 * @param temperament - Where each level rests, from the character's personality.
 * @param rules - The bounds to apply.
 * @returns The new state; `current` is not changed.
 */
export function applyEmotionProposal(
  current: Emotions,
  proposal: EmotionProposal,
  temperament: Relationship,
  rules: EmotionRules,
): Emotions {
  const { person } = proposal;
  const before = feelingsToward(current, person, temperament);
  const levels = { ...before.levels };
  const quietReplies = { ...before.quietReplies };
  const pushes = { ...before.pushes };
  const bounded = boundChange(proposal.change, rules.maxChange);
  for (const level of RELATIONSHIP_LEVELS) {
    const proposed = Math.trunc(proposal.change[level]);
    if (proposed !== 0) {
      quietReplies[level] = 0;
      const isOutward = before.levels[level] * proposed > 0;
      const needed = rules.isBounded && isOutward ? Math.abs(before.levels[level]) + 1 : 1;
      pushes[level] = before.pushes[level] + 1;
      if (pushes[level] >= needed) {
        const step = rules.isBounded ? bounded[level] : proposed;
        levels[level] = clampStep(before.levels[level] + step);
        pushes[level] = 0;
      }
      continue;
    }
    if (!rules.isBounded || rules.canDrift === false) {
      continue;
    }
    const direction = Math.sign(temperament[level] - before.levels[level]);
    if (rules.isHeld && isRecovery(level, direction)) {
      continue;
    }
    quietReplies[level] = before.quietReplies[level] + 1;
    const isAtEnd = before.levels[level] === LOWEST_STEP || before.levels[level] === HIGHEST_STEP;
    if (quietReplies[level] >= (isAtEnd ? rules.driftFromEndAfterQuietReplies : rules.driftAfterQuietReplies)) {
      levels[level] = before.levels[level] + direction;
      quietReplies[level] = 0;
      if (direction !== 0) {
        pushes[level] = 0;
      }
    }
  }
  const after = { person, levels, quietReplies, pushes };
  return {
    mood: proposal.mood.trim() || current.mood,
    relationships: current.relationships.includes(before)
      ? current.relationships.map((feelings) => (feelings === before ? after : feelings))
      : [...current.relationships, after],
  };
}
