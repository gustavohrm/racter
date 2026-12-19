import { nameRelationshipStep } from "../simulation/emotions";
import type { RelationshipLevel } from "../stories/schema";

/** The steps of every relationship level, lowest first; 0 is the middle, neutral one. */
export const RELATIONSHIP_STEPS = [-3, -2, -1, 0, 1, 2, 3] as const;

/**
 * How a step is shown, by the name the simulation gives it, such as "wary" for trust at -1: the name Appraise
 * and Reflect read, so what the user reads and what the model reads never disagree.
 */
export function describeStep(level: RelationshipLevel, step: number): string {
  return nameRelationshipStep(level, step);
}
