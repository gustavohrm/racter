/**
 * What the model is asked when it drafts a character's personality, as docs/specs/characters.md#characters
 * describes. It asks for the profile and nothing else: no content rules, no advice on what to write.
 */
export const PERSONALITY_INSTRUCTIONS = [
  "You write the personality profile of a fictional character for a roleplay.",
  "Read the character's name, description, and example dialogue, and answer with the profile and nothing else.",
  "Each text field is a few plain sentences about the character, grounded in what the description says or implies, and under 1000 characters.",
  "The fields are traits, values, fears, wants, voice (how they speak), limits (what they will not do), underStress (how they act under pressure), forgiveness (what it takes for them to forgive, how long, and what they never forgive), and temperament.",
  "temperament.mood is how they feel when nothing is happening, in a sentence or two.",
  "temperament.relationship gives where trust, affection, and tension toward the person they are talking to rest when nothing pushes them. Each is a whole number from -3 to 3, where 0 is neutral, -3 is the lowest and 3 the highest.",
].join("\n");

/** The details of a character the draft is made from. */
export interface PersonalityDraftInput {
  name: string;
  description: string;
  exampleDialogue?: string;
}

/**
 * The message that carries the character to the model.
 *
 * @returns The user message's text: the name, the description, and the example dialogue when there is one.
 */
export function buildPersonalityMessage({ name, description, exampleDialogue }: PersonalityDraftInput): string {
  const parts = [`Name: ${name}`, `Description:\n${description}`];
  if (exampleDialogue?.trim()) {
    parts.push(`Example dialogue:\n${exampleDialogue}`);
  }
  return parts.join("\n\n");
}
