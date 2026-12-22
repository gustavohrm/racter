/**
 * A hue for something that has no picture, always the same one for the same name.
 *
 * @returns Degrees on the colour wheel, for the `--tint-hue` that `styles/base.css` mixes into a muted plate.
 */
export function hueOf(name: string): number {
  let hash = 0;
  for (const char of name) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 9973;
  }
  return hash % 360;
}

/** The first letter of a name, for the plate that stands in for a picture. */
export function initialOf(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? "?";
}
