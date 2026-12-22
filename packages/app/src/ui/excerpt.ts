/**
 * The start of a text on one line, without the marks Markdown puts around actions and emphasis, for a list that
 * quotes a message or a description.
 *
 * @param max - The most characters it keeps; a longer text ends in an ellipsis.
 */
export function excerpt(text: string, max: number): string {
  const flat = text
    .replace(/[*_`#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(flat);
  return chars.length > max ? `${chars.slice(0, max).join("").trimEnd()}…` : flat;
}
