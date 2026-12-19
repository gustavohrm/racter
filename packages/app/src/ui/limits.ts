/*
 * The sizes the stored records allow, which stories/schema.ts enforces on every read. The forms repeat them
 * so a field stops where storage would refuse, instead of failing at save.
 */
export const NAME_MAX = 100;
export const LONG_TEXT_MAX = 20_000;
export const PERSONALITY_TEXT_MAX = 2000;
export const TITLE_MAX = 200;
export const MODEL_ID_MAX = 200;
export const MESSAGE_MAX = 100_000;
