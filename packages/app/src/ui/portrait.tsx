import type { CSSProperties } from "react";

import { hueOf, initialOf } from "./tint";

/**
 * A character's picture at the size of a portrait, or a plate with their letter when there is none.
 *
 * @param props - The picture and name, the character's id, which lets the portrait travel between screens as
 * `ui/go.ts` describes, and whether this is the screen's own subject rather than one of several.
 */
export function Portrait({
  picture,
  hue,
  name,
  characterId,
  isSubject = false,
}: {
  picture: string | undefined;
  /** The colour chosen for them, or `undefined` for the one their name gives. */
  hue?: number;
  name: string;
  characterId?: string;
  isSubject?: boolean;
}) {
  const marks = { "data-portrait": characterId, "data-subject": isSubject ? "" : undefined };
  if (picture) {
    return <img src={picture} alt="" className="portrait" {...marks} />;
  }
  return (
    <span
      aria-hidden="true"
      className="portrait plate"
      style={{ "--tint-hue": hue ?? hueOf(name) } as CSSProperties}
      {...marks}
    >
      <span>{initialOf(name)}</span>
    </span>
  );
}
