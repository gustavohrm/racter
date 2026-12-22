import type { CSSProperties } from "react";

import { hueOf, initialOf } from "./tint";

/**
 * A round picture of a character or persona, or their first letter on a plate of their own when there is none.
 *
 * @param props - The stored picture, a data URL, and the name it belongs to. The name is shown beside the
 * avatar wherever one is used, so the avatar is decoration and has no text of its own.
 */
export function Avatar({
  picture,
  hue,
  name,
  size = "md",
  characterId,
}: {
  picture?: string;
  /** The colour chosen for them, or `undefined` for the one their name gives. */
  hue?: number;
  name: string;
  size?: "xs" | "sm" | "md" | "lg";
  /** The character's id, on the one avatar of a screen that a portrait can turn into, as `ui/go.ts` describes. */
  characterId?: string;
}) {
  if (picture) {
    return <img src={picture} alt="" className={`avatar avatar-${size}`} data-portrait={characterId} />;
  }
  return (
    <span
      aria-hidden="true"
      className={`avatar avatar-${size} plate`}
      style={{ "--tint-hue": hue ?? hueOf(name) } as CSSProperties}
      data-portrait={characterId}
    >
      {initialOf(name)}
    </span>
  );
}
