import { number, object, oneOf, string } from "@codenhub/validation";

export const SavedKeySchema = object({
  provider: oneOf(["openrouter"]),
  // A sanity limit with room to grow. OpenRouter keys are about 75 characters.
  key: string({ min: 1, max: 4096 }),
  addedAt: number({ int: true, min: 0 }),
});
