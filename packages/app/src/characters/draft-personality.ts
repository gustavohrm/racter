import type { ModelInfo, TextProvider } from "../ai/types";
import { PersonalityDraftSchema } from "../stories/schema";
import type { Personality } from "../stories/schema";
import { buildPersonalityMessage, PERSONALITY_INSTRUCTIONS } from "./personality-prompt";
import type { PersonalityDraftInput } from "./personality-prompt";

/**
 * Asks the model for a draft of a character's personality.
 *
 * @param options - The provider, the model the next new story would start with, and the character so far.
 * @returns The draft, checked against the personality schema. Nothing is stored: the author corrects it first.
 * @throws {@link ProviderError} as `generateObject` does.
 */
export async function draftPersonality({
  provider,
  model,
  signal,
  ...character
}: PersonalityDraftInput & {
  provider: Pick<TextProvider, "generateObject">;
  model: ModelInfo;
  signal?: AbortSignal;
}): Promise<Personality> {
  return provider.generateObject({
    model,
    instructions: PERSONALITY_INSTRUCTIONS,
    messages: [{ role: "user", content: buildPersonalityMessage(character) }],
    name: "personality",
    schema: PersonalityDraftSchema,
    signal,
  });
}
