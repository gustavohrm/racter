import type { ReactNode } from "react";

/** A labelled box for writing, with a hint under the label, that grows with what is written in it. */
export function TextArea({
  id,
  label,
  hint,
  lead,
  value,
  rows = 2,
  max,
  isRequired = false,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  /** What stands before the label, such as an icon. */
  lead?: ReactNode;
  value: string;
  rows?: number;
  max: number;
  isRequired?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {lead}
        {label}
      </label>
      <textarea
        id={id}
        className="textarea grows"
        rows={rows}
        value={value}
        maxLength={max}
        aria-required={isRequired ? "true" : undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {hint ? (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
