import type { ReactNode } from "react";

/** A screen with nothing on it yet: a drawing of what goes there, one line about it, and the way to begin. */
export function Empty({
  art,
  title,
  text,
  children,
}: {
  art: ReactNode;
  /** The screen's heading, on one that has no other. */
  title?: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-art">{art}</div>
      {title ? <h1 className="empty-title">{title}</h1> : null}
      <p className="empty-text">{text}</p>
      {children}
    </div>
  );
}
