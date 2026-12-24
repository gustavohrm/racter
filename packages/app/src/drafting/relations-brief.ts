import type { Character, Persona } from "../stories/schema";
import type { DraftBrief } from "./text-task";

/** What the way a cast knows each other is drafted from: who everybody is, and the scene. */
export function buildRelationsBrief({
  cast,
  persona,
  scenario,
}: {
  cast: readonly Pick<Character, "name" | "description">[];
  persona: Pick<Persona, "name" | "description"> | undefined;
  scenario: string;
}): DraftBrief {
  return {
    kind: "relations",
    facts: [
      ...cast.map(({ name, description }) => ({ label: "A character", text: `${name}\n${description}` })),
      { label: "The player's character", text: persona?.name.trim() && `${persona.name}\n${persona.description}` },
      { label: "Scenario", text: scenario },
    ],
  };
}
