// The paths are generated: `pnpm assets` draws them from scripts/logo.ts, and scripts/assets.test.ts fails
// while they differ from assets/logo/mark-dark.svg.
const MARK = {
  body: "M32 6L53.554 27.341A15 15 0 1 1 32 48.198A15 15 0 1 1 10.446 27.341ZM23 36A9 9 0 1 0 41 36A9 9 0 1 0 23 36Z",
  cursor: "M30.5 30h3v12h-3Z",
};

/** Racter's mark, the planchette. The body takes the text colour; the cursor, the lamp red. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path fill="currentColor" fillRule="evenodd" d={MARK.body} />
      <path fill="var(--color-lamp)" d={MARK.cursor} />
    </svg>
  );
}
