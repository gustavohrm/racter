const LABEL_MAX = 60;

/**
 * The name an exported file is saved under: what is in it, and the day by the player's own clock.
 *
 * @param label - The story's name, of which only letters and digits are kept, since every system refuses other
 * characters in a file's name.
 */
export function nameFile(label: string, now: number): string {
  const day = new Date(now);
  const date = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((part) => String(part).padStart(2, "0"));
  const words = label
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
    .join("-");
  return ["racter", [...words].slice(0, LABEL_MAX).join(""), ...date].filter(Boolean).join("-") + ".json";
}
