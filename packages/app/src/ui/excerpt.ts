/** A text on one line, without the marks Markdown puts around actions and emphasis. */
export function flatten(text: string): string {
  return text
    .replace(/[*_`#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The start of a text, flattened, for a list that quotes a message or a description.
 *
 * @param max - The most characters it keeps; a longer text ends in an ellipsis.
 */
export function excerpt(text: string, max: number): string {
  const flat = flatten(text);
  const chars = Array.from(flat);
  return chars.length > max ? `${chars.slice(0, max).join("").trimEnd()}…` : flat;
}
