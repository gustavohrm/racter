import { describe, expect, it } from "vitest";

import { modelUse } from "../storage/fixtures";
import { createTestServices } from "../test/services";
import { markRefusal } from "./mark-refusal";

async function setup(use = modelUse()) {
  const { storage } = createTestServices();
  await storage.uses.put(use);
  return storage;
}

describe("marking a refusal", () => {
  it("adds the player's mark, and takes it back", async () => {
    const plain = modelUse({ refusal: undefined });
    const storage = await setup(plain);

    await markRefusal(storage, { useId: plain.id, isRefusal: true });
    expect(await storage.uses.get(plain.id)).toEqual({ ...plain, refusal: "player" });

    await markRefusal(storage, { useId: plain.id, isRefusal: false });
    expect(await storage.uses.get(plain.id)).not.toHaveProperty("refusal");
  });

  it.each([true, false])("leaves what the provider stopped as it is, asked for %s", async (isRefusal) => {
    const stopped = modelUse({ refusal: "provider" });
    const storage = await setup(stopped);

    await markRefusal(storage, { useId: stopped.id, isRefusal });

    expect(await storage.uses.get(stopped.id)).toEqual(stopped);
  });

  it("adds nothing for a reply that is not in the record", async () => {
    const storage = await setup();

    await markRefusal(storage, { useId: "gone", isRefusal: true });

    expect(await storage.uses.list()).toHaveLength(1);
  });
});
