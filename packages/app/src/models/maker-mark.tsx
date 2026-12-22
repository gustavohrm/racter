import type { CSSProperties } from "react";

import { hueOf, initialOf } from "../ui/tint";
import type { ModelLabel } from "./makers";

/** The maker's logo, or their first letter on a plate of its own hue. The name beside it says who it is. */
export function MakerMark({ label }: { label: ModelLabel }) {
  return label.logo ? (
    <span className="maker" aria-hidden="true">
      <i className={label.logo} />
    </span>
  ) : (
    <span className="maker plate" style={{ "--tint-hue": hueOf(label.maker) } as CSSProperties} aria-hidden="true">
      {initialOf(label.maker)}
    </span>
  );
}
