import { checkBranch, checkId, checkMessage, checkStory, checkVersion } from "../storage/ids";
import { FORMAT_VERSION } from "../storage/schema";
import { FIRST_BRANCH_ID } from "../stories/schema";
import { BackupError } from "./errors";
import { BACKUP_MAX_BYTES, BackupHeaderSchema, BackupSchema, hasOwnPictures } from "./format";
import type { Backup } from "./format";

/**
 * Reads an exported file and checks all of it, so that nothing is written from one that would fail halfway.
 *
 * @param maxBytes - The largest file to read. A larger one is refused without reading the rest.
 * @returns What the file holds, without anything else it may carry.
 * @throws {@link BackupError} saying what is wrong with the file, never what is in it.
 */
export async function readBackup(file: Blob, maxBytes: number = BACKUP_MAX_BYTES): Promise<Backup> {
  const bytes = await file.slice(0, maxBytes + 1).arrayBuffer();
  if (bytes.byteLength > maxBytes) {
    throw new BackupError("backup.too-large");
  }
  const data = parse(bytes);
  const header = BackupHeaderSchema(data);
  if (!header.ok) {
    throw new BackupError("backup.unreadable");
  }
  // Before the rest is checked: what a newer version holds is not this one's to judge.
  if (header.value.version > FORMAT_VERSION) {
    throw new BackupError("backup.newer-format");
  }
  const backup = BackupSchema(data);
  if (!backup.ok || !isStorable(backup.value) || !hasOwnPictures(backup.value)) {
    throw new BackupError("backup.unreadable");
  }
  return {
    ...backup.value,
    stories: backup.value.stories.map((contents) => ({
      ...contents,
      memory: contents.memory.map(({ embedding: _, ...version }) => version),
    })),
  };
}

function parse(bytes: ArrayBuffer): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    // The browser's own message quotes the file.
    throw new BackupError("backup.unreadable");
  }
}

/** Whether storage would take every record, each under an id of its own and in the story it is listed under. */
function isStorable({ stories, characters, personas, uses }: Backup): boolean {
  try {
    [...characters, ...personas, ...uses].forEach(({ id }) => checkId(id));
    for (const { story, branches = [], messages, memory } of stories) {
      checkStory(story);
      branches.forEach(checkBranch);
      messages.forEach(checkMessage);
      memory.forEach(checkVersion);
    }
  } catch (error) {
    if (error instanceof TypeError) {
      return false;
    }
    throw error;
  }
  return (
    [characters, personas, uses, stories.map(({ story }) => story)].every(hasUniqueIds) &&
    stories.every(
      ({ story, branches = [], messages, memory }) =>
        [branches, messages, memory].every(hasUniqueIds) &&
        [...branches, ...messages, ...memory].every(({ storyId }) => storyId === story.id) &&
        // A path is read in the order of its ids. What they name may be missing: an export leaves out what it
        // cannot read, and a story with a gap in it still reads.
        messages.every(({ id, parentId }) => (parentId ?? "") < id) &&
        branches.every(({ id, splitId }) => id === FIRST_BRANCH_ID || (splitId ?? "") < id),
    )
  );
}

function hasUniqueIds(records: readonly { id: string }[]): boolean {
  return new Set(records.map(({ id }) => id)).size === records.length;
}
