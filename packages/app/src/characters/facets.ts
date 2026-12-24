import type { Personality } from "../stories/schema";

/** The written parts of a personality. */
export type Facet = Exclude<keyof Personality, "temperament">;

/** The parts in the order a stranger would want to know them, each with the picture and colour it is known by. */
export const FACETS: readonly { id: Facet; icon: string; hue: number }[] = [
  { id: "traits", icon: "ic-phosphor-duotone-fingerprint", hue: 265 },
  { id: "wants", icon: "ic-phosphor-duotone-target", hue: 155 },
  { id: "fears", icon: "ic-phosphor-duotone-ghost", hue: 300 },
  { id: "values", icon: "ic-phosphor-duotone-scales", hue: 85 },
  { id: "voice", icon: "ic-phosphor-duotone-chat-teardrop-text", hue: 230 },
  { id: "limits", icon: "ic-phosphor-duotone-hand-palm", hue: 60 },
  { id: "underStress", icon: "ic-phosphor-duotone-lightning", hue: 110 },
  { id: "forgiveness", icon: "ic-phosphor-duotone-bandaids", hue: 340 },
];
