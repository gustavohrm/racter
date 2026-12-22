import type { ReactNode } from "react";

/** A titled group of rows on one surface, the shape settings and facts are shown in. */
export function SheetGroup({
  id,
  title,
  action,
  children,
}: {
  /** Names the group for assistive technology; unique on the page. */
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="block-group" aria-labelledby={id}>
      <div className="block-head">
        <h2 id={id} className="section-title">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * One row of a sheet: what it is, what it says, and what can be done about it, always in that order.
 *
 * @param props - The tile or picture that leads the row, its name, a state beside the name, the value or the one
 * sentence under it, and the control at its end.
 */
export function SheetRow({
  lead,
  name,
  state,
  note,
  children,
}: {
  lead?: ReactNode;
  name: ReactNode;
  state?: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="sheet-row">
      {lead}
      <div className="sheet-text">
        <p className="sheet-name">
          {name}
          {state}
        </p>
        {note ? <p className="sheet-note">{note}</p> : null}
      </div>
      {children ? <div className="sheet-end">{children}</div> : null}
    </div>
  );
}

/** A state in a word or two, with a dot whose colour repeats what the words say. */
export function State({ kind, children }: { kind: "good" | "warning" | "plain"; children: ReactNode }) {
  return (
    <span className="state" data-kind={kind}>
      {children}
    </span>
  );
}
