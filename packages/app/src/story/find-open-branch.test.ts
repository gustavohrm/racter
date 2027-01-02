import { memoryDriver } from "@codenhub/store";
import { describe, expect, it } from "vitest";

import { createStoreStorage } from "../storage";
import { branch, message, story } from "../storage/fixtures";
import { FIRST_BRANCH_ID } from "../stories/schema";
import { findOpenBranch } from "./find-open-branch";

/** A story last played on the branch `03`, which plays on a model of its own. */
async function createBranched() {
  const driver = memoryDriver();
  const storage = createStoreStorage({ driver });
  await storage.messages.put(message({ id: "01" }));
  await storage.branches.put(branch({ id: FIRST_BRANCH_ID, latestId: "01", playedAt: 1 }));
  await storage.branches.put(branch({ id: "02", splitId: "01", modelId: "test/second", playedAt: 5 }));
  await storage.branches.put(branch({ id: "03", splitId: "01", modelId: "test/third", playedAt: 3 }));
  const stored = story({ lastBranchId: "03" });
  await storage.stories.put(stored);
  return { driver, storage, stored };
}

describe("the branch a story opens on", () => {
  it("is the one last played, as that one is played", async () => {
    const { storage, stored } = await createBranched();

    const open = await findOpenBranch(storage, stored);

    expect(open).toMatchObject({ branch: { storyId: "A", branchId: "03" }, story: { modelId: "test/third" } });
  });

  it("is the first of a story nobody branched", async () => {
    const storage = createStoreStorage({ driver: memoryDriver() });
    await storage.stories.put(story());

    expect(await findOpenBranch(storage, story())).toEqual({
      branch: { storyId: "A", branchId: FIRST_BRANCH_ID },
      story: story(),
    });
  });

  it("is the one played before it when it cannot be read", async () => {
    const { driver, storage, stored } = await createBranched();
    await driver.set("branch:A:03", "{}");

    const open = await findOpenBranch(storage, stored);

    expect(open).toMatchObject({ branch: { storyId: "A", branchId: "02" }, story: { modelId: "test/second" } });
  });
});
