import type { ReactNode } from "react";

/** A labelled box for writing, with a hint under it, that grows with what is written in it. */
export function TextArea({
  id,
  label,
  hint,
  lead,
  action,
  value,
  rows = 2,
  max,
  placeholder,
  isRequired = false,
  isLabelHidden = false,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  /** What stands before the label, such as an icon. */
  lead?: ReactNode;
  /** What can be done with the field, at the end of the label's line. */
  action?: ReactNode;
  value: string;
  rows?: number;
  max: number;
  placeholder?: string;
  isRequired?: boolean;
  /** Whether what stands above the field already names it, which leaves the label to screen readers. */
  isLabelHidden?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <div className={isLabelHidden ? "visually-hidden" : "field-head"}>
        <label className="label" htmlFor={id}>
          {lead}
          {label}
        </label>
        {action}
      </div>
      <textarea
        id={id}
        className="textarea grows"
        rows={rows}
        value={value}
        maxLength={max}
        placeholder={placeholder}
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
