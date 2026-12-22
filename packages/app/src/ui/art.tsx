import type { CSSProperties } from "react";

import { Mark } from "../brand/lockup";

/*
 * Small drawings of what a step or an empty screen is about, made of the app's own pieces: its mark, the plates a
 * character without a picture gets, and its messages. They repeat what the text beside them says, so they are hidden
 * from assistive technology.
 */

/** Racter and OpenRouter, with a key going from one to the other. */
export function ConnectArt() {
  return (
    <div className="art art-connect" aria-hidden="true">
      <span className="art-app">
        <Mark />
      </span>
      <span className="art-wire">
        <i className="ic-phosphor-duotone-key" />
      </span>
      <span className="art-app">
        <i className="ic-simple-icons-openrouter" />
      </span>
    </div>
  );
}

const CAST = [
  { hue: 55, at: "translate(86 96) rotate(-10)" },
  { hue: 250, at: "translate(234 96) rotate(10)" },
] as const;

/** A person as a portrait would frame them: a head, and shoulders cut by the edge. */
function Bust() {
  return (
    <>
      <circle className="art-bust" cy="-12" r="15" />
      <path className="art-bust" d="M-29 54V38C-29 20-16 12 0 12S29 20 29 38V54Z" />
    </>
  );
}

/** Two characters, and between them the place of the one who is not there yet. */
export function CastArt() {
  return (
    <svg className="art" viewBox="0 0 320 188" aria-hidden="true">
      {CAST.map(({ hue, at }) => (
        <g key={hue} transform={at} style={{ "--tint-hue": hue } as CSSProperties}>
          <rect className="art-plate" x="-41" y="-54" width="82" height="108" rx="13" />
          <Bust />
        </g>
      ))}
      <g transform="translate(160 90)">
        <rect className="art-slot" x="-47" y="-62" width="94" height="124" rx="15" />
        <path className="art-plus" d="M0-11V11M-11 0H11" />
      </g>
    </svg>
  );
}

/** A character's words, an answer, and a reply being written, with the cursor at its end. */
export function TalkArt() {
  return (
    <svg className="art" viewBox="0 0 320 188" aria-hidden="true">
      <g style={{ "--tint-hue": 55 } as CSSProperties}>
        <circle className="art-plate" cx="52" cy="46" r="13" />
        <rect className="art-line" x="76" y="33" width="150" height="8" rx="4" />
        <rect className="art-line" x="76" y="50" width="104" height="8" rx="4" />
        <rect className="art-bubble" x="150" y="78" width="130" height="38" rx="17" />
        <rect className="art-line is-strong" x="168" y="93" width="94" height="8" rx="4" />
        <circle className="art-plate" cx="52" cy="146" r="13" />
        <rect className="art-line" x="76" y="133" width="126" height="8" rx="4" />
        <rect className="art-line" x="76" y="150" width="62" height="8" rx="4" />
        <rect className="art-cursor" x="145" y="146" width="3.5" height="16" rx="1" />
      </g>
    </svg>
  );
}
