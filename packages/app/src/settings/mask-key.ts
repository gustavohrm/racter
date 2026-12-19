const KNOWN_PREFIX = "sk-or-";
const SHOWN_TAIL = 4;
/** Below this length a key is too short to show any of it without showing much of it. */
const MIN_LENGTH_TO_SHOW_TAIL = 16;

/**
 * Hides a key but for its start and its end, the only form the interface ever shows a saved key in.
 *
 * @param key - The saved key.
 * @returns The OpenRouter prefix when the key has it, an ellipsis, and the last four characters, such as
 * `sk-or-…a3f9`. A key too short to show any part of safely comes back as an ellipsis alone.
 */
export function maskKey(key: string): string {
  if (key.length < MIN_LENGTH_TO_SHOW_TAIL) {
    return "…";
  }
  const prefix = key.startsWith(KNOWN_PREFIX) ? KNOWN_PREFIX : "";
  return `${prefix}…${key.slice(-SHOWN_TAIL)}`;
}
