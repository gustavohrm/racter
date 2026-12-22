import type { CSSProperties } from "react";

import { useT } from "../i18n";
import { HIGHEST_STEP, LOWEST_STEP } from "../simulation";
import type { RelationshipLevel } from "../stories/schema";
import { describeStep } from "./relationship-scale";

/** One level of a relationship as a slider over its seven steps, naming the step it is on. */
export function RelationshipDial({
  id,
  level,
  value,
  onChange,
}: {
  id: string;
  level: RelationshipLevel;
  value: number;
  onChange: (value: number) => void;
}) {
  const t = useT();
  const name = describeStep(level, value);
  const share = (value - LOWEST_STEP) / (HIGHEST_STEP - LOWEST_STEP);

  return (
    <div className="dial">
      <label className="label" htmlFor={id}>
        {t(`characters.relationship.${level}`)}
      </label>
      <output className="dial-value" htmlFor={id}>
        {name}
      </output>
      <input
        id={id}
        type="range"
        className="range"
        min={LOWEST_STEP}
        max={HIGHEST_STEP}
        step={1}
        value={value}
        aria-valuetext={name}
        style={{ "--share": share } as CSSProperties}
        onChange={(event) => {
          onChange(Number(event.target.value));
        }}
      />
    </div>
  );
}
