import type { ReactNode } from "react";

/** The head of a screen that lists things: what they are, how many, and the way to make another. */
export function PageHead({ title, count, children }: { title: string; count?: number; children?: ReactNode }) {
  return (
    <div className="page-head">
      <h1 className="page-title">{title}</h1>
      {count ? (
        <span className="page-count" aria-hidden="true">
          {count}
        </span>
      ) : null}
      {children ? <div className="page-act">{children}</div> : null}
    </div>
  );
}
