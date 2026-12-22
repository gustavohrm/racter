import type { CSSProperties } from "react";

import { describeStep } from "../characters/relationship-scale";
import { useT } from "../i18n";
import { HIGHEST_STEP } from "../simulation";
import type { RelationshipLevel } from "../stories/schema";

/** One level of the relationship as a mark on a line from its lowest step to its highest, with the step's name. */
export function RelationshipMeter({ level, value }: { level: RelationshipLevel; value: number }) {
  const t = useT();
  return (
    <li className="meter" style={{ "--step": value / HIGHEST_STEP } as CSSProperties}>
      <span className="meter-name">{t(`story.details.relationshipLevels.${level}`)}</span>
      <span className="meter-value">{describeStep(level, value)}</span>
      <span className="meter-line" aria-hidden="true">
        <span />
      </span>
    </li>
  );
}
