import type { CSSProperties } from "react";

import { QUESTIONS } from "./test-results";

/** How much a model remembered, as a bar. The number beside it says the same. */
export function RememberedBar({ count }: { count: number }) {
  return (
    <span className="remembered-bar" aria-hidden="true">
      <i style={{ "--part": count / QUESTIONS } as CSSProperties} />
    </span>
  );
}
