import type { MemoryVersion } from "../memory/schema";
import type { Branch, Message, Story } from "../stories/schema";

/**
 * Requires an id that storage can use in a key, whose parts a colon separates.
 *
 * @throws TypeError when it holds one.
 */
export function checkId(id: string): string {
  if (id.includes(":")) {
    throw new TypeError("A storage id cannot contain a colon.");
  }
  return id;
}

/** Requires the same of every id in a story. */
export function checkStory(story: Story): void {
  checkId(story.id);
  checkId(story.personaId);
  checkId(story.lastBranchId ?? "");
  story.cast.forEach(({ characterId }) => checkId(characterId));
}

/** Requires the same of every id in a branch. */
export function checkBranch({ id, storyId, latestId, splitId, through, cast }: Branch): void {
  [id, storyId, latestId ?? "", splitId ?? "", ...through].forEach(checkId);
  cast.forEach(({ characterId }) => checkId(characterId));
}

/** Requires the same of every id in a message. */
export function checkMessage(message: Message): void {
  checkId(message.id);
  checkId(message.storyId);
  checkId(message.parentId ?? "");
  checkId(message.branchId ?? "");
  checkId(message.versionOf ?? "");
  checkId(message.author);
  message.heardBy.forEach(checkId);
}

/** Requires the same of every id in a memory version. */
export function checkVersion(version: MemoryVersion): void {
  checkId(version.id);
  checkId(version.storyId);
  checkId(version.afterMessageId);
  checkId(version.entryId);
  checkId(version.characterId);
  const { entry } = version;
  if (entry.kind === "summary") {
    checkId(entry.throughMessageId);
  } else if (entry.kind === "episode" || entry.kind === "fact") {
    entry.messageIds?.forEach(checkId);
  } else if (entry.kind === "belief") {
    entry.episodeIds.forEach(checkId);
  }
}
