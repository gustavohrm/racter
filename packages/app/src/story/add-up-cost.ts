import { USER } from "../stories/schema";
import type { Message, ModelUse } from "../stories/schema";

/** How many of the latest replies say what one costs now. */
export const LATELY_REPLIES = 20;

/** What the provider reported for one story, in US dollars. */
export interface StoryCost {
  /** Everything charged for it, or `undefined` when nothing was reported, which is not the same as free. */
  total: number | undefined;
  /** What each of its latest replies cost on average, with the memory written since the first of them. */
  lately: number | undefined;
  /** How many of its replies have no price here, or only a part of it. */
  incomplete: number;
}

export interface StoryRecord {
  storyId: string;
  /** What every model did, in any story. */
  uses: readonly ModelUse[];
  /** The story's messages in every branch. */
  messages: readonly Message[];
}

export function addUpCost({ storyId, uses, messages }: StoryRecord): StoryCost {
  const own = uses.filter((use) => use.storyId === storyId);
  const priced = own.filter((use) => use.cost !== undefined);
  const latest = priced
    .filter(({ kind }) => kind === "reply")
    .toSorted((a, b) => a.at - b.at)
    .slice(-LATELY_REPLIES);
  const since = latest[0]?.at ?? 0;
  const memory = priced.filter(({ kind, at }) => kind === "memory" && at >= since);

  const pricedIds = new Set(priced.map(({ id }) => id));
  const incomplete = new Set([
    ...own.filter(({ kind, cost }) => kind === "reply" && cost === undefined).map(({ id }) => id),
    // OpenRouter prices a request once it ends, so a stopped reply has at most the price of the steps before it.
    ...messages
      .filter(({ author, isStopped, useId }) => author !== USER && (isStopped || !useId || !pricedIds.has(useId)))
      .map(({ id, useId }) => useId ?? id),
  ]);
  return {
    total: priced.length > 0 ? sum(priced) : undefined,
    lately: latest.length > 0 ? sum([...latest, ...memory]) / latest.length : undefined,
    incomplete: incomplete.size,
  };
}

function sum(uses: readonly ModelUse[]): number {
  return uses.reduce((total, { cost = 0 }) => total + cost, 0);
}
