import { describe, expect, it } from "vitest";

import { story } from "../storage/fixtures";
import { isBackupDue } from "./is-backup-due";

const DAY = 24 * 60 * 60_000;
const NOW = 1_700_000_000_000;

/** A story by how many days ago it was begun and last played. */
function played(begun: number, last = begun) {
  return story({ createdAt: NOW - begun * DAY, updatedAt: NOW - last * DAY });
}

function ask(given: Partial<Parameters<typeof isBackupDue>[0]>) {
  return isBackupDue({ stories: [played(30, 1)], reminder: "weekly", now: NOW, ...given });
}

describe("with no backup yet", () => {
  it.each([
    [7, false],
    [7.01, true],
  ])("%d days after the first story began: %s", (days, isDue) => {
    expect(ask({ stories: [played(days, 0)] })).toBe(isDue);
  });

  it("counts from the first story, whichever was played last", () => {
    expect(ask({ stories: [played(1), played(20, 15)] })).toBe(true);
  });

  it("has nothing to say without a story", () => {
    expect(ask({ stories: [] })).toBe(false);
  });
});

describe("with a backup", () => {
  it.each([
    [7, false],
    [7.01, true],
  ])("made %d days ago, and a story played since: %s", (days, isDue) => {
    expect(ask({ lastBackupAt: NOW - days * DAY })).toBe(isDue);
  });

  it("stays quiet however old it is when nothing was played since", () => {
    expect(ask({ stories: [played(90, 50)], lastBackupAt: NOW - 50 * DAY })).toBe(false);
  });

  it("speaks when any story was played since, not only the first one listed", () => {
    expect(ask({ stories: [played(90, 60), played(90, 2)], lastBackupAt: NOW - 50 * DAY })).toBe(true);
  });
});

describe("the choice in Settings", () => {
  it.each([
    [30, false],
    [30.01, true],
  ])("monthly, %d days after the last backup: %s", (days, isDue) => {
    expect(ask({ reminder: "monthly", lastBackupAt: NOW - days * DAY })).toBe(isDue);
  });

  it("off, never", () => {
    expect(ask({ reminder: "off", stories: [played(900, 0)] })).toBe(false);
  });
});

describe("after Later", () => {
  it.each(["weekly", "monthly"] as const)("waits another week when the reminder is %s", (reminder) => {
    const stories = [played(90, 0)];
    expect(ask({ reminder, stories, postponedAt: NOW - 7 * DAY })).toBe(false);
    expect(ask({ reminder, stories, postponedAt: NOW - 7.01 * DAY })).toBe(true);
  });
});

// A clock that was wrong for a while must not silence the reminder until that day comes.
it("does not believe a backup or a Later from the future", () => {
  expect(ask({ lastBackupAt: NOW + 900 * DAY })).toBe(true);
  expect(ask({ postponedAt: NOW + 900 * DAY })).toBe(true);
});
