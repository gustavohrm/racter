import type { CSSProperties } from "react";

import { hueOf } from "./tint";

/**
 * The light a screen takes from the character it is about: their picture, blurred past recognition, behind the
 * top of the page. Without a picture, or with a colour chosen for them, it is that colour.
 *
 * @param props - The picture and name, and whether the model is at work, which makes the light breathe.
 */
export function Ambient({
  picture,
  hue,
  name,
  isWorking = false,
}: {
  picture: string | undefined;
  /** The colour chosen for them, or `undefined` for the one their name gives. */
  hue?: number;
  name: string;
  isWorking?: boolean;
}) {
  return (
    <div
      className="ambient"
      aria-hidden="true"
      data-working={isWorking ? "" : undefined}
      style={{ "--tint-hue": hue ?? hueOf(name) } as CSSProperties}
    >
      {picture && hue === undefined ? <img src={picture} alt="" /> : <span />}
    </div>
  );
}
