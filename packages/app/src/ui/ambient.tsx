import type { CSSProperties } from "react";

import { hueOf } from "./tint";

/**
 * The light a screen takes from the character it is about: their picture, blurred past recognition, behind the
 * top of the page. Without a picture it is their plate's hue.
 *
 * @param props - The picture and name, and whether the model is at work, which makes the light breathe.
 */
export function Ambient({
  picture,
  name,
  isWorking = false,
}: {
  picture: string | undefined;
  name: string;
  isWorking?: boolean;
}) {
  return (
    <div
      className="ambient"
      aria-hidden="true"
      data-working={isWorking ? "" : undefined}
      style={{ "--tint-hue": hueOf(name) } as CSSProperties}
    >
      {picture ? <img src={picture} alt="" /> : <span />}
    </div>
  );
}
