import type { Storage } from "../storage/types";

/**
 * Marks what a model wrote as a refusal in the player's judgment, or takes that mark back. A use the provider's
 * filter ended stays as it is, and so does one that is no longer recorded.
 *
 * @throws A `StoreError` when the record cannot be read or written.
 */
export async function markRefusal(
  { uses }: Pick<Storage, "uses">,
  { useId, isRefusal }: { useId: string; isRefusal: boolean },
): Promise<void> {
  const use = await uses.get(useId);
  if (!use || use.refusal === "provider") {
    return;
  }
  await uses.put({ ...use, refusal: isRefusal ? "player" : undefined });
}
