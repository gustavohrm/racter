import { number, object, oneOf, string } from "@codenhub/validation";

export const SavedKeySchema = object({
  provider: oneOf(["openrouter"]),
  // A sanity limit with room to grow. OpenRouter keys are about 75 characters.
  key: string({ min: 1, max: 4096 }),
  addedAt: number({ int: true, min: 0 }),
});

/**
 * The version of the format everything here is stored in, and that an exported file is written in. A change that
 * would make an older record fail its schema raises it, and comes with the step that upgrades one, as
 * docs/architecture.md#storage describes.
 */
export const FORMAT_VERSION = 1;

/** What says which version of the format everything else is stored in. A newer Racter may add to it. */
export const FormatSchema = object({ version: number({ int: true, min: 1 }) });
