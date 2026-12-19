import { i18n } from "../i18n";

const UNITS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 60 * 60_000],
  ["month", 30 * 24 * 60 * 60_000],
  ["day", 24 * 60 * 60_000],
  ["hour", 60 * 60_000],
  ["minute", 60_000],
];

/**
 * Says how long ago something was, in the active language, such as "3 days ago" or "yesterday".
 *
 * @param then - When it happened, in milliseconds since the epoch.
 * @param now - The current time, in the same unit; passed in so a test controls it.
 * @returns The time rounded down to its largest whole unit, and "now" for under a minute, or for the future.
 */
export function formatSince(then: number, now: number): string {
  const elapsed = Math.max(0, now - then);
  for (const [unit, size] of UNITS) {
    if (elapsed >= size) {
      return i18n.formatRelativeTime(-Math.floor(elapsed / size), unit, { numeric: "auto" });
    }
  }
  return i18n.formatRelativeTime(0, "second", { numeric: "auto" });
}
