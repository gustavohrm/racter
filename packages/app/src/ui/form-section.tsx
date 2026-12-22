import { useId } from "react";
import type { ReactNode } from "react";

import { Glyph } from "./glyph";

/**
 * A part of a long form on a surface of its own, led by a picture of what it asks about.
 *
 * @param props - `isFoldable` makes the head open and close the fields, for a part nobody has to fill in, and
 * `isOpen` says how it starts.
 */
export function FormSection({
  icon,
  hue,
  title,
  hint,
  isFoldable = false,
  isOpen = true,
  children,
}: {
  icon: string;
  hue: number;
  title: string;
  hint?: ReactNode;
  isFoldable?: boolean;
  isOpen?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const head = (
    <>
      <Glyph icon={icon} hue={hue} />
      <div className="sheet-text">
        <h2 id={id} className="sheet-name">
          {title}
        </h2>
        {hint ? <span className="sheet-note">{hint}</span> : null}
      </div>
    </>
  );

  return isFoldable ? (
    <details className="sheet form-part" open={isOpen}>
      <summary className="sheet-row">
        {head}
        <i className="ic-phosphor-caret-down" aria-hidden="true" />
      </summary>
      <div className="sheet-body">{children}</div>
    </details>
  ) : (
    <section className="sheet form-part" aria-labelledby={id}>
      <div className="sheet-row">{head}</div>
      <div className="sheet-body">{children}</div>
    </section>
  );
}
