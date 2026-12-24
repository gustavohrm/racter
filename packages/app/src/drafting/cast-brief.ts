import type { Character, Persona } from "../stories/schema";
import type { DraftBrief } from "./text-task";

/** What a text about the people of a story is drafted from: who everybody is, and the scene. */
export function buildCastBrief({
  kind,
  cast,
  persona,
  scenario,
}: {
  /** How the cast know each other, or who else is there. */
  kind: "relations" | "side";
  cast: readonly Pick<Character, "name" | "description">[];
  persona: Pick<Persona, "name" | "description"> | undefined;
  scenario: string;
}): DraftBrief {
  return {
    kind,
    facts: [
      ...cast.map(({ name, description }) => ({ label: "A character", text: `${name}\n${description}` })),
      { label: "The player's character", text: persona?.name.trim() && `${persona.name}\n${persona.description}` },
      { label: "Scenario", text: scenario },
    ],
  };
}
