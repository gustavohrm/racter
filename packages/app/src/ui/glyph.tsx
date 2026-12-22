import type { CSSProperties } from "react";

/**
 * The hue of an icon's tile, one per subject, so a subject is known by its colour before its label is read. None is
 * near the lamp's: red is the brand's, and docs/guidelines/brand.md#iconography keeps icons out of it.
 */
export const HUES = {
  self: 265,
  key: 190,
  money: 85,
  place: 245,
  safe: 155,
  warning: 65,
  story: 300,
} as const;

/** An icon on a tile of its own colour, which says at a glance what the text beside it is about. */
export function Glyph({ icon, hue, size = "md" }: { icon: string; hue: number; size?: "sm" | "md" | "lg" }) {
  return (
    <span className={`glyph glyph-${size}`} style={{ "--hue": hue } as CSSProperties} aria-hidden="true">
      <i className={icon} />
    </span>
  );
}
