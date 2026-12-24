import type { ReactNode } from "react";

/** A titled part of the details panel. */
export function DetailsSection({
  title,
  count,
  isTitleHidden = false,
  children,
}: {
  title: string;
  count?: number;
  isTitleHidden?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="details-section">
      <h3 className={isTitleHidden ? "visually-hidden" : "details-title"}>
        {title}
        {count ? <span className="details-count"> {count}</span> : null}
      </h3>
      {children}
    </section>
  );
}
