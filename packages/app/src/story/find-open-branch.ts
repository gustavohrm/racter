import type { Storage } from "../storage/types";
import { firstBranch, lastBranch, type BranchRef, type Story } from "../stories/schema";

/** A branch a story is opened on, and the story as that branch has it. */
export interface OpenBranch {
  branch: BranchRef;
  story: Story;
}

/** Finds the branch a story opens on: the one last played or, when that cannot be read, the one played before it. */
export async function findOpenBranch({ branches }: Pick<Storage, "branches">, story: Story): Promise<OpenBranch> {
  const last = lastBranch(story);
  const told = await branches.getStory(last);
  if (told) {
    return { branch: last, story: told };
  }
  const [latest] = (await branches.list(story.id)).toSorted((a, b) => b.playedAt - a.playedAt);
  const branch = latest ? { storyId: story.id, branchId: latest.id } : firstBranch(story.id);
  return { branch, story: (await branches.getStory(branch)) ?? story };
}

/** Finds one branch, or nothing when it was deleted. */
export async function findBranch(
  { branches }: Pick<Storage, "branches">,
  branch: BranchRef,
): Promise<OpenBranch | undefined> {
  const story = await branches.getStory(branch);
  return story && { branch, story };
}
