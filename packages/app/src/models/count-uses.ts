import type { ModelUse } from "../stories/schema";

/** What one model did for this player. */
export interface UseCount {
  /** The replies it wrote, and the ones it was kept from writing. */
  replies: number;
  refused: number;
  /** How many stories the replies are in. */
  stories: number;
  /** What it cost in all, memory and drafts included, or `undefined` when the provider reported nothing. */
  cost: number | undefined;
  /** When it was first used. */
  since: number;
}

/** Adds up what each model did, by the model's id. A model that was never used has no entry. */
export function countUses(uses: readonly ModelUse[]): ReadonlyMap<string, UseCount> {
  const counts = new Map<string, UseCount & { storyIds: Set<string> }>();
  for (const { modelId, kind, storyId, at, cost, refusal } of uses) {
    const count = counts.get(modelId) ?? {
      replies: 0,
      refused: 0,
      stories: 0,
      cost: undefined,
      since: at,
      storyIds: new Set<string>(),
    };
    counts.set(modelId, count);
    count.since = Math.min(count.since, at);
    if (cost !== undefined) {
      count.cost = (count.cost ?? 0) + cost;
    }
    if (kind === "reply") {
      count.replies += 1;
      count.refused += refusal ? 1 : 0;
      if (storyId) {
        count.storyIds.add(storyId);
        count.stories = count.storyIds.size;
      }
    }
  }
  return counts;
}
