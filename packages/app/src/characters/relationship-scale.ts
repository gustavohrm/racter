import { t } from "../i18n";
import type { RelationshipLevel } from "../stories/schema";

/** The steps of every relationship level, lowest first; 0 is the middle, neutral one. */
export const RELATIONSHIP_STEPS = [-3, -2, -1, 0, 1, 2, 3] as const;

/**
 * How a step is shown in the editor.
 *
 * @remarks
 * Only the number, with the middle step marked neutral. The simulation names each step, such as "wary" for
 * trust at -1, in `simulation/emotions.ts`, and the interface is meant to show those names so the user reads
 * what the model reads. That file is not part of this change, so this is the one place to switch it on: return
 * `nameRelationshipStep(level, step)` here.
 */
export function describeStep(_level: RelationshipLevel, step: number): string {
  if (step === 0) {
    return t("characters.scale.neutral");
  }
  return step > 0 ? `+${step}` : `${step}`;
}
