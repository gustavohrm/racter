import type { BackupReminder } from "../preferences";
import type { Story } from "../stories/schema";

const DAY_MS = 24 * 60 * 60_000;
const POSTPONED_MS = 7 * DAY_MS;
const WAIT_MS = { weekly: 7 * DAY_MS, monthly: 30 * DAY_MS } as const;

/** Whether to remind the player of a backup, as docs/specs/backups.md#keeping-stories-safe describes. */
export function isBackupDue({
  stories,
  reminder,
  lastBackupAt,
  postponedAt,
  now,
}: {
  stories: readonly Pick<Story, "createdAt" | "updatedAt">[];
  reminder: BackupReminder;
  lastBackupAt?: number;
  postponedAt?: number;
  now: number;
}): boolean {
  if (reminder === "off" || stories.length === 0) {
    return false;
  }
  // A time from the future was written by a clock that was wrong, and would silence this until that day.
  const backedUpAt = lastBackupAt !== undefined && lastBackupAt <= now ? lastBackupAt : undefined;
  const isPostponed = postponedAt !== undefined && postponedAt <= now && now - postponedAt <= POSTPONED_MS;
  const isPlayedSince = backedUpAt === undefined || stories.some((story) => story.updatedAt > backedUpAt);
  const waitingSince = backedUpAt ?? Math.min(...stories.map((story) => story.createdAt));
  return isPlayedSince && !isPostponed && now - waitingSince > WAIT_MS[reminder];
}
