import { object, string } from "@codenhub/validation";

import type { ModelInfo, TextProvider } from "../ai/types";
import { LONG_TEXT_MAX, NAME_MAX } from "../stories/schema";

/** The parts of a character its author writes, beside the personality, which is drafted from them. */
export interface CharacterSketch {
  name: string;
  description: string;
  scenario: string;
  openingMessage: string;
  exampleDialogue: string;
}

const SketchSchema = object({
  name: string({ min: 1, max: NAME_MAX }),
  description: string({ min: 1, max: LONG_TEXT_MAX }),
  scenario: string({ max: LONG_TEXT_MAX }),
  openingMessage: string({ max: LONG_TEXT_MAX }),
  exampleDialogue: string({ max: LONG_TEXT_MAX }),
});

const LABELS: Readonly<Record<keyof CharacterSketch, string>> = {
  name: "Name",
  description: "Description",
  scenario: "Scenario",
  openingMessage: "Opening message",
  exampleDialogue: "Example dialogue",
};

const INSTRUCTIONS = [
  "You help an author make a character for a roleplay, from an idea they give you.",
  "Keep every fact in the idea, and in whatever the author has already written, and build the rest around them. Choose something particular over something safe, and prefer plain words and concrete details to grand ones.",
  "Write in the language of the idea. The fields are:",
  "name: what people call them. Pick one that fits where they are from, and avoid the first name and the first surname that come to mind.",
  "description: who they are, their gender and age, how they look, how they got here, how they treat people, and what they want now. Third person, one to three short paragraphs, 150 words at most.",
  'scenario: the scene a story with them starts in: where, when, and what is going on. Two to four sentences in the present tense, calling the player "you", and without saying what the player thinks, says, or does.',
  "openingMessage: the first message of that story, sent by the character. Actions between single asterisks, such as *closes the door*, and speech as plain text without quotation marks. 90 words at most, ending on something the player can answer, and never writing for the player.",
  "exampleDialogue: three or four short exchanges that show how they talk. Each line starts with who speaks and a colon: You for the player, and the character's name.",
].join("\n");

/**
 * Asks the model for a whole character from an idea of one.
 *
 * @param options - `written` is what the author has already filled in, which the rest is written to fit.
 * @returns Every part, those already written included, for the caller to keep what the author wrote.
 * @throws The provider's `ProviderError`, also when `signal` is aborted.
 */
export async function sketchCharacter({
  provider,
  model,
  idea,
  written,
  signal,
}: {
  provider: Pick<TextProvider, "generateObject">;
  model: ModelInfo;
  idea: string;
  written: CharacterSketch;
  signal?: AbortSignal;
}): Promise<CharacterSketch> {
  const kept = (Object.keys(LABELS) as (keyof CharacterSketch)[]).flatMap((part) =>
    written[part].trim() ? [`${LABELS[part]}, already written:\n${written[part].trim()}`] : [],
  );
  return provider.generateObject({
    model,
    instructions: INSTRUCTIONS,
    messages: [{ role: "user", content: [`The idea:\n${idea.trim()}`, ...kept].join("\n\n") }],
    name: "character",
    schema: SketchSchema,
    signal,
  });
}
